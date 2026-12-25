import * as CID from '../mentria-comms-id.js';
import { askToOpen, hasIdentity, isOpen } from '../comms/identity.js';

const PROOF = 'mentria-play-contact-v1';
const text = (s) => String(s || '').trim();

export const state = () => (!hasIdentity() ? 'none' : isOpen() ? 'open' : 'locked');

export const people = () => {
  const seen = CID.getUnread();
  const at = (c) => Math.max(Number(c.addedAt) || 0, (seen[c.fp] && Number(seen[c.fp].lastTs)) || 0);
  return CID.getContacts().filter((c) => c && c.pub && c.fp).map((c) => ({ fp: c.fp, name: text(c.name) || c.fp, at: at(c) })).sort((a, b) => b.at - a.at);
};

export const contact = (fp) => { const c = CID.getContacts().find((x) => x.fp === fp); return c ? { fp: c.fp, name: text(c.name), pub: c.pub, ring: c.ring } : null; };

export const profileName = () => { try { return text(CID.getProfile().name); } catch (_) { return ''; } };

export const unlock = async () => (hasIdentity() ? askToOpen() : 'elsewhere');

export const bond = (fp) => {
  const c = contact(fp);
  if (!c) return null;
  return { fp, secret: async (keys) => { const { privateKey } = await CID.ensureKeypair(); return CID.pairProof(privateKey, c.pub, [PROOF, keys.invite.topic]); } };
};
