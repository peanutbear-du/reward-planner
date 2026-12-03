# Reward Planner — BACKLOG.md

> Version: v0.1  
> Rule: implement one ticket at a time.  
> Status legend: `TODO` / `IN PROGRESS` / `DONE`

---

# Stage Gates

## Gate A — Today usable

User can:

- sign in
- create Tasks
- create a Today plan
- commit Initial Snapshot
- complete / uncomplete Tasks
- see accurate Daily completion

## Gate B — Daily → Wish loop stable

User can:

- qualify a day
- receive +1
- create/start a Wish
- see Wish progress
- handle reward reversal
- handle overflow / Pending

## Gate C — Project → Milestone → Wish

User can:

- create Project
- create Milestones
- assign reward
- complete Milestone
- receive reward
- see Project activity

## Gate D — Week planning

User can:

- manage Weekly Pool
- assign date/time
- see Tasks and Calendar Events
- move items without duplication

## Gate E — History / Review

User can:

- view Month
- view Day Review
- view Month/Year Review
- preserve historical truth

## Gate F — Desktop / Widget

User can:

- run Tauri app
- use Widget
- receive reminder
- interact with Today from Widget

## Gate G — Mobile

Core workflows available in Expo app.

---

# M0 — Project Foundation

## RP-M0-01 — Initialize pnpm workspace

Status: DONE

Goal:

Create the monorepo foundation.

Requirements:

- root `package.json`
- `pnpm-workspace.yaml`
- TypeScript baseline
- workspace scripts
- no Turborepo

Acceptance Criteria:

- `pnpm install` succeeds
- root scripts can run package-level commands
- repository structure matches TECH_SPEC

Do Not:

- create `apps/web`
- add unrelated tooling

---

## RP-M0-02 — Create Desktop browser shell

Status: DONE

Goal:

Create `apps/desktop` as React + Vite + TypeScript.

Acceptance Criteria:

- app runs in browser
- minimal app shell renders
- no Tauri requirement yet
- design tokens can be added cleanly later

---

## RP-M0-03 — Create API service

Status: DONE

Goal:

Create `apps/api` as Next.js + TypeScript backend.

Acceptance Criteria:

- development server runs
- health endpoint works
- no business logic yet

---

## RP-M0-04 — Create shared packages

Status: DONE

Create:

- `packages/api-client`
- `packages/types`
- `packages/schemas`
- `packages/business-constants`
- `packages/utils`

Acceptance Criteria:

- desktop and API can import shared packages
- TypeScript path/build config works

---

## RP-M0-05 — Configure quality scripts

Status: DONE

Set up:

- typecheck
- lint
- test baseline

Acceptance Criteria:

- root `pnpm typecheck`
- root `pnpm lint`
- root `pnpm test`

all run successfully.

---

## RP-M0-06 — Create environment template

Status: DONE

Create `.env.example`.

Rules:

- variable names only
- no real secrets

---

# M1 — Task + Today

## RP-M1-01 — Create initial database migration

Status: DONE

Tables:

- profiles
- user_settings
- tasks
- planning_items
- daily_plans
- daily_plan_items

Acceptance Criteria:

- migration is repeatable
- user ownership fields exist
- basic constraints exist

---

## RP-M1-02 — Configure Supabase Auth

Status: DONE

MVP auth:

- email
- password

Acceptance Criteria:

- sign up
- sign in
- sign out
- session restore

---

## RP-M1-03 — Add RLS baseline

Status: DONE

Acceptance Criteria:

- users can only read/write their own rows
- tests/manual verification confirm ownership isolation

---

## RP-M1-04 — Today aggregate query

Status: DONE

Return:

- Daily Plan state
- Daily Plan Items
- schedule context
- compact active Project placeholder structure if Projects not yet implemented

Frontend must not calculate qualification.

---

## RP-M1-05 — Create Task

Status: DONE

Acceptance Criteria:

- create ordinary Task
- optionally schedule date/time
- no Task duplication between views

---

## RP-M1-06 — Edit Task safely

