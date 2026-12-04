# Disposable email snapshot

Source: https://github.com/disposable-email-domains/disposable-email-domains

File: `disposable_email_blocklist.conf` from upstream `main`, downloaded 2026-11-30.
10,455 source lines. SHA-256: `00c87dbccd3c77e54d37d6d8e133e97647d98e60f37038c70ad6f9673de3a575`.
Upstream CC0 license is preserved in LICENSE.txt.

Review upstream changes before replacing the snapshot. The runtime never downloads updates.
Deploy the data with the compiled server (`npm run build` copies it).
Manual exceptions: EMAIL_DOMAIN_ALLOWLIST and EMAIL_DOMAIN_BLOCKLIST, comma-separated domain names.
Allow entries take precedence; a domain rule also matches its subdomains, with label boundaries.
Privacy aliases are not categorically blocked. Known blocklists may contain false positives; use reviewed allow exceptions.
