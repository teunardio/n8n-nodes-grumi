import type { ReasonCode, ValidationStatus } from './types';

export type ReasonEffect = 'invalid' | 'suspicious' | 'unknown' | 'info' | 'row';

/** How each reason code affects the status of an address. */
export const REASON_EFFECTS: Readonly<Record<ReasonCode, ReasonEffect>> = {
  SYNTAX_INVALID: 'invalid',
  RESERVED_DOMAIN: 'invalid',
  BLOCKLISTED_DOMAIN: 'invalid',
  TEST_DOMAIN: 'suspicious',
  PLACEHOLDER_ADDRESS: 'suspicious',
  DISPOSABLE_DOMAIN: 'suspicious',
  DISPOSABLE_MAIL_SERVER: 'suspicious',
  PARKED_DOMAIN: 'suspicious',
  POSSIBLE_TYPO: 'suspicious',
  ROLE_ACCOUNT: 'info',
  DOMAIN_REJECTS_MAIL: 'invalid',
  NO_MX_RECORD: 'suspicious',
  DOMAIN_NOT_FOUND: 'invalid',
  DNS_TEMPORARY_FAILURE: 'unknown',
  SERVICE_ERROR: 'unknown',
  NOT_VALIDATED: 'unknown',
  EMPTY_VALUE: 'row',
  DUPLICATE: 'row',
};

/** Invalid beats suspicious, suspicious beats unknown; info and row codes leave an address valid. */
export function statusFromReasons(reasons: readonly ReasonCode[]): ValidationStatus {
  const effects = new Set(reasons.map((r) => REASON_EFFECTS[r]));
  if (effects.has('invalid')) return 'invalid';
  if (effects.has('suspicious')) return 'suspicious';
  if (effects.has('unknown')) return 'unknown';
  return 'valid';
}
