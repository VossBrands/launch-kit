# Launch checklist

This checklist separates static site preparation from operating a SaaS. Mark
items checked only when evidence exists for the exact deployment or revision.
An initial scaffold is not sufficient to mark every item complete.

## 1. Source and configuration

- [ ] Confirm the product name, content, assets, licensing and actual intended audience.
- [ ] Use public-facing metadata only; no credentials, customer records, unpublished routes or private business information.
- [ ] Review configuration and confirm unexpected fields and malformed inputs fail safely.
- [ ] Review source, commit history, fixtures, workflow logs and generated output for sensitive data.
- [ ] Verify external source provenance and immutable CI dependencies.
- [ ] Run `npm run build` and `npm test`; retain exact results, runtime and revision.

## 2. Local preview and experience

- [ ] Review the built experience visually on desktop and mobile.
- [ ] Confirm expected links, keyboard navigation, headings, contrast, labels and accessible alternatives.
- [ ] Check local preview listens only on loopback and unauthorized file/source paths are inaccessible.
- [ ] Verify local health route and documented error handling.
- [ ] Confirm no production credentials, remote service configuration, user records or arbitrary filesystem paths are exposed.

## 3. Public discovery

Leave indexing disabled during development and preview. A public host can
still serve the files directly despite noindex or robots.txt. A Disallow rule
can prevent crawlers from reading the HTML noindex directive; linked blocked
URLs may still appear in search results. Do not put private content in a publicly
accessible build.

Before deliberately enabling search discovery:

- [ ] Confirm domain ownership/authorization and intended HTTPS canonical public URL.
- [ ] Confirm default build declares noindex, disallows crawling, and omits sitemap.
- [ ] Explicitly enable discovery only with validated configuration.
- [ ] Inspect the complete regenerated output: public-only canonical URLs, robots policy, sitemap and no accidental private paths or obsolete directives.
- [ ] Review useful copy, meaningful metadata and structured content; don't fabricate customer counts, testimonials, endorsements or security claims.
- [ ] Confirm the deployed host returns the intended public files and HTTPS status.
- [ ] If desired, submit the sitemap via the authorized search provider once hosted.
- [ ] Monitor crawl and index reports without guaranteeing ranking or AI citation. Search directives and sitemap are not proof of indexing.
- [ ] If discovery must be withdrawn, change config, regenerate, redeploy and verify public host. Neither toggling discovery off nor removing a sitemap removes previously indexed pages. Ensure authorized search crawlers can read an applicable noindex directive when appropriate, or use the search provider’s authorized removal mechanism; verify the subsequent index status.

## 4. Production services (not included)

A real operating SaaS may require the following; implement and verify in a
separate product architecture before accepting customers, payments or private
data.

- [ ] Session security, authentication, role/ownership authorization, tenant isolation and abuse limits.
- [ ] Secure database access, migrations, backups, restoration and data retention.
- [ ] Billing provider, webhook authenticity, idempotency, refund/cancellation and entitlement tests.
- [ ] Secure secrets management, production TLS, hosting controls, deployment approval and rollback.
- [ ] Monitoring, incident response, error redaction, accessibility and performance assessment.
- [ ] Accurate pricing, user consent, privacy disclosures, support and legal requirements for the relevant markets.
- [ ] Independent security, operational and commercial review.

## 5. Evidence record

For each release retain a non-sensitive record with the reviewed Git commit,
Node version, host/platform, commands executed, actual results, remaining
limitations, review owner and approval. Record local and production evidence
separately. Mark inaccessible or untested conditions as unverified; do not
invent a launch score or claim a successful deployment.
