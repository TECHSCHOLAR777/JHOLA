// Caretaker PIN: scrypt with a per-install random salt kept in settings.json.
// Old installs hashed sha256("errand:<pin>"); such a hash still verifies once
// and is then replaced by the salted one.
import crypto from 'node:crypto';

const LEGACY_PREFIX = 'errand:';

const scrypt = (pin, salt) => crypto.scryptSync(String(pin), Buffer.from(salt, 'hex'), 32).toString('hex');
const legacy = (pin) => crypto.createHash('sha256').update(`${LEGACY_PREFIX}${pin}`).digest('hex');

const sameHex = (a, b) => {
  const x = Buffer.from(String(a), 'hex');
  const y = Buffer.from(String(b), 'hex');
  return x.length > 0 && x.length === y.length && crypto.timingSafeEqual(x, y);
};

// Returns the settings fields to store for a new PIN.
export function hashPin(pin, salt = crypto.randomBytes(16).toString('hex')) {
  return { pinHash: scrypt(pin, salt), pinSalt: salt };
}

// settings: { pinHash, pinSalt? }. Returns { ok, upgrade? } where upgrade holds
// new fields to save when a legacy hash matched.
export function checkPin(settings, pin) {
  if (!settings?.pinHash) return { ok: true };
  const given = String(pin ?? '');
  if (!given) return { ok: false };
  if (settings.pinSalt) return { ok: sameHex(scrypt(given, settings.pinSalt), settings.pinHash) };
  if (!sameHex(legacy(given), settings.pinHash)) return { ok: false };
  return { ok: true, upgrade: hashPin(given) };
}
