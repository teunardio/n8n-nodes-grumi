const RESERVED_DOMAINS = new Set(['example.com', 'example.net', 'example.org']);
const RESERVED_TLDS = new Set(['test', 'example', 'invalid', 'localhost', 'local']);

function clean(domain: string): string {
  return domain.toLowerCase().replace(/\.$/, '');
}

/** True if `domain` equals an entry of `set` or is a subdomain of one. A bare TLD entry never matches. */
export function matchesDomain(set: ReadonlySet<string>, domain: string): boolean {
  if (set.size === 0) return false;
  const parts = clean(domain).split('.');
  for (let i = 0; i < parts.length - 1; i++) {
    if (set.has(parts.slice(i).join('.'))) return true;
  }
  return false;
}

/** RFC 2606 and RFC 6761 names (example.com, *.test, *.invalid, *.localhost, *.local): never real mail. */
export function isReservedDomain(domain: string): boolean {
  const d = clean(domain);
  const tld = d.slice(d.lastIndexOf('.') + 1);
  return RESERVED_TLDS.has(tld) || matchesDomain(RESERVED_DOMAINS, d);
}

/**
 * Lowercase ASCII (punycode) form of a hostname, or null if it is not a valid hostname. Uses the WHATWG URL parser,
 * so it behaves the same in browsers and Node without a punycode library.
 */
export function toAsciiDomain(domain: string): string | null {
  const d = domain.trim();
  if (!d || /[\s/\\?#@:[\]]/.test(d)) return null;
  try {
    const host = new URL(`http://${d}`).hostname;
    return host ? clean(host) : null;
  } catch {
    return null;
  }
}
