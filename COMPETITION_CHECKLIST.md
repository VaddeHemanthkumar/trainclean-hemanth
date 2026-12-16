# AWS Amplify Your Ideas Competition Checklist

**Selected Category:** Social Good (`#social-good`)

| Requirement | Status | Evidence / Notes |
| --- | --- | --- |
| Original full-stack application (React, TypeScript, Vite, Tailwind, Recharts, Express + WebSockets) | Completed | `src/`, `server.ts`, `server/`, `tests/` |
| Option C Train Tracking + Hybrid Onboard/Station Assignment Engine | Completed | `server/trainProvider.ts`, `server/assignmentEngine.ts`, `/demo` |
| AWS Amplify Gen 2 backend definitions (`auth`, `data`, `storage`, `functions`) | Completed (Code Ready) | `amplify/auth/resource.ts`, `amplify/data/resource.ts`, `amplify/storage/resource.ts`, `amplify/functions/assignment-processor/`, `amplify/backend.ts`, `amplify.yml` |
| Automated unit & integration tests passing | Completed (6/6 Passed) | `npm test` (`tests/assignment.test.ts`) |
| AWS Agent Toolkit / Amplify live provisioning | Not Executed Here | Not claimed; run `npx ampx sandbox` in your AWS environment before submission |
| Live AWS Amplify Hosting deployment & public URL | Pending User Deployment | Connect public GitHub repo in AWS Amplify Hosting using `amplify.yml` |
| Public GitHub Repository | Pending User Push | Push this project to a public GitHub repository |
| README.md & ARCHITECTURE.md updated | Completed | `/README.md`, `/ARCHITECTURE.md`, `/IMPLEMENTATION_STATUS.md` |
| OSI-approved License (Apache 2.0) | Completed | `/LICENSE` |
| Demo Video (< 3 minutes, `#AWSAmplifyCompetition`, mentions competition) | Pending User Recording | Record `/demo` side-by-side live dispatch walkthrough + `/admin` console |
| AWS Builder Center Article (500+ words, covers all 10 prompts) | Pending User Publication | Include cost & scalability section and links to live URL, repo, and video |
| Free Tier compliance & honest demo labelling | Completed | Clear Demonstration Mode banner, `DEMO DATA` / `UNAVAILABLE` train badges, zero fabricated railway or AWS claims |

## Remaining Ship-Gate Steps for Submission

1. Push repository to a public GitHub repository and verify `LICENSE` (Apache-2.0) and `README.md`.
2. Deploy via **AWS Amplify Hosting** (`amplify.yml`) inside your AWS Free Tier account and confirm the public `*.amplifyapp.com` URL loads cleanly.
3. Record and publish the `< 3 minute` public demo video starting its description with `#AWSAmplifyCompetition`.
4. Publish the `500+ word` AWS Builder Center article with `#social-good` and links to the live app, GitHub repo, and demo video.
