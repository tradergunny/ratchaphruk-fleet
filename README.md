# Fleet repair record

A repair record for each car in an in-house taxi fleet workshop, built first with the Ratchaphruk taxi cooperative. No product name is chosen yet; the app shows the mockup's placeholder, สมุดซ่อม. What it is and who it is for: [PRODUCT.md](PRODUCT.md). Its language: [CONTEXT.md](CONTEXT.md).

## Where it stands

The product is set up ([issue 11](https://github.com/tradergunny/ratchaphruk-fleet/issues/11)): a Manager or a Clerk signs in and lands on an empty home screen, in Thai, with the date in the Buddhist era. One Workshop is the tenant. Branches and the other roles, cars, Visits and Parts Requisitions come with the issues under [release 1](https://github.com/tradergunny/ratchaphruk-fleet/issues/7).

It runs on made-up data only, locally and at the [demo address](#the-demo-address). No real person's name, phone or LINE contact goes in before the workshop signs the data permission ([issue 35](https://github.com/tradergunny/ratchaphruk-fleet/issues/35)).

## Run it

Requires Node 22 or newer. No Docker and no local Postgres install.

```bash
npm install
```

```bash
npm run db:dev
```

`db:dev` starts a local Postgres-compatible server and prints its connection URL. Copy `.env.example` to `.env` and set:

- `DATABASE_URL` to that URL, with the database name changed from `template1` to `ratchaphruk_fleet`. Never use `template1` itself: Postgres clones new databases from it.
- `SHADOW_DATABASE_URL` to the same URL with the port one higher, keeping `template1`.
- `AUTH_SECRET` to the output of `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`.

Then:

```bash
npm run db:migrate
```

```bash
npm run db:seed
```

```bash
npm run dev
```

Open http://localhost:3000 and sign in with a seeded login. Both are invented people in an invented Workshop, อู่ตัวอย่าง:

| Login | Password | Role |
|---|---|---|
| `manager@demo.test` | `demo1234` | Manager |
| `clerk@demo.test` | `demo1234` | Clerk |

That password only ever exists on a local database: the seed refuses to use it on a hosted one.

## Check it

```bash
npm test
```

```bash
npm run lint
```

```bash
npm run typecheck
```

The tests need the dev database running. They create their own rows and remove them, so they are safe to run beside your own data.

## How the code is laid out

```
app/                    # screens: /login and the signed-in home
auth.ts, proxy.ts       # login, and the rule that every page needs a session
lib/tenant.ts           # the tenant guard: all data goes through forWorkshop()
lib/normalize.ts        # plates (and phones) in one stored form
lib/money.ts            # money as integer satang, shown as baht
lib/dates.ts            # Buddhist-era dates in Bangkok time
lib/visit-number.ts     # gap-free numbering per Workshop
messages/               # every UI string, Thai and English
prisma/                 # schema, migrations and the made-up seed
tests/                  # one file per library, plus the tenant guard proof
```

These foundations were copied from [tradergunny/AutomotiveOA](https://github.com/tradergunny/AutomotiveOA), the garage product, as ruled in decision 39 of [the brief](docs/milestones/M9-fleet-repair-trial.md): login, tenancy, roles, Thai/English, plates, satang, numbering, printing and deployment. The garage's Shop is the Workshop here. None of its tables or screens came over.

**Tenancy.** Every table except `workshops` carries `workshop_id`, and application code never filters by it by hand: `forWorkshop(workshopId)` returns a database client that scopes every read and write. A model added to `prisma/schema.prisma` without being classified in `lib/tenant.ts` fails the type check, and `tests/tenant-guard.test.ts` proves that one Workshop cannot read or change another's rows.

**Printing.** A printed document is an ordinary page inside an element with the class `print-doc`, printed by the browser (`components/blocks/print-button.tsx`, and the print rules in `app/globals.css`). Nothing prints yet.

**Changing the schema.** Edit `prisma/schema.prisma`, classify any new model in `lib/tenant.ts`, then:

```bash
npm run db:migrate:new
```

## The demo address

https://ratchaphruk-fleet.vercel.app, on made-up data only. It has the same two logins as a local setup, `manager@demo.test` and `clerk@demo.test`, with a password that is not in this repo.

How it is set up:

- Vercel project `ratchaphruk-fleet`, built from this repo's root in Singapore. Vercel runs the `vercel-build` script in `package.json`, which applies the migrations and then builds. There is deliberately no `vercel.json` at the repo root: the LINE demo's project, rooted at `demo/line-live`, would pick it up and fail to build.
- A Neon Postgres database, `ratchaphruk-fleet-demo`, also in Singapore, connected to the production environment only. It supplies `DATABASE_URL` and `DATABASE_URL_UNPOOLED`.
- `AUTH_SECRET`, and `DEMO_DATA=1`, which marks every signed-in page as made-up data.
- A push to `main` deploys. Preview deployments are switched off, because a preview would run an unmerged branch's migrations against the one demo database.

To reset the demo logins' password, run the seed against the hosted database with a new one:

```bash
npx vercel env pull .env.demo.local --environment production
```

```bash
(set -a; . ./.env.demo.local; set +a; SEED_PASSWORD='a new password, 10 characters or more' npm run db:seed)
```

## Other things in this repo

```
CONTEXT.md                          # glossary: Visit, Repair Bill, Contract Holder, Payer, …
PRODUCT.md                          # users, purpose, principles
docs/
├── MILESTONES.md                   # where the work stands
├── LATER.md                        # ideas deliberately parked
├── adr/                            # decisions that are costly to reverse
├── interviews/                     # what the workshop told us, as received
├── milestones/M9-fleet-repair-trial.md   # the current brief
└── design/fleet-mockup/            # clickable mockup shown at the workshop
demo/line-live/                     # throwaway live LINE demo for Appointments
```

**The mockup.** Open `docs/design/fleet-mockup/index.html` in a browser. It is one offline file with fake data. After editing `mockup.src.html`, rebuild it:

```bash
npm run mockup
```

**The LINE demo** has its own [README](demo/line-live/README.md) and its own tests (`cd demo/line-live && npm test`).

## History

This repo was split out of AutomotiveOA on 2026-11-18, so the fleet product and the garage product each have their own folder. The fleet work there up to the split is commits `c513736` (M9 brief), `11d18c6` (mockup) and `7c90c3e` (logo). What to bring over was ruled on 2026-11-20 (decision 39 in the brief).
