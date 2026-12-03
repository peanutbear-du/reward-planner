# Reward Planner — TECH_SPEC.md

> Version: v0.1  
> Status: MVP technical architecture  
> Principle: business rules live on the server; clients render server-authoritative state.

---

## 1. Architecture Overview

Clients:

- Desktop Main App
- Desktop Widget
- Mobile App

Backend:

- Next.js API/server

Data platform:

- Supabase PostgreSQL
- Supabase Auth
- Supabase Storage

Core flow:

**Client → Business API → PostgreSQL**

Clients must not independently calculate core business truth.

Examples of server-authoritative logic:

- Daily Qualified
- reward grant/reversal
- Milestone reward
- Wish allocation
- Wish unlock
- overflow
- Pending Progress

---

## 2. Repository Structure

Target monorepo:

```text
reward-planner/
├── apps/
│   ├── desktop/              # React + Vite UI, browser-runnable from day 1
│   ├── api/                  # Next.js API / backend
│   └── mobile/               # React Native + Expo, created later
│
├── packages/
│   ├── api-client/
│   ├── types/
│   ├── schemas/
│   ├── business-constants/
│   └── utils/
│
├── supabase/
│   └── migrations/
│
├── PRD.md
├── TECH_SPEC.md
├── DESIGN_SPEC.md
├── BACKLOG.md
├── AGENTS.md
├── README.md
├── package.json
├── pnpm-workspace.yaml
└── .env.example
```

Important:

- There is no separate `apps/web`.
- `apps/desktop` is a React + Vite frontend that runs in the browser during early development.
- The same desktop UI is later wrapped/activated as a Tauri app.
- `apps/api` is the server.
- `apps/mobile` is added later.

Package manager:

**pnpm workspaces**

Avoid Turborepo until there is a clear need.

---

## 3. Stack

### Desktop UI

- TypeScript
- React
- Vite
- Tauri later

### Backend

- Next.js
- TypeScript

### Database/Auth/Storage

- Supabase PostgreSQL
- Supabase Auth
- Supabase Storage

### Mobile

- React Native
- Expo

### Client data

- TanStack Query

### Forms / validation

- React Hook Form
- Zod

### Week calendar

- FullCalendar on desktop

FullCalendar is an interaction/rendering tool, not the business model.

---

## 4. Platform Strategy

Development order:

1. browser-runnable desktop UI
2. backend + database
3. Tauri desktop wrapper
4. Desktop Widget
5. React Native mobile app

No public web product is required for MVP.

Browser mode exists primarily for fast development/testing.

---

## 5. Shared vs Platform-specific

Shared:

- backend
- DB
- business rules
- API client
- types
- schemas
- business constants
- partial design tokens

Not necessarily shared:

- React DOM UI components
- React Native UI components
- desktop navigation
- mobile navigation
- desktop-specific widget behavior

Do not force UI code reuse between React DOM and React Native.

---

## 6. Data Model

### 6.1 profiles

Fields:

- id
- display_name
- created_at
- updated_at

### 6.2 user_settings

Fields:

- user_id
- timezone
- reminder_time
- week_start
- theme_accent
- locale

Cloud settings:

- timezone
- reminder
- week start
- accent
- locale

Device-local settings:

- widget enabled
- widget position
- pinned state
- local device preferences

### 6.3 projects

Fields:

- id
- user_id
- title
- status: active | paused | completed
- scale: small | medium | large | major
- reward_pool
- deadline nullable
- next_action_task_id nullable
- scale_locked boolean
- created_at
- updated_at
- completed_at nullable

The database snapshots `reward_pool` at insert from Scale (small 4, medium 8,
large 16, major 24). Read the stored value so future rule changes do not
affect existing Projects.

The Project creation command (RP-M4-02) requires a nonempty initial Milestone
list. The server derives ownership from the authenticated user and writes the
Project and all initial Milestones in one transaction. Use the inserted
Project's stored `reward_pool` for the initial allocation. Every initial
Milestone receives integer division of the pool by the list length, with the
entire remainder added to the final Milestone in request order.

### 6.4 milestones

Fields:

- id
- user_id
- project_id
- title
- status: pending | completed
- due_date nullable
- reward_value
- completed_at nullable
- created_at
- updated_at

