# Architecture

## ADR-001 — Static generation with explicit launch gates

**Decision:** Use Node.js standard APIs, zero package dependencies, bounded
configuration, static output and a loopback-only preview. Keep real application
services out of the starter.

### Context

A launch scaffold should allow contributors to inspect the visible product
experience and review public discovery behavior without provisioning a backend,
service tokens, billing provider, database, hosting account or paid API.
A static build permits deterministic testing, code review and independent
hosting decisions.

### Components

| Component | Responsibility |
| --- | --- |
| `site.config.json` | Name (80 chars), description (240 chars), HTTPS root origin, explicit boolean discovery opt-in; 8 KiB maximum, unknown fields rejected |
| `src/config.mjs` | Load and validate the exact configuration contract |
| `src/render.mjs` | Generate escaped HTML, CSS, robots.txt and optional sitemap |
| `scripts/build.mjs` | Validate configuration and generate supported static public files |
| `src/server.mjs` | Local loopback preview with fixed file-serving allowlist and `/healthz` |
| `test/` | Native Node regression and integration checks with synthetic inputs |
| `.github/workflows/ci.yml` | Build and test with read-only GitHub token and pinned official actions |

The package scripts invoke these local entry points directly; no third-party
runtime package is bundled.

### Data and control flow

1. Developer supplies public metadata in the tracked configuration.
2. Build validates input before rendering any public representation.
3. Context-aware serialization converts validated values to static artifacts.
4. Preview reads only explicitly approved output files. It does not expose
   arbitrary local paths, source, configuration, credentials, or backend routes.
5. Separately, an operator reviews readiness and independently selects a
   production static hosting strategy if needed.

The dedicated `dist/` directory is disposable output and should not contain handwritten private files. Build updates fixed output names, rejects unknown files and linked paths, and removes stale supported generated discovery files. Use a trusted local directory and avoid concurrent mutation. The build is not a transactional publication system; inspect or rebuild after any failure. Do not serve the repository root.

### Publication and search

In the default development mode, generated pages declare `noindex`, robots.txt
disallows crawling, and sitemap is omitted. Enabling discovery requires `indexable: true` and valid HTTPS canonical root origin, not a placeholder host. Canonical/Open Graph and sitemap metadata are included only in the enabled build. No llms.txt is generated. The preview always adds a noindex X-Robots-Tag independently of build mode. These declarations
do not enforce access control; deployment visibility and data authorization
are separate requirements. A robots.txt disallow can prevent crawlers from
reading a noindex declaration; externally linked blocked URLs may still appear
in search results. Disabling discovery does not remove previously indexed URLs.
Withdrawal requires deliberate host policy (such as permitting authorized
crawlers to read noindex when appropriate) or authorized search-provider removal,
with subsequent verification. A sitemap is an indexing hint, not evidence of
actual index selection or ranking. Search/answer optimization must not imply
actual citations or discoverability before external evidence exists.

### Trust boundaries

Configuration, request paths, output destinations and external references are
untrusted inputs. Validate supported shape, size and value domains; reject
unexpected data. Escape content for the actual output context, and never
evaluate it as code. Restrict preview to loopback; do not proxy, forward
credentials or load embedded external resources on behalf of clients. A web
browser may independently request links/resources when viewing an edited page;
inspect the output and do not include untrusted third-party references.

Do not place secrets in any static content. Protect generated reports and
artifacts as if they may be exposed. An advisory search directive does not
protect private content. CI receives only read permissions, uses official
actions pinned to immutable commits, persists no checkout credential and
contains no deployment or publishing step.

### Alternatives

A framework and hosted backend offer a larger initial feature set but require
dependency management, framework runtime support and service provisioning. A
generic static preview server may inadvertently expose repository files.
This scaffold chooses a narrow and independently testable boundary instead.

### Explicit non-goals

Authentication, authorization, passwords, session management, billing,
subscriptions, webhooks, tenants, user data, API design, customer support,
analytics, observability, backups, disaster recovery, actual hosting,
production TLS, CDN, search-provider submission, and legal/compliance
certification. Design these separately for the product and its actual risks.

A passing build and test suite show the checked assumptions for that revision
and runtime, not production readiness or broad platform compatibility.
Review [the launch checklist](LAUNCH-CHECKLIST.md) for next steps.
