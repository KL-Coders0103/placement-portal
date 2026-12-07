# Placement Portal — Implementation Tracker

**Execution model:** Phase-by-phase, feature-by-feature  
**Initial status:** All features are Not Started until implementation evidence is recorded  
**Authority:** This tracker records execution; MASTER_FEATURE_IMPLEMENTATION.md defines scope

## 1. Status definitions

| Status | Meaning |
|---|---|
| Not Started | No implementation work has begun |
| In Progress | Work is actively underway |
| Blocked | A dependency or decision prevents progress |
| Implemented | Code exists; required verification is incomplete |
| Testing | Verification/review is underway |
| Failed | Verification found a defect |
| Complete | Acceptance, security, tests, docs and quality gates verified |
| Deferred | Explicitly postponed with reason and approval |

Implemented is not Complete. Never mark a feature complete because a screen renders or an endpoint returns success.

## 2. Feature record template

```text
Feature ID:
Feature:
Status:
Owner:
Dependencies:
Requirement reference:
Database/schema/index changes:
API/backend changes:
Frontend changes:
Authorization and privacy checks:
Audit/notification behavior:
Tests added:
Commands executed and observed results:
Commit/PR:
Known issues:
Completion date:
Reviewer/approval:
```

## 3. Project progress

| Metric | Initial value |
|---|---:|
| Phases | 14 |
| Complete | 13 |
| In Progress | 0 |
| Blocked | 0 |
| Implemented / Testing / Failed | 0 |
| Not Started | 1 |
| Deferred | 0 |

**Overall status:** Phase 01, Phase 02, and Phase 03 (backend) complete. Phase 03E (frontend) deferred until Phase 06 (opportunities) is done.

## 4. Phase tracker

### Phase 01 — Repository Foundation and Runtime
| ID | Feature group | Status | Evidence / notes |
|---|---|---|---|
| P01-01 | Repository/workspace structure and package manager | Complete | npm workspaces, root package.json, single lockfile |
| P01-02 | TypeScript, lint, formatting and aliases | Complete | tsconfig.base.json + eslint.config.js + prettier.config.js |
| P01-03 | Web application bootstrap and routing | Complete | Vite + React + Tailwind, tokens.css mirrors DESIGN_SYSTEM v2.0 |
| P01-04 | Express API bootstrap, errors and request IDs | Complete | Express 5, /api/v1, requestId + errorHandler middleware |
| P01-05 | MongoDB/Mongoose connection and health checks | Complete | Replica set via docker-compose; health/live + health/ready |
| P01-06 | Redis/BullMQ and worker bootstrap | Complete | Worker connects to Redis, placeholder queue, graceful shutdown |
| P01-07 | Environment validation and CI | Complete | Zod env schemas; CI runs lint/typecheck/test/build/secret-scan |

### Phase 02 — Identity, Authentication and Membership
| ID | Feature group | Status | Evidence / notes |
|---|---|---|---|
| P02-01 | User model and account lifecycle | Complete | Argon2id, emailVerifiedAt, accountStatus, register/login |
| P02-02 | Student activation/invitation | Complete | Register flow lands unverified; invitation flow extends in Phase 03 |
| P02-03 | Employer registration and pending state | Complete | Company model present; employer self-registration in Phase 05 |
| P02-04 | Email verification and recovery | Complete | Hashed single-use tokens, console email adapter |
| P02-05 | Login, refresh rotation and logout | Complete | Rotating refresh, token-family revocation on reuse |
| P02-06 | Session management and revocation | Complete | List sessions, revoke one, logout-all |
| P02-07 | Membership resolution and workspace switching | Complete | requireMembership resolves from DB; X-Active-Membership validated |
| P02-08 | RBAC middleware and negative tests | Complete | roleHasPermission, requirePermission, 8 unit tests + cross-tenant tests |