Status: DONE

Rules:

- ordinary unreferenced Draft Task may be editable
- do not hard-delete historical referenced Tasks
- preserve history

---

## RP-M1-06A — Draft Today

Status: DONE

Acceptance Criteria:

- add an existing ordinary Task to a date's Draft Today
- first item creates `daily_plan(status=draft)` when needed
- Draft item uses `origin=initial`
- priority is `must_do | plan`
- priority may be changed before commit without duplicating Task
- Draft item may be removed before commit
- committed Daily Plan must not be modified by this ticket
- adding to Draft Today does not implicitly reschedule the Task
- no qualification / reward logic

---

## RP-M1-07 — Commit Daily Plan

Status: DONE

Command:

`commitDailyPlan(date)`

Acceptance Criteria:

- requires at least one eligible item
- creates immutable Initial Snapshot
- idempotent
- stores per-day relations and title snapshots

---

## RP-M1-08 — Added Later

Status: DONE

Acceptance Criteria:

- add Task after snapshot
- creates `origin=added_later`
- shows separately where relevant
- enters Daily denominator

---

# Desktop UI — Today Foundation

## RP-UI-01 — Today Desktop Foundation

Status: DONE

Scope:

- Implement the Figma Today desktop layout in the existing React + Vite app.
- Preserve Supabase Auth, session restore, and sign out.
- Use the shared API client and Bearer Token for all Business API access.
- Render date navigation, Must-do, Plan, Added Later, Schedule, and Draft/Committed state.
- Create ordinary Tasks, add to Draft, adjust priority, remove Draft items, commit, and add later.
- Provide loading, empty, error, and pending feedback; refresh Today after commands.
- Keep Daily Status and Active Projects as explicit unavailable placeholders.
- Use a Vite development proxy and browser-local calendar dates.

Acceptance Criteria:

- Verify login → create Task → Draft → Must-do/Plan → Commit → Added Later → reload persistence.
- Run frontend tests, typecheck, lint, build, and one local interaction smoke.
- No task completion, qualification, reward, Wish, Week, or Review implementation.
- Await review; do not commit/push or update other ticket statuses.

---

## RP-UI-02 — Today Desktop Figma Fidelity & Interaction

Status: DONE

Scope:

- Match existing Today Desktop to Figma node 13:2 at 1440×1024 / 100% zoom.
- Refine Sidebar, Header, Tasks, Schedule, Daily Status and Project Focus using existing tokens.
- Use compact add/edit/confirm actions, optional Draft editing and inline Task creation.
- Rename the visible Commit action to 确认今日计划 and require a brief confirmation; retain the existing immutable Snapshot command.
- Preserve Auth, API commands, persisted qualification and explicit unavailable states; no backend/database changes or new dependencies.
- Update the PRD copy and retain reference / Draft / Committed screenshots plus frontend verification results.
- Await review; do not mark DONE or commit/push.

---

# M2 — Daily Qualification + History

## RP-M2-01 — Complete / uncomplete Task

Status: DONE

Acceptance Criteria:

- Task global status updates
- Daily Plan Item updates
- Execution state is persisted server-side; qualification recalculation belongs to RP-M2-02 and reward transitions to RP-M2-03.
- Only the current date in the user's configured timezone and a Committed plan may execute.
- Complete / uncomplete is atomic and idempotent; other dates and title/time snapshots remain unchanged.
- Desktop displays persisted execution after command success and refetch.

Scope clarification (confirmed for RP-M2-01): TECH_SPEC §8.3 describes the final cross-ticket transaction. This ticket implements its Task / Daily Item execution portion only. No qualification, reward, or Project activity is calculated here.

---

## RP-M2-02 — Daily qualification engine

Status: DONE

Rules:

- N > 0
- all Must-do complete
- >= 80%
- Calendar Event excluded

Acceptance tests:

- 79% → false
- 80% → true
- missing Must-do → false
- no Must-do + 80% → true

---

## RP-M2-03 — Daily Reward Event

Status: DONE

Acceptance Criteria:

- false → true grants +1
- true → false reverses +1
- repeat true state does not duplicate
- unique source invariant exists

---

## RP-M2-04 — Reschedule history

Status: DONE

Acceptance Criteria:

- original Daily item becomes Rescheduled
- original day stays incomplete
- future planning date changes
- future historical Daily Plan is not fabricated

Test:

Sep21 → Sep22 example.

---

## RP-M2-05 — Cancel Daily item

Status: DONE

Acceptance Criteria:

- cancelled item remains part of original Daily truth
- does not disappear from denominator/history silently
- cancel owned pending Items in any date's Committed plan; Draft uses existing removal
- preserve snapshots, origin/priority, target identity and global Task execution state
- clear only a matching source-date Planning date, retaining its row/time/week metadata
- cancelled retries are no-ops, including after a new schedule is created
- reject completed/rescheduled/incomplete, missing and foreign Items atomically
- reuse qualification/reward triggers; counts, qualification and existing Reward Events stay unchanged
- provide minimal Desktop confirmation, pending/error/retry and refetch-persisted history
- verify concurrent Cancel/Complete/Reschedule, rollback and test-fixture cleanup after migration Review

---

# M3 — Wish + Reward Allocation

## RP-M3-01 — Wish schema

Status: DONE

Final Review PASS (2026-11-01): Dev Migration deployed with matching Local/Remote
history; static Review 0 BLOCKER; live Data API 8/8 PASS including Daily Reward
compatibility; four independent test accounts and nine related tables cleaned.
Accepted NOT TESTED: native SQL/pgTAP, direct SQL-role RLS checks, and two native
database connections competing for Unlocking. See supabase/tests/RP-M3-01.md.

Tables:

- wishes
- reward_events (reuse existing Daily-only ledger)
- reward_allocations

Constraint:

- one Unlocking Wish per user

Acceptance Criteria:

- Wish fields follow TECH_SPEC; title is nonblank and target is a positive integer
- multiple Wishlist rows allowed; partial uniqueness enforces one Unlocking per owner
- reuse Daily-only reward_events; add only the composite owner key needed by allocations
- allocations reference an owned Event and, for Wish allocations, an owned Wish
- pending requires no Wish; Wish allocation requires a Wish; split allocations remain possible
- nonzero signed Allocation amounts reserve future append-style corrections (user confirmed)
- owner-scoped SELECT RLS; no direct anon/authenticated write privileges
- no allocation/unlock/reversal engine, UI or new business Command in this ticket
- provide focused pgTAP constraints, RLS, Daily-reward compatibility and cleanup checks
- local static review first; await Migration Review before any remote deployment

---

## RP-M3-02 — Create Wish

Status: DONE

Final Review PASS (2026-11-01), closure explicitly approved. Application Mock
tests 81 PASS; Migration static Review 0 BLOCKER; RPC deployed to Dev; real API
Smoke 1/1 PASS, 8 groups, 31.83 seconds. Two fixture accounts/nine tables cleaned;
temporary proxy environment restored. See supabase/tests/RP-M3-02.md for accepted
NOT TESTED: native SQL/pgTAP, direct SQL roles, injected rollback, lost-response recovery.

Fields:

- name
- target
- optional cover
- optional reference price
- optional why

Offline Acceptance Criteria:

- strict title/positive integer target/optional reference price/Why validation
- authenticated Bearer API, user-scoped RPC adapter and API Client with mock tests
- create wishlist only; no start, allocation, unlock, switch or cover upload
- repeated POSTs are independent creates; no title-based deduplication or automatic retry
- formal RPC: 20261101000000_add_create_wish_command.sql; shared ECMAScript trim semantics
- targeted SQL tests cover Auth/ACL, metadata, repeat creates, ownership and no allocation/start/unlock
- Dev API/persistence/permissions/isolation and cleanup accepted; native SQL test gaps retained

---

## RP-M3-03 — Wish cover upload

Status: DONE

Storage:

`wish-covers/{user}/{wish}.jpg`