### 6.5 tasks

Fields:

- id
- user_id
- title
- status
- project_id nullable
- milestone_id nullable
- completed_at nullable
- created_at
- updated_at

Task is one global object.

Do not duplicate a Task for Today / Week / Project views.

Task Project and Milestone links are optional and must share the Task owner.
When both are set, the Milestone must belong to the linked Project. Next
Action points to an existing Task with the same owner. Deleting that Task
clears the pointer. The Milestone owner key is available to the future
reward source commands.

### 6.6 planning_items

Purpose:

schedule one Task or Milestone.

Fields:

- id
- user_id
- task_id nullable
- milestone_id nullable
- target_week nullable
- planned_date nullable
- start_time nullable
- end_time nullable
- priority nullable
- created_at
- updated_at

Constraint:

Exactly one of:

- task_id
- milestone_id

must be set.

Flow:

weekly pool → date → optional time.

### 6.7 calendar_events

Fields:

- id
- user_id
- title
- event_date
- start_time
- end_time
- notes nullable
- created_at
- updated_at

Calendar Events do not participate in Daily completion.

### 6.8 week_notes

Fields:

- id
- user_id
- week_start_date
- content
- created_at
- updated_at

### 6.9 important_dates

Fields:

- id
- user_id
- title
- date
- notes nullable
- created_at
- updated_at

Standalone Month-level event.

### 6.10 daily_plans

Fields:

- id
- user_id
- plan_date
- status
- snapshot_created_at
- is_qualified
- qualified_at nullable
- total_item_count / completed_item_count
- must_do_item_count / completed_must_do_item_count
- completion_rate (database-generated percentage, truncated to two decimal places)
- qualification_calculated_at nullable
- created_at
- updated_at

Constraint:

unique `(user_id, plan_date)`

### 6.11 daily_plan_items

Fields:

- id
- user_id
- daily_plan_id
- task_id nullable
- milestone_id nullable
- origin: initial | added_later
- priority: must_do | plan
- result_status:
  - pending
  - completed
  - rescheduled
  - cancelled
  - incomplete
- added_at
- completed_at_on_day nullable
- rescheduled_to_date nullable
- title_snapshot
- created_at
- updated_at

This table is the per-day historical truth.

Global Task state must not overwrite past Daily history.

### 6.12 wishes

Fields:

- id
- user_id
- title
- cover_path nullable
- target
- status: wishlist | unlocking | unlocked | redeemed
- started_at nullable
- unlocked_at nullable
- redeemed_at nullable
- reference_price nullable
- why nullable
- created_at
- updated_at

Constraint:

At most one Unlocking Wish per user.

RP-M3-01 stores `target` as a positive integer, rejects whitespace-only titles,
and enforces one Unlocking Wish with a partial unique index on user_id. Wishlist
rows may retain started_at and prior allocations when a later Command switches
the current Wish. No progress column or automatic status/timestamp transition is
introduced here. Authenticated users have owner-scoped SELECT only.

### 6.13 reward_events

Fields:

- id
- user_id
- source_type:
  - DAILY_QUALIFIED
  - MILESTONE_COMPLETED
- source_id
- amount
- status: active | reversed
- created_at
- reversed_at nullable

Constraint:

Unique source identity prevents duplicate reward.

RP-M2-03 installs Daily sources only: unique `(user_id, source_type, source_id)`,
`amount = 1`, and a composite `(source_id, user_id)` foreign key to Daily Plans.
Milestone sources require a later migration with their owned source relation;
they cannot be inserted into this Daily-only schema yet. Authenticated clients
have owner-scoped SELECT only; internal reward functions are not callable RPCs.

### 6.14 reward_allocations

Fields:

- id
- user_id
- reward_event_id
- wish_id nullable
- amount
- allocation_type: wish | pending
- created_at

One Reward Event may split across multiple allocations.

Example:

+8 event:

- +2 Wish A
- +6 Pending

RP-M3-01 reuses the Daily-only Reward Event table and adds only its unique
`(id, user_id)` key for Allocation ownership references. Allocations use composite
foreign keys `(reward_event_id, user_id)` and `(wish_id, user_id)`; a Wish
allocation requires wish_id, while Pending requires wish_id to be NULL.

