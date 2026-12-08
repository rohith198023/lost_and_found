# Security Engineering

## Authentication & Sessions
- **Argon2id**: Passwords hashed with `argon2.argon2id` (`memoryCost: 65536`, `timeCost: 3`, `parallelism: 1`).
- **Session Management**: Opaque 256-bit tokens hashed with SHA-256 in PostgreSQL; delivered via `HttpOnly`, `SameSite=Lax`, `Secure` (in production) cookies.
- **Google OAuth**: CSRF `state` cookie verified via `crypto.timingSafeEqual`.

## Authorization
- Backend RBAC (`USER`, `ADMIN`) and ownership checks enforced inside `withApiHandler` and domain services.
- Private item details (`privateDetails`, `expectedHintPrivate`) are stripped from public responses.
- Public item responses expose only approximate coordinates (rounded to two decimal places) and city/region/country; exact coordinates, address text, and storage details are limited to the owner or an admin.
- Conversations are strictly restricted to `claimantId`, `finderId`, and `ADMIN`.

## Input, File & AI Security
- **Zod Validation**: All request bodies and query parameters validated server-side.
- **File Uploads**: Magic-byte verification (JPEG/PNG/WebP) + MIME match + size cap + Sharp re-encoding to WebP (strips EXIF/GPS metadata and neutralizes polyglot files).
- **Prompt Injection Defense**: Untrusted user text is sanitized and wrapped in `<untrusted_data>` delimiters; all Gemini JSON outputs are validated with Zod schemas; AI recommendations never bypass human/admin confirmation for uncertain cases.
- **Rate Limiting & Redaction**: Sliding-window rate limiting on auth, uploads, matching, and messaging; sensitive keys are automatically redacted from structured logs.