Acceptance Criteria:

- authenticated ownership
- reasonable file validation
- no arbitrary file storage
- private wish-covers bucket; exact ownerId/wishId.jpg path, no client-supplied path
- JPEG MIME/signature and actual-byte limit 5 MiB; bounded multipart input
- owned Wish only; non-upsert upload, no replacement or direct client Wish UPDATE
- private short-lived signed reads; client Storage writes denied to prevent validation bypass
- server-only narrow association RPC; explicit compensation/uncertain-cleanup audit
- unit/SQL/opt-in live tests; await Migration Review before remote deployment/Smoke

Accepted on user-reported Dev evidence, recorded 2026-11-05: migration history
matches; Bucket/Policies/RPC/effective permissions PASS; real Storage Smoke 1/1
PASS (~40.6 s), run `0e559d2c-2d40-457c-bced-4b530ddbfc54`; independent cleanup
`pass=true`, `ownersChecked=2`, `tablesPerOwner=9`. Remaining NOT TESTED and
NON-BLOCKER boundaries are retained in `supabase/tests/RP-M3-03.md`.

---

## RP-M3-04 — Start / switch Wish

Status: DONE

Acceptance Criteria:

- one Unlocking
- previous progress preserved
- starting/resuming Wish auto-applies Pending Progress

Approved implementation boundary:

- authenticated Start/Switch RPC/API, independent lifecycle DTO/schema/client; no UI
- first started_at retained; current-target no-op; terminal retries conflict
- lazy historical Active gaps become Pending; invalid history aborts atomically
- Daily-only grant/reverse/reactivate kernel brought forward from M3-05/06/07
- corrected signed per-source accounting, FIFO Pending transfer, immediate unlock/overflow
- paused Wish reversal; terminal contribution retention without reissuing spent credit
- profile NO KEY UPDATE user mutex before Event writes; deterministic downstream locks
- source processing marker / allocation entry uniqueness; no requestId/command receipts
- focused Mock, isolated SQL/rollback, two-connection plan and opt-in real Smoke

Dev acceptance passed for migration `20261106000000`, all seven read-only
catalog checks, and Start/Switch Smoke run
`eb6be078-55f7-43f6-93c8-d7ca496e4090` (1/1, 37.45 s). Independent cleanup
confirmed both test accounts, their Storage prefixes and all ten user tables
were clear. The catalog confirmed the single Unlocking constraint. The Smoke
verified progress preservation across switches and automatic Pending application.
Isolated SQL, two-connection concurrency, the cover race, injected rollback, and
transport loss after commit remain NOT TESTED under the agreed Dev acceptance
scope. See `supabase/tests/RP-M3-04.md`.

---

## RP-M3-05 — Reward allocation engine

Status: TODO

The Daily allocation kernel shipped in M3-04. Reuse the Dev Smoke evidence in
`supabase/tests/RP-M3-04.md`, run `eb6be078-55f7-43f6-93c8-d7ca496e4090`.

| Case | Verified scope |
| --- | --- |
| Current Unlocking Wish | **PASS**. A genuine Daily +1 increased the current Wish's progress. Its progress was visible after switching. |
| No current Wish | **PASS**. Two genuine Daily +1 sources accrued while no Wish was Unlocking. The next Start applied one and reported one still Pending. |
| Pending application and carryover | **PASS**. The first Start unlocked a target-1 Wish and left one Pending. The next Start applied that remaining point and reported zero Pending. |
| Split of a single +8 Event | **NOT TESTED**. The Smoke verified carryover across two +1 Events. The required split is from one owned Milestone Event. |

Remaining integration and acceptance depend on the owned Milestone source from
RP-M4-01 and the completion command in RP-M4-06. The current `reward_events`
schema accepts only `DAILY_QUALIFIED` with `amount = 1` and an owned Daily Plan
foreign key. The Milestone source needs its own ownership validation and unique
reward identity.

