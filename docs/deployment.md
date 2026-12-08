# Production Deployment Guide

## Environment Variables
Required: `DATABASE_URL`, `SESSION_SECRET`, and `NEXT_PUBLIC_APP_URL`.
Set `TRUSTED_PROXY_HOPS` to the number of trusted proxies that append to
`X-Forwarded-For`. Each trusted proxy must discard any client-provided forwarding
header or append the actual peer address; otherwise clients could spoof their
rate-limit identity.

Optional integrations:
- Gemini AI: `GEMINI_API_KEY`
- Google sign-in: `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`
- Google Maps Platform: `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` (referrer/API restricted) and `GOOGLE_MAPS_SERVER_API_KEY` (server/API restricted)
- Optional Geoapify fallback: `GEOAPIFY_API_KEY` and `NEXT_PUBLIC_GEOAPIFY_API_KEY`
- Email delivery: `RESEND_API_KEY` and `EMAIL_FROM`

Google Maps is used when both keys are configured. Geoapify/OpenStreetMap is the fallback; Gemini can also be omitted and retains deterministic/manual fallbacks.

## Database Migrations
Run production migrations safely before starting the new release:
```bash
npx prisma migrate deploy
```
Never run `prisma db push --force-reset` or `prisma/seed.ts` in production.
For an existing database without migration history, take a backup and verify that
its schema matches `20261208160000_initial` before marking that migration as
applied with `npx prisma migrate resolve --applied 20261208160000_initial`.
Then run `migrate deploy` to apply later migrations. Do not baseline an unverified
or partially migrated database.

The lost/found report endpoints require an `Idempotency-Key` UUID header. The
reporting UI generates and reuses this key when retrying a submission, preventing
duplicate reports and duplicate downstream matching work.
Rate-limit state is shared through PostgreSQL. Apply the rate-limit table
migration before starting application instances that use the updated limiter.

## Build & Start
```bash
npm run build
npm run start
```

## Automated Vercel Deployment

Vercel does not use a repository YAML manifest for Next.js deployments. The
GitHub Actions workflow at `.github/workflows/deploy-vercel.yml` runs checks on
pull requests and deploys production from `main` after checks pass. It also
applies Prisma migrations before deploying; never point its database secrets at
a development or shared test database.

Create a Vercel project for this repository and add these GitHub Actions secrets
to a GitHub environment named `production`:

- `VERCEL_TOKEN`, `VERCEL_ORG_ID`, and `VERCEL_PROJECT_ID`
- `DATABASE_URL` and `DIRECT_URL` for the production PostgreSQL database

Configure the application environment variables in the Vercel project as
documented above. At minimum, set `DATABASE_URL`, `DIRECT_URL`,
`NEXT_PUBLIC_APP_URL`, and `TRUSTED_PROXY_HOPS`; use a cryptographically random
`SESSION_SECRET`. Configure optional Google, Gemini, Geoapify, and email
credentials only in Vercel's environment settings, with provider-specific
restrictions. Never commit production credentials or paste them into chat.

Before enabling automatic production deployment, protect the GitHub
`production` environment with required reviewers and verify that the Vercel
project and production database belong to the intended application. Existing
databases without migration history must be baselined using the procedure above.

## Health Check
Monitor `GET /api/v1/health` for database connectivity, latency, and integration readiness.