Confirmed schema representation: `amount` is a nonzero signed integer, reserving
negative rows for later traceable corrections. Multiple rows per Event/target
permit splits and later Pending-to-Wish transfers without changing the original
Reward Event amount. This schema does not authorize negative balances or define
which corrections count toward progress. Allocation/reversal Commands must later
enforce totals, correction validity/idempotency and unlocked/redeemed protection;
naively summing all rows, or discarding all reversed Events, is not a defined
progress algorithm. No allocation, transfer, backfill or unlock trigger is added.

Authenticated users have owner-scoped SELECT only on Allocations. Source/Wish
foreign keys use NO ACTION on standalone deletion to retain traceability; the
owner profile's deletion cascades its Wishes, Events and Allocations together.
Future privileged Commands must validate ownership and perform transitions in a
transaction; service-role bypasses RLS. Milestone reward sources remain disabled.

### 6.15 completion_tickets

Fields:

- id
- user_id
- wish_id
- snapshot_json
- created_at

Ticket is immutable after creation.

---

## 7. Core Domain Commands

Core product transitions should use semantic commands rather than direct table writes from clients.

### Daily

- `commitDailyPlan(date)`
- `addItemToToday(...)`
- `completeTask(taskId, context)`
- `uncompleteTask(taskId, context)`
- `rescheduleTask(...)`
- `cancelDailyItem(...)`

### Project

- `createProject(...)`
- `completeMilestone(milestoneId)`
- `reverseMilestone(milestoneId)`
- `setNextAction(projectId, taskId)`
- `completeProject(projectId)`
- `pauseProject(projectId)`

### Wish

- `createWish(...)`
- `startWish(wishId)`
- `switchWish(wishId)`
- `redeemWish(wishId)`

Wish unlock should be internal automatic logic, not an arbitrary client command.

---

## 8. Daily Business Logic

### 8.1 commitDailyPlan

Requirements:

- idempotent
- require at least one eligible item
- create Daily Plan
- snapshot current initial items
- store title snapshots

### 8.2 addItemToToday

If Today is not committed:

- edit Draft

If Today is committed:

- create Daily Plan Item with `origin=added_later`
- recalculate Daily status

### 8.3 completeTask

RP-M2-01 scope (confirmed): implement steps 1–2 only for an existing Item in a
Committed plan on the current date in the user's configured timezone. Uncomplete
uses the same boundary. Draft, past/future dates, and rescheduled/cancelled results
are not executable. Missing settings use the existing UTC default; invalid timezone
values fail closed. Other dates and Initial / Added Later title/time snapshots stay
unchanged. Step 3 awaits Projects; steps 4–5 belong to RP-M2-02 / RP-M2-03.
RP-M2-02 adds persisted qualification and exposes it through Daily Status.

Transaction:

1. update global Task status
2. if related to current Daily Plan:
   - update Daily Plan Item result
3. update Project activity
4. recalculate Daily qualification
5. process reward transition if needed

### 8.4 Daily qualification transition

RP-M2-02 implements qualification only; the reward effects below remain RP-M2-03.
Committed plans count all Initial and Added Later Daily Items (Task / Milestone
targets); Calendar Events and standalone Planning Items are excluded. Pending,
incomplete, rescheduled and cancelled Daily Items remain in the denominator and
are not completed. No cancellation/reschedule command is introduced here.

Qualification requires N > 0, all current Must-do completed, and the exact ratio
completed / N >= 80%. A rounded display percentage never decides qualification.
Draft and missing plans have no official Daily Status; empty Committed plans
report 0 / 0, 0%, unqualified. Historical Committed plans read their own persisted
Daily Item results, never current global Task state. M2-01 date rules stay intact.

Internal database triggers recalculate on Item membership/result/priority changes
and plan Commit, in the existing Command transaction and under its plan-first row
lock. Recalculation is not a client-callable RPC; clients retain read-only domain
table access. No reward/wish/project effect is emitted in this ticket.

