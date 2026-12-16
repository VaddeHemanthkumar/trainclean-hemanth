# SmartRail Clean — Frontend-Only Deployment & Backend Connection Guide

> **Note:** SmartRail Clean is an independent cleanliness-service prototype and is not affiliated with Indian Railways or IRCTC.  
> Recommended AWS Region for India: **Asia Pacific (Mumbai) — `ap-south-1`** (or **Hyderabad — `ap-south-2`**).

This document focuses **strictly on the Frontend (`src/` + `dist/`)**, how to deploy the frontend cleanly, and how to connect it to your own **AWS Lambda, API Gateway, WebSocket API, and Database** endpoints.

---

## 1. Frontend Build & Static Output

The frontend is a standalone **React 19 + TypeScript + Vite + Tailwind CSS v4 + Recharts** Single Page Application (SPA).

```bash
npm ci
npm run lint
npm run build
```

Running `npm run build` outputs the static frontend bundle into **`dist/`** (`index.html` + hashed JS/CSS assets + generated images).

---

## 2. Frontend Environment Variables (`.env` / Hosting Console)

Before building the frontend, set these environment variables in your AWS Amplify Hosting / S3 + CloudFront build pipeline so the frontend calls your backend APIs instead of relative same-origin paths:

| Variable | Purpose | Example |
| --- | --- | --- |
| `VITE_API_BASE_URL` | Base URL of your AWS API Gateway / Lambda REST endpoints (leave blank for same-origin `/api/*`) | `https://abc123.execute-api.ap-south-1.amazonaws.com/prod` |
| `VITE_WS_URL` | WebSocket endpoint for live updates (`useRealtimeSocket.ts`) | `wss://xyz789.execute-api.ap-south-1.amazonaws.com/prod` |
| `VITE_APP_MODE` | Optional mode flag (`demo` or `amplify`) | `amplify` |

> **Security Tip:** Never put database credentials, AWS secret keys, or Railway API keys (`NTES_API_KEY`, `RAILWAY_PROVIDER_API_KEY`) in any `VITE_*` variable—keep those strictly inside your Lambda environment variables.

---

## 3. Frontend-Only Hosting Setup (`amplify.yml` & SPA Routing)

`amplify.yml` in the root folder is configured for **Frontend-Only Deployment**:

- **Pre-build**: `npm ci --cache .npm --prefer-offline`
- **Build**: `npm run build`
- **Artifact directory**: `dist`

### Required SPA Rewrite Rule (Important for Direct Links)

Because SmartRail Clean uses client-side routes (`/demo`, `/report`, `/track/:ref`, `/history`, `/staff`, `/staff/complaints/:id`, `/admin`, `/admin/staff`, `/admin/network`, `/admin/analytics`), configure this **Rewrite / Redirect** rule in AWS Amplify Hosting (or CloudFront custom error response):

- **Source address**: `</^[^.]+$|\.(?!(css|gif|ico|jpg|js|png|txt|svg|woff|woff2|ttf|map|json|webp)$)([^.]+$)/>`
- **Target address**: `/index.html`
- **Type**: `200 (Rewrite)`

---

## 4. Backend API Contract Expected by the Frontend (`src/services/api.ts`)

All frontend HTTP calls go through **`src/services/api.ts`** (sending `Authorization: Bearer <token>` when signed in), and real-time socket events go through **`src/hooks/useRealtimeSocket.ts`**. Your Lambda / API Gateway handlers should expose these routes and enable CORS for your frontend domain:

### System & Train Status
- `GET /api/system/status` → `{ mode, awsConfigured, demoModeNotice, providerStatus, notificationChannels }`
- `GET /api/trains/status?trainNumber=<num>&journeyDate=YYYY-MM-DD` → `{ trainStatus }`
- `GET /api/trains` → `{ trains, routes, stations }`

### Auth & Profile
- `POST /api/auth/register` → `{ token, user }`
- `POST /api/auth/login` → `{ token, user }`
- `POST /api/auth/demo-login` *(optional; only if demonstration login is kept enabled)* → `{ token, user }`
- `GET /api/auth/me` → `{ user }`
- `PATCH /api/auth/profile` → `{ user }`

### Categories, Evidence Uploads & Voice-to-Text
- `GET /api/categories` → `{ categories }`
- `POST /api/categories` (Admin) → `{ category }`
- `PATCH /api/categories/:id` (Admin) → `{ category }`
- `POST /api/uploads` → `{ photoKey }` *(can return either a filename key served via `/api/uploads/:key` or a full `https://` S3/CloudFront URL)*
- `POST /api/voice/transcribe` *(optional for AI speech transcription; Browser Live Mic works client-side when unconfigured)* → `{ text, model, languageHint }`

### Passenger Service Requests & Tracking
- `POST /api/complaints` → `{ complaint, updates, assignments, assignmentHistory, trainStatus, activeOffer }`
- `GET /api/complaints/track/:reference` → `{ complaint, updates, assignments, assignmentHistory, trainStatus }`
- `POST /api/complaints/track/:reference/confirm-resolved` → `{ complaint, updates }`
- `POST /api/complaints/track/:reference/cancel` → `{ complaint, updates }`
- `POST /api/complaints/track/:reference/feedback` → `{ complaint }`
- `GET /api/complaints/my` → `{ complaints }`
- `GET /api/notifications` → `{ notifications }`
- `PATCH /api/notifications/:id/read` → `{ notification }`

### Cleaning Staff Operations & Timed Offers
- `GET /api/staff/profile` → `{ profile }`
- `PATCH /api/staff/profile` (`availability`, `locationSharingEnabled`) → `{ profile }`
- `GET /api/staff/offers` → `{ pendingOffers, rejectedOrExpired }`
- `POST /api/staff/offers/:assignmentId/accept` → `{ complaint, assignment, updates }`
- `POST /api/staff/offers/:assignmentId/reject` → `{ rejected, nextOffer }`
- `GET /api/staff/complaints` → `{ complaints }`
- `GET /api/staff/complaints/:id` → `{ complaint, updates, assignmentHistory }`
- `PATCH /api/staff/complaints/:id/status` → `{ complaint, updates, assignmentHistory }`

### Administrator Operations & Configuration
- `GET /api/admin/overview` → `{ overview }`
- `GET /api/admin/complaints` → `{ complaints, assignments, assignmentHistory }`
- `PATCH /api/admin/complaints/:id` → `{ complaint, updates, assignmentHistory }`
- `GET /api/admin/staff` → `{ users, staffProfiles }`
- `POST /api/admin/staff` → `{ user, staffProfile }`
- `PATCH /api/admin/staff/:id` → `{ user, staffProfile }`
- `GET /api/admin/network` → `{ trains, routes, stations, config, providerStatus }`
- `POST /api/admin/trains` → `{ train }`
- `POST /api/admin/stations` → `{ station }`
- `PATCH /api/admin/stations/:code` → `{ station }`
- `PATCH /api/admin/config` → `{ config }`
- `GET /api/admin/export` → CSV stream (`text/csv`)

### WebSocket Events Expected (`VITE_WS_URL`)
When connected, the frontend listens for JSON frames with `{ type, complaintId?, staffId?, userId?, payload?, timestamp? }`:
- `complaint:created`
- `complaint:updated`
- `offer:created`
- `offer:updated`
- `notification:created`
