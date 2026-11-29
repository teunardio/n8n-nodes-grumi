/*
 * The address syntax check is a vendored, reduced copy of `isEmail` and `isFQDN` from validator.js 13.15.35
 * (https://github.com/validatorjs/validator.js), with the options fixed to the ones Grumi uses:
 * require_tld: true, allow_ip_domain: false, allow_display_name: false, allow_utf8_local_part: true,
 * allow_underscores: false, ignore_max_length: false. The test suite compares it with the original.
 *
 * validator.js is MIT licensed:
 * Copyright (c) 2018 Chris O'Hara <cohara87@gmail.com>
 * The full license text is in the THIRD_PARTY_NOTICES file of this package.
 */

/* eslint-disable no-control-regex */
const QUOTED_USER_UTF8 =
  /^([\s\x01-\x08\x0b\x0c\x0e-\x1f\x7f\x21\x23-\x5b\x5d-\x7e -퟿豈-﷏ﷰ-￯]|(\\[\x01-\x09\x0b\x0c\x0d-\x7f -퟿豈-﷏ﷰ-￯]))*$/i;
const USER_PART_UTF8 = /^[a-z\d!#$%&'*+\-/=?^_`{|}~¡-퟿豈-﷏ﷰ-￯]+$/i;
/* eslint-enable no-control-regex */
const TLD = /^([a-z¡-¨ª-퟿豈-﷏ﷰ-￯]{2,}|xn[a-z0-9-]{2,})$/i;
const LABEL = /^[a-z_¡-￿0-9-]+$/i;

const encoder = new TextEncoder();
const byteLength = (s: string) => encoder.encode(s).length;

function isFqdn(domain: string): boolean {
  const parts = domain.split('.');
  const tld = parts[parts.length - 1]!;
  if (parts.length < 2 || !TLD.test(tld) || /\s/.test(tld)) return false;
  if (/^\d+$/.test(tld)) return false;
  return parts.every(
    (part) => part.length <= 63 && LABEL.test(part) && !/[！-～]/.test(part) && !/^-|-$/.test(part) && !part.includes('_'),
  );
}

function isEmail(str: string): boolean {
  if (str.length > 254) return false;
  const parts = str.split('@');
  const domain = parts.pop()!;
  let user = parts.join('@');
  if (byteLength(user) > 64 || byteLength(domain) > 254) return false;
  if (!isFqdn(domain)) return false;
  if (user[0] === '"' && user[user.length - 1] === '"') {
    user = user.slice(1, user.length - 1);
    return QUOTED_USER_UTF8.test(user);
  }
  return user.split('.').every((p) => USER_PART_UTF8.test(p));
}

/**
 * True when `email` is a syntactically valid address: a local part of at most 64 characters, a domain with a real
 * TLD (no IP literals), at most 254 characters in total. Expects a normalized address (see normalizeEmail).
 */
export function isSyntaxValid(email: string): boolean {
  if (email.length > 254) return false;
  const at = email.lastIndexOf('@');
  if (at < 1 || at > 64) return false;
  return isEmail(email);
}

/** Splits an address at its last `@`. Returns null when either side is empty. No syntax check. */
export function splitAddress(email: string): { local: string; domain: string } | null {
  const at = email.lastIndexOf('@');
  if (at < 1 || at === email.length - 1) return null;
  return { local: email.slice(0, at), domain: email.slice(at + 1) };
}
