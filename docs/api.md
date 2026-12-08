# REST API Reference (`/api/v1`)

All endpoints return JSON and include an `x-correlation-id` header. Errors follow `{ error: { code, message, correlationId, details? } }`.

## System & Analytics
- `GET /api/v1/health` — Database latency and integration configuration status.
- `GET /api/v1/analytics` — Live platform stats (and user stats when authenticated).

## Authentication & Users
- `POST /api/v1/auth/register` — Register with Argon2id password hashing.
- `POST /api/v1/auth/login` — Authenticate and set HttpOnly `lf_session` cookie.
- `POST /api/v1/auth/logout` — Invalidate DB session and clear cookie.
- `GET /api/v1/auth/session` — Current authenticated user and profile.
- `POST /api/v1/auth/verify-email` — Verify email token.
- `POST /api/v1/auth/forgot-password` / `POST /api/v1/auth/reset-password`
- `GET /api/v1/auth/google` & `GET /api/v1/auth/google/callback` — Google OAuth 2.0.
- `GET, PATCH, DELETE /api/v1/users/me` — Profile, preferences, and account deletion.

## Items & Images
- `GET /api/v1/items` — Paginated search & filter (`q`, `itemType`, `categoryId`, `color`, `brand`, `lat`, `lng`, `radiusKm`, `sort`).
- `GET /api/v1/items/categories` — Active categories.
- `POST /api/v1/items/lost` & `POST /api/v1/items/found` — Create report (auth required).
- `GET, PATCH, DELETE /api/v1/items/[id]` — Detail, update (owner/admin), soft-remove.
- `POST /api/v1/images` — Multipart upload (magic-byte validated, Sharp WebP optimized).
- `GET /api/v1/images/[storageKey]` — Serve stored image.

## Matching, Verification, Recovery & Admin
- `GET /api/v1/matches`, `POST /api/v1/matches/run`, `PATCH /api/v1/matches/[id]`
- `GET, POST /api/v1/verifications`, `POST /api/v1/verifications/[id]/answers`, `POST /api/v1/verifications/[id]/review`
- `GET /api/v1/recoveries`, `GET /api/v1/recoveries/[id]`, `POST /api/v1/recoveries/[id]/schedule`, `POST /api/v1/recoveries/[id]/confirm`, `POST /api/v1/recoveries/[id]/dispute`
- `GET, POST /api/v1/conversations/[id]/messages`
- `GET, POST /api/v1/notifications`, `PATCH /api/v1/notifications/[id]`
- `POST /api/v1/reports`
- `GET /api/v1/admin/overview`, `PATCH /api/v1/admin/users/[id]`, `POST /api/v1/admin/categories`, `PATCH /api/v1/admin/reports/[id]`
