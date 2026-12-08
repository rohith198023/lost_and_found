# Architecture — The Lost & Found Detective

## Overview
The Lost & Found Detective is built as a **modular monolith** using **Next.js 16 (App Router)**, **TypeScript (strict mode)**, **PostgreSQL**, and **Prisma ORM**, with clean module boundaries ready for future service extraction.

## Layered Module Boundaries
- **Presentation (`src/app/`, `src/components/`)**: Server and Client Components using a dark-first SaaS design system with accessibility-focused components; current automated WCAG 2.2 AA coverage is limited to public and authentication routes.
- **API & Middleware (`src/app/api/v1/`, `src/server/middleware/`)**: Versioned REST endpoints wrapped by `withApiHandler` for correlation IDs, PostgreSQL-backed fixed-window rate limiting, session authentication, role/ownership authorization, and centralized error handling.
- **Domain Modules (`src/server/modules/`)**:
  - `auth` — Argon2id registration/login, DB-backed sessions, email verification, password reset, Google OAuth 2.0.
  - `items` — Lost/Found item reporting, private field redaction, search/filtering, async AI enrichment job tracking.
  - `matching` — Multi-signal weighted matching engine (`v1.2.0`) with duplicate prevention and evidence persistence.
  - `verification` — Stateful agentic ownership verification workflow with mandatory human/admin escalation for uncertain cases.
  - `recovery` — Handover scheduling, dual-party confirmation, dispute creation.
  - `conversations` — Authorized, recovery-scoped private messaging.
  - `notifications` — Deduplicated in-app and email notifications respecting user preferences.
  - `audit` — Immutable audit log recording user, admin, system, and AI agent actions.
- **External Integrations (`src/server/integrations/`)**:
  - `IAIIntelligenceProvider` -> `GeminiIntelligenceProvider` (`@google/genai`)
  - `ILocationProvider` -> `GoogleMapsLocationProvider` (Google Maps Geocoding with Geoapify/OpenStreetMap fallback)
  - `IStorageProvider` -> `LocalSecureStorageProvider` (with Sharp WebP optimization & EXIF stripping)
  - `IEmailProvider` -> `ResendEmailProvider`

The map UI uses Google Maps JavaScript when its restricted browser key is configured; it falls back to Leaflet/OpenStreetMap when Google Maps is unavailable.
