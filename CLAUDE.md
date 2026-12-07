@AGENTS.md

# Fleet repair record

A Next.js app: login, one Workshop as the tenant, five roles in Branches, a Thai UI and empty home screens. The fleet tables come with their own issues. Start with [README.md](README.md), then the current brief in `docs/milestones/`.

## Working in the code

- Screens and server actions read and write through `tenantDb()` or `tenantContext()` in `lib/session.ts`, which give the signed-in person's own client (`forStaff()` in `lib/access.ts`): their Workshop, their Branch, their role's tables, and no prices unless their role sees them. Read [ADR-002](docs/adr/ADR-002-access-rules-at-the-data-layer.md) before adding a table.
- `forWorkshop()` in `lib/tenant.ts` reaches every Branch and every price. Use it only where nobody is signed in yet, or for one deliberate read or write across those rules, in a named function that says why.
- A new model in `prisma/schema.prisma` must be classified in `lib/tenant.ts` and in `POLICY` in `lib/access.ts`, and given its cases in `tests/tenant-guard.test.ts` and `tests/access.test.ts`. The build and the tests fail until it is.
- Every page that is not for everyone starts with `requirePermission()` or `tenantContext(permission)`. Add the permission to `lib/permissions.ts`.
- Money is integer satang, and a money column's name ALWAYS ends in `Satang` (`lib/money.ts`): hiding prices depends on it. Plates are normalized on every write and lookup (`lib/normalize.ts`), and every date shown goes through `lib/dates.ts` (Buddhist era, Bangkok time).
- UI text lives in `messages/th.json` and `messages/en.json`, never in components. Thai is the default.
- Before building or changing a screen, read [DESIGN.md](DESIGN.md) and open the nearest screen in the mockup (`docs/design/fleet-mockup/index.html`). Match its layout, and say in the pull request where the screen departs from it and why.
- A constant used by both server and client components goes in a plain module such as `lib/ui.ts`, not in a `"use client"` file.
- Made-up data only, in the seed and in tests, until the workshop signs the data permission (issue 35).
- Before handing work over: `npm test`, `npm run lint` and `npm run typecheck`.
- Never run `prisma migrate reset`, and do not send truly simultaneous queries at the local dev database in tests: it mixes them up.

## Agent skills

### Issue tracker

Issues live in GitHub Issues on `tradergunny/ratchaphruk-fleet`, used through the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

The default five labels: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: the glossary is `CONTEXT.md` at the repo root (never create a `GLOSSARY.md`), and ADRs are `docs/adr/ADR-NNN-<slug>.md`. See `docs/agents/domain.md`.

## Related repo

The garage product lives in [tradergunny/AutomotiveOA](https://github.com/tradergunny/AutomotiveOA), checked out at `~/Desktop/Automative`. Do not edit it from here.