`qualified_at` records the current false-to-true transition, stays stable during
true-to-true changes, and clears on reversal. Aggregate timestamps change only
when counters/qualification change (or on first Committed initialization), not on
idempotent retries. Migration backfill derives counts from each day's stored Items;
newly observed qualified history uses calculation time, not a guessed original
qualification time, while preserving existing valid qualified timestamps. It does
not update any Task, Daily Item or snapshot.

Only transitions matter:

- false → true = grant +1
- true → false = reverse +1
- true → true = no additional reward
- false → false = no reward action

RP-M2-03 attaches an internal reward trigger to persisted qualification changes,
inside the same existing RPC transaction and plan-first lock. Grant creates the
unique Daily event or reactivates its original ID / created_at; reversal sets
`status = reversed` and the actual `reversed_at`. Reactivation clears reversed_at.
Unchanged qualification does not write the ledger. Any reward failure rolls back
the command, including Task, Daily Item and qualification changes. Existing API
response/effect contracts remain unchanged; reward UI and allocation are deferred.

The M2-03 migration blocks concurrent plan writes while installing the trigger
and backfilling currently persisted qualified Committed plans. Its internal
per-plan reconciliation is idempotent. Backfill does not recalculate qualification
or change any Plan / Task / Item snapshot; event created_at is observation time,
never an inferred historical achievement time. Unqualified days have no invented
reversal event. Migration lock and statement timeouts fail atomically for retry.

### 8.5 reschedule

If item is in historical/current Daily Plan:

- old Daily Plan Item becomes Rescheduled
- old day stays incomplete
- planning relation moves to new date
- future Daily relation is created only according to future Daily Plan semantics

Do not fabricate future history in advance.

RP-M2-04 implements ordinary Task history rescheduling through
`POST /api/commands/task/reschedule` → authenticated `reschedule_task(date, task_id, target_date)`.
New transitions require an owned Committed source Plan on/before user-timezone
Today, an open Task without Project/Milestone assignment, and a pending source
Item. Target must be strictly later than both Today and the source date. Source
identity, title/time snapshots, origin and priority remain frozen; only result,
rescheduled_to_date and updated_at change. No global Task state is changed.

An existing Planning Item retains its time pair and other metadata while its date
changes. Without one, a new owned Planning Item copies the source's legal time
snapshots. No destination Plan/Item is created or changed. Any existing destination
Item for the same Task, including Draft/Committed or a terminal result, rejects
the command. User-confirmed conflict rule: an intervening Planning date other than
source/target also rejects, rather than overwriting a later arrangement.

Lock order: settings SHARE → source Plan UPDATE → existing destination Plan UPDATE
→ Task UPDATE → source Item UPDATE → Planning UPDATE. Source precedes target by
date; no destination Plan lock is acquired while holding Task/Item/Planning locks.
The Task lock also serializes destination membership creation against existing
Draft/Add Later commands, including a destination Plan initially absent. A later
explicit Draft/Add Later command may add membership after reschedule commits;
reschedule itself never adds that membership.

Same-source/same-target retries acknowledge immutable recorded history without
rewriting timestamps or restoring the Planning date, even after later scheduling
or completion; different-target retries reject. Relative-to-Today validation
applies to new transitions. Existing M2-02/M2-03 triggers remain the only authority
for qualification/rewards; pending→rescheduled keeps N and completed counts the
same. Errors abort both Planning and Item writes in the same RPC transaction.
GET Today exposes server-derived canReschedule; this is a UI hint, and SQL always
revalidates. The existing Added Later command DTO does not include this GET-only
projection. Desktop refetches after success and displays the original Item as
“已改期 → 目标日期”; completion on another date cannot rewrite that historical result.

### 8.6 cancelDailyItem

RP-M2-05 adds `POST /api/commands/daily-item/cancel` with strict `{ date, itemId }`
and authenticated `cancel_daily_item(p_date date, p_item_id uuid)`. SECURITY DEFINER
uses empty search_path and explicit auth.uid ownership checks. No client table
write privilege or privileged frontend credential is added.

Lock the owned source Plan first, resolve its owned Item without locking, lock
the related owned Task when present, then re-read/lock the source Item and lock
its owned Planning relation. Recheck target identity after locking. This follows
the existing Plan→Task→Item→Planning order, with no other Plan lock acquired later.
Milestone-targeted Item rows can use their owned Planning relation without adding
any Milestone entity, global execution or reward command; the current Desktop
continues to render its existing Task Item projection.

