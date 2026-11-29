import { isReservedDomain, toAsciiDomain } from './domain';
import { isPlaceholderLocal, isRoleLocal } from './lists';
import { normalizeEmail } from './normalize';
import { statusFromReasons } from './reasons';
import { isSyntaxValid } from './syntax';
import type { DomainResult, GrumiOutput, ReasonCode, ValidationStatus } from './types';

export const CHUNK_SIZE = 1000;

export interface ApiResponse {
	statusCode: number;
	body: unknown;
	headers?: Record<string, string | string[] | undefined>;
}

/** Sends a list of domains (never addresses) to POST /api/v1/domains. Supplied by the node, mocked in tests. */
export type DomainRequester = (domains: string[]) => Promise<ApiResponse>;

export class GrumiApiError extends Error {
	constructor(
		public readonly code: string,
		public readonly statusCode: number,
		message: string,
	) {
		super(message);
		this.name = 'GrumiApiError';
	}
}

export interface RunOptions {
	failOnInsufficientCredits: boolean;
	sleep?: (ms: number) => Promise<void>;
}

const RANK: Record<ValidationStatus, number> = { valid: 0, unknown: 1, suspicious: 2, invalid: 3 };
const worst = (a: ValidationStatus, b: ValidationStatus) => (RANK[a] >= RANK[b] ? a : b);

const defaultSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

const MESSAGES: Record<string, string> = {
	invalid_key: 'Grumi rejected the API key. Check the credential.',
	insufficient_credits: 'Not enough Grumi credits for this run. Nothing was checked or charged.',
	rate_limited: 'Grumi rate limit reached (60 requests a minute per key).',
	invalid_request: 'Grumi rejected the request as invalid.',
	address_not_allowed: 'A value with an @ reached the API. This is a bug in the node.',
};

function errorFrom(res: ApiResponse): GrumiApiError {
	const body = (res.body ?? {}) as { error?: unknown; message?: unknown };
	const code = typeof body.error === 'string' ? body.error : `http_${res.statusCode}`;
	const detail = typeof body.message === 'string' ? ` ${body.message}` : '';
	return new GrumiApiError(
		code,
		res.statusCode,
		(MESSAGES[code] ?? `Grumi API error (HTTP ${res.statusCode}).`) + detail,
	);
}

async function callWithRetry(
	request: DomainRequester,
	domains: string[],
	sleep: (ms: number) => Promise<void>,
) {
	for (let attempt = 0; ; attempt++) {
		const res = await request(domains);
		if (res.statusCode === 429 && attempt < 3) {
			const header = res.headers?.['retry-after'];
			const secs = Number(Array.isArray(header) ? header[0] : header);
			await sleep(Math.min(Number.isFinite(secs) && secs > 0 ? secs : 5, 30) * 1000);
			continue;
		}
		if (res.statusCode < 200 || res.statusCode >= 300) throw errorFrom(res);
		return res.body as { results: DomainResult[]; credits?: { charged: number; balance: number } };
	}
}

export interface DomainLookup {
	results: Map<string, DomainResult>;
	/** Set when credits ran out and the run was told not to fail. */
	insufficientCredits: boolean;
	charged: number;
}

/** Looks up unique domains, one request per chunk of 1000. */
export async function lookupDomains(
	domains: string[],
	request: DomainRequester,
	opts: RunOptions,
): Promise<DomainLookup> {
	const sleep = opts.sleep ?? defaultSleep;
	const unique = [...new Set(domains)];
	const out: DomainLookup = { results: new Map(), insufficientCredits: false, charged: 0 };
	for (let i = 0; i < unique.length; i += CHUNK_SIZE) {
		const chunk = unique.slice(i, i + CHUNK_SIZE);
		try {
			const body = await callWithRetry(request, chunk, sleep);
			for (const r of body.results) out.results.set(r.domain.toLowerCase(), r);
			out.charged += body.credits?.charged ?? 0;
		} catch (e) {
			if (
				e instanceof GrumiApiError &&
				e.code === 'insufficient_credits' &&
				!opts.failOnInsufficientCredits
			) {
				out.insufficientCredits = true;
				break; // later chunks would fail the same way
			}
			throw e;
		}
	}
	return out;
}

