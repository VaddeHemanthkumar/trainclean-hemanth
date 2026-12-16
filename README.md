# SmartRail Clean

> **Disclaimer:** SmartRail Clean is an independent prototype developed to improve railway cleanliness reporting. It is not an official Indian Railways application, nor is it operated, sponsored, or endorsed by Indian Railways or IRCTC.

## Overview

**SmartRail Clean** is a full-stack on-demand railway cleanliness service platform built for the **AWS Amplify Your Ideas Competition** (`#social-good`). It connects railway passengers across AC First Class, 2AC, 3AC, Sleeper, and General/Unreserved coaches with onboard cleaning personnel and station-based cleaning teams through live train running-status prediction, Rapido-style sequential timed offers, and transparent real-time WebSocket tracking.

## Problem Statement

Railway passengers frequently encounter hygiene issues mid-journey—unclean toilets, dirty coach floors, garbage, soiled seats/berths, overflowing dustbins, spilled food/liquids, and unclean washbasins—without knowing whom to contact, whether onboard staff are available, or when a station team can intervene at the next halt.

## Core Option C Capabilities

- **Train Running-Status & Next-Station Adapter Layer (`server/trainProvider.ts`)**:
  - Modular adapter hierarchy: **Official NTES Adapter** (`NTES_OFFICIAL`) → **Approved Third-Party Railway API Adapter** (`THIRD_PARTY`, rate-limited) → clearly labelled **Demonstration Train Provider** (`DEMONSTRATION`).
  - Returns explicit `UNAVAILABLE` location/freshness when no authoritative data or route exists—never scrapes HTML pages or fabricates GPS coordinates.
- **Hybrid Staff Assignment Engine (`server/assignmentEngine.ts`)**:
  - Matches eligible `ONLINE` staff within their `maximumActiveJobs` cap in strict priority order:
    1. **Onboard Same Coach** (`ONBOARD_SAME_COACH`)
    2. **Onboard Nearby Coach** (`ONBOARD_NEARBY_COACH`, weighted by coach adjacency and workload)
    3. **Onboard Same Train** (`ONBOARD_TRAIN`)
    4. **Next Eligible Station Cleaning Team Fallback** (`STATION_FALLBACK`, checking `stationTeamAvailability`, `eligibleForCleaningHalt`, and `minimumStationHaltMinutes`)
  - Dispatches **sequential timed offers** (default `30s`, configurable `5s–300s` by Admin) with backend-authoritative expiration timers and atomic claim locking (`claimMutex` + status/expiry/workload checks) preventing double assignment.
  - Escalates automatically (`UNASSIGNED` + Admin alert + full `AssignmentHistory`) if all eligible onboard and station teams decline or time out.
- **13-Status Service Lifecycle & State Machine**:
  - `SUBMITTED` → `SEARCHING_FOR_STAFF` → `OFFERED_TO_STAFF` → `ASSIGNED` → `STAFF_PREPARING` → `STAFF_APPROACHING` → `CLEANING_IN_PROGRESS` → `COMPLETION_SUBMITTED` → `RESOLVED` (plus `REJECTED`, `UNASSIGNED`, `ESCALATED`, `CANCELLED`).
  - Staff cannot bypass cleaning steps or mark a complaint `RESOLVED` directly without progressing through cleaning and completion submission.
- **Side-by-Side Live Demonstration Experience (`/demo`)**:
  - Desktop split-pane workbench (responsive single-role tabs on mobile) with a Role Switcher (`Side-by-Side Demo`, `Passenger App`, `Staff App`, `Admin App`), real WebSocket sync (`/ws`), staff identity switcher, live offer countdown timers, and one-tap step execution.
- **Privacy-First Passenger Reporting & Evidence**:
  - PNR and UTS/RailOne inputs perform format validation only and are **never stored** in the database.
  - Magic-byte validated image uploads (JPEG, PNG, WebP up to 5 MB) with completion-photo support.

## Technology Stack

- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS v4, Lucide React, Recharts
- **Real-Time Backend (Demonstration / Local Node Runtime)**: Express, `ws` WebSocket server (`/ws` on port 3000), `crypto.scryptSync` password hashing, HMAC-SHA256 Bearer tokens
- **AWS Cloud Backend (Production / Amplify Gen 2)**:
  - `amplify/auth/resource.ts` — Amazon Cognito User Pools (`PASSENGER`, `STAFF`, `ADMIN` groups)
  - `amplify/data/resource.ts` — AWS AppSync GraphQL + Amazon DynamoDB (including `Train`, `Station`, `TrainRoute`, `TrainRunningStatus`, `StaffProfile`, `Assignment`, `AssignmentHistory`, `OperationalConfig`, and atomic `claimOfferAtomically` mutation)
  - `amplify/functions/assignment-processor/` — AWS Lambda conditional DynamoDB transaction handler for atomic offer claiming
  - `amplify/storage/resource.ts` — Amazon S3 (`smartrailComplaintPhotos`)
  - `amplify.yml` — AWS Amplify Hosting CI/CD specification

## Local Installation, Testing & Running

```bash
npm install
cp .env.example .env
npm run dev
```

Open `http://localhost:3000` (and try the live workbench at `http://localhost:3000/demo`).

### Verification Commands

```bash
npm test         # Runs 6 multi-scenario tests covering 14 Option C & security cases
npm run lint     # TypeScript strict type-check (tsc --noEmit)
npm run build    # Vite production bundle
```

## Cost & Scalability Architecture

- **AWS Free Tier Compatibility (Prototype & Pilot)**:
  - **AWS Amplify Hosting**: Included Free Tier build minutes and bandwidth for small pilot traffic.
  - **Amazon Cognito**: Free Tier covers up to 50,000 Monthly Active Users (MAUs).
  - **Amazon DynamoDB & AWS Lambda**: On-demand billing + Free Tier (25 GB storage, 1M Lambda requests/month) keeps idle/pilot cost near `$0/month`.
  - **Amazon S3**: Pay-per-GB evidence storage with lifecycle expiration rules for resolved case photos.
- **External Railway Data Providers**:
  - **Official NTES Integration**: Zero scraping; requires an authorized institutional API agreement / partner key (`NTES_API_URL`, `NTES_API_KEY`).
  - **Approved Third-Party APIs**: Usage-billed per request; SmartRail Clean enforces `RAILWAY_PROVIDER_RATE_LIMIT_PER_MIN` and route caching (`5m–15m`) to prevent runaway API spend.
- **Optional External Notifications**:
  - In-app WebSocket notifications incur zero third-party messaging cost. Optional **Amazon SES** (email) and **Amazon SNS** (SMS) channels remain disabled by default until sender IDs and DLT templates are provisioned.

## Environment Variables

See `.env.example`:

- `VITE_APP_MODE`, `VITE_AWS_REGION`, `VITE_COGNITO_USER_POOL_ID`, `VITE_COGNITO_CLIENT_ID`, `VITE_APPSYNC_ENDPOINT`, `VITE_S3_BUCKET`
- `NTES_API_URL`, `NTES_API_KEY` (server-side only)
- `RAILWAY_PROVIDER_URL`, `RAILWAY_PROVIDER_API_KEY`, `RAILWAY_PROVIDER_RATE_LIMIT_PER_MIN` (server-side only)

## License

Licensed under the **Apache License 2.0**. See [LICENSE](./LICENSE).
