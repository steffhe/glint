// Lets Glint tell you things on this device when it is closed. The voice server sends them, Server/notify.js
// decides when, and sw.js shows them. Glint asks once when it is opened as an app, and when you turn the bell on.
const stateKey = 'glint-push', kindsKey = 'glint-push-kinds', passcodeKey = 'glint-passcode';
const app = matchMedia('(display-mode: standalone), (display-mode: fullscreen)');
const bytes = text => Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), letter => letter.charCodeAt(0));
const alike = (buffer, key) => Boolean(buffer) && new Uint8Array(buffer).join() === key.join();

export class Push {
  on = false;  // Whether notifications reach this device now.
  #wanted = false;
  #going = null;  // The departure and the timer you want to be told about, and what the server knows.
  #timer = null;
  #known = '';
  #again = 0;
  #work = Promise.resolve();

  constructor(dialog, { server, onNote, onReady }) {
    Object.assign(this, { dialog, server, onNote, onReady });
    this.possible = Boolean(server) && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
    this.boxes = [...dialog.querySelectorAll('[type=checkbox]')];
    this.field = dialog.querySelector('[name=passcode]');
    dialog.querySelector('form').onsubmit = e => {
      if (e.submitter?.value === 'cancel') return;
      const kinds = this.boxes.filter(({ checked }) => checked).map(({ name }) => name);
      this.allow(localStorage.getItem(passcodeKey) ?? this.field.value, kinds);
    };
    // Whatever way it closes, it doesn't come back by itself.
    dialog.onclose = () => {
      this.field.value = '';
      if (!this.chosen) localStorage.setItem(stateKey, 'later');
    };
  }

  // Whether you allowed it here: 'on', 'later', or nothing yet.
  get chosen() { return localStorage.getItem(stateKey); }

  // What you want to be told. Everything, unless you chose.
  get kinds() {
    try {
      const saved = JSON.parse(localStorage.getItem(kindsKey));
      if (Array.isArray(saved?.kinds)) return saved.kinds;
      // Chosen before Glint could tell about timers.
      if (Array.isArray(saved)) return saved.length ? [...saved, 'timer'] : saved;
    } catch { /* Everything. */ }
    return this.boxes.map(({ name }) => name);
  }

  // Whether a notification tells you this instead of the page.
  tells(kind) { return this.on && this.kinds.includes(['soon', 'cancelled'].includes(kind) ? 'leave' : kind); }

  // Called every second. The server follows delays by itself, so it only needs to know which one it is.
  // timer is { end, use } while one runs.
  follow(going, timer = null) {
    this.#going = going;
    this.#timer = timer;
    const now = Date.now();
    if (!this.on || this.#name === this.#known || now < this.#again) return;
    // What you just set reaches the server at once. What fails waits a minute.
    this.#again = now + 60000;
    this.#change().then(problem => { if (!problem) this.#again = Date.now() + 5000; });
  }

  get #name() {
    const { id, walk } = this.#going ?? {}, { end, use } = this.#timer ?? {};
    return [id, walk, end, use].join(' ');
  }

  start() {
    if (!this.possible) return;
    // Glint tells you itself from here.
    const clear = async () => {
      if (document.hidden) return;
      const registration = await navigator.serviceWorker.getRegistration();
      for (const each of await registration?.getNotifications() ?? []) each.close();
    };
    clear();
    document.addEventListener('visibilitychange', clear);
    if (app.matches && this.#wanted && !this.chosen) this.offer();
  }

  // The bell turns it on and off with everything else.
  want(wanted) {
    if (wanted === this.#wanted) return;
    this.#wanted = wanted;
    if (this.possible && this.chosen === 'on') this.#change();
  }

  // Also lets you choose again.
  offer() {
    if (!this.possible || this.dialog.open) return;
    if (Notification.permission === 'denied') {
      if (app.matches) this.onNote('Notifications are blocked. Allow them for Glint in your phone’s settings.');
      return;
    }
    const known = Boolean(localStorage.getItem(passcodeKey)), { kinds } = this;
    this.dialog.querySelector('[data-passcode]').hidden = known;
    this.field.required = !known;
    for (const box of this.boxes) box.checked = kinds.includes(box.name);
    this.dialog.querySelector('[value=allow]').textContent = this.chosen === 'on' ? 'Save' : 'Allow notifications';
    this.dialog.querySelector('[value=cancel]').textContent = this.chosen === 'on' ? 'Cancel' : 'Not now';
    this.dialog.showModal();
  }

  async allow(passcode, kinds) {
    // Browsers only ask right after a tap, so this comes before anything else.
    if (await Notification.requestPermission() !== 'granted') return this.onNote('Without notifications, Glint only tells you things while it is open.');
    localStorage.setItem(kindsKey, JSON.stringify({ kinds }));
    localStorage.setItem(stateKey, 'on');
    const problem = await this.#change(passcode);
    if (!problem) return this.onReady(kinds.length ? 'Glint now tells you things here when it is closed' : 'Glint only tells you things while it is open');
    localStorage.removeItem(stateKey);
    this.onNote(problem);
  }

  // Before the passcode leaves this device.
  async stop() {
    this.#wanted = false;
    if (this.possible && this.chosen === 'on') await this.#change();
  }

  // Makes it so, one change at a time. Returns what went wrong.
  #change(passcode = localStorage.getItem(passcodeKey)) {
    return this.#work = this.#work.then(() => this.#wanted ? this.#join(passcode) : this.#leave(passcode)).catch(error => {
      console.warn('Notifications', error);
      return 'Notifications could not be turned on. Try again later.';
    });
  }

  async #ask(passcode, more) {
    const response = await fetch(new URL('push', this.server), {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ passcode, ...more }), signal: AbortSignal.timeout(10000)
    });
    const answer = await response.json();
    // An older voice server answers something else.
    if (response.status !== 401 && !answer.key) throw new Error(answer.error ?? 'No key');
    return { key: answer.key, wrong: response.status === 401 };
  }

  async #join(passcode) {
    if (!passcode || Notification.permission !== 'granted') return 'Notifications are not allowed here.';
    // It already has this device, so one question is enough.
    const known = this.on && await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription();
    if (known) return this.#tell(passcode, known);
    const { key, wrong } = await this.#ask(passcode);
    if (wrong) return 'That passcode didn’t work.';
    localStorage.setItem(passcodeKey, passcode);
    await navigator.serviceWorker.register('./sw.js');
    const { pushManager } = await navigator.serviceWorker.ready, applicationServerKey = bytes(key);
    let subscription = await pushManager.getSubscription();
    // The server's storage started over, so it signs with another key.
    if (subscription && !alike(subscription.options.applicationServerKey, applicationServerKey)) {
      await subscription.unsubscribe();
      subscription = null;
    }
    subscription ??= await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey });
    await this.#tell(passcode, subscription);
  }

  async #tell(passcode, subscription) {
    const name = this.#name;
    const { wrong } = await this.#ask(passcode, { subscription, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone, kinds: this.kinds, going: this.#going, timer: this.#timer });
    if (wrong) return 'That passcode didn’t work.';
    this.#known = name;
    this.on = true;
  }

  async #leave(passcode) {
    this.on = false;
    const registration = await navigator.serviceWorker.getRegistration(), subscription = await registration?.pushManager.getSubscription();
    if (!subscription) return;
    await subscription.unsubscribe();
    if (passcode) await this.#ask(passcode, { remove: subscription.endpoint });
  }
}
