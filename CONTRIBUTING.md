# Contributing

Voss Launch Kit is a small, dependency-free static scaffold. Contributions should
preserve its fail-closed publication defaults, narrow preview boundary, and
evidence-based treatment of launch readiness.

## Local verification

Use an existing Node.js 22+ runtime from the repository root. No package
installation is required.

```sh
npm run build
npm test
```

Start the loopback preview using `npm run preview` only when you need to inspect
a built page. Stop it with Ctrl+C. Tests must use synthetic inputs and avoid
live external endpoints. Do not attach private reports, real customer data,
credentials, proprietary source, or deployment logs containing sensitive values.

## Design expectations

- Keep configuration validation, static rendering, build output, and preview
  transport isolated.
- Reject invalid or unexpected configuration instead of silently defaulting to
  an indexable site.
- Keep unpublished defaults explicit. Indexing opt-in is not access control.
- Escape untrusted text according to HTML/XML/JSON context. Treat generated
  artifacts as public data.
- Keep file-serving allowlists and loopback-only preview; do not add arbitrary
  filesystem serving, proxying, authentication or billing to the preview.
- Add regression cases for changed assumptions, malformed inputs, limits,
  negative paths, and output escaping.
- If adding dependencies or external services, disclose provenance and
  side effects; changes require independent review.
- Document what was verified, what was not verified, and actual test results.
  Do not equate a generated site or passing smoke test with production readiness.

Use focused commits and pull requests. Include context, scope, commands and
observations, and the remaining security or compatibility limitations.
Follow [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) and [SECURITY.md](SECURITY.md).
