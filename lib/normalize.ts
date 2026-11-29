const ZERO_WIDTH = /[​-‍⁠﻿]/g;

/**
 * Cleans up a pasted address: trims whitespace, NBSP and zero-width characters, strips `mailto:`, angle brackets and
 * quotes around the whole value, and lowercases the domain. The local part keeps its case. Other mistakes are not fixed.
 */
export function normalizeEmail(raw: string): string {
  let s = raw.replace(ZERO_WIDTH, '').replace(/ /g, ' ').trim();
  s = s.replace(/^mailto:/i, '').trim();
  if (/^<[^<>]*>$/.test(s)) s = s.slice(1, -1).trim();
  if (/^"[^"]*"$/.test(s)) s = s.slice(1, -1).trim();
  const at = s.lastIndexOf('@');
  if (at > 0) s = s.slice(0, at) + '@' + s.slice(at + 1).toLowerCase();
  return s;
}

/** Key for finding duplicates: the whole normalized address in lowercase. */
export function dedupeKey(normalized: string): string {
  return normalized.toLowerCase();
}
