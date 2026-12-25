# Validation and acceptance

This document records local, offline validation of the starter. Results are
evidence about the checked implementation, not a certification of a future
deployment. The kit has no runtime dependencies, authentication, billing,
analytics, or production deployment configuration.

## Reproduce

From the project directory, with Node.js 22 or newer and npm available:

```sh
npm run build
npm test
npm run preview
```

The build writes a dedicated `dist/` directory. The preview serves the built
files on loopback only; use the address it prints and stop it with Ctrl+C.
No package installation, third-party API, or service credential is needed.

The integration tests create disposable copies of the project's configuration
and executable source files, build them with the actual CLI, run the preview
CLI on an ephemeral loopback port, issue HTTP requests, stop the subprocess,
and clean up the fixture. They never alter the checkout's live configuration.

## Observed validation

Local validation with Node.js v24.24.0 and npm 11.21.3:

| Command | Observed result |
| --- | --- |
| `node --test test/integration.test.mjs` | 6 passed, 0 failed, 0 skipped |
| `npm test` | 26 passed, 0 failed, 0 skipped |

The six end-to-end integration cases covered:

1. Default build: generated HTML, CSS and robots policy, semantic heading/title,
   explicit noindex and no canonical/sitemap; no external resource tags or
   stylesheet import detected in the inspected default output.
2. Loopback preview: HTTP 200 for the landing, CSS, robots and health endpoint;
   HEAD without a body, 404 for absent/unlisted files, 405 for unsupported
   methods, 400 for invalid traversal/query/encoded targets. The responses
   include the tested preview security and noindex headers.
3. Explicit publishing configuration using a syntactically valid HTTPS domain
   solely as a string fixture: canonical, index/follow metadata, robots sitemap
   link and XML sitemap generated. Hostile text is escaped in HTML instead of
   becoming executable markup. Preview remains noindex, and rebuilding with
   indexing disabled removes the stale sitemap.
4. Invalid publication/configuration values: reserved domain, HTTP, credentials
   in URL, query, non-Boolean indexing and unknown output-setting field rejected;
   previously built HTML stays unchanged.
5. Unexpected existing file in the output directory: build refuses the
   directory without deleting that file or overwriting prior generated HTML.
6. A hard link from an allowlisted preview file to an outside synthetic sentinel
   is refused by both the preview and the build; the sentinel stays intact.

The full suite separates symlink fixture tests from other safety tests, allowing a host that denies symlink creation to report a targeted skip rather than a false failure. Linux validation covered all 26 tests without skips. The full suite also covers configuration validation, including rejection of
duplicate JSON keys, invalid UTF-8, oversized or linked configuration files;
rendering and output safety, including refusing a manual unsupported
`llms.txt` file; port validation, preview startup, method separation,
invalid paths, unsupported routes and unsafe filesystem entries.

## Release acceptance checklist

- [x] Run the actual build and the full test suite with the supported Node
      runtime available locally.
- [x] Validate the default noindex, disallow-all robots and absent sitemap.
- [x] Validate explicit HTTPS opt-in and rollback without contacting the fixture
      domain.
- [x] Validate escaping, invalid config rejection and output-file safety.
- [x] Validate loopback preview, response-header presence, HTTP route/method
      separation and denial of unsafe synthetic file paths.
- [x] Confirm the inspected starter HTML/CSS has no remote script, image or
      stylesheet resource loads; no credential pattern was detected in the
      tested generated files.
- [ ] Before deploying a derivative, replace sample copy and review the final
      site, its public domain, all links and its production host settings.
- [ ] Run rendered-device and manual accessibility checks against the final
      site (keyboard, screen reader, contrast, zoom and responsive viewport).
- [ ] Verify production HTTPS, response headers, DNS and indexing behavior on
      the actual target host, with explicit authorization.
- [ ] Measure runtime performance, search visibility and any business
      outcomes independently after deployment.

The local preview always sends a noindex response header, even when testing
indexable output. Robots directives guide compliant crawlers; they do not
restrict access and may prevent a crawler from reading the HTML noindex
directive. Use real access controls for confidential sites. Indexable metadata
and a sitemap do not guarantee crawler discovery, indexing, ranking, or
citation by AI systems.

No browser-based accessibility conformance review, measured Core Web Vitals,
real security penetration test, production deployment or external publication
was performed for this validation. Unit and local HTTP tests cannot establish
those results, and the preview's headers are not automatically inherited by a
production static host.

## Additional platform and integration evidence

The same candidate built successfully on Windows (Node v26.13.1) and passed 21 of 26 tests; five symlink-fixture tests were explicitly skipped because the host denied creation (EPERM). Linux exercised all 26 with no skips. A direct loopback GET returned HTTP 200 with X-Robots-Tag noindex. Independent Voss Site Audit local-file smoke reported 25 static observations: 8 pass, 0 fail, 4 not applicable, 13 unverified. This is not a production or accessibility certification.
