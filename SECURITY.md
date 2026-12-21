# Security Policy

## Scope

`crypto-orderbook-depth` queries public L2 order book endpoints only and never requires exchange API keys, secrets, or wallet private keys.

If you fork or extend this project to use authenticated endpoints via any of the underlying Siebly SDKs, always:

- Restrict API keys with strict IP whitelists.
- Grant only the minimum permissions required (for example, read-only where order execution is not needed).
- Store credentials in environment variables or a dedicated secret manager rather than committing them to source control.

## Reporting a vulnerability

Please open a private security advisory on GitHub or report the issue via the repository's issue tracker without posting live secrets or exploitable credentials.
