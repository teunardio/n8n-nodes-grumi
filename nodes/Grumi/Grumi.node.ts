import type {
	IDataObject,
	IExecuteFunctions,
	IHttpRequestOptions,
	INodeExecutionData,
	INodeType,
	INodeTypeDescription,
} from 'n8n-workflow';
import { NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';

import {
	checkDomains,
	checkEmails,
	GrumiApiError,
	type ApiResponse,
	type DomainRequester,
} from '../../lib/check';

export class Grumi implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Grumi',
		name: 'grumi',
		icon: 'file:grumi.svg',
		group: ['transform'],
		version: 1,
		subtitle: '={{$parameter["operation"]}}',
		description:
			'Clean email lists: checks domains for existence, mail servers, disposable and parked domains and typos. Only domains are sent, never addresses.',
		defaults: { name: 'Grumi' },
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		usableAsTool: true,
		credentials: [{ name: 'grumiApi', required: true }],
		properties: [
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				default: 'checkEmails',
				options: [
					{
						name: 'Get Account',
						value: 'getAccount',
						description: 'Read the company name and credit balance. Costs no credits.',
						action: 'Get account',
					},
					{
						name: 'Check Emails',
						value: 'checkEmails',
						description:
							'Check addresses. Syntax, role and placeholder checks run in n8n, only the domains are sent to Grumi.',
						action: 'Check emails',
					},
					{
						name: 'Check Domains',
						value: 'checkDomains',
						description: 'Check domains such as example.org',
						action: 'Check domains',
					},
				],
			},
			{
				displayName: 'Email',
				name: 'email',
				type: 'string',
				default: '={{ $json.email }}',
				required: true,
				displayOptions: { show: { operation: ['checkEmails'] } },
				description: 'The address to check. It is never sent to Grumi, only its domain.',
			},
			{
				displayName: 'Domain',
				name: 'domain',
				type: 'string',
				default: '={{ $json.domain }}',
				required: true,
				displayOptions: { show: { operation: ['checkDomains'] } },
				description: 'The domain to check, without an @',
			},
			{
				displayName: 'Options',
				name: 'options',
				displayOptions: { hide: { operation: ['getAccount'] } },
				type: 'collection',
				placeholder: 'Add Option',
				default: {},
				options: [
					{
						displayName: 'Fail on Insufficient Credits',
						name: 'failOnInsufficientCredits',
						type: 'boolean',
						default: true,
						description:
							'Whether to stop with an error when the balance is too low. When off, unchecked items get status "unknown" with reason NOT_VALIDATED.',
					},
				],
			},
		],
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const operation = this.getNodeParameter('operation', 0) as 'checkEmails' | 'checkDomains' | 'getAccount';
		const options = this.getNodeParameter('options', 0, {}) as { failOnInsufficientCredits?: boolean };
		const credentials = await this.getCredentials('grumiApi');
		const baseUrl = String(credentials.baseUrl || 'https://grumi.app').replace(/\/+$/, '');

		if (operation === 'getAccount') {
			const res = (await this.helpers.httpRequestWithAuthentication.call(this, 'grumiApi', {
				method: 'GET',
				url: `${baseUrl}/api/v1/account`,
				json: true,
				returnFullResponse: true,
				ignoreHttpStatusErrors: true,
			})) as { statusCode: number; body: unknown };
			if (res.statusCode < 200 || res.statusCode >= 300) {
				const code = String((res.body as { error?: string } | undefined)?.error ?? `http_${res.statusCode}`);
				throw new NodeOperationError(
					this.getNode(),
					code === 'invalid_key' ? 'Grumi rejected the API key. Check the credential.' : `Grumi API error (HTTP ${res.statusCode}).`,
					{ description: `Grumi error code: ${code} (HTTP ${res.statusCode})` },
				);
			}
			const body = res.body as { company: { name: string }; credits: { balance: number } };
			return [
				[
					{
						json: { grumi: { company: body.company.name, balance: body.credits.balance } },
						pairedItem: items.map((_, index) => ({ item: index })),
					},
				],
			];
		}

		const request: DomainRequester = async (domains) => {
			const requestOptions: IHttpRequestOptions = {
				method: 'POST',
				url: `${baseUrl}/api/v1/domains`,
				body: { domains },
				json: true,
				returnFullResponse: true,
				ignoreHttpStatusErrors: true,
			};
			const res = (await this.helpers.httpRequestWithAuthentication.call(
				this,
				'grumiApi',
				requestOptions,
			)) as { statusCode: number; body: unknown; headers?: ApiResponse['headers'] };
			return { statusCode: res.statusCode, body: res.body, ...(res.headers ? { headers: res.headers } : {}) };
		};

		const values = items.map((_, i) =>
			this.getNodeParameter(operation === 'checkEmails' ? 'email' : 'domain', i, ''),
		);

		let outputs;
		try {
			const run = operation === 'checkEmails' ? checkEmails : checkDomains;
			outputs = await run(values, request, {
				failOnInsufficientCredits: options.failOnInsufficientCredits ?? true,
			});
		} catch (error) {
			if (error instanceof GrumiApiError) {
				const wrapped = new NodeOperationError(this.getNode(), error.message, {
					description: `Grumi error code: ${error.code} (HTTP ${error.statusCode})`,
				});
				if (this.continueOnFail()) {
					return [
						items.map((item, index) => ({
							json: { ...item.json, error: error.message },
							pairedItem: { item: index },
						})),
					];
				}
				throw wrapped;
			}
			throw error;
		}

		return [
			items.map((item, index) => ({
				json: { ...item.json, grumi: outputs[index] as unknown as IDataObject },
				pairedItem: { item: index },
			})),
		];
	}
}