All Committed dates are valid; no timezone/Today or global Task-status condition
is applied. Pending→cancelled updates only result_status and updated_at. All
snapshots/historical fields and global Task state are preserved. If Planning's
live planned_date equals the source date, set only planned_date to NULL and
updated_at to command time; keep its row, time, target_week and other metadata.
Missing Planning needs no INSERT. Other/null dates are byte-for-byte unchanged.
Already-cancelled retries return changed=false before any Planning write, so
later schedules, even a new schedule on the original date, cannot be cleared.
Completed/rescheduled/incomplete Items and Draft/missing/foreign context reject.

Planning cleanup and Item update share one RPC transaction; any error rolls back
both. Existing qualification/reward triggers remain the sole authority. Pending
and cancelled are both incomplete members of N, so legal cancellation leaves
counts, Must-do counts, qualification and Reward Event identity/status unchanged.
Desktop uses the existing Committed/result fields for its cancel affordance;
SQL revalidates. Confirmation, retry and post-success refetch use the source
date/Item identity and never optimistically change Task execution or rewards.

---

## 9. Milestone Business Logic

Complete Milestone transaction:

1. verify incomplete
2. mark complete
3. create/activate unique Milestone Reward Event
4. allocate reward
5. update Project activity
6. return Effects

Reverse Milestone:

1. confirm user intent
2. mark incomplete
3. reverse Reward Event
4. reverse active allocations where allowed
5. preserve already-unlocked Wish irreversibility

Milestone completion must be idempotent.

---

## 10. Reward Allocation Logic

### 10.1 Current Wish exists

Apply reward to Unlocking Wish.

If reward exceeds remaining target:

- apply needed amount
- unlock Wish
- move overflow to Pending

### 10.2 No current Wish

All reward becomes Pending.

### 10.3 Start/resume Wish

Recommended MVP rule:

`startWish` automatically applies Pending Progress.

If Pending is enough to unlock the Wish:

- unlock it transactionally
- leave remaining overflow as Pending

No separate wallet UI.

### 10.4 RP-M3-04 Daily kernel / Start and Switch

The approved M3-04 boundary brings forward the Daily-only allocation, immediate
unlock and minimum reversal kernel needed to make automatic Pending consumption
real. M3-05/06/07 remain TODO for their remaining work; Milestone sources, Redeem,
Completion Tickets and Wish Board UI are not introduced.

`POST /api/commands/wish/start` and `/switch` accept only `{wishId}`. The verified
user JWT calls authenticated start_wish/switch_wish RPCs with auth.uid ownership,
SECURITY DEFINER and empty search_path. Create Wish's Wishlist-only DTO stays
unchanged. The separate lifecycle DTO returns persisted status/progress/times,
previousWish, currentWishId, changed, pendingApplied and pendingRemaining, plus
the transaction's actual effects. pendingRemaining is an unsigned decimal string
to preserve owner-wide totals beyond JavaScript safe integers; per-Wish amounts
remain bounded by the existing integer target.

Start requires no current Wish. Switch requires a current Wish. A current-target
request is a true no-op, with no initialization, consumption or time changes.
Other-current Start returns WISH_ALREADY_UNLOCKING; no-current Switch returns
WISH_NOT_UNLOCKING. Missing/foreign targets both return WISH_NOT_FOUND. Terminal
targets return WISH_START_NOT_ALLOWED, including a retry after immediate unlock.
Switch returns the old Wish to Wishlist without transferring its progress or
clearing first started_at. Starting/resuming sets started_at only if NULL.

Historical Active gaps are lazily credited to Pending inside an owner command,
then applied to that command's selected Wish. No migration-wide history backfill
occurs. Reversed sources add no spendable credit. Invalid source/target negative
net, source over-allocation or Wish over-target history aborts the whole command;
processed-source deficits also abort. A current-target no-op rejects stale
unreconciled reversal history rather than mutating it or reporting stale progress.

