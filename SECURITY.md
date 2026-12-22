# Security Policy

## Supported versions

| Version | Supported |
| --- | --- |
| v2 (`rebuild/clean-v2`, preview) | ✅ |
| v1 (current production) | ⚠️ Security fixes only |

## Reporting a vulnerability

Please **do not** open a public issue for security vulnerabilities.

Use GitHub's private reporting instead:
**Security → Report a vulnerability** on this repository
(https://github.com/fakhar077/downloader/security/advisories/new).

Include what you found, how to reproduce it, and the potential impact.
You can expect an acknowledgement within a few days. Please give us a
reasonable window to fix the issue before disclosing it publicly.

## Security design

- Enforced host allowlist for submitted URLs
- Private, loopback, link-local, and cloud-metadata IPs are blocked
- Request timeouts, download size caps, and concurrency limits
- Per-request temporary folders, cleaned up after use
- Strict rate limiting and sanitised error messages
- Submitted URLs are not logged (host-only operational logging)
- No authentication bypass, DRM circumvention, or access-control evasion —
  by design, and such contributions are not accepted

## Secrets

Real secrets must never be committed to this repository. Configuration is
provided through environment variables (see `.env.example` for names only).
If a secret is ever committed, it must be treated as exposed: rotate it
immediately, then remove it from the repository and its history.
