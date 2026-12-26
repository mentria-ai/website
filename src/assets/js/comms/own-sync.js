const WAIT_MS = 400;

export class OwnSync {
  constructor({ read, take } = {}) {
    this._read = read;
    this._take = take;
    this._act = null;
    this._timer = 0;
  }

  bind(room) {
    const act = room.makeAction('fcs');
    act.onMessage = (d) => { Promise.resolve(this._take(d)).catch(() => {}); };
    this._act = act;
  }

  hello(peerId) {
    return this._send(peerId);
  }

  push() {
    clearTimeout(this._timer);
    this._timer = setTimeout(() => { this._send().catch(() => {}); }, WAIT_MS);
  }

  async _send(peerId) {
    if (!this._act) return;
    const data = this._read();
    if (!data) return;
    if (peerId) await this._act.send(data, { target: peerId });
    else await this._act.send(data);
  }
}