After initialization, Active source net equals original Event.amount. Reversed
source Pending and every nonterminal Wish contribution net are zero; terminal
Unlocked/Redeemed contributions remain and still occupy original source capacity.
Reactivation restores only amount minus retained contributions, routing to the
then-current Wish or Pending. No cross-source debt or negative Pending is created.
All corrections append signed rows; original Event ID/amount/created_at stay
unchanged. Wish progress is the corrected signed contribution sum, including
retained terminal contributions, not a naive filter removing all reversed Events.

Pending moves as same-source -x Pending / +x Wish pairs, in Event created_at/id
order, up to the target. Reaching target sets Unlocked in the same transaction;
overflow stays Pending, currentWishId becomes NULL, and no other Wish auto-starts.
New Daily grants use this same kernel; reversing subtracts contributions from
all nonterminal Wishes, including paused Wishlist, without relocking terminals.

One internal wish_reward_state row per owned Event records initialized,
last_status and revision. Its PK prevents duplicate initialization; status/revision
separates grant/reverse/reactivate cycles. Allocation source_revision/entry_key
uniqueness prevents repeating the same source-cycle credit, per-target correction
or transfer leg. Legacy metadata stays NULL; rows are never silently deleted or
normalized. This is source processing metadata, not a wallet or command receipt.
Clients cannot read/write the marker table or execute internal helpers.

All relevant writers use the existing profile row FOR NO KEY UPDATE mutex before
Event writes, including the replacement Daily sync function. Runtime lock suffix:
profile -> Events by id -> processing state by Event id -> Wishes by id ->
Allocations by id. Existing Daily Plan/Task/Item locks precede that suffix; Wish
commands never reacquire them. The migration briefly drains Daily writers under
a bounded daily_plans DDL lock while replacing the function; it backfills no rows.
Cover association retains Wish -> Storage order and never requests the profile
mutex or Event locks. Lifecycle updates change only their own fields, preserving
concurrent cover_path changes. All states, times, allocation pairs and markers
rollback together on failure. Existing Daily qualification/API responses stay
unchanged; reward-related UI/effect projections remain later work.

Only state idempotency is offered: no requestId, durable command receipt or
automatic retry. Unknown transport outcome requires state reconciliation; an old
request replayed after intervening switches is a new state-dependent action.

---

## 11. Transactions and Atomicity

Architecture:

- Next.js API owns command orchestration.
- PostgreSQL/Supabase handles persistence.
- transaction-critical multi-table transitions should be atomic.

Recommended pattern:

- TypeScript command boundary in API
- narrowly scoped PostgreSQL function/RPC for operations requiring true DB transaction guarantees
- constraints + idempotency at DB level

Examples requiring atomicity:

- Daily qualification reward transition
- Milestone completion + reward
- reward allocation + overflow
- start Wish + apply Pending
- redeem Wish + Completion Ticket snapshot

Do not let the frontend perform these transitions in multiple independent writes.

---

## 12. Supabase Security

All user-owned rows must include `user_id`.

Use RLS for routine authenticated access.

Important:

- service-role key bypasses RLS
- never package service-role secret into desktop/mobile clients
- never claim RLS protects service-role operations

Preferred:

- routine reads/writes with authenticated user session where appropriate
- server-only scoped privileged operations when required

---

## 13. Auth

MVP:

- email
- password

Skip:

- phone
- social login
- magic link unless later needed

Session persistence:

Desktop:

- secure OS/app storage when Tauri is enabled

Mobile:

- Expo SecureStore

---

## 14. Storage

MVP file storage:

Wish cover image only.

Path example:

`wish-covers/{user_id}/{wish_id}.jpg`

RP-M3-03 uses a private `wish-covers` bucket, JPEG only, up to 5 MiB. The Business
API validates Bearer identity, bounded multipart bytes, MIME and JPEG signature,
then resolves the Wish using the user-scoped client. It derives the canonical
object name; client filenames/paths cannot control storage. No replacement is
provided (upsert=false and cover_path must be NULL).