Once the source is available, complete an owned +8 Milestone with the current
Wish at 58/60. Verify one source Event still has amount +8, its signed
allocations net to +2 for that Wish and +6 Pending, the Wish becomes Unlocked,
and repeating completion creates no additional Event or allocation. Also verify
that an owned Milestone reward goes entirely to Pending with no current Wish.
These checks close the cross-source acceptance boundary for M3-05.

---

## RP-M3-06 — Wish unlock

Status: TODO

Reuse M3-04 Dev Smoke `eb6be078-55f7-43f6-93c8-d7ca496e4090` for the
Daily/Pending path. See `supabase/tests/RP-M3-04.md`.

| Case | Evidence |
| --- | --- |
| Automatically unlock at target and persist Unlocked status | **PASS**. The exact Daily credit unlocked the target Wish and the Smoke read back the stored status. Start with enough Pending also returned Unlocked and cleared the current Wish. |
| New Daily reward after unlock | **NOT TESTED at runtime**. The Daily allocator selects only an Unlocking Wish. The new case in `supabase/tests/m3_start_switch_wish.test.sql` checks that a fresh Daily +1 after unlock goes entirely to Pending and leaves the terminal Wish unchanged. It requires a disposable PostgreSQL database. |
| Preserve Unlocked after Daily reversal | **PASS**. Reversing and reactivating the qualifying source preserved Unlocked status, and retrying Start left the ledger intact. |

Start/Switch already returns the persisted status and `wish_unlocked` effect
when the command unlocks its target. Broader unlock query and effect integration
remains open, including the Wish outcome on the Milestone completion path.
Milestone-triggered unlock and routing after unlock require the owned Milestone
reward source and completion command from RP-M4-01 and RP-M4-06.

Acceptance Criteria:

- automatic at target
- status becomes Unlocked
- future reward no longer flows into unlocked Wish
- unlocked Wish is irreversible

---

## RP-M3-07 — Reward reversal

Status: TODO

Reuse the M3-04 Dev Smoke and signed ledger in [RP-M3-04](supabase/tests/RP-M3-04.md),
run `eb6be078-55f7-43f6-93c8-d7ca496e4090`. See the
[RP-M3-07 verification record](supabase/tests/RP-M3-07.md) for the local review
and scoped Dev acceptance steps.

| Case | Evidence |
| --- | --- |
| Daily reversal and reactivation | **PASS in Dev**, run `826124d3-8083-4dbb-b6e1-50bf6a6319f1`. The current Unlocking Wish went from 1 to 0 and back to 1 on the original Event. |
| Terminal protection | **PASS in Dev**. M3-04 covered Unlocked retention and M3-07 verified Redeemed at 1/1 with unchanged timestamps and no new allocations. |
| Traceable corrections and repeat operations | **PASS in Dev** for one correction per transition, unchanged Event, allocation and history rows on retries, owner isolation, and independent cleanup. The isolated pgTAP suite remains **NOT TESTED**. |

The Daily Wish Board reads persisted Wish progress and active Daily grants.
Complete correction history needs the new owner-scoped correction records
for status changes and the signed allocation rows for progress deltas.
Displaying that history is a follow-up after migration acceptance.

Milestone correction is **NOT TESTED** and depends on RP-M4-01 for owned
sources, RP-M4-06 for completion and reactivation, and RP-M4-07 for reversal.
Verify one source identity, signed debits against unprotected progress,
terminal retention, restored credit without duplication, and owner isolation.

Acceptance Criteria:

- active Wish progress may decrease when valid
- already Unlocked/Redeemed Wish does not relock
- correction remains traceable

---

## RP-M3-08 — Wish Board UI

Status: DONE

Includes:

- Unlocking
- Wishlist
- Completed
- 60-cell grid
- recent reward entries

Follow DESIGN_SPEC.

The first Daily slice uses Figma Wish Board / Desktop / v0.1 (55:2). The
Desktop navigation opens the authenticated Board. The API reads owner-scoped
Wishes and signed allocation totals, and returns recent active Daily grants.
Create, Start and Switch reuse the existing commands and refresh the Board
from the server.

