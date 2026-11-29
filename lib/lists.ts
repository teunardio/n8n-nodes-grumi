/** Local parts of shared role mailboxes (English and Dutch). */
export const ROLE_LOCALS: ReadonlySet<string> = new Set([
  'info', 'sales', 'support', 'admin', 'administrator', 'contact', 'office', 'hello', 'help', 'marketing',
  'billing', 'accounts', 'finance', 'hr', 'jobs', 'careers', 'noreply', 'no-reply', 'donotreply', 'do-not-reply',
  'postmaster', 'hostmaster', 'webmaster', 'abuse', 'security', 'team', 'service', 'customerservice', 'enquiries',
  'inquiries', 'privacy', 'legal', 'press', 'media', 'orders', 'booking', 'reservations', 'receptie',
  'administratie', 'klantenservice', 'verkoop',
]);

/** Local parts people type when they do not want to give a real address. */
export const PLACEHOLDER_LOCALS: ReadonlySet<string> = new Set([
  'test', 'testing', 'tester', 'noemail', 'no-email', 'no.email', 'nomail', 'none', 'na', 'n.a', 'nvt', 'geen',
  'unknown', 'onbekend', 'asdf', 'qwerty', 'xxx', 'xx', 'x', 'abc', 'fake', 'dummy', 'null', 'nobody', 'example',
  'sample', 'foo', 'bar', 'aaa', '123', '1234', '12345', 'johndoe', 'john.doe', 'janedoe', 'jane.doe',
]);

/** True for a role mailbox local part such as info or sales (case-insensitive). */
export function isRoleLocal(local: string): boolean {
  return ROLE_LOCALS.has(local.toLowerCase());
}

/** True for a placeholder local part such as test or noemail (case-insensitive). */
export function isPlaceholderLocal(local: string): boolean {
  return PLACEHOLDER_LOCALS.has(local.toLowerCase());
}
