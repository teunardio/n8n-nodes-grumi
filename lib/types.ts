export type ValidationStatus = 'valid' | 'invalid' | 'suspicious' | 'unknown';

export type ReasonCode =
  | 'SYNTAX_INVALID'
  | 'RESERVED_DOMAIN'
  | 'BLOCKLISTED_DOMAIN'
  | 'TEST_DOMAIN'
  | 'PLACEHOLDER_ADDRESS'
  | 'DISPOSABLE_DOMAIN'
  | 'DISPOSABLE_MAIL_SERVER'
  | 'PARKED_DOMAIN'
  | 'POSSIBLE_TYPO'
  | 'ROLE_ACCOUNT'
  | 'DOMAIN_REJECTS_MAIL'
  | 'NO_MX_RECORD'
  | 'DOMAIN_NOT_FOUND'
  | 'DNS_TEMPORARY_FAILURE'
  | 'SERVICE_ERROR'
  | 'NOT_VALIDATED'
  | 'EMPTY_VALUE'
  | 'DUPLICATE';

/** One domain as the Grumi API returns it. */
export interface DomainResult {
  domain: string;
  status: ValidationStatus;
  reasons: ReasonCode[];
  suggestion?: string;
  providerType: string;
}

export interface GrumiOutput {
  email?: string;
  domain: string;
  status: ValidationStatus;
  reasons: ReasonCode[];
  suggestion?: string;
  providerType: string;
}
