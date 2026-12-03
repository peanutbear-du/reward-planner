# RP-UI-04 — Today plan interactions

Status **IN PROGRESS**. Local verification passed. Final Dev browser verification is pending.

The previous Desktop selected the browser calendar date. Task execution compares
the requested date with the date in the account timezone, using UTC when the
setting is unset. In the UTC+8 early morning, the browser can therefore select
the next day while the account is still on the previous day. A plan can be
committed for that selected day while execution remains unavailable.

The November 25 Dev diagnostic run `a10bfe56-f9f5-4f1b-9723-5be23166afeb`
authenticated and created and committed its test plan. The diagnostic stopped on
the expected-timezone assertion because the API returned a null timezone setting.
Auth deletion returned 200 and readback returned 404. The local regression covers
the UTC fallback and the date mismatch explicitly.

## Local verification

- 43 API, client and schema tests passed.
- 43 Desktop Today tests passed.
- Affected package type checks, focused lint and Git whitespace checks passed.

The default GET resolves the account date and explicit date reads continue to
select that date. Added Later items appear under their priority on Today with
a 新增 label and contribute to that section's displayed count. The API origin
and Day Review history retain their existing representation.

## Remaining Dev verification

The configured Dev hostname returned NXDOMAIN from Google and Cloudflare on
December 3. The direct Auth probe failed on name resolution and the proxy
could not complete TLS. Real-browser acceptance of the updated flow, reward
ledger transitions and dual-account isolation awaits Dev connectivity.
