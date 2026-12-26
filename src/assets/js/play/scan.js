const GAP = 200;
const WIDE = 800;
const CROP = 0.6;
const fault = (code) => Object.assign(new Error(code), { code });
const CODES = { NotAllowedError: 'denied', SecurityError: 'denied', NotFoundError: 'none', OverconstrainedError: 'none' };

const native = async () => {
  if (!('BarcodeDetector' in window)) return null;
  try {
    if (!(await window.BarcodeDetector.getSupportedFormats()).includes('qr_code')) return null;
    const detector = new window.BarcodeDetector({ formats: ['qr_code'] });
    return async (video) => (await detector.detect(video)).map((x) => x.rawValue);
  } catch (_) { return null; }
};

const drawn = async (loadScript) => {
  if (!window.jsQR) await loadScript('/assets/js/jsqr.js');
  const canvas = document.createElement('canvas');
  const g = canvas.getContext('2d', { willReadFrequently: true });
  return (video, n) => {
    const { videoWidth: w, videoHeight: h } = video;
    const side = n % 2 ? Math.round(Math.min(w, h) * CROP) : 0;
    const [sw, sh] = side ? [side, side] : [w, h];
    const k = Math.min(1, WIDE / Math.max(sw, sh));
    canvas.width = Math.round(sw * k);
    canvas.height = Math.round(sh * k);
    g.drawImage(video, (w - sw) / 2, (h - sh) / 2, sw, sh, 0, 0, canvas.width, canvas.height);
    const img = g.getImageData(0, 0, canvas.width, canvas.height);
    const found = window.jsQR(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' });
    return found && found.data ? [found.data] : [];
  };
};

export class Scanner {
  constructor(video, { loadScript, onText, onEnd }) {
    Object.assign(this, { video, loadScript, onText, onEnd });
    this.turn = 0;
    this.stream = null;
    this.on = false;
    this.away = () => { if (document.visibilityState === 'hidden') this.end(); };
    this.leave = () => this.end();
  }

  async start() {
    const turn = ++this.turn;
    this.on = true;
    document.addEventListener('visibilitychange', this.away);
    window.addEventListener('pagehide', this.leave);
    try {
      const media = navigator.mediaDevices;
      if (!media || !media.getUserMedia) throw fault('none');
      const stream = await media.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } } });
      if (turn !== this.turn) { for (const t of stream.getTracks()) t.stop(); return false; }
      this.stream = stream;
      const [track] = stream.getVideoTracks();
      track.addEventListener('ended', () => { if (this.stream === stream) this.end('broken'); });
      this.focus(track);
      this.video.classList.toggle('is-mirror', track.getSettings().facingMode !== 'environment');
      this.video.srcObject = stream;
      this.video.play().catch(() => {});
      this.read = (await native()) || (await drawn(this.loadScript));
    } catch (e) {
      if (turn !== this.turn) return false;
      this.stop();
      throw typeof e.code === 'string' ? e : fault(CODES[e.name] || 'broken');
    }
    if (turn !== this.turn) return false;
    this.look(turn, 0);
    return true;
  }

  focus(track) {
    const can = track.getCapabilities ? track.getCapabilities() : {};
    if (can.focusMode && can.focusMode.includes('continuous')) track.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => {});
  }

  async look(turn, n) {
    if (turn !== this.turn) return;
    const { video } = this;
    if (video.paused) video.play().catch(() => {});
    if (video.readyState >= 2 && video.videoWidth) {
      let texts = [];
      try { texts = await this.read(video, n); } catch (_) {
        try { this.read = await drawn(this.loadScript); } catch (e) { if (turn === this.turn) this.end('broken'); return; }
      }
      for (const text of texts) { if (turn !== this.turn) return; if (text) this.onText(text); }
    }
    if (turn === this.turn) this.timer = setTimeout(() => this.look(turn, n + 1), GAP);
  }

  end(code) { if (this.on) { this.stop(); this.onEnd(code || ''); } }

  stop() {
    this.turn++;
    this.on = false;
    clearTimeout(this.timer);
    document.removeEventListener('visibilitychange', this.away);
    window.removeEventListener('pagehide', this.leave);
    if (this.stream) for (const t of this.stream.getTracks()) t.stop();
    this.stream = null;
    this.video.srcObject = null;
  }
}