The Daily Create → Start → Today qualification → Daily +1 → reload → Switch
flow passed in Dev under run `51678e96-6dac-4a4b-a7e3-8b3bd6f272c1`. See
[RP-M3-08 acceptance](supabase/tests/RP-M3-08.md) for the ledger and independent
cleanup evidence, local checks, and the Next.js startup limitation.
Complete correction history depends on RP-M3-07, and Milestone rewards follow M4.

---

## RP-UI-03 — Update Today Daily reward copy

Status: TODO

Today still shows “每日奖励尚未接入” after a Daily +1 has been issued.
Update the copy to reflect the existing Daily reward flow without changing
qualification or reward rules.

---

## RP-UI-04 — Today plan interactions and execution availability

Status: IN PROGRESS

Use the account's business day for the default Today view. Show why execution
is unavailable. Group Added Later items by priority with a visible 新增 label
and count, and keep task creation in the plan toolbar.

See [UI-04 verification](docs/reviews/RP-UI-04/README.md).

---

# M4 — Projects + Milestones

## RP-M4-01 — Project and Milestone schema

Status: TODO

Acceptance Criteria:

- Project creation requires a nonempty initial Milestone list in RP-M4-02
- Scale maps to a stored reward pool snapshot at Project insertion
- Owned Project, Milestone, Task, and Next Action links are enforced by foreign keys
- RLS restricts Project and Milestone reads to the authenticated owner

The migration and six affected Task fixtures passed local static checks.
Dev run `850e8d94-ad4b-4a4a-b5a8-d0cfadab7371` passed schema deployment,
two-account acceptance and independent cleanup of 13 owner tables.
The 30 isolated pgTAP assertions remain **NOT TESTED**.
See the [acceptance record](supabase/tests/RP-M4-01.md).

---

## RP-M4-02 — Project creation

Status: IN PROGRESS

Require at least one Milestone in the creation request. Create the Project and
the initial Milestones in a single transaction, with ownership derived from the
authenticated user. Allocate from the Project's stored reward pool.

Scale values:

- Small +4
- Medium +8
- Large +16
- Major +24

Default Milestone allocation:

- even distribution
- remainder to final Milestone

Local application verification and remaining database checks are recorded in
the [RP-M4-02 acceptance record](supabase/tests/RP-M4-02.md).

---

## RP-M4-03 — Project Overview UI

Status: DONE

Show:

- name
- scale
- next milestone
- next action
- deadline
- activity pulse

Do not show completion percentage.

The overview displays “活动记录待接入” until RP-M4-09 supplies real activity data.

Dev API and browser acceptance passed. See the [RP-M4-03 acceptance record](supabase/tests/RP-M4-03.md).

---

## RP-M4-04 — Project Detail UI

Status: TODO

Includes:

- Next Milestone
- Next Action
- Milestones
- linked Tasks
- important dates
- reward pool summary
- activity pulse

---

## RP-M4-05 — Next Action

Status: TODO

Rule:

Next Action is an ordinary Task referenced by `next_action_task_id`.

Acceptance Criteria:

- add existing/new Task as Next Action
- Add to Today
- Add to Week

---

## RP-M4-06 — Complete Milestone

Status: TODO

Acceptance Criteria:

- idempotent
- Milestone reward once
- Wish progress updates
- Project activity updates

---

## RP-M4-07 — Reverse Milestone

Status: TODO

Acceptance Criteria:

- explicit confirmation
- reward reverses correctly
- Wish unlock irreversibility respected

---

## RP-M4-08 — Milestone redistribution

Status: TODO

Rules:

- after earned reward, earned amount fixed
- only remaining pool redistributes
- Scale locked after first Milestone completion

---

## RP-M4-09 — Project Activity Pulse

Status: TODO

Derived from recent activity.

Not completion percentage.

---

# M5 — Week

## RP-M5-01 — Week aggregate query

Status: TODO

Returns:

- dated Tasks
- timed Tasks
- Weekly Pool
- Calendar Events
- Milestone / Deadline context
- Week Note

---

