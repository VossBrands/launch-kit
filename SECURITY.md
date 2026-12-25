# Security

## Scope

Launch Kit is a starter for generating static public-facing pages, not an
authentication system, production HTTP server, payment processor, tenancy layer,
or backend. Treat all generated files as public, including pages marked
`noindex`. Search directives are advisory and never authorize access; private
material must remain outside the generated public directory.

The local preview is intended to bind only to loopback and serve a fixed set of
generated public files plus a health route. It is not an internet-facing
deployment target. Do not expose it through a tunnel, reverse proxy, port
forward, shared network, or container configuration with wider access without
an independent deployment review.

Use only reviewed, synthetic configuration data. Do not place API keys,
passwords, private domains, production credentials, tokens, customer records,
analytics identifiers, or sensitive paths in configuration or generated assets.
Keep secrets outside the repository, build logs and preview output. Ignore
patterns reduce accidental commits but do not revoke or erase secrets once
published.

The indexing gate controls generated public discovery declarations. A valid
HTTPS canonical URL and explicit configuration opt-in do not prove ownership,
successful deployment, search-engine indexation, or AI citations. Review
destination ownership, public exposure, content claims and required permissions
before enabling discovery.

## Reporting vulnerabilities

Use an authorized private maintainer channel. If GitHub private vulnerability
reporting is enabled for this repository, use that mechanism. Verify availability
before relying on it. Do not post sensitive reproduction data, credentials,
private records, or exploitation details in public issues.

Describe the affected revision, environment, expected boundary, observed
behavior, and a minimal synthetic reproduction. Do not probe unrelated or
production systems to demonstrate an issue. Maintainers should prioritize
confirmed boundary failures, keep the reporter informed through the appropriate
private channel, and review corrections before release.

This software is provided under the MIT license without warranty; use a separate
production security assessment before deploying a real service.
