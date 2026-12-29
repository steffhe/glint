const lasting = 10000;

// Offers to take back what you just did, for ten seconds. Only the latest can be taken back.
export class Undo {
  #back = null;
  #ending;

  // onNote tells what went wrong when it couldn't be taken back.
  constructor(element, { onNote }) {
    Object.assign(this, { element, home: element.parentElement, onNote });
    // It lies on top of pages you can swipe.
    element.onpointerdown = e => e.stopPropagation();
    element.querySelector('button').onclick = () => {
      const back = this.#back;
      this.end();
      const problem = back?.()?.problem;
      if (problem) this.onNote(problem);
    };
    // Sync shares what you did when you leave, so from then on it stands.
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.end(); });
  }

  get open() { return Boolean(this.#back); }

  // back takes it back, and returns { problem } if it can't.
  offer(text, back) {
    this.#back = back;
    clearTimeout(this.#ending);
    this.#ending = setTimeout(() => this.end(), lasting);
    this.element.querySelector('span').textContent = text;
    // The form you pressed Remove in closes first.
    setTimeout(() => { if (this.open) this.#place(); });
  }

  // Nothing outside an open dialog can be pressed, so it goes inside, and comes out when the dialog closes.
  #place() {
    const dialog = document.querySelector('dialog[open]'), { element } = this;
    (dialog ?? this.home).append(element);
    element.hidden = false;
    dialog?.addEventListener('close', () => { if (element.parentElement === dialog) this.open ? this.#place() : this.home.append(element); }, { once: true });
  }

  end() {
    clearTimeout(this.#ending);
    this.#back = null;
    this.element.hidden = true;
  }
}