const unchecked = (domain: string): DomainResult => ({
	domain,
	status: 'unknown',
	reasons: ['NOT_VALIDATED'],
	providerType: 'unknown',
});

interface Prepared {
	email?: string;
	domain: string;
	/** Decided locally, no lookup needed. */
	local?: GrumiOutput;
	localReasons: ReasonCode[];
}

const invalidLocal = (email: string | undefined, domain: string, reason: ReasonCode): Prepared => ({
	...(email !== undefined ? { email } : {}),
	domain,
	localReasons: [],
	local: {
		...(email !== undefined ? { email } : {}),
		domain,
		status: 'invalid',
		reasons: [reason],
		providerType: 'unknown',
	},
});

const asString = (raw: unknown) => (typeof raw === 'string' ? raw : raw == null ? '' : String(raw));

function prepareEmail(raw: unknown): Prepared {
	const email = asString(raw);
	const normalized = normalizeEmail(email);
	if (!normalized) return invalidLocal(email, '', 'EMPTY_VALUE');
	if (!isSyntaxValid(normalized)) return invalidLocal(email, '', 'SYNTAX_INVALID');
	const at = normalized.lastIndexOf('@');
	const local = normalized.slice(0, at);
	const domain = toAsciiDomain(normalized.slice(at + 1));
	if (!domain) return invalidLocal(email, '', 'SYNTAX_INVALID');
	if (isReservedDomain(domain)) return invalidLocal(email, domain, 'RESERVED_DOMAIN');
	const localReasons: ReasonCode[] = [];
	if (isPlaceholderLocal(local)) localReasons.push('PLACEHOLDER_ADDRESS');
	if (isRoleLocal(local)) localReasons.push('ROLE_ACCOUNT');
	return { email, domain, localReasons };
}

function prepareDomain(raw: unknown): Prepared {
	const value = asString(raw).trim();
	if (!value) return invalidLocal(undefined, '', 'EMPTY_VALUE');
	const domain = toAsciiDomain(value);
	if (!domain || !domain.includes('.')) return invalidLocal(undefined, value, 'SYNTAX_INVALID');
	if (isReservedDomain(domain)) return invalidLocal(undefined, domain, 'RESERVED_DOMAIN');
	return { domain, localReasons: [] };
}

async function run(
	items: Prepared[],
	request: DomainRequester,
	opts: RunOptions,
): Promise<GrumiOutput[]> {
	const toLookup = items.filter((p) => !p.local).map((p) => p.domain);
	const lookup: DomainLookup = toLookup.length
		? await lookupDomains(toLookup, request, opts)
		: { results: new Map(), insufficientCredits: false, charged: 0 };
	return items.map((p) => {
		if (p.local) return p.local;
		const found = lookup.results.get(p.domain) ?? unchecked(p.domain);
		const reasons = [...new Set<ReasonCode>([...p.localReasons, ...found.reasons])];
		const out: GrumiOutput = {
			...(p.email !== undefined ? { email: p.email } : {}),
			domain: found.domain,
			status: worst(found.status, statusFromReasons(reasons)),
			reasons,
			providerType: found.providerType,
		};
		if (found.suggestion) out.suggestion = found.suggestion;
		return out;
	});
}

/** Check addresses: local checks first, then one lookup per unique remaining domain. Only domains leave the machine. */
export function checkEmails(
	values: unknown[],
	request: DomainRequester,
	opts: RunOptions,
): Promise<GrumiOutput[]> {
	return run(values.map(prepareEmail), request, opts);
}

export function checkDomains(
	values: unknown[],
	request: DomainRequester,
	opts: RunOptions,
): Promise<GrumiOutput[]> {
	return run(values.map(prepareDomain), request, opts);
}
