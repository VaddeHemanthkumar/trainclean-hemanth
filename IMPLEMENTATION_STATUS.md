# Implementation Status

## Already Implemented & Preserved

- **Core SmartRail Clean Platform**:
  - Landing Page (`/`), 5-Step Passenger Complaint Wizard (`/report`) with PNR/UTS format checks (raw numbers never persisted), QR payload prefill, category classification, and magic-byte validated JPEG/PNG/WebP image upload
  - Passenger History & Notifications (`/history`), Profile (`/profile`), Auth (`/auth`) with `scrypt` password hashing and HMAC-SHA256 Bearer tokens
  - Role-based Staff & Admin workspaces (`/staff`, `/staff/complaints/:id`, `/admin`, `/admin/staff`, `/admin/analytics`) with CSV export and Recharts analytics
  - AWS Amplify Gen 2 base resources (`amplify/auth/resource.ts`, `amplify/storage/resource.ts`, `amplify/backend.ts`, `amplify.yml`)

## Upgraded & Added (Option C Upgrade)

- **Train Running-Status & Next-Station Adapter (`server/trainProvider.ts`)**:
  - `OfficialNtesAdapter`, `ApprovedThirdPartyAdapter`, `DemonstrationTrainProvider`, and explicit `UNAVAILABLE` handling for unknown/unconfigured trains.
  - Live `TrainStatusCard` integrated directly into Step 2 of `/report`, `/track`, and `/demo`.
- **Hybrid Rapido-Style Assignment Engine (`server/assignmentEngine.ts`)**:
  - Priority matching (`ONBOARD_SAME_COACH` → `ONBOARD_NEARBY_COACH` → `ONBOARD_TRAIN` → `STATION_FALLBACK`)
  - Sequential timed offers (`30s` default, configurable `5s–300s`), backend timeout auto-advancement, `UNASSIGNED` + Admin escalation on exhaustion, and `claimMutex` atomic accept locking.
- **13-Status State Machine & Real-Time WebSockets (`server.ts`, `src/hooks/useRealtimeSocket.ts`)**:
  - Enforces strict transition validation across all 13 statuses; staff cannot skip cleaning or jump directly to `RESOLVED`.
  - Real-time `/ws` server attached to port 3000 HTTP server pushing live complaint, offer, and notification events.
- **Upgraded Role Interfaces & New Pages**:
  - `TrackComplaintPage` (`/track`): 9-milestone visual timeline, live WebSocket auto-refresh, `TrainStatusCard`, `AssignmentHistory` audit log, passenger resolution confirmation, and cancel action.
  - `StaffDashboardPage` & `StaffComplaintDetailPage`: Online/Busy/Offline toggle, consent-based location sharing toggle, live timed offer cards with countdown & Accept/Reject, and step-by-step job progression + completion photo upload.
  - `AdminDashboardPage`, `AdminStaffPage`, `AdminNetworkPage` (`/admin/network`): Live active offer monitoring, manual/hybrid re-dispatch, audit logs, staff onboard/station team editing, train/station halt rules, and operational rules config.
  - `SideBySideDemoPage` (`/demo`): Role Switcher (`Side-by-Side Demo`, `Passenger App`, `Staff App`, `Admin App`) running both Passenger and Staff views simultaneously against the live backend & WebSocket server.
- **AWS Amplify Gen 2 Schema Upgrade (`amplify/data/resource.ts`, `amplify/functions/assignment-processor/`)**:
  - Added `Train`, `Station`, `TrainRoute`, `TrainRunningStatus`, `StaffProfile`, `Assignment`, `AssignmentHistory`, `OperationalConfig`, 13-status enum, and conditional DynamoDB transaction Lambda blueprint.

## Pending Cloud Provisioning (Requires External Credentials)

- Provisioning AWS Cognito, AppSync, DynamoDB, Lambda, and S3 in an AWS account (`npx ampx sandbox` or Amplify Hosting via `amplify.yml`).
- Connecting live `NTES_API_URL` / `NTES_API_KEY` or `RAILWAY_PROVIDER_URL` / `RAILWAY_PROVIDER_API_KEY` for production Indian Railways status feeds.
- Configuring Amazon SES / SNS sender credentials if email or SMS notifications are enabled beyond in-app alerts.

## Automated Testing Results (`npm test`)

Executed `npx tsx --test tests/assignment.test.ts` against an isolated server & database instance (`6/6` test suites passed):

1. Request submission (`12627`, Coach `S4`), demonstration labelling, same-coach offer dispatch (`usr-staff-1`), atomic accept, passenger tracking & WebSocket `complaint:updated` delivery — **PASSED**
2. Offer rejection (`REJECTED` logged), nearby-coach sequential fallback, rejected-offer re-claim blocked (`409`), and concurrent double-accept protection (`200` + `409`) — **PASSED**
3. Backend `5s` offer timeout expiration (`OFFER_EXPIRED` logged), expired-offer accept blocked (`409`), and automatic advance to next eligible staff — **PASSED**
4. Onboard staff `OFFLINE` -> next-station fallback (`STATION_FALLBACK` at `VGLJ`) -> all exhausted -> `UNASSIGNED` + Admin escalation notification — **PASSED**
5. Strict status state machine blocking invalid staff jumps (`ASSIGNED` -> `RESOLVED` `400`, premature `COMPLETION_SUBMITTED` `400`) and full valid progression to passenger `confirm-resolved` (`RESOLVED`) — **PASSED**
6. Role authorization boundaries (`401`/`403`), cross-passenger & cross-staff data isolation, and honest `UNAVAILABLE` train status (`99999`) — **PASSED**
