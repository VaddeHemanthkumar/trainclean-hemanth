# SmartRail Clean Architecture

## 1. System Overview

SmartRail Clean uses a modular React + TypeScript single-page application paired with an Express + WebSocket (`ws`) server (`server.ts`) in local preview/demonstration environments, and complete AWS Amplify Gen 2 definitions (`amplify/`) for cloud deployment.

```
[ React 19 + Vite + Tailwind + Recharts SPA + /ws Client ]
                            |
           +----------------+----------------+
           |                                 |
[Demonstration / Local Runtime]     [AWS Amplify Gen 2 Cloud]
Express API (/api/*) + /ws          Amazon Cognito (RBAC Groups)
HybridAssignmentEngine (server/)    AWS AppSync + DynamoDB + Lambda
TrainProviderAdapter (NTES/3P/Demo) Amazon S3 (smartrailComplaintPhotos)
data/smartrail-db.json (v2 schema)  EventBridge / DynamoDB Transactions
```

## 2. Database & Domain Models

Defined in `amplify/data/resource.ts` (AppSync + DynamoDB) and mirrored in `src/types/smartrail.ts` (`schemaVersion: 2` in `server/store.ts`):

- **UserProfile**: `id`, `name`, `email`, `role` (`PASSENGER` | `STAFF` | `ADMIN`), `assignedZone`, `active`, `notificationPrefs`, `createdAt`.
- **StaffProfile**: `id`, `userId`, `staffType` (`ONBOARD` | `STATION`), `availability` (`ONLINE` | `OFFLINE` | `BUSY`), `assignedTrainNumbers`, `assignedCoaches`, `assignedStationCode`, `maximumActiveJobs`, `currentActiveJobs`, `locationSharingEnabled`, `consentUpdatedAt`.
- **Train & TrainRoute & Station**: Scheduled route stops (`stationCode`, `scheduledArrival`, `scheduledDeparture`, `haltMinutes`, `distanceKm`) and station cleaning capabilities (`stationTeamAvailability`, `eligibleForCleaningHalt`).
- **TrainRunningStatus**: `trainNumber`, `reportedCurrentStation`, `nextStation`, `expectedArrival`, `delayMinutes`, `source`, `lastUpdatedAt`, `dataFreshness` (`LIVE` | `CACHED` | `ESTIMATED` | `DEMONSTRATION` | `UNAVAILABLE`), `locationType` (`OFFICIAL_REPORTED` | `THIRD_PARTY_REPORTED` | `ESTIMATED_ROUTE` | `CONSENT_GPS` | `DEMONSTRATION` | `UNAVAILABLE`).
- **Complaint**: `id`, `complaintReference` (`SRC-YYYYMMDD-XXXXX`), `passengerId`, `ticketType`, `ticketClassLabel`, `trainNumber`, `journeyDate`, `coach`, `seatNumber`, `currentStation`, `nextStation`, `expectedArrival`, `trainStatusSource`, `trainLocationType`, `trainDataFreshness`, `issueCategory`, `description`, `photoKey`, `completionPhotoKey`, `priority`, `priorityOverridden`, `status` (13 statuses), `currentAssignmentId`, `assignedStaffId`, `assignedStaffName`, `assignmentType`, `resolutionNote`, `feedbackRating`, `feedbackComment`.
  - **Privacy Rule**: Raw PNR and UTS/RailOne numbers are validated strictly for format at submission time and intentionally excluded from persistent storage.
- **Assignment & AssignmentHistory**: Tracks individual timed offers (`PENDING`, `ACCEPTED`, `REJECTED`, `EXPIRED`, `CANCELLED`), expiry timestamps, match reason (`ONBOARD_SAME_COACH`, `ONBOARD_NEARBY_COACH`, `ONBOARD_TRAIN`, `STATION_FALLBACK`, `MANUAL_ADMIN`), and full immutable audit history.
- **OperationalConfig**: `offerTimeoutSeconds`, `maximumActiveJobsDefault`, `prioritizeSameCoach`, `enableStationFallback`, `autoEscalateOnNoStaff`, `activeTrainProvider`, `demonstrationMode`, `minimumStationHaltMinutes`.

