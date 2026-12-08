# Deployment configuration

This public repository contains deployment templates, not production resource
identifiers or operational reports. Keep real configuration in the ignored
`.private/deployment/production.json` file and GitHub's `production` environment
secrets. Never commit credentials, browser captures, database exports or canary
reports. Docker and Vercel source uploads also exclude `.private`.

## Private configuration

Create a private JSON object with `worker` (the complete Wrangler configuration)
and `supabaseProjectRef` (the selected project reference). Set real account and
Hyperdrive identifiers, origins, callback URL, provider and existing bindings in
`worker`. The checked-in Wrangler file is a generic local template.

For CI, configure these **production environment secrets**:

| Secret | Purpose |
| --- | --- |
| `TRAVEL_PRODUCTION_CONFIG` | The private JSON configuration described above |
| `CLOUDFLARE_ACCOUNT_ID` | The same account selected by the private config |
| `CLOUDFLARE_API_TOKEN` | Deployment permission plus Workers AI Read for REST inference checks |
| `CLOUDFLARE_MIGRATION_DATABASE_URL` | Admin session-pooler connection for migrations only |
| `PRODUCTION_API_BASE_URL` | HTTPS API origin |
| `PRODUCTION_WEB_ORIGIN` | HTTPS web origin |
| `PLANNING_CANARY_EMAIL` / `PLANNING_CANARY_PASSWORD` | Dedicated synthetic test account |

Keep API keys, database passwords and JWT secrets in their existing encrypted
secret bindings. Never put them in `NEXT_PUBLIC_*`, the public Wrangler template,
or reports. The migration tool rejects a database outside the privately selected
project and does not rotate existing runtime credentials in CI.

## Invitation email

Configure `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`
and `SMTP_FROM` on the API Worker. Store the password as an encrypted secret;
never commit it. The generated deployment preserves dashboard variables. The
web origin in `NEXT_PUBLIC_APP_URL` supplies invitation and public-share links.
Use implicit TLS for port 465 or STARTTLS for port 587; production requires TLS.

New email invitations enter a durable outbox. The API attempts delivery and the
scheduled Worker retries temporary failures up to five times. The UI distinguishes
sent, queued, failed and missing configuration, and managers can explicitly resend
an active invitation. Existing invitations are never mass-mailed during migration.
SMTP acceptance confirms relay handoff, not delivery to the recipient's inbox.

## Release checks

Pull requests run tests without production configuration. Production deployment
requires green build, coverage, web/mobile E2E, database and security checks,
followed by migration checks, deployment, revision smoke and Queue/consumer/DLQ
verification. Automated deployment checks use no production inference.
Live-model candidate checks require the separate quota and isolated environment
described in the [planning canary runbook](planning-production-canary.md).
The Queue
check retries metadata propagation up to 12 times, five seconds apart, and still
fails persistent configuration errors.

Vercel's Git integration deploys the web independently. The legacy Vercel Actions
job remains opt-in. Verify both the Vercel production deployment and the backend
revision; a successful web build alone does not certify the API release.

Before deploying locally, load the private configuration and generate the actual
Wrangler file:

```sh
node apps/server/cloudflare/prepare-queue-config.mjs production
pnpm dlx wrangler@4.155.0 deploy --dry-run --config apps/server/wrangler.generated.json
```

Keep detailed operational evidence under `.private/deployment/` or ignored
`test-results/`. Removing a tracked file does not remove earlier Git versions. If
a real credential was published, revoke/rotate it and plan history removal
separately; `.gitignore` is not credential remediation.

## Workers AI model change

Compare the current production model and
[`@cf/qwen/qwen3.8-27b`](https://developers.cloudflare.com/workers-ai/models/qwen3.8-27b/)
on the same application revision using an isolated Worker, test database, test
queue and separately billed Workers AI quota. CI uses binding fixtures. A
separate staging Worker alone does not provide separate provider quota.

Run a short trip first, then a sparse destination and a 10-day single
destination. Use synthetic inputs and request fresh generation so a cache hit
cannot stand in for a model call. Check the saved and reopened itinerary, JSON
and trip validation, destination and day count, repeat visits, job duration
and model/usage recorded by the job. Continue only when the candidate passes
validation and matches the baseline completion rate over these cases.

For a standalone prompt comparison, run `pnpm --dir apps/server exec tsx ../../scripts/compare-workers-ai.mts --case short-da-nang`. Configure the separately billed test account once with `SANDBOX_CLOUDFLARE_ACCOUNT`, `SANDBOX_CLOUDFLARE_AI_TOKEN` and `PLANNING_CANARY_DEDICATED_QUOTA=true`. The comparison uses an empty catalog and saves both itineraries and their measured usage for review.

The report estimates inference cost from input and output tokens at public model prices (2026-12-08), including repairs. Qwen cached inputs use the discounted rate when Cloudflare reports their count. Otherwise the estimate uses full input price. Missing usage produces a null estimate. Compare total spend across attempts divided by the number of itineraries that pass review, including spend on failed attempts.

After deploying the compatible adapter, record the current model and Worker version.
In the production Worker's Variables and Secrets, set `CLOUDFLARE_AI_MODEL` to
`@cf/qwen/qwen3.8-27b` and apply the change. The deploy workflow preserves this
dashboard variable. To switch back, restore its previous value there.
With `PLANNING_V2_PERCENT=0`, the new selection applies to fresh V1 generations.
Compare completion, provider and JSON errors, and duration over the first
24 hours.
