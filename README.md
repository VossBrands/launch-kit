# Voss Launch Kit

An independent, dependency-free **static SaaS launch scaffold** built with
Node.js. Configure and generate a public-facing product site, inspect it in a
local preview, and use explicit launch gates before enabling search discovery.

This project is a starting point for a SaaS website, not an operating SaaS.
It does not provide production hosting, accounts, authentication, authorization,
payment processing, customer data storage, tenancy, APIs, analytics,
transactional email, or deployment automation. Those responsibilities require
separate implementations and review.

## Quick start

Use a trusted checkout and an existing Node.js 22+ runtime. No dependency
installation or service account is necessary.

```sh
node --version
npm run build
npm test
npm run preview
```

The preview runs locally on loopback (default `http://127.0.0.1:4173/`). Open the local address printed by the server to inspect the build; stop it with Ctrl+C when finished. The `PORT` environment variable selects a local port (0 requests an available port for testing); it does not change the bind address. The example
configuration is fictional and intended for development. Do not expose the
preview server to the internet or use it as a production server.

## Configuration and discovery

Edit the root `site.config.json` to describe your own product using public,
non-sensitive information. Configuration is validated during the build. The configuration has exactly four supported fields:

| Key | Accepted value |
| --- | --- |
| `name` | Required nonempty text, up to 80 characters |
| `description` | Required nonempty text, up to 240 characters |
| `siteUrl` | Required HTTPS root origin, DNS-style domain only; no credentials, port, query, fragment, or non-root path |
| `indexable` | Optional boolean, default false; use a non-placeholder authorized domain before setting true |

The configuration is a regular JSON file up to 8 KiB. Unknown fields are rejected. Run the build again after each configuration change. The generator produces static assets in `dist/`: `index.html`, `styles.css`, `robots.txt`, and, when enabled, `sitemap.xml`. The output directory is dedicated to generated files; unknown entries, symlinks and hardlinked files are rejected. Do not use a network-mounted or shared directory for trusted build operations. No database or backend is generated.

**Discovery is disabled by default.** The default HTML has a `noindex`
directive, robots.txt disallows crawling, and no sitemap is generated.
These signals reduce accidental discovery but do not provide access protection.
Robots.txt blocking can prevent a search crawler from reading the HTML noindex
directive, and linked blocked URLs can still appear in search results. Any
generated content that is deployed to a public host can be read directly.

Only opt in to search discovery by setting `indexable: true` after validating your configuration and an authorized canonical public HTTPS URL. Placeholder domains such as the default are rejected in that mode. The enabled build adds canonical and Open Graph metadata and a sitemap for the configured public page. A later disabled build removes obsolete generated discovery files, but does not remove already indexed URLs or withdraw prior hosted content automatically. To withdraw a previously indexed URL, apply and verify the appropriate host response (for example, allow authorized crawlers to see noindex where appropriate), or use the search provider’s authorized URL-removal mechanism. Confirm the result in that provider rather than assuming the build toggled the search index. No llms.txt is emitted because the starter contains no authoritative content to list. Confirm the built artifacts, hosting
configuration, intended routes, canonical declarations, robots directives and
sitemap behavior. Search engines do not guarantee indexing or ranking because
these files exist. AI answer systems do not guarantee discovery or citation.

Review [the launch checklist](docs/LAUNCH-CHECKLIST.md) before promoting any
build. Never include private application routes, credentials, analytics secrets,
customer records, or unpublished business data in the static site.

## Local preview and verification

The preview server accepts GET and HEAD for the explicitly supported public assets and a `/healthz` route from the loopback interface. It always sends a noindex X-Robots-Tag, even when previewing an indexable build. This header is local preview metadata, not a deployment configuration. The preview serves bounded regular files, prohibits symlinks/hardlinks and rejects unsupported routes. It does not expose arbitrary
project files or serve as a reverse proxy. The health route is a local process
check, not a production service health guarantee.

The test suite uses Node's native test runner:

```sh
npm run build
npm test
```

Inspect generated files as well as the rendered page. A passing test suite is
evidence only for the tested revision and environment. A successful local
build is not permission to deploy and does not establish a complete security,
accessibility, legal, performance, search, or commercial assessment.

## Optional manual integrations

The following independent open-source Voss projects can help you review the
generated scaffold. They are not package dependencies, and Launch Kit does not
download, install, invoke or connect to them.

| Tool | Manual use |
| --- | --- |
| [Voss Agent Skills](https://github.com/VossBrands/agent-skills) | Review your planned architecture, changes, regression tests, security and release readiness using compatible instruction skills. Verify the supported host and its permission model before using any skill. |
| [Voss Site Audit](https://github.com/VossBrands/site-audit) | Independently audit static generated HTML with the authorized local-file mode. Review separate finding statuses; do not interpret static observations as full accessibility, search or security certification. |

Use trusted reviewed revisions of those repositories. For example, from the
Site Audit checkout, run:

```sh
node src/cli.mjs --file '/path/to/launch-kit/dist/index.html' --format markdown
```

The generated HTML remains local in this mode; an OS-mounted filesystem is
outside the audit tool's control. Do not share confidential reports. For public
builds, an intended base URL can be supplied as metadata if desired. See the
other project's usage and safety documentation.

## Engineering and next steps

- [Architecture](docs/ARCHITECTURE.md): scope, trust boundary and design.
- [Validation](docs/VALIDATION.md): observed test results and evidence boundaries.
- [Launch checklist](docs/LAUNCH-CHECKLIST.md): manual gates for a future real site.
- [Contributing](CONTRIBUTING.md): local development and review expectations.
- [Security](SECURITY.md): preview, build, data and disclosure boundaries.
- [Code of conduct](CODE_OF_CONDUCT.md): contributor expectations.

This template is distributed as source under the [MIT License](LICENSE).
The package is marked private to avoid accidental registry publication.
The project uses original source and documentation created for Voss Labs with
AI-assisted development; GitHub Actions are pinned external tooling, not
bundled code. The MIT license grants no independent trademark rights and does
not imply endorsement by any provider.