## RP-M5-02 — FullCalendar adapter

Status: TODO

Map:

- Task
- Milestone
- Calendar Event

into distinct visual objects.

Do not use FullCalendar as the domain model.

---

## RP-M5-03 — Weekly Pool

Status: TODO

Acceptance Criteria:

- Task may exist in Weekly Pool without date
- drag/assign to date
- preserve Task identity

---

## RP-M5-04 — Date / time scheduling

Status: TODO

Flow:

Pool → Date → Optional Time.

---

## RP-M5-05 — Calendar Events

Status: TODO

Acceptance Criteria:

- time occupation
- non-completion
- visually distinct from timed Task

---

## RP-M5-06 — Week Note

Status: TODO

Pure text note separate from Tasks.

---

# M6 — Month + Review

## RP-M6-01 — Important Date schema/UI

Status: TODO

Month includes:

- Project Deadline
- Milestone Due
- Important Date
- Daily state

No ordinary schedule.

---

## RP-M6-02 — Day Review

Status: TODO

Read-only.

Show:

- Initial
- Added Later
- reschedule/cancel result
- Daily stats
- Project impact
- Wish reward

---

## RP-M6-03 — Month Review

Status: TODO

Suggested:

- Qualified Days
- Avg Completion
- Longest Qualified Streak
- Project Activity
- Wish reward contribution

---

## RP-M6-04 — Year Review

Status: TODO

52-week heatmap.

---

# M7 — Completion Ticket

## RP-M7-01 — Redeem Wish

Status: TODO

Only Unlocked Wish can be Redeemed.

---

## RP-M7-02 — Ticket snapshot generation

Status: TODO

Transaction:

redeem → immutable Completion Ticket snapshot.

---

## RP-M7-03 — Ticket page

Status: TODO

Include:

- dates
- days to unlock
- qualified days
- milestone count
- progress
- ~3 representative contributions

Default share hides detailed Todos.

---

# M8 — Tauri Desktop + Widget

## RP-M8-01 — Add Tauri wrapper

Status: TODO

Use existing `apps/desktop`.

Do not create a second UI implementation.

---

## RP-M8-02 — Secure session / device settings

Status: TODO

---

## RP-M8-03 — Widget windows

Status: TODO

States:

- Ambient
- Hover Peek
- Pinned

---

## RP-M8-04 — Widget Today interaction

Status: TODO

Pinned Widget:

- complete Todo
- add Todo
- open full Plan

---

## RP-M8-05 — 10:30 reminder

Status: TODO

If no Today Snapshot:

- local desktop reminder

---

## RP-M8-06 — Reward feedback

Status: TODO

Show:

- +1 Daily
- +N Milestone

Restrained animation.

---

# M9 — Mobile

## RP-M9-01 — Create Expo app

Status: TODO

---

## RP-M9-02 — Mobile auth

Status: TODO

---

## RP-M9-03 — Mobile navigation

Status: TODO

Likely:

- Plan
- Projects
- Wish
- Review

---

## RP-M9-04 — Mobile Today

Status: TODO

Vertical-first layout.

---

## RP-M9-05 — Mobile Projects / Wish / Review

Status: TODO

---

## RP-M9-06 — Mobile Week / Month

Status: TODO

Do not simply shrink desktop 7-column Week.

---

## RP-M9-07 — Mobile notifications

Status: TODO

Avoid duplicate desktop/mobile reminder behavior.

---

# M10 — Hardening / Release

## RP-M10-01 — Loading / error / empty states

Status: TODO

## RP-M10-02 — Analytics events

Status: TODO

## RP-M10-03 — RLS / domain integration tests

Status: TODO

## RP-M10-04 — Production deployment

Status: TODO

## RP-M10-05 — Desktop signing/release

Status: TODO

---

# Working Rule

Codex should never receive:

> "Build Reward Planner."

Instead:

> "Implement RP-MX-YY according to BACKLOG.md, PRD.md, TECH_SPEC.md, DESIGN_SPEC.md, and AGENTS.md."

One ticket at a time.
