(function (global) {
  'use strict';
  var BASE = 'https://relay.mentria.ai/push';
  var vapidKey = null;
  var armed = new Map();

  function supported() {
    return 'serviceWorker' in navigator && 'PushManager' in global && 'Notification' in global;
  }
  function permission() { return supported() ? Notification.permission : 'denied'; }

  function newId() {
    var b = crypto.getRandomValues(new Uint8Array(16)), s = '';
    for (var i = 0; i < b.length; i++) s += b[i].toString(16).padStart(2, '0');
    return s;
  }
  function urlB64ToU8(base64) {
    var pad = '='.repeat((4 - base64.length % 4) % 4);
    var b64 = (base64 + pad).replace(/-/g, '+').replace(/_/g, '/');
    var raw = atob(b64), out = new Uint8Array(raw.length);
    for (var i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
    return out;
  }
  async function getVapid() {
    if (vapidKey) return vapidKey;
    var r = await fetch(BASE + '/vapid-public', { cache: 'no-store' });
    vapidKey = (await r.json()).publicKey;
    return vapidKey;
  }
  async function getSubscription() {
    var reg = await navigator.serviceWorker.ready;
    var sub = await reg.pushManager.getSubscription();
    if (sub) return sub;
    var key = await getVapid();
    return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlB64ToU8(key) });
  }
  function subJson(sub) {
    var j = sub.toJSON();
    return { endpoint: j.endpoint, keys: { p256dh: j.keys.p256dh, auth: j.keys.auth } };
  }

  async function requestPermission() {
    if (!supported()) return false;
    var perm = Notification.permission;
    if (perm === 'default') perm = await Notification.requestPermission();
    if (perm !== 'granted') return false;
    try { await getSubscription(); return true; } catch (_) { return false; }
  }

  async function postSchedule(entry) {
    var sub = await getSubscription();
    var body = {
      subscription: subJson(sub),
      fireAt: entry.spec.fireAt,
      scheduleId: entry.scheduleId,
      fallbackTitle: 'Mentria'
    };
    var r = await fetch(BASE + '/schedule', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), keepalive: true
    });
    if (r.ok) entry.posted = true;
  }
  async function deleteSchedule(scheduleId) {
    try { await fetch(BASE + '/schedule/' + scheduleId, { method: 'DELETE' }); } catch (_) {}
  }

  async function schedule(spec) {
    if (!supported() || Notification.permission !== 'granted') return false;
    if (typeof spec.fireAt !== 'number' || spec.fireAt <= Date.now() + 1000) return false;
    var entry = armed.get(spec.id);
    var scheduleId = entry ? entry.scheduleId : newId();
    entry = { spec: spec, scheduleId: scheduleId, posted: entry ? entry.posted : false };
    armed.set(spec.id, entry);
    try {
      await global.MentriaPushDB.putPending({
        scheduleId: scheduleId, callerId: spec.id, title: spec.title, body: spec.body || '',
        url: spec.url || '/', tag: spec.tag || scheduleId, icon: spec.icon || null, actions: spec.actions || null
      });
      if (document.hidden && spec.fireAt > Date.now() + 10000) await postSchedule(entry);
    } catch (_) {}
    return true;
  }

  async function cancel(callerId) {
    var entry = armed.get(callerId);
    if (entry) {
      armed.delete(callerId);
      try {
        await global.MentriaPushDB.deletePending(entry.scheduleId);
        if (entry.posted) await deleteSchedule(entry.scheduleId);
      } catch (_) {}
      return;
    }
    try {
      var all = await global.MentriaPushDB.allPending();
      for (var i = 0; i < all.length; i++) {
        if (all[i].callerId === callerId) {
          await global.MentriaPushDB.deletePending(all[i].scheduleId);
          await deleteSchedule(all[i].scheduleId);
        }
      }
    } catch (_) {}
  }

  function onHidden() {
    armed.forEach(function (entry) {
      if (!entry.posted && entry.spec.fireAt > Date.now() + 10000) postSchedule(entry).catch(function () {});
    });
  }
  function onVisible() {
    armed.forEach(function (entry) {
      if (entry.posted) { deleteSchedule(entry.scheduleId).then(function () { entry.posted = false; }); }
    });
  }
  if (supported()) {
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) onHidden(); else onVisible();
    });
    global.addEventListener('pagehide', onHidden);
  }

  async function ringRegister(token) {
    if (!supported() || Notification.permission !== 'granted') return null;
    try {
      var sub = await getSubscription();
      var r = await fetch(BASE + '/ring-register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ subscription: subJson(sub), token: token })
      });
      return r.ok ? token : null;
    } catch (_) { return null; }
  }

  async function ring(token, kind) {
    if (!token) return { ok: false, reason: 'no-token' };
    try {
      var r = await fetch(BASE + '/ring', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(kind ? { token: token, kind: kind } : { token: token })
      });
      if (!r.ok) return { ok: false, reason: 'http-' + r.status };
      var body = await r.json().catch(function () { return null; });
      if (!body || typeof body.ok !== 'boolean') return { ok: false, reason: 'bad-response' };
      return body;
    } catch (_) { return { ok: false, reason: 'network' }; }
  }

  function newsKept() {
    var v = global.MentriaStore ? global.MentriaStore.get('ui', 'news') : null;
    return v && typeof v === 'object' ? v : {};
  }
  function newsKeep(v) {
    if (!global.MentriaStore) return;
    if (v) global.MentriaStore.set('ui', 'news', v);
    else global.MentriaStore.remove('ui', 'news');
  }
  function newsState() {
    if (!supported()) {
      var ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
      return ios && !navigator.standalone && !global.matchMedia('(display-mode: standalone)').matches ? 'install' : 'none';
    }
    if (Notification.permission === 'denied') return 'blocked';
    return Notification.permission === 'granted' && newsKept().on ? 'on' : 'off';
  }
  function soon(promise, ms) {
    return new Promise(function (resolve, reject) {
      var timer = setTimeout(function () { reject(new Error('timeout')); }, ms);
      promise.then(resolve, reject).then(function () { clearTimeout(timer); });
    });
  }
  async function newsPost(sub) {
    var r = await soon(fetch(BASE + '/news', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ subscription: subJson(sub) }) }), 10000);
    if (!r.ok) throw new Error('http-' + r.status);
    newsKeep({ on: sub.endpoint });
  }
  async function newsDrop(endpoint) {
    try {
      var r = await soon(fetch(BASE + '/news', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ endpoint: endpoint }) }), 10000);
      return r.ok || r.status === 404;
    } catch (_) { return false; }
  }
  async function newsOn() {
    if (!supported()) return 'failed';
    try {
      var perm = Notification.permission;
      if (perm === 'default') perm = await Notification.requestPermission();
      if (perm !== 'granted') return perm === 'denied' ? 'denied' : 'dismissed';
      await newsPost(await soon(getSubscription(), 15000));
      return 'on';
    } catch (_) { return 'failed'; }
  }
  async function newsOff() {
    var endpoint = newsKept().on || newsKept().off;
    if (!endpoint) return;
    newsKeep({ off: endpoint });
    if (await newsDrop(endpoint) && newsKept().off === endpoint) newsKeep(null);
  }
  async function newsRefresh() {
    var kept = newsKept();
    if (navigator.onLine === false) return false;
    if (kept.off) { await newsOff(); return false; }
    if (!kept.on || !supported()) return false;
    if (Notification.permission !== 'granted') {
      newsKeep({ off: kept.on });
      await newsOff();
      return true;
    }
    try {
      var sub = await soon(getSubscription(), 15000);
      if (sub.endpoint === kept.on) return false;
      await newsPost(sub);
      await newsDrop(kept.on);
    } catch (_) {}
    return false;
  }

  global.MentriaPush = {
    isSupported: supported, permission: permission, requestPermission: requestPermission,
    schedule: schedule, cancel: cancel, ringRegister: ringRegister, ring: ring,
    news: { state: newsState, on: newsOn, off: newsOff, refresh: newsRefresh }
  };
})(typeof window !== 'undefined' ? window : self);
