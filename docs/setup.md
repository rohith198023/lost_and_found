# Local Setup Guide

## Prerequisites
- Node.js 20+ (tested on Node 24)
- PostgreSQL 15+

## Steps
1. Copy `.env.example` to `.env` and configure `DATABASE_URL` and `SESSION_SECRET`.
2. Install dependencies:
   ```bash
   npm install
   ```
3. Run database migrations:
   ```bash
   npx prisma migrate dev
   ```
   For an existing database without Prisma migration history, back it up and verify
   its schema matches `20261208160000_initial` before baselining it with
   `npx prisma migrate resolve --applied 20261208160000_initial`. Do not mark the
   baseline as applied against a schema that has not been verified.
4. Seed development data (optional, dev-only):
   ```bash
   npm run db:seed
   ```
   Demo accounts created by seed:
   - Admin: `admin@lostfound.local` / `DetectiveDemo2026!`
   - Owner: `alex.owner@lostfound.local` / `DetectiveDemo2026!`
   - Finder: `sam.finder@lostfound.local` / `DetectiveDemo2026!`
5. Start the development server:
   ```bash
   npm run dev
   ```
6. Configure optional integrations:
   - AI: set `GEMINI_API_KEY` from Google AI Studio. Matching and verification retain deterministic/manual fallbacks if Gemini is unavailable.
   - Google sign-in: set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` with callback URL `http://localhost:3000/api/v1/auth/google/callback`.
   - Maps and geocoding: enable billing plus the Google Maps JavaScript API and Geocoding API, then set `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` (restrict to site referrers and Maps JavaScript API) and `GOOGLE_MAPS_SERVER_API_KEY` (restrict to the server and Geocoding API). Geoapify/OpenStreetMap remains the fallback if keys are missing or Google is unavailable.
