# Security Policy

## Supported Versions

Security updates and patches are provided for the latest release on the `main` branch.

| Version | Supported |
| ------- | --------- |
| 1.0.x   | Yes       |

---

## Reporting a Vulnerability

**Please do not report security vulnerabilities through public GitHub issues.**

If you discover a security vulnerability (such as a CSS sanitizer bypass, cross-origin/messaging authorization flaw, or prototype pollution issue):

1. Use **GitHub Private Vulnerability Reporting** on the repository's **Security** tab (`Report a vulnerability`), if enabled, **or** contact the repository maintainer directly via the contact email listed on the maintainer's GitHub profile.
2. Include a clear description of the issue, affected file(s), steps to reproduce, and any proof-of-concept payload.
3. Allow reasonable time for triage and a patch before public disclosure.

---

## Security Fix Process

- Confirmed vulnerabilities are prioritized and patched on `main` alongside regression tests in `tests/test-suite.js` and `tests/test_extension.py`.
- Release notes will credit reporters (if desired) and document affected versions and remediation steps.
