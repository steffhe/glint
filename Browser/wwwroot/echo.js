// Keeps Glint from hearing itself. The browser takes most of Glint's voice out of the microphone's sound, but with
// loudspeakers enough can be left for Gemini to think that you are talking, and then Glint stops. So while Glint
// speaks, this learns how much of its voice comes back, and only lets through what is clearly louder: you.
const late = 6;  // The voice comes back up to this many pieces late, a third of a second or more.
const audible = .005, sure = .02;  // How loud Glint must be to be heard at all, and to learn from.
const learning = 12;  // Pieces of a reply before you can interrupt it, about three quarters of a second.
const margin = 2, faintest = .01;  // How much louder than the echo you must be, and at least how loud.
const kept = 8;  // Pieces from before it was sure that it is you, so that your first word comes along.
const pause = 24;  // Pieces without a sound before it counts as a new reply.

export function loudness(buffer) {
  const samples = new Int16Array(buffer);
  let sum = 0;
  for (const sample of samples) sum += sample * sample;
  return Math.sqrt(sum / samples.length) / 32768;
}

export class Echo {
  #voice = [];  // How loud Glint was lately.
  #back = 0;  // How much of it comes back, at most.
  #held = [];
  #over = [];  // Which of the last pieces were louder than an echo.
  #learned = 0;
  #quiet = pause;
  #you = false;

  // Takes a piece from the microphone and how loud Glint is right now. Gives the pieces to pass on.
  pass(piece, voice) {
    this.#voice.push(voice);
    if (this.#voice.length > late) this.#voice.shift();
    const loudest = Math.max(...this.#voice);
    if (loudest < audible) {
      this.#quiet++;
      this.#you = false;
      this.#over = [];
      // You may have begun to answer just before the last of the echo was gone.
      return [...this.#held.splice(0).slice(-2), piece];
    }
    if (this.#quiet >= pause) this.#learned = 0;
    this.#quiet = 0;
    if (this.#you) return [piece];

    const heard = loudness(piece), over = this.#learned >= learning && heard > Math.max(faintest, margin * this.#back * loudest);
    if (loudest >= sure) {
      this.#learned++;
      // It fades slowly, because you may have turned the sound down, or talked while it was learning.
      if (!over) this.#back = Math.max(this.#back * .995, heard / loudest);
    }
    this.#held.push(piece);
    if (this.#held.length > kept) this.#held.shift();
    this.#over.push(over);
    if (this.#over.length > 4) this.#over.shift();
    if (this.#over.filter(Boolean).length >= 3) {
      this.#you = true;
      return this.#held.splice(0);
    }
    // Silence instead, so that Gemini's sense of time stays right.
    return [new ArrayBuffer(piece.byteLength)];
  }
}
