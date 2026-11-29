# Changelog

## 0.1.0

- First release: "Check Emails" and "Check Domains" operations for the Grumi API v1.
- Addresses are checked locally (syntax, reserved domains, role and placeholder addresses). Only domains are sent.
- Credential test and "Get Account" operation use the free `GET /api/v1/account`.
- Domains are collected across all input items, deduplicated and sent in chunks of 1000.
