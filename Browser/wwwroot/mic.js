// Opens the microphone you chose, and notices when no sound comes from it. Used by Talk, "Hey Glint" and the volume meter.
const key = 'glint-mic';
const patience = 5000, slow = 1500;

// What can be wrong, by the browser's name for it. Chrome uses the same name when Windows or macOS says no.
export const troubles = {
  NotAllowedError: 'Microphone blocked. Allow it in your browser’s site settings.',
  system: 'Your computer blocks the microphone for this browser. Allow it in the computer’s privacy settings.',
  NotFoundError: 'No microphone found.',
  NotReadableError: 'The microphone couldn’t start. Another app may be using it.'
};
export const trouble = error => error.name === 'NotAllowedError' && /system/i.test(error.message) ? 'system' : error.name;

export const chosen = () => localStorage.getItem(key) ?? '';
export function choose(id) {
  if (id) localStorage.setItem(key, id);
  else localStorage.removeItem(key);
}

// The browser only names them once it may use one. Its own two extra entries on Windows are the same ones again.
export async function microphones() {
  const all = await navigator.mediaDevices?.enumerateDevices?.() ?? [];
  return all.filter(({ kind, deviceId, label }) => kind === 'audioinput' && label && !['default', 'communications'].includes(deviceId))
    .map(({ deviceId, label }) => ({ id: deviceId, name: tidy(label) }));
}

// "Default - Headset (Jabra) (0b0e:0412)" is the Headset (Jabra).
export const tidy = label => label.replace(/^(Default|Communications) - /, '').replace(/ \([\da-f]{4}:[\da-f]{4}\)$/i, '');

// onSlow: the browser is probably asking for permission, which can be easy to miss. If the one you chose is gone, you get the usual one.
export async function openMic(options, onSlow = () => {}) {
  if (!navigator.mediaDevices?.getUserMedia) throw new DOMException('', 'NotFoundError');
  const id = chosen(), timer = setTimeout(onSlow, slow);
  try {
    // Chrome gives the usual one if you only say which one you would like, so insist.
    if (id) try {
      return await navigator.mediaDevices.getUserMedia({ audio: { ...options, deviceId: { exact: id } } });
    } catch (error) {
      if (!['OverconstrainedError', 'NotFoundError'].includes(error.name)) throw error;
    }
    return await navigator.mediaDevices.getUserMedia({ audio: options });
  } finally { clearTimeout(timer); }
}

// Tells once if nothing has come from the microphone, and once more when something does.
export class Silence {
  #timer; #tell; #told = false; #least;

  // least is the weakest sample that counts, of 32,767. Even a quiet room gives more than none.
  constructor(stream, tell, least = 1) {
    this.#tell = tell;
    this.#least = least;
    const name = tidy(stream.getAudioTracks()[0].label);
    this.#timer = setTimeout(() => {
      this.#told = true;
      tell(`No sound from ${name || 'the microphone'}. Is it muted? You can choose another in Settings.`);
    }, patience);
  }

  hear(buffer) {
    if (this.#tell && new Int16Array(buffer).some(sample => Math.abs(sample) >= this.#least)) this.sound();
  }

  sound() {
    const tell = this.#told && this.#tell;
    this.end();
    if (tell) tell();
  }

  end() {
    clearTimeout(this.#timer);
    this.#tell = null;
  }
}
