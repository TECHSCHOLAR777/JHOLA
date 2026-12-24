// The one check that keeps card numbers, codes and passwords out: not stored, logged, sent on or echoed.
export const SECRET_MESSAGE = 'Please do not share card numbers, PINs or codes. I never need them.';

const HINDI_DIGITS = /[०-९]/g;
const plain = (s) => String(s ?? '').replace(HINDI_DIGITS, (d) => d.charCodeAt(0) - 0x966).replace(/\p{Cf}/gu, '').toLowerCase();

function luhn(digits) {
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    const d = Number(digits[digits.length - 1 - i]) * (i % 2 ? 2 : 1);
    sum += d > 9 ? d - 9 : d;
  }
  return sum % 10 === 0;
}

// Written whole or in groups of four or more (the last may be shorter), starting as cards do, with a valid check digit.
// Our own ids and decimals below one hold long digit runs that are never cards.
const NOT_CARDS = /(?<![\da-z])(?:[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}|0\.\d+)(?![\da-z])/g;
function hasCard(raw) {
  const text = raw.replace(NOT_CARDS, 'x');
  for (const [run] of text.matchAll(/(?<![\p{L}\d.])\d+(?:[ .\/-]{1,3}\d+)*/gu)) {
    const groups = run.split(/[ .\/-]+/);
    for (let i = 0; i < groups.length; i++) {
      let digits = '';
      for (let j = i; j < groups.length && digits.length < 19; j++) {
        digits += groups[j];
        if (digits.length >= 13 && digits.length <= 19 && /^(?:[2-6]|8[12])/.test(digits) && (i === j || groups[j].length >= 3) && luhn(digits)) return true;
        if (groups[j].length < 4) break;
      }
    }
  }
  return false;
}

const PATTERNS = [
  // one time codes, before or after the word
  /(?:\bo[ .]?t[ .]?p\b|ओटीपी)\D{0,20}\d{4,8}\b/,
  /\b(?:security|verification|login) code\b\D{0,15}\d{3,8}\b/,
  /(?<!\b(?:pin|post|postal|zip|area|coupon|promo)[ -]?)\bcode\b\D{0,6}\d{6}\b/,
  /\b\d{4,8}\b\D{0,20}(?:\botp\b|ओटीपी)/,
  /\b(?:cvv|cvc)2?\b\D{0,15}\d{3,4}\b|\b\d{3,4}\b\D{0,15}\b(?:cvv|cvc)\b/,
  // a named PIN; a bare "pin 110085" is a postal code, so bare needs exactly four digits or "is"/"my"
  /(?:\b(?:upi|atm|card|debit|credit)[\s-]*pin\b|\bm-?pin\b|पिन नंबर)\D{0,15}\d{4,8}\b/,
  /पिन\s*\d{4}(?!\d)/,
  /\b(?:my|mera|meri) pin\b\D{0,10}\d{4,8}\b/,
  /(?<!\b(?:safety|hair|bobby|rolling|cloth) )\bpin\b(?![\s-]*code)\D{0,6}\b\d{4}\b/,
  // passwords
  /(?:\b(?:password|passwd|passcode)\b|पासवर्ड)\s*(?:is\b|:|=)\s*\S+/,
  /(?:\b(?:password|passwd|passcode)\b|पासवर्ड)\s+(?!(?:kya|kaise|kahan|chahiye|bhool|reset)\b)(?:\S*\d\S*|\S+\s+(?:hai|he|h)\b)/,
  // a card's expiry date
  /\b(?:card|visa|rupay|mastercard|amex)\b.{0,40}?\b(?:exp(?:iry|ires)?|valid(?: (?:till|thru|upto))?)\b\D{0,10}\d{1,2}\s*\/\s*\d{2,4}/,
];

export function hasSecret(value) {
  const text = plain(value);
  return hasCard(text) || PATTERNS.some((p) => p.test(text));
}

// PIN fields are checked against and never stored as typed.
const PIN_FIELDS = new Set(['pin', 'newPin']);

/** Every key and value of a request body. */
export function findSecret(body, depth = 0) {
  if (typeof body === 'string') return hasSecret(body);
  if (typeof body === 'number') return Number.isSafeInteger(body) && hasCard(String(body));
  if (!body || typeof body !== 'object') return false;
  if (depth > 8) return true; // nothing Jhola sends is this deep
  return Object.entries(body).some(([k, v]) => (depth === 0 && PIN_FIELDS.has(k) ? false : hasSecret(k) || findSecret(v, depth + 1)));
}
