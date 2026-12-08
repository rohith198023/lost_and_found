# Lost & Found Detective

An AI-assisted lost-and-found platform for reporting items, finding candidate
matches, verifying ownership, and coordinating safe recoveries.

## Requirements

- Node.js 22 or newer
- PostgreSQL 15 or newer

## Local development

1. Install dependencies with `npm ci`.
2. Copy `.env.example` to `.env` and configure the local PostgreSQL connection.
3. Apply development migrations with `npm run db:migrate`.
4. Start the app with `npm run dev`.

Open [http://localhost:3000](http://localhost:3000).

## Verification

```bash
npm run lint
npm run typecheck
npm test
npm run test:coverage
npm run build
```

Coverage includes all `src` TypeScript files and enforces focused thresholds for
match-location serialization and notification email rendering. The
`npm run audit:plan` command writes reviewable remediation proposals; it does
not edit source files.

## Deployment

Production deployment to Vercel is configured through
[`.github/workflows/deploy-vercel.yml`](.github/workflows/deploy-vercel.yml).
See [`docs/deployment.md`](docs/deployment.md) for required GitHub environment
secrets, Vercel settings, and safe Prisma migration guidance. Do not run the
development seed script against production.
