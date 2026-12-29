// Turns scrolling with a mouse wheel or a touchpad into swipes. One notch of a wheel is one swipe, and so is one
// push on a touchpad, which goes on sending events for a while after the fingers have left it.
const far = 30, line = 30, again = 450;  // In pixels, pixels for a line, and milliseconds until the next page.

export class Wheel {
  gone = 0;
  way = 0;  // The way the last swipe went, until the scrolling rests.
  at = -Infinity;
  turned = -Infinity;
  size = 0;
  least = Infinity;

  // Returns 1 to swipe up, -1 to swipe down, and 0 to wait.
  feed(delta, time, mode = 0) {
    if (!delta) return 0;
    const moved = mode ? delta * line : delta, size = Math.abs(moved), way = Math.sign(moved), rested = time - this.at;
    const same = size === this.size && size >= 50 && rested > 40;
    // Without a swipe yet, slow scrolling may take its time.
    if (rested > (this.way ? 150 : 400) || this.way === -way) this.reset();
    this.at = time;
    this.size = size;
    if (this.way) {
      // What only fades is the end of the last push. Growing again is a new one, and so is a wheel that keeps turning.
      if (time - this.turned < again) this.least = size;  // This push may still be growing.
      else if (same || size > 2 * this.least + 10) this.reset();
      else this.least = Math.min(this.least, size);
      if (this.way) return 0;
    }
    if (this.gone * way < 0) this.gone = 0;
    this.gone += moved;
    if (Math.abs(this.gone) < far) return 0;
    this.way = way;
    this.turned = time;
    this.least = size;
    return way;
  }

  reset() {
    this.gone = this.way = 0;
    this.least = Infinity;
  }
}

// Whether something between the element and the page scrolls up and down by itself.
export function scrolls(element) {
  for (let each = element; each && each !== document.body; each = each.parentElement)
    if (each.scrollHeight > each.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(each).overflowY)) return true;
  return false;
}
