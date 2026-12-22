# Contributing to Downloader World

Thanks for your interest in improving Downloader World. This project is
lawful by design, and contributions must keep it that way.

## Ground rules

- **Lawful use only.** No bypassing authentication, private-account
  restrictions, paywalls, DRM, or other access controls. No cookie tricks,
  bot-evasion, or fake download results.
- **Honest UX.** If a platform blocks a request, surface a clear error.
  Never fabricate success.
- **No secrets in git.** Never commit `.env` files, API keys, tokens, or
  credentials. Use `.env.example` for variable names only.
- **Keep it lean.** The v2 server is intentionally zero-dependency.
  Discuss before adding a runtime dependency.

## Getting started

Requirements: Node.js ≥ 18, `yt-dlp`, and `ffmpeg` on your `PATH`.

```bash
git clone https://github.com/fakhar077/downloader.git
cd downloader
git checkout rebuild/clean-v2
npm start        # http://localhost:3000
npm test         # stubbed-extractor test suite, no network needed
```

## Making a change

1. Open an issue first for anything larger than a small fix, so we can agree
   on the approach.
2. Create a branch from `rebuild/clean-v2`:
   `feat/<short-name>`, `fix/<short-name>`, or `docs/<short-name>`.
3. Make focused commits with clear messages
   (e.g. `fix: reject metadata IPs in URL validation`).
4. Add or update tests for behaviour changes. `npm test` must pass.
5. Open a pull request using the template and make sure tests pass before review.

## Code style

- Plain Node.js (CommonJS), `'use strict'`, no build step.
- Match the existing formatting: 2-space indent, semicolons, single quotes.
- Validate every external input; never log submitted URLs or user data.
- Prefer small, readable functions over clever one-liners.

## Reporting bugs

Use the [bug report template](https://github.com/fakhar077/downloader/issues/new?template=bug_report.yml).
Include the tool page, the type of public link (please don't share private
links or personal data), what you expected, and what happened instead.

## Security issues

Do **not** open a public issue for vulnerabilities. See
[SECURITY.md](SECURITY.md).

## Code of conduct

Participation is governed by our [Code of Conduct](CODE_OF_CONDUCT.md).
Be kind, be constructive, and assume good faith.