## 3. Train Tracking Integration Layer (`server/trainProvider.ts`)

1. **OfficialNtesAdapter**: Connects via server-side `NTES_API_URL` and `NTES_API_KEY` when configured. Never scrapes HTML websites.
2. **ApprovedThirdPartyAdapter**: Connects via `RAILWAY_PROVIDER_URL` and `RAILWAY_PROVIDER_API_KEY` with per-minute rate limiting (`RAILWAY_PROVIDER_RATE_LIMIT_PER_MIN`).
3. **DemonstrationTrainProvider**: Uses seeded route schedules (`12627`, `12951`, `22436`, `12301`) clearly marked `dataFreshness: 'DEMONSTRATION'` and `locationType: 'DEMONSTRATION'`.
4. **Honest Unavailable Handling**: Unconfigured trains (e.g., `99999`) return `dataFreshness: 'UNAVAILABLE'`, `locationType: 'UNAVAILABLE'`, and `undefined` next station rather than inventing positions.

## 4. Hybrid Assignment Engine & Atomic Protection (`server/assignmentEngine.ts`)

- **Candidate Ranking**:
  1. `ONBOARD_SAME_COACH` (same train + exact coach)
  2. `ONBOARD_NEARBY_COACH` (same train + within 2 coaches, scored by coach adjacency and workload)
  3. `ONBOARD_TRAIN` (other onboard team on same train)
  4. `STATION_FALLBACK` (next eligible stations onward with `stationTeamAvailability === true`, `eligibleForCleaningHalt === true`, and sufficient `haltMinutes`)
- **Sequential Timed Offers**: Backend starts a `setTimeout` timer (`offerTimeoutSeconds`, default 30s). On expiry (`OFFER_EXPIRED`) or staff decline (`OFFER_REJECTED`), the engine immediately advances to the next eligible candidate. If all candidates are exhausted, the complaint becomes `UNASSIGNED` and notifies all active Admins.
- **Atomic Claim Lock**: `acceptOfferAtomically()` acquires a per-complaint mutex lock (`claimMutex`), verifies the offer is `PENDING`, not expired, not previously rejected, complaint is still `OFFERED_TO_STAFF`, and staff workload `< maximumActiveJobs`. In AWS production, `amplify/functions/assignment-processor/handler.ts` enforces the same guarantee via DynamoDB `TransactWriteItems` with `ConditionExpression`.

## 5. 13-Status Lifecycle & Real-Time WebSockets

Valid transitions (`VALID_STATUS_TRANSITIONS` in `src/types/smartrail.ts`):
`SUBMITTED` → `SEARCHING_FOR_STAFF` → `OFFERED_TO_STAFF` → `ASSIGNED` → `STAFF_PREPARING` → `STAFF_APPROACHING` → `CLEANING_IN_PROGRESS` → `COMPLETION_SUBMITTED` → `RESOLVED` (with `REJECTED`, `UNASSIGNED`, `ESCALATED`, `CANCELLED` states).

WebSocket server (`/ws` on port 3000) broadcasts `complaint:created`, `complaint:updated`, `offer:created`, `offer:updated`, and recipient-scoped `notification:created` events to Passenger, Staff, Admin, and Side-by-Side Demo clients in real time.

## 6. Cost & Scalability Model

- **Serverless Cloud Tier**: Cognito, AppSync, DynamoDB On-Demand, Lambda, and S3 scale dynamically from near-zero pilot cost within AWS Free Tier limits.
- **API Cost Guardrails**: Route caching and per-minute rate limits in `trainProvider.ts` protect external railway API quotas.
- **No Unconfigured Paid Messaging**: In-app WebSocket alerts are default; SES/SNS channels remain strictly opt-in behind explicit server credentials.
