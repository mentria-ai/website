(() => {
  'use strict';
  const TURN = 700;
  const PAUSE = 450;

  class TurnGate {
    constructor(rate = () => 1) {
      this.rate = rate;
      this.shut = false;
      this.at = 0;
      this.last = 0;
    }
    close() {
      this.at = performance.now();
      this.shut = true;
    }
    open() { this.shut = false; }
    get early() {
      const now = performance.now();
      return this.shut && ((now - this.at) * this.rate() < TURN || (now - this.last) * this.rate() < PAUSE);
    }
    press() {
      const soon = this.early;
      this.last = performance.now();
      if (!soon) this.shut = false;
      return soon;
    }
  }

  window.TurnGate = TurnGate;
})();
