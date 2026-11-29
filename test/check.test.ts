import { describe, expect, it, vi } from 'vitest';
import {
	CHUNK_SIZE,
	GrumiApiError,
	checkDomains,
	checkEmails,
	type ApiResponse,
	type DomainRequester,
} from '../lib/check';
import type { DomainResult } from '../lib/types';

const ok = (results: DomainResult[]): ApiResponse => ({
	statusCode: 200,
	body: { results, credits: { charged: results.length, balance: 100 } },
});

/** Mock of the HTTP helper: answers every domain as valid unless overridden. */
function mock(over: Record<string, Partial<DomainResult>> = {}) {
	const calls: string[][] = [];
	const fn: DomainRequester = async (domains) => {
		calls.push(domains);
		return ok(
			domains.map((d) => ({
				domain: d,
				status: 'valid',
				reasons: [],
				providerType: 'other',
				...over[d],
			})),
		);
	};
	return { fn: vi.fn(fn), calls };
}

const opts = { failOnInsufficientCredits: true, sleep: async () => {} };

describe('privacy', () => {
	it('never puts an @ in a request body', async () => {
		const m = mock();
		await checkEmails(['Ann@Gmail.com', 'bob@example.org', 'x@münchen.de', ' <a@b.nl> '], m.fn, opts);
		const sent = m.calls.flat();
		expect(sent.length).toBeGreaterThan(0);
		for (const d of sent) expect(d).not.toContain('@');
		expect(JSON.stringify(m.calls)).not.toContain('@');
	});

	it('does not send the address in the output domain either', async () => {
		const m = mock();
		const [out] = await checkEmails(['ann@gmail.com'], m.fn, opts);
		expect(out?.domain).toBe('gmail.com');
		expect(out?.email).toBe('ann@gmail.com');
	});
});

describe('checkEmails', () => {
	it('decides syntax and reserved domains locally without a request', async () => {
		const m = mock();
		const out = await checkEmails(['', 'not-an-email', 'a@example.com'], m.fn, opts);
		expect(m.fn).not.toHaveBeenCalled();
		expect(out.map((o) => o.reasons)).toEqual([['EMPTY_VALUE'], ['SYNTAX_INVALID'], ['RESERVED_DOMAIN']]);
		expect(out.every((o) => o.status === 'invalid')).toBe(true);
	});

	it('adds role and placeholder reasons to the domain result', async () => {
		const m = mock();
		const out = await checkEmails(['info@acme.nl', 'test@acme.nl', 'ann@acme.nl'], m.fn, opts);
		expect(out[0]).toMatchObject({ status: 'valid', reasons: ['ROLE_ACCOUNT'] });
		expect(out[1]).toMatchObject({ status: 'suspicious', reasons: ['PLACEHOLDER_ADDRESS'] });
		expect(out[2]).toMatchObject({ status: 'valid', reasons: [] });
	});

	it('merges domain results, suggestion and provider type', async () => {
		const m = mock({
			'gmial.com': { status: 'suspicious', reasons: ['POSSIBLE_TYPO'], suggestion: 'gmail.com' },
		});
		const [out] = await checkEmails(['ann@gmial.com'], m.fn, opts);
		expect(out).toEqual({
			email: 'ann@gmial.com',
			domain: 'gmial.com',
			status: 'suspicious',
			reasons: ['POSSIBLE_TYPO'],
			suggestion: 'gmail.com',
			providerType: 'other',
		});
	});

	it('deduplicates domains across items (case-insensitive) into one call', async () => {
		const m = mock();
		const out = await checkEmails(['a@Acme.nl', 'b@acme.nl', 'c@other.nl'], m.fn, opts);
		expect(m.calls).toEqual([['acme.nl', 'other.nl']]);
		expect(out).toHaveLength(3);
	});

	it('chunks at 1000 unique domains', async () => {
		const m = mock();
		const emails = Array.from({ length: CHUNK_SIZE + 5 }, (_, i) => `u@d${i}.nl`);
		const out = await checkEmails(emails, m.fn, opts);
		expect(m.calls.map((c) => c.length)).toEqual([CHUNK_SIZE, 5]);
		expect(out.every((o) => o.status === 'valid')).toBe(true);
	});
});

