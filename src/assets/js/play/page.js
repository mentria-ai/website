import { Hub, NS } from './hub.js';
import { Channel, pageEnv } from './channel.js';
import { Alerts, ALERTS_ON, pushCalls } from './alerts.js';
import { newId } from './hash.js';
export { takeOver, handOver } from './move.js';
export { readCode, tokenIn, inviteLink, cleanCode } from './invite.js';
export { ALERTS_ON };

const DEVICE = 'mentria.play.dev';
const deviceId = () => {
  try {
    const old = localStorage.getItem(DEVICE);
    if (old && /^[A-Za-z0-9_-]{22}$/.test(old)) return old;
    const id = newId();
    localStorage.setItem(DEVICE, id);
    return id;
  } catch (_) { return newId(); }
};

const pageLocks = () => {
  const held = new Map();
  return {
    hold: (id, steal, onStolen) => {
      if (!navigator.locks) return Promise.resolve(true);
      return new Promise((resolve) => {
        const opts = steal ? { steal: true } : { ifAvailable: true };
        let mine = false;
        navigator.locks.request(`mentria-play-${id}`, opts, (lock) => {
          if (!lock) { resolve(false); return null; }
          mine = true;
          return new Promise((release) => { held.set(id, release); resolve(true); });
        }).catch(() => { if (mine) { held.delete(id); onStolen(); } else resolve(true); });
      });
    },
    free: (id) => { const release = held.get(id); held.delete(id); if (release) release(); }
  };
};

export const swKnowsPlay = async () => {
  const sw = navigator.serviceWorker && navigator.serviceWorker.controller;
  if (!sw) return false;
  return new Promise((resolve) => {
    const ch = new MessageChannel();
    const timer = setTimeout(() => resolve(false), 1000);
    ch.port1.onmessage = (e) => { clearTimeout(timer); resolve(!!(e.data && e.data.play)); };
    try { sw.postMessage({ type: 'knows-play' }, [ch.port2]); } catch (_) { clearTimeout(timer); resolve(false); }
  });
};

const IOS = () => /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

const pageAlerts = (env) => new Alerts({
  env,
  calls: pushCalls(),
  permission: async () => {
    const P = window.MentriaPush;
    if (!P || !P.isSupported()) return 'unsupported';
    if (P.permission() !== 'granted') await P.requestPermission();
    return P.permission();
  },
  subscription: async () => { const j = (await (await navigator.serviceWorker.ready).pushManager.getSubscription()).toJSON(); return { endpoint: j.endpoint, keys: { p256dh: j.keys.p256dh, auth: j.keys.auth } }; },
  knows: swKnowsPlay,
  homeScreen: () => IOS() && !navigator.standalone && !(window.MentriaPush && window.MentriaPush.isSupported()),
  words: (table) => window.MentriaPlay.words(table),
  store: { put: (tag, value) => window.MentriaPushDB.kvSet(`play-${tag}`, value), tags: () => window.MentriaStore.get(NS, 'l_tags'), keepTags: (list) => window.MentriaStore.set(NS, 'l_tags', list) }
});

let one = null;
let wired = false;
const wire = () => {
  if (wired) return;
  wired = true;
  const seen = () => document.visibilityState === 'visible';
  document.addEventListener('visibilitychange', () => one.show(seen()));
  window.addEventListener('pageshow', (e) => { one.show(seen()); if (e.persisted) one.regain(); });
  window.addEventListener('pagehide', () => { one.show(false); });
  window.addEventListener('online', () => one.channel.back());
  window.addEventListener('offline', () => one.channel.sleep());
  window.addEventListener('storage', (e) => { const m = /^mentria\.store\.play\.k_([A-Za-z0-9_-]{22})$/.exec(e.key || ''); if (m && e.newValue === null) one.vanished(m[1]); });
  if (navigator.serviceWorker) {
    navigator.serviceWorker.addEventListener('message', (e) => {
      const d = e.data || {};
      if (d.type === 'push-resubscribed' && one.alerts) one.alerts.move(one);
    });
  }
};

export const hub = () => {
  if (one && !one.closed) return one;
  const env = pageEnv();
  const { MentriaStore: store, MentriaPlay: play } = window;
  const calls = pushCalls();
  const channel = new Channel({ env, time: ALERTS_ON ? calls.time : null, ...(play.socket ? { connect: play.socket } : {}) });
  const name = () => {
    const mine = store.get(NS, 'me');
    if (typeof mine === 'string' && mine) return mine;
    const p = store.get('comms', 'profile');
    return p && typeof p.name === 'string' ? p.name : '';
  };
  one = new Hub({ store, channel, env, device: deviceId(), locks: pageLocks(), origin: location.origin, name, contact: play.contactOf, alerts: ALERTS_ON ? pageAlerts(env) : null });
  one.visible = document.visibilityState === 'visible';
  if (navigator.onLine === false) channel.sleep();
  wire();
  if (one.alerts) one.alerts.sweep();
  return one;
};