To prevent bypassing byte validation, ordinary Storage writes and direct cover
association are denied. Authenticated reads require an owned Wish with exactly
that associated canonical name; restrictive bucket guards also apply if other
permissive policies exist. A lazily constructed server-only service-role Storage
client uploads/removes objects, then calls the service-only attach_wish_cover
RPC, which checks Wish+owner, object metadata and existing cover under a row lock.
Service-role bypasses RLS: safety depends on this authenticated ownership gateway,
fixed paths and server-only credentials, not client policies protecting that key.
No Wish table UPDATE permission is granted to clients.

Upload/association are not a distributed transaction. Only a confirmed newly
uploaded object can be compensated after a definite association rejection and
readback showing it is unreferenced. Unknown upload/commit/delete outcomes are
reported as cleanup unconfirmed and audited by Wish ID/path/stage; no unsafe
automatic deletion/retry occurs. A committed path observed after a lost response
is returned as success. Crash/orphan cleanup remains an operational follow-up.
Private display uses the user's client to issue a 300-second signed URL; the DB
stores only the canonical object name, never the URL or bytes. No Wish Board UI.

Client may compress/crop image before upload.

Target long edge:

approximately 1000–1500 px.

No PDFs, docs, avatars, or arbitrary user files in MVP.

---

## 15. Time and Timezone

Store timestamps in UTC.

Use user timezone to interpret:

- Today
- Daily qualification date
- 10:30 reminder
- Day Review
- Week grouping

Use:

- SQL DATE for date-semantic fields
- TIMESTAMPTZ for true timestamps

The authenticated `GET /api/today` resolves an omitted date with the
account timezone (UTC fallback). Desktop uses this for initial Today,
the Today shortcut, and refresh while following the account day.
Explicit dates continue to select the exact plan. Execution still uses
the selected plan date and is governed by the server's existing checks.

No midnight cron is required.

Historical Daily Plan records are persisted explicitly.

---

## 16. API Shape

Use:

- Query = read
- Command = meaningful action

### Query examples

- `GET /today`
- `GET /week`
- `GET /month`
- `GET /api/projects`
- `GET /projects/:id`
- `GET /wish-board`
- `GET /review/month`
- `GET /review/year`
- `GET /day-review/:date`

### Command examples

- `POST /commands/daily/commit`
- `POST /commands/daily/add-item`
- `POST /commands/task/complete`
- `POST /commands/task/uncomplete`
- `POST /commands/task/reschedule`
- `POST /api/commands/project/create`
- `POST /commands/milestone/complete`
- `POST /commands/milestone/reverse`
- `POST /commands/wish/start`
- `POST /commands/wish/switch`
- `POST /commands/wish/redeem`

Exact paths may evolve.

`GET /api/projects` uses the verified user's JWT for owner-scoped reads.
The optional `status` selects active, paused, or completed Projects. Results
are ordered by Project ID ascending. Pass the returned `nextCursor` as
`cursor` to read the next page. `limit` defaults to 20 and accepts 1–50.
The query embeds each row's referenced Next Action Task and the first pending
Milestone by `due_date ASC NULLS LAST, created_at ASC, id ASC`. This ordering
serves the overview. Initial reward allocation uses request order.
Deadlines and due dates are date-only strings. Activity data follows RP-M4-09.

Command responses should include:

```json
{
  "data": {},
  "effects": [
    "task_completed",
    "daily_qualified",
    "reward_granted",
    "wish_progress_changed"
  ]
}
```

Frontend should react to Effects instead of recalculating the domain transition.

`POST /api/commands/project/create` accepts `title`, `scale`, optional
`deadline`, and a nonempty ordered `milestones` array. Each entry accepts
`title` and optional `dueDate`. Dates use `YYYY-MM-DD` or null.
The authenticated `create_project` RPC derives ownership from `auth.uid()`
and returns the persisted active Project and pending Milestones in request
order. The API returns HTTP 201 and the `project_created` effect. Each
accepted request creates a distinct Project. The client sends one request
and provides no automatic retry.

---

## 17. Error Model

Domain errors should be explicit.

Examples:

- `DAILY_PLAN_ALREADY_COMMITTED`
- `DAILY_PLAN_EMPTY`
- `MILESTONE_ALREADY_COMPLETED`
- `WISH_ALREADY_UNLOCKING`
- `WISH_NOT_UNLOCKED`
- `PROJECT_SCALE_LOCKED`
- `UNAUTHORIZED_RESOURCE`

