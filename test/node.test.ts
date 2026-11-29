import { describe, expect, it, vi } from 'vitest';
import type { IExecuteFunctions } from 'n8n-workflow';
import { Grumi } from '../nodes/Grumi/Grumi.node';
import { GrumiApi } from '../credentials/GrumiApi.credentials';

function ctx(rows: Array<Record<string, string>>, response: object, params: Record<string, unknown> = {}) {
	const httpRequestWithAuthentication = vi.fn(async () => response);
	const fake = {
		getInputData: () => rows.map((json) => ({ json })),
		getNodeParameter: (name: string, i: number, fallback?: unknown) => {
			if (name === 'operation') return params.operation ?? 'checkEmails';
			if (name === 'email') return rows[i]?.email;
			if (name === 'domain') return rows[i]?.domain;
			return fallback;
		},
		getCredentials: async () => ({ apiKey: 'grumi_x', baseUrl: 'https://grumi.example/' }),
		getNode: () => ({ name: 'Grumi' }),
		continueOnFail: () => false,
		helpers: { httpRequestWithAuthentication },
	};
	return { fake: fake as unknown as IExecuteFunctions, httpRequestWithAuthentication };
}

describe('Grumi node', () => {
	it('declares the operations and the credential', () => {
		const node = new Grumi();
		expect(node.description.credentials?.[0]?.name).toBe('grumiApi');
		expect(new GrumiApi().name).toBe('grumiApi');
	});

	it('posts only domains and keeps original json', async () => {
		const { fake, httpRequestWithAuthentication } = ctx(
			[{ email: 'ann@acme.nl', name: 'Ann' }],
			{
				statusCode: 200,
				body: {
					results: [{ domain: 'acme.nl', status: 'valid', reasons: [], providerType: 'other' }],
					credits: { charged: 1, balance: 9 },
				},
			},
		);
		const [out] = await new Grumi().execute.call(fake);
		const [name, req] = httpRequestWithAuthentication.mock.calls[0] as unknown as [string, Record<string, unknown>];
		expect(name).toBe('grumiApi');
		expect(req.url).toBe('https://grumi.example/api/v1/domains');
		expect(JSON.stringify(req.body)).toBe('{"domains":["acme.nl"]}');
		expect(out?.[0]?.json).toMatchObject({
			email: 'ann@acme.nl',
			name: 'Ann',
			grumi: { email: 'ann@acme.nl', domain: 'acme.nl', status: 'valid' },
		});
		expect(out?.[0]?.pairedItem).toEqual({ item: 0 });
	});

	it('throws a node error on invalid_key', async () => {
		const { fake } = ctx([{ email: 'ann@acme.nl' }], { statusCode: 401, body: { error: 'invalid_key' } });
		await expect(new Grumi().execute.call(fake)).rejects.toThrow(/API key/);
	});

	it('Get Account returns the balance from the free endpoint', async () => {
		const { fake, httpRequestWithAuthentication } = ctx(
			[{ email: 'a@b.nl' }],
			{ statusCode: 200, body: { company: { name: 'Acme BV' }, credits: { balance: 42 } } },
			{ operation: 'getAccount' },
		);
		const [out] = await new Grumi().execute.call(fake);
		const [, req] = httpRequestWithAuthentication.mock.calls[0] as unknown as [string, Record<string, unknown>];
		expect(req.method).toBe('GET');
		expect(req.url).toBe('https://grumi.example/api/v1/account');
		expect(out).toHaveLength(1);
		expect(out?.[0]?.json).toEqual({ grumi: { company: 'Acme BV', balance: 42 } });
	});

	it('credential test hits the account endpoint', () => {
		const t = new GrumiApi().test;
		expect(t.request).toMatchObject({ url: '/api/v1/account', method: 'GET' });
	});
});
