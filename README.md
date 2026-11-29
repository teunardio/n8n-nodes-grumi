# n8n-nodes-grumi

n8n community node for [Grumi](https://grumi.app): check email lists for dead, disposable, parked and mistyped domains inside your workflows.

## Privacy model

The node never sends an email address to Grumi. For addresses it runs the syntax, reserved-domain, role (`info@`) and placeholder (`test@`) checks inside n8n, then sends only the unique domains (`acme.nl`, never `ann@acme.nl`). A request that contains an `@` is refused by the API as well. The address stays in your workflow data.

## Install

In n8n: **Settings > Community Nodes > Install**, enter `n8n-nodes-grumi`. See the [n8n docs](https://docs.n8n.io/integrations/community-nodes/installation/).

## Setup

1. Sign in at [grumi.app](https://grumi.app), open **API** and create an API key (owners only). It starts with `grumi_`.
2. In n8n create a **Grumi API** credential and paste the key. Leave Base URL at `https://grumi.app`.

Each unique domain costs one credit, from the same balance as the app. Saving the credential runs a free test against `GET /api/v1/account`, which costs no credits.

## Operations

### Check Emails

Set **Email** (default `{{ $json.email }}`). Domains are collected across all input items, deduplicated, and sent in chunks of 1000, one request per chunk. 429 responses are retried after the `Retry-After` delay.

### Check Domains

Set **Domain** (default `{{ $json.domain }}`).

### Get Account

Returns `grumi: { company, balance }` once. Free. Useful to check the balance before a big run.

### Options

- **Fail on Insufficient Credits** (default on). When off, items that could not be checked get status `unknown` with reason `NOT_VALIDATED` and the workflow continues.

## Output

Each item keeps its original JSON and gets a `grumi` field:

```json
{
  "email": "ann@gmial.com",
  "grumi": {
    "email": "ann@gmial.com",
    "domain": "gmial.com",
    "status": "suspicious",
    "reasons": ["POSSIBLE_TYPO"],
    "suggestion": "gmail.com",
    "providerType": "other"
  }
}
```

`status` is `valid`, `invalid`, `suspicious` or `unknown`. `suggestion` is a likely intended domain and is never applied for you. `email` is absent for Check Domains.

## Examples

- Google Sheets (new row) > **Grumi: Check Emails** > IF `{{ $json.grumi.status }}` is `invalid` > skip, else add to your CRM.
- Webhook from a signup form > **Grumi: Check Emails** > if `grumi.suggestion` is set, ask the user "did you mean ...?".

## Related

- [grumi.app](https://grumi.app): the hosted list cleaner, where you create the API key and buy credits.
- [grumi-check](https://github.com/teunardio/grumi-check): the same local checks and API client for your own JavaScript or TypeScript code.
- [API documentation](https://grumi.app/developers/).

## Development

```
npm install
npm test
npm run build
```

The local checks in `lib/` are a self-contained copy of the open-source grumi-check logic.

## License

MIT