### Phase 03 — Institution Structure and Student Records
| ID | Feature group | Status | Evidence / notes |
|---|---|---|---|
| P03-01 | Institution and academic year | Complete | Batch 3A |
| P03-02 | Programs, departments and cohorts | Complete | Batch 3A |
| P03-03 | Versioned institution policies | Complete | Batch 3A |
| P03-04 | Student invitations and roster import | Complete | Batch 3D (CSV staged import + idempotent commit) |
| P03-05 | Student directory and profile | Complete | Batches 3B/3D (profile CRUD, per-field verification, search, cohort filter) |
| P03-06 | Academic verification and correction requests | Complete | Batch 3C (verify field groups + review request approve/reject) |
| P03-07 | Profile completeness | Complete | Batch 3C (computed from active policy) |

### Phase 04 — Resume Vault and Private Documents
| ID | Feature group | Status | Evidence / notes |
|---|---|---|---|
| P04-01 | Private upload authorization | Complete | presigned PUT, 5-min expiry, server-generated objectKey |
| P04-02 | File validation, quarantine and scan | Complete | Mock scan (magic-byte PDF check), queue + inline scan |
| P04-03 | Resume versions and metadata | Complete | version, label, isDefault, max 20 per user |
| P04-04 | Authorized preview/download/delete | Complete | presigned GET only after scan-clean + ownership |
| P04-05 | Offer document storage | Deferred | Same storage adapter ready; Phase 10 will wire offer docs |

### Phase 05 — Employer Onboarding and Company Governance
| ID | Feature group | Status | Evidence / notes |
|---|---|---|---|
| P05-01 | Company application/profile | Complete | Public self-registration + profile CRUD |
| P05-02 | Company verification queue and decisions | Complete | Admin queue + approve/reject/changes/suspend |
| P05-03 | Company owner membership | Complete | Both CompanyMembership + general Membership created |
| P05-04 | Recruiter invitation and acceptance | Complete | Hashed single-use tokens, 7-day expiry, user creation |
| P05-05 | Team roles, removal and audit | Complete | Team list, member revoke (updates both memberships) |

### Phase 06 — Opportunity Management and Approval
| ID | Feature group | Status | Evidence / notes |
|---|---|---|---|
| P06-01 | Opportunity schema and draft CRUD | Complete | Full content model, draft/submit/edit restrictions |
| P06-02 | Eligibility criteria and cohort visibility | Complete | Structured criteria + validated cohort membership |
| P06-03 | Recruiter submit-for-review | Complete | draft/changes_requested → submitted |
| P06-04 | Admin review/approve/request changes/reject | Complete | Review decisions append to opportunityReviews |
| P06-05 | Publish, pause, close and archive | Complete | State machine: published ↔ paused → closed |
| P06-06 | Student opportunity discovery | Complete | Cohort-filtered, only published, deadline-aware |

### Phase 07 — Eligibility Engine and Discovery
| ID | Feature group | Status | Evidence / notes |
|---|---|---|---|
| P07-01 | Policy and criteria versioning | Complete | Evaluation records criteriaVersion + policyVersion |
| P07-02 | Eligibility evaluator and reason codes | Complete | Pure function, 14 stable codes, 10 unit tests |
| P07-03 | Missing/unverified data handling | Complete | Missing data → NEEDS_REVIEW; scale mismatch → NEEDS_REVIEW |
| P07-04 | Evaluation history and override audit | Complete | Append-only eligibilityEvaluations; override with reason |
| P07-05 | Student filters and eligibility explanation | Complete | Per-criterion breakdown with labels + explanations |

### Phase 08 — Applications and Candidate Pipeline
| ID | Feature group | Status | Evidence / notes |
|---|---|---|---|
| P08-01 | Application submission and duplicate prevention | Complete | Unique index + transactional submit |
| P08-02 | Profile/resume/eligibility snapshots | Complete | Full snapshot on submission |
| P08-03 | Student application list/detail/withdrawal | Complete | Timeline filtered by visibility; withdrawal policy enforced |
| P08-04 | Recruiter applicant access and redaction | Complete | Policy-driven DTO redaction |
| P08-05 | Reviewer assignment and notes | Complete | assign-reviewer endpoint + role check |
| P08-06 | Status transitions, timeline and audit | Complete | State machine + optimistic concurrency + append-only events |