Do not return expected business errors as generic HTTP 500.

---

## 18. Frontend Architecture

Layers:

**Page → Feature → Shared Component → Data/API**

### Shared business-object components

Examples:

- TaskItem
- MilestoneItem
- ProjectCard
- Block
- BlockGrid
- DateNavigator
- ScheduleItem

Avoid duplicating Task UI separately for Today / Week / Project.

Use contextual variants.

### State

Use:

- TanStack Query for server state
- local React state for local UI state

Do not add Redux/Zustand unless a real need appears.

### Forms

Use:

- React Hook Form
- Zod

---

## 19. Today Frontend Direction

Today should support:

- Draft
- Committed / In Progress

Do not build two unrelated pages.

Use the same page structure with state-driven variants.

Desktop direction:

- compact sidebar
- compact header
- Tasks and Schedule side by side
- Project Focus below
- Daily status integrated into header/context

Avoid large KPI cards.

---

## 20. Week Frontend

FullCalendar may be used for desktop Week.

Calendar adapter must map:

- Task
- Milestone
- Calendar Event

into different visual semantics.

FullCalendar must not become the domain model.

Drag:

- modifies same planning relation
- never copies Task identity

---

## 21. Desktop / Tauri

`apps/desktop` starts as browser-runnable React + Vite.

Later Tauri adds:

- native shell
- tray
- multiple windows
- notifications
- always-on-top
- autostart
- secure local settings

Desktop Widget should be another window within the same Tauri application.

Do not create a second independent desktop application.

---

## 22. Mobile

Mobile later uses:

- React Native
- Expo

Likely bottom nav:

- Plan
- Projects
- Wish
- Review

Mobile Week should not blindly reproduce a 7-column desktop calendar.

Possible direction:

- selected day / 3-day view
- This Week drawer

Mobile is a separate layout system using shared API/domain types.

---

## 23. Sync

Primary truth:

Cloud database.

MVP sync:

1. client sends command
2. backend writes DB
3. command returns
4. clients refetch relevant queries

Do not build realtime first.

Supabase Realtime may be added later selectively.

---

## 24. Offline

MVP:

- allow cached reads
- when truly offline, block domain writes with clear feedback

Do not build:

- local full replica
- conflict resolution engine
- CRDT
- offline-first architecture

---

## 25. Environment

Separate:

- Development
- Production

Use:

- `.env.local` locally
- `.env.example` committed with variable names only

Never commit:

- service-role secret
- production secrets
- access tokens

Potential environment variables:

```text
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=
API_BASE_URL=
```

Final names may differ.

---

## 26. Deployment

Likely MVP:

API:

- Vercel

Database/Auth/Storage:

- Supabase

Desktop:

- Tauri build/sign/release later

Mobile:

- Expo / native stores later

Avoid early:

- self-hosted PostgreSQL
- Redis
- Kafka
- microservices
- WebSockets
- full observability stack

---

## 27. Testing Strategy

Critical domain logic requires automated tests.

Must test:

### Daily

- 79% not qualified
- 80% qualified
- Must-do incomplete blocks qualification
- no Must-do works correctly
- reward is not duplicated
- reward reverses correctly

### Milestone

- completion idempotent
- reward once
- reversal correct

### Wish

- 58/60 +8 → 60/60 + 6 Pending
- no current Wish → Pending
- start Wish auto-applies Pending
- unlocked Wish does not relock after historical correction

### History

- rescheduled historical day remains unchanged

Prefer integration tests for transaction-sensitive rules.

---

## 28. Definition of Done

A ticket is done only when:

- acceptance criteria are met
- relevant tests pass
- typecheck passes
- lint passes
- schema changes use migrations
- no unrelated refactor is included
- no new console warnings/errors
- happy path manually checked
- changed files are reported
- commands/tests run are reported
- unresolved issues are explicitly listed

---

## 29. Technical Non-goals

Do not add without explicit approval:

- apps/web
- Prisma
- Drizzle
- Redis
- Kafka
- microservices
- GraphQL
- realtime-first architecture
- CRDT
- local-first DB
- Redux/Zustand by default
- heavy design system dependency
- arbitrary admin panel
