import * as CID from '../mentria-comms-id.js';
import { chatTopicFor, roomKeys, encryptText, packChatBody, HISTORY_LOOKBACK_SEC, CHAT_KIND } from './wire.js';
import { signRoomBody } from './sign.js';
import { openStore } from './store.js';
import { secretCopy } from './identity.js';
import { makeEvent, seatKeys } from '../play/seal.js';
import { random, b64u } from '../play/hash.js';

const note = (fp, cmid) => {
  const store = window.MentriaStore;
  const log = store.get('comms', 'sentlog') || {};
  log[fp] = (Array.isArray(log[fp]) ? log[fp] : []).concat(cmid).slice(-300);
  store.set('comms', 'sentlog', log);
};

const keep = async (contact, room, cmid, ts, text, parts) => {
  const secret = secretCopy();
  let st = null;
  try {
    st = await openStore(secret);
    if (st.status !== 'open') return;
    if (!(await st.getThread(room))) await st.putThread({ id: room, kind: 'dm', title: contact.name || contact.fp, participants: [], meta: { fp: contact.fp }, updatedAt: ts, lastReadTs: ts, pinned: false });
    await st.putMessage({ id: cmid, threadId: room, from: 'self', ts, t: text, parts, v: 2 });
  } finally {
    secret.fill(0);
    if (st) st.close();
  }
};

const device = async () => {
  if (!window.MentriaStore.get('comms', 'devkey')) return null;
  try { return (await (await import('./devkey.js')).ensureDeviceKeys()).sign; } catch (_) { return null; }
};

export const sendCard = async ({ channel, contact, text, part }) => {
  const me = await CID.ensureKeypair();
  const { roomName, b64Key } = await CID.deriveDm(me.privateKey, contact.pub);
  const [keys, topic, fp, legacyFp] = await Promise.all([roomKeys(b64Key, 1), chatTopicFor(roomName, b64Key), CID.fingerprint(me.publicJwk), CID.legacyFingerprint(me.publicJwk)]);
  if (!keys || !topic) return { sent: false, alert: false, reason: 'key' };
  const cmid = `${b64u(random(12))}:${b64u(random(8))}`;
  let body = packChatBody(text, { fp, legacyFp }, { p: [part] });
  try { const ident = await CID.ensureSigningKey(); body = await signRoomBody(body, roomName, cmid, ident, await device()); } catch (_) { body = packChatBody(text, { fp, legacyFp }, { p: [part] }); }
  const ts = Date.now();
  const enc = await encryptText(keys.chatKey, JSON.stringify(body));
  const once = seatKeys(random(32));
  const at = channel.secs();
  const ev = makeEvent(once.sk, once.s, { kind: CHAT_KIND, at, tags: [['x', topic], ['expiration', String(at + HISTORY_LOOKBACK_SEC)]], content: JSON.stringify({ cmid, ts, enc }) });
  note(contact.fp, cmid);
  const r = await channel.deliver(ev);
  if (!r.ok) return { sent: false, alert: false, reason: r.reason };
  try { await keep(contact, roomName, cmid, ts, text, [part]); } catch (_) { return { sent: true, alert: false, reason: 'history' }; }
  let alert = false;
  if (contact.ring && window.MentriaPush) { const res = await window.MentriaPush.ring(contact.ring, 'comms-msg'); alert = !!(res && res.ok); }
  return { sent: true, alert };
};
