@AGENTS.md

# Fleet repair record

A Next.js app, set up by issue 11: login, one Workshop as the tenant, a Thai UI and an empty home screen. The fleet tables come with their own issues. Start with [README.md](README.md), then the current brief in `docs/milestones/`.

## Working in the code

- All tenant data goes through `forWorkshop()` in `lib/tenant.ts`. A new model in `prisma/schema.prisma` must be classified there and covered in `tests/tenant-guard.test.ts`; the build fails until it is.
- Money is integer satang (`lib/money.ts`), plates are normalized on every write and lookup (`lib/normalize.ts`), and every date shown goes through `lib/dates.ts` (Buddhist era, Bangkok time).
- UI text lives in `messages/th.json` and `messages/en.json`, never in components. Thai is the default.
- Made-up data only, in the seed and in tests, until the workshop signs the data permission (issue 35).
- Before handing work over: `npm test`, `npm run lint` and `npm run typecheck`.

## Agent skills

### Issue tracker

Issues live in GitHub Issues on `tradergunny/ratchaphruk-fleet`, used through the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

The default five labels: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: the glossary is `CONTEXT.md` at the repo root (never create a `GLOSSARY.md`), and ADRs are `docs/adr/ADR-NNN-<slug>.md`. See `docs/agents/domain.md`.

## Related repo

The garage product lives in [tradergunny/AutomotiveOA](https://github.com/tradergunny/AutomotiveOA), checked out at `~/Desktop/Automative`. Do not edit it from here.