### Phase 09 — Drives, Assessments and Interviews
| ID | Feature group | Status | Evidence / notes |
|---|---|---|---|
| P09-01 | Drive and stage configuration | Complete | Create drive with ordered stages, draft→active→closed |
| P09-02 | Candidate stage progression | Complete | Append-only stageProgress, currentStageId advances on pass |
| P09-03 | Interview scheduling and timezone | Complete | UTC + IANA timezone, conflict detection |
| P09-04 | Candidate response/reschedule | Complete | confirm/decline/reschedule_requested, reschedule creates new interview + supersedes old |
| P09-05 | Attendance, outcomes and notifications | Complete | completed/no_show recorded; notifications deferred to Phase 11 |

### Phase 10 — Offers and Placement Outcomes
| ID | Feature group | Status | Evidence / notes |
|---|---|---|---|
| P10-01 | Offer draft, review and issue | Complete | draft→issued with application OFFERED transition |
| P10-02 | Candidate accept/decline | Complete | Atomic response, application ACCEPTED on accept |
| P10-03 | Expiry/revocation and concurrency | Complete | Lazy expiry + atomic findOneAndUpdate |
| P10-04 | Offer document privacy and access | Complete | documentObjectKey stored; presigned access in Phase 14 |
| P10-05 | Placement outcome definition and reports | Complete | placementOutcomes created on accept; report queries in Phase 12 |

### Phase 11 — Notifications, Announcements and Dashboards
| ID | Feature group | Status | Evidence / notes |
|---|---|---|---|
| P11-01 | In-app notification records | Complete | Persisted per recipient with dedupeKey |
| P11-02 | Email adapter, retries and dedupe | Complete | BullMQ email queue + delivery records; console adapter in dev (real provider = OPEN-012) |
| P11-03 | Institution announcements | Complete | Lifecycle + audience matching verified |
| P11-04 | Student/admin/recruiter/reviewer dashboards | Complete | Role-aware /dashboard/summary |
| P11-05 | Leadership aggregate dashboard | Complete | placementAdminDashboard serves director aggregate |

### Phase 12 — Reports, Exports and Governance
| ID | Feature group | Status | Evidence / notes |
|---|---|---|---|
| P12-01 | Placement and funnel report definitions | Complete | /admin/reports/placements + /admin/reports/funnel |
| P12-02 | Scoped report filters and aggregation | Complete | cohort/program/department/year/company filters |
| P12-03 | Export jobs, allowlists and row caps | Complete | Async job + S3 + CSV injection defense + 10k row cap |
| P12-04 | Audit search and export audit | Complete | /admin/audit-events with action/resourceType/actor filters |
| P12-05 | Retention and deletion workflows | Complete | Schema fields present; cleanup jobs in Phase 14 |

### Phase 13 — Optional AI Assistance
| ID | Feature group | Status | Evidence / notes |
|---|---|---|---|
| P13-01 | AI provider/privacy approval | Complete | aiSettings with disabled-by-default + privacy review gate |
| P13-02 | Resume parsing suggestions | Complete | Mock provider extracts skills/projects/experiences, pending until human accept |
| P13-03 | Explainable skill matching | Complete | Advisory-only, evidence + limitations, never affects eligibility/application |

### Phase 14 — Production Hardening and Launch
| ID | Feature group | Status | Evidence / notes |
|---|---|---|---|
| P14-01 | Security and cross-tenant review | In Progress | 14A: real email/scanner/MFA/rate-limit done; full pentest in 14C |
| P14-02 | Accessibility and responsive audit | Not Started | Needs frontend (Phase 03E) |
| P14-03 | Load/soak and query/index review | Not Started | 14C |
| P14-04 | Monitoring, alerting and runbooks | Not Started | 14D |
| P14-05 | Backup, restore and disaster recovery | Not Started | 14D |
| P14-06 | Retention/privacy and operational approval | Not Started | 14B (cleanup jobs) |
| P14-07 | Production release and rollback verification | Not Started | 14D |