describe('errors', () => {
	const fail = (statusCode: number, body: unknown, headers?: ApiResponse['headers']): DomainRequester =>
		async () => ({ statusCode, body, ...(headers ? { headers } : {}) });

	it('maps invalid_key', async () => {
		const err = await checkEmails(['a@acme.nl'], fail(401, { error: 'invalid_key' }), opts).catch((e) => e);
		expect(err).toBeInstanceOf(GrumiApiError);
		expect(err).toMatchObject({ code: 'invalid_key', statusCode: 401 });
		expect(err.message).toMatch(/API key/);
	});

	it('throws on insufficient credits by default', async () => {
		const err = await checkEmails(['a@acme.nl'], fail(402, { error: 'insufficient_credits' }), opts).catch((e) => e);
		expect(err).toMatchObject({ code: 'insufficient_credits' });
	});

	it('marks items unknown when told not to fail, keeping local results', async () => {
		const out = await checkEmails(
			['a@acme.nl', 'bad', 'info@acme.nl'],
			fail(402, { error: 'insufficient_credits' }),
			{ ...opts, failOnInsufficientCredits: false },
		);
		expect(out[0]).toMatchObject({ status: 'unknown', reasons: ['NOT_VALIDATED'] });
		expect(out[1]).toMatchObject({ status: 'invalid', reasons: ['SYNTAX_INVALID'] });
		expect(out[2]).toMatchObject({ status: 'unknown', reasons: ['ROLE_ACCOUNT', 'NOT_VALIDATED'] });
	});

	it('stops after the first insufficient chunk', async () => {
		const fn = vi.fn(fail(402, { error: 'insufficient_credits' }));
		const emails = Array.from({ length: CHUNK_SIZE * 2 }, (_, i) => `u@d${i}.nl`);
		await checkEmails(emails, fn, { ...opts, failOnInsufficientCredits: false });
		expect(fn).toHaveBeenCalledTimes(1);
	});

	it('retries 429 using Retry-After, then succeeds', async () => {
		const sleep = vi.fn(async () => {});
		let n = 0;
		const fn: DomainRequester = async (domains) =>
			n++ === 0
				? { statusCode: 429, body: { error: 'rate_limited' }, headers: { 'retry-after': '7' } }
				: ok(domains.map((d) => ({ domain: d, status: 'valid', reasons: [], providerType: 'other' })));
		const [out] = await checkEmails(['a@acme.nl'], fn, { ...opts, sleep });
		expect(sleep).toHaveBeenCalledWith(7000);
		expect(out?.status).toBe('valid');
	});

	it('gives up after repeated 429', async () => {
		const err = await checkEmails(['a@acme.nl'], fail(429, { error: 'rate_limited' }), opts).catch((e) => e);
		expect(err).toMatchObject({ code: 'rate_limited' });
	});

	it('maps unknown failures to an http code', async () => {
		const err = await checkEmails(['a@acme.nl'], fail(500, 'boom'), opts).catch((e) => e);
		expect(err).toMatchObject({ code: 'http_500' });
	});
});

describe('checkDomains', () => {
	it('checks domains and has no email field', async () => {
		const m = mock({ 'acme.nl': { providerType: 'google_workspace' } });
		const out = await checkDomains([' ACME.nl ', 'acme.nl', '', 'localhost', 'x.test'], m.fn, opts);
		expect(m.calls).toEqual([['acme.nl']]);
		expect(out[0]).toEqual({ domain: 'acme.nl', status: 'valid', reasons: [], providerType: 'google_workspace' });
		expect(out[1]?.domain).toBe('acme.nl');
		expect(out[2]).toMatchObject({ status: 'invalid', reasons: ['EMPTY_VALUE'] });
		expect(out[3]).toMatchObject({ status: 'invalid', reasons: ['SYNTAX_INVALID'] });
		expect(out[4]).toMatchObject({ status: 'invalid', reasons: ['RESERVED_DOMAIN'] });
	});

	it('refuses to send a value with an @', async () => {
		const m = mock();
		const [out] = await checkDomains(['ann@acme.nl'], m.fn, opts);
		expect(m.fn).not.toHaveBeenCalled();
		expect(out).toMatchObject({ status: 'invalid', reasons: ['SYNTAX_INVALID'] });
	});
});