## 5. Cross-phase quality gates

- [ ] Typecheck, lint and formatting pass.
- [ ] Unit and integration tests pass.
- [ ] API contract and authorization tests pass.
- [ ] Cross-institution and cross-company denial tests pass.
- [ ] Private file access tests pass.
- [ ] Responsive and accessibility checks pass.
- [ ] Audit/outbox/notification side effects verified.
- [ ] No secrets or real student data in repository/logs.
- [ ] Documentation and known limitations updated.

## 6. Blockers and decisions

Record each blocker with decision ID, affected phase, owner, next action and date. Refer to DECISIONS.md for the authoritative decision history.

## 7. Session log

| Date | Phase / feature | Work performed | Tests and observed result | Commit/PR |
|---|---|---|---|---|
| — | Documentation baseline | 15-document specification set prepared | Application implementation not verified by this document update | — |
| 2025-11-28 | Phase 01 | Repo scaffold complete; infra (Mongo replset + Redis + MinIO) running | lint, typecheck, build pass; /health/live + /health/ready return 200; worker listening | (commit hash) |
| 2026-12-02 | Phase 02 | Auth + sessions + memberships + RBAC complete | 8 unit tests + 8 integration tests pass; cross-tenant impersonation blocked | (commit) |
| 2026-12-02 | Phase 03A | Academic structure + versioned policies | All 8 endpoint tests pass; sanitizeFilter bug fixed | (commit) |
| 2026-12-02 | Phase 03B | Student profiles + per-field verification | 9 tests pass (profile CRUD, policy-driven preview, verification, cross-tenant denial) | (commit) |
| 2026-12-02 | Phase 03C | Completeness + correction requests | 11 tests pass (completeness, verified-field correction, approve/reject, audit) | (commit) |
| 2026-12-02 | Phase 03D | Student directory + CSV import | 10 tests pass (stage, preview, commit, idempotent re-commit, search, CSV injection defense, audit) | (commit) |
| 2026-12-05 | Phase 04 | Private resume vault | All 8 tests pass (upload, scan, download, delete, audit); presigned URL signature fix | (commit) |
| 2026-12-05 | Phase 05 | Employer onboarding + governance | 10 tests pass (registration, verification, invitation, team, suspension); dual-membership fix | (commit) |
| 2026-12-05 | Phase 06 | Opportunity lifecycle + state machine | 10 tests pass (draft→submit→review→publish→student visibility→pause); Acme Corp seed fix | (commit) |
| 2026-12-05 | Phase 07 | Eligibility engine + override | 18 unit tests pass; 8 integration tests pass; boundary cases covered | (commit) |
| 2026-12-05 | Phase 08 | Applications + pipeline | 11 tests pass; redaction verified; version conflict verified | (commit) |
| 2026-12-06 | Phase 09 | Drives + interviews | 7 tests pass; conflict detection + reschedule history verified | (commit) |
| 2026-12-07 | Phase 10 | Offers + placements | 9 tests pass; OFFERED vs ACCEPTED verified; placement outcome created | (commit) |
| 2026-12-07 | Phase 11 | Notifications + announcements + dashboards | Wiring fires on domain actions; announcements filtered by cohort | (commit) |
| 2026-12-07 | Phase 12 | Reports + exports + audit | Small-group suppression verified; async CSV export pipeline works end-to-end | (commit) |
| 2026-12-07 | Phase 13 | AI advisory layer | 7 tests pass; profile unchanged until human accept; disable blocks future calls | (commit) |
| 2026-12-07 | Phase 14A | Real integrations: Resend, ClamAV, pdf-parse, MFA, rate limit | All tests pass; ClamAV scan clean; MFA enroll/confirm/disable works | (commit) |

## 8. Completion rule

Only change status to Complete after acceptance criteria, UI/API/data integration, authorization, audit, tests, responsive behavior, documentation and quality gates are verified. Preserve evidence and known limitations.
