# Fleet repair record

A repair record for each car in an in-house taxi fleet workshop, built first with the Ratchaphruk taxi cooperative. No product name is chosen yet; the app shows the mockup's placeholder, สมุดซ่อม. What it is and who it is for: [PRODUCT.md](PRODUCT.md). Its language: [CONTEXT.md](CONTEXT.md).

## Where it stands

The product is set up ([issue 11](https://github.com/tradergunny/ratchaphruk-fleet/issues/11)), knows who is who ([issue 12](https://github.com/tradergunny/ratchaphruk-fleet/issues/12)) and knows the cars ([issue 13](https://github.com/tradergunny/ratchaphruk-fleet/issues/13)):

- Five roles: Manager, Clerk, Mechanic, Storekeeper and Sales. Everyone but the Manager belongs to one Branch.
- Managers, Clerks and Sales sign in with email and password. Mechanics and Storekeepers tap their name on a Branch's Tablet and type a four-digit PIN.
- A Manager adds Branches and staff and sets or resets a PIN, under ตั้งค่า.
- At the counter (Manager, Clerk), typing part of a plate finds the car with its Cooperative, its Contract Holder and its regular Drivers. A car that is not found is added there. Changing the Contract Holder ends the old period and keeps it. A Manager adds Cooperatives under ตั้งค่า.
- A Mechanic asks the parts room for parts (เบิกอะไหล่), for a piece of work on a car or for the workshop. The Branch's Storekeeper sees each one arrive on their screen within a few seconds, without reloading, and hands the parts over: changing a quantity, swapping a part or marking one unavailable. The Mechanic then signs with a finger and their PIN on the same Tablet. What was asked for stays beside what was received, and a signed requisition cannot be changed, not even directly in the database. Signing saves one PDF of it, in Thai and with no prices, which the Storekeeper, Clerk and Manager can open later (เปิด PDF).
- The Manager chooses which parts' stock is counted (on the Parts List, เริ่มนับสต็อก; the seed counts two made-up kinds of tyres). For a counted part, the Branch's Storekeeper or the Manager records stock coming in under สต็อก: an opening count first, then what is received, and a correction as a new entry with its reason. Nothing is changed or deleted. What is left (คงเหลือ) at each Branch is everything received minus everything handed out and signed for there since its first entry, and is never typed in. It shows on the Parts List and in the Manager's Excel of parts handed out.
- The Manager's home answers two questions across every Branch: how each Branch is doing today (cars in, cars finished, requisitions waiting, parts cost), and where every car in the workshop stands, cars waiting for parts first, each saying how long its requisition has waited, with the counter's plate search at its head. A Branch's row opens that Branch's day (the Daily Overview), on a phone if they like: cars in and finished, parts signed for with their cost from the Parts List, and the same parts by car and by Mechanic. From that page the Manager downloads an Excel file of the parts handed out and signed for over a range of days, at one Branch or all, with prices: a summary sheet (สรุป, one row per part, most first) and a sheet of every handout (รายการเบิก), under a yellow title band with yellow totals, filters on every column, and one landscape A4 page wide when printed. What is left in stock comes later ([issue 61](https://github.com/tradergunny/ratchaphruk-fleet/issues/61)).
- Every car in the workshop shows its status (สถานะรถ): รอซ่อม, ซ่อมอยู่, รออะไหล่ or ซ่อมเสร็จ, with the days it has been in. Nobody types it: it is read from the work recorded, the parts still waiting in the parts room and whether the Visit is closed, so ซ่อมเสร็จ means the Visit is closed. It shows on the counter's list, the Visit and the car's page, and the Manager's home lists every Branch's cars by status and the cars that left today.
- The Clerk closes a Visit on its page (ราคาและผู้จ่าย): each piece of work takes its Repair Type's suggested price and Payer, either of which the Clerk can change; the parts signed for sit under their work at Parts List prices. The total is only what the Contract Holder owes. A changed price records who changed it and from what amount. A requisition still in the parts room is warned about before closing. A car that left without a repair closes with a reason and no bill. A closed Visit no longer changes; a Manager can reopen it with a reason. The suggested prices in the seed are made up.
- A closed Visit with a bill prints a Thai Repair Bill (ใบแจ้งค่าซ่อม) for the driver: the car, the Contract Holder, each piece of work with its parts and prices, what the Cooperative pays marked, and only what the Contract Holder owes as the total. It states a cost, never a payment. A bill printed again after a Manager reopened the Visit is marked as a revision. Only the Manager and the Clerk print it.
- Each car has its own page with one history: its Cooperative, last mileage, and every Visit at every Branch, newest first, with the work and the parts signed for under it. The counter also sees the Contract Holder since when, the regular Drivers, the name each Visit charged, and the prices. A Mechanic sees the work and parts with no prices or names. It opens from the counter's car card and from the plate on a Visit.
- The Mechanic or the counter adds photos to an open Visit, with the Tablet's camera or from the device. Each photo is made smaller on the device first (at most 1600 px and 1.5 MB) and kept in the database. Photos show on the Visit and in the car's history, only to staff of that Branch and the Manager. A Mechanic removes their own and the counter removes any, while the Visit is open. They are never on the Repair Bill.
- Sales or the counter links a person's LINE to a car (เชื่อม LINE, from the counter's car card, the car's page, or Sales' plate search under นัดซ่อม). Only the car's Contract Holder and its regular Drivers can be linked. Each link is for one person, works once and expires after a day; it shows as a QR code and an address to send. The person opens it in LINE and sends the message it prepares to the Workshop's LINE Official Account, whose webhook (`/api/line/webhook`, checked by LINE's signature) links them, or replies in Thai why not. A linked person shows "LINE เชื่อมแล้ว" on the car; staff can unlink them, and changing the Contract Holder or removing a regular Driver ends their link. Nothing works with LINE until the Workshop's own account is connected ([issue 32](https://github.com/tradergunny/ratchaphruk-fleet/issues/32)): set `LINE_OA_BASIC_ID`, `LINE_CHANNEL_SECRET` and `LINE_CHANNEL_ACCESS_TOKEN` (see `.env.example`).
- Sales or the counter books a car in (นัดซ่อม): a day, the morning or the afternoon, the work expected and the problem the driver reports, with no hour and no limit per half-day. A car has one Appointment to come at a time. The invitation goes to the car's Contract Holder at that time, in Thai on LINE if they are linked, with two buttons: สะดวก, or เลือกวันอื่น, which offers the next days and moves it there. Otherwise the Clerk phones and records the answer. An Appointment is waiting, confirmed, arrived (once a Visit is opened for it) or missed (its half-day passed without the car); waiting and missed ones stay on the list to phone or rebook, and nothing chases the driver. The Clerk's counter shows today's Appointments for their Branch, and opening a Visit for a booked car offers to do the planned work.
- A linked driver can ask for a day themselves on LINE (ขอนัดซ่อม, tapped or typed): they pick one of their cars, the Branch, a day and its half, then type the problem. It is only a request until Sales or the Clerk of that Branch (or the Manager) answers it under นัดซ่อม: confirming makes a confirmed Appointment and sends the driver its card; offering another day sends an invitation they accept or pick again; or staff close it and the driver is asked to call. Only the car's Contract Holder and its linked regular Drivers can ask. The counter shows how many requests wait.
- The counter (Manager, Clerk) can mark on a car's page that its driver seems to have left it (แจ้งสำนักงาน), with a note of what they saw. The Manager sees those cars under งานสำนักงาน, with the Contract Holder in our records, and marks each dealt with (จัดการแล้ว). A car carries one flag at a time. Nothing changes the contract records: the cooperative's own program stays the official record ([issue 33](https://github.com/tradergunny/ratchaphruk-fleet/issues/33)).
- The other home screens are still empty. The rest of release 1 comes with the issues under [release 1](https://github.com/tradergunny/ratchaphruk-fleet/issues/7).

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

Open http://localhost:3000 and sign in. Everyone is an invented person in a demo Workshop that borrows the cooperative's name marked as an example, สหกรณ์ราชพฤกษ์แท็กซี่ จำกัด (ตัวอย่าง). It has two Branches, three invented Cooperatives, nineteen cars (try typing `ทก 12` at the counter), a drafted Repair Type list (`prisma/repair-types.ts`, not the workshop's own) and a made-up Parts List (อะไหล่, prices for the Manager and Clerk only).

On top of that the seed makes one made-up working week (`prisma/seed-story.ts`), so no screen is empty: six cars in the workshop (รออะไหล่ 2, รอซ่อม 1, ซ่อมอยู่ 3) and two finished today, signed Parts Requisitions on most of the last seven days, closed Visits with a Repair Bill, Appointments today and tomorrow, two photos, a Contract Mismatch, a changed price, a car flagged to the office, and an oil-change interval of 10,000 km. ทก 1201 is deliberately not in the workshop: the sales demo opens its Visit live ([docs/sales/demo-script.md](docs/sales/demo-script.md)).

The week is made once and dated from the moment it was seeded, so "today" on the Manager's home is the day you ran it. To wipe the demo Workshop's cars, parts and records and make them again dated from now:

```bash
SEED_RESET=1 npm run db:seed
```

It keeps Branches, staff, logins and paired Tablets. It runs only on a local database or one marked `DEMO_DATA=1`.

| Login | Password | Role | Branch |
|---|---|---|---|
| `manager@demo.test` | `demo1234` | Manager | all |
| `clerk@demo.test` | `demo1234` | Clerk | สาขา 1 |
| `sales@demo.test` | `demo1234` | Sales | สาขา 1 |
| `clerk2@demo.test` | `demo1234` | Clerk | สาขา 2 |

Each Branch also has Mechanics and a Storekeeper, who have no email. To sign in as one:

1. Sign in as the Manager or a Clerk and open แท็บเล็ต.
2. Set this browser up as a Tablet. You are signed out and shown the Branch's names.
3. Tap a name and type the PIN, `1234`. A Mechanic sees the Branch's cars in the workshop, records the work on each and asks for parts. The Storekeeper (วิไล) sees the requisitions waiting, hands the parts over, and has the Mechanic sign on the same screen.

The same password and PIN work on [the demo address](#the-demo-address), where everyone is made up too. The seed refuses them on any other hosted database.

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
app/                    # screens: /login, /tablet, each role's home, ตั้งค่า
auth.ts, proxy.ts       # the two ways in, and the rule that every page needs a session
lib/tenant.ts           # one Workshop never reaches another: forWorkshop()
lib/access.ts           # what one person may see: forStaff() (Branch, role, prices)
lib/permissions.ts      # which role may open which screen: can()
lib/sign-in.ts          # email and password; name and PIN; is a session still good
lib/pin.ts, tablet.ts   # the four-digit PIN and its lock; a Branch's Tablet
lib/staff-admin.ts      # what a Manager does to Branches, staff, PINs and Tablets
lib/cars.ts             # cars, Cooperatives, Contract Holder periods, regular Drivers
lib/visits.ts           # opening a Visit, open Visits, a car's Visits across Branches
lib/work.ts             # the work on a Visit, and the Repair Type list
lib/parts.ts            # the Parts List; its prices are stripped for those who never see one
lib/requisitions.ts     # Parts Requisitions: a Mechanic asks, the parts room's queue
lib/handover.ts         # the parts room hands over; the Mechanic signs with name, finger and PIN
lib/signature.ts        # a drawn signature as SVG path data
lib/requisition-pdf.ts  # the frozen PDF made at signing (fonts in lib/pdf-fonts, OFL)
lib/overview.ts         # the Manager's Daily Overview: only signed quantities count
lib/manager-home.ts     # the Manager's home: each Branch today, the cars and their waiting requisitions
lib/reports.ts          # the revenue report: closed Visits by Payer, parts at Parts List prices
lib/reports-file.ts     # that report as an Excel file: a sheet by day, by month and by car
lib/stock.ts            # stock of counted parts coming in, and what is left at each Branch
lib/parts-file.ts       # the Manager's Excel of parts handed out over a date range
lib/xlsx.ts             # .xlsx files written by hand: sheets, styles, filters, print settings
lib/closing.ts          # pricing a Visit, Payers per work and part, closing and reopening
lib/repair-bill.ts      # the printed Repair Bill of a closed Visit
lib/car-history.ts      # the car's page: every Visit at every Branch
lib/photos.ts           # photos on a Visit: add, remove, read
lib/photo-resize.ts     # making a photo smaller in the browser before upload
lib/line-link.ts        # a person's LINE linked to a car with a one-time link
lib/abandoned-cars.ts   # a car its driver seems to have left, flagged to the office
lib/fleet-import.ts     # the workshop's cars from a CSV file (scripts/fleet-import.ts)
lib/line-webhook.ts     # what the Workshop's LINE account receives, and the replies
lib/appointments.ts     # Appointments: booking, the driver's answer, arrived and missed
lib/appointment-requests.ts # a driver's own request on LINE, and staff's answer
lib/line-messages.ts    # what LINE shows the driver, in Thai, and the push to LINE
lib/line-status.ts      # the Manager's read-only check that the LINE account is connected
lib/normalize.ts        # plates (and phones) in one stored form
lib/money.ts            # money as integer satang, shown as baht
lib/dates.ts            # Buddhist-era dates in Bangkok time
lib/visit-number.ts     # gap-free numbering per Workshop
messages/               # every UI string, Thai and English
prisma/                 # schema, migrations and the made-up seed
tests/                  # the proofs: tenancy, access, sign-in, settings
```

These foundations were copied from [tradergunny/AutomotiveOA](https://github.com/tradergunny/AutomotiveOA), the garage product, as ruled in decision 39 of [the brief](docs/milestones/M9-fleet-repair-trial.md): login, tenancy, roles, Thai/English, plates, satang, numbering, printing and deployment. The garage's Shop is the Workshop here. None of its tables or screens came over.

**Tenancy.** Every table except `workshops` carries `workshop_id`, and application code never filters by it by hand: `forWorkshop(workshopId)` returns a database client that scopes every read and write. `tests/tenant-guard.test.ts` proves that one Workshop cannot read or change another's rows.

**Who sees what.** Screens never use `forWorkshop()` directly. They get `forStaff()` from `tenantDb()` or `tenantContext()` in `lib/session.ts`: a client for the signed-in person that refuses tables their role may not touch, narrows Branch-scoped tables to their own Branch, and removes every price (any field named `...Satang`) from every answer for a Mechanic, Storekeeper or Sales login. Hiding a button is never the protection. The reasoning is in [ADR-002](docs/adr/ADR-002-access-rules-at-the-data-layer.md) and the proof in `tests/access.test.ts`.

A model added to `prisma/schema.prisma` fails the type check until it is classified in both `lib/tenant.ts` and `lib/access.ts`, and `tests/access.test.ts` fails until a Branch-scoped table, or a table with a price, has its own case there.

**Printing.** A printed document is an ordinary page inside an element with the class `print-doc`, printed by the browser (`components/blocks/print-button.tsx`, and the print rules in `app/globals.css`). Nothing prints yet.

**Changing the schema.** Edit `prisma/schema.prisma`, classify any new model in `lib/tenant.ts` and `lib/access.ts`, then:

```bash
npm run db:migrate:new
```

## The demo address

https://ratchaphruk-fleet.vercel.app, on made-up data only. It has the same made-up people as a local setup, with the same logins: `manager@demo.test` / `demo1234` and the others in the table above, and PIN `1234` on a Tablet. Anyone who reads this repo can sign in there, so it must never hold real data. Before the workshop's own data goes anywhere (issue 35), it gets its own database without `DEMO_DATA`, and its own password and PIN.

How it is set up:

- Vercel project `ratchaphruk-fleet`, built from this repo's root in Singapore. Vercel runs the `vercel-build` script in `package.json`, which applies the migrations and then builds. There is deliberately no `vercel.json` at the repo root: the LINE demo's project, rooted at `demo/line-live`, would pick it up and fail to build.
- A Neon Postgres database, `ratchaphruk-fleet-demo`, also in Singapore, connected to the production environment only. It supplies `DATABASE_URL` and `DATABASE_URL_UNPOOLED`.
- `AUTH_SECRET`, and `DEMO_DATA=1`, which marks every signed-in page as made-up data.
- The free database goes to sleep when unused and takes a few seconds to wake. `prisma.config.ts` gives the migration step thirty seconds to connect, so a deploy after a quiet spell does not fail on it.
- A push to `main` deploys. Preview deployments are switched off, because a preview would run an unmerged branch's migrations against the one demo database.

After a change to the seed, run it against the hosted database. With `DEMO_DATA=1` it uses `demo1234` and `1234`, and resets them for everyone the seed made. `DEMO_DATA` is a sensitive variable on Vercel, so `vercel env pull` leaves it out: state it in the command. On a hosted database without `DEMO_DATA=1` the seed needs `SEED_PASSWORD` (10 characters or more) and `SEED_PIN` instead.

```bash
npx vercel env pull .env.demo.local --environment production
```

```bash
(set -a; . ./.env.demo.local; set +a; DEMO_DATA=1 npm run db:seed)
```

Before a demo, wipe it and seed it again so that "today" is the day of the demo (every record there is made up):

```bash
(set -a; . ./.env.demo.local; set +a; DEMO_DATA=1 SEED_RESET=1 npm run db:seed)
```

## The pilot address

https://ratchaphruk-fleet-pilot.vercel.app, for the workshop's own data during the pilot (M9 decisions 41 and 45). It is a second Vercel project, `ratchaphruk-fleet-pilot`, built from the same repo and branch as the demo and set up the same way, with three differences:

- Its own Neon database, `ratchaphruk-fleet-pilot`, in Singapore. Nothing is shared with the demo's.
- No `DEMO_DATA`, and its own `AUTH_SECRET`. It was never seeded: `npm run workshop:setup` made its Workshop, one Branch and one Manager, so none of the logins in this file work there.
- It holds the owner's list of cars, loaded with `--without-people`. Names and phones go in only once the data permission is signed ([issue 35](https://github.com/tradergunny/ratchaphruk-fleet/issues/35)), with `--permission-signed`.

A push to `main` deploys both addresses and applies the migrations to both databases. Never run the seed, or anything with `DEMO_DATA=1` or `SEED_RESET=1`, against the pilot database.

## Importing the workshop's cars

We copy the workshop's list of cars, Cooperatives and Contract Holders from a CSV file exported from their own program ([issue 22](https://github.com/tradergunny/ratchaphruk-fleet/issues/22)). We run it; there is no upload screen. Their program stays the official record, and we never write to it.

The header names the columns, in Thai or English: ทะเบียน (`plate`, required), จังหวัด (`province`), สหกรณ์ (`cooperative`, required for a new car), ผู้ถือสัญญา (`holder_name`), เบอร์โทร (`holder_phone`), วันเริ่มสัญญา (`holder_since`, `2026-01-05` or `5/1/2569`). Other columns are ignored and listed. A made-up example: [docs/import/cars-sample.csv](docs/import/cars-sample.csv). Excel saves this as "CSV UTF-8".

See what it would do, writing nothing:

```bash
npm run fleet:import -- docs/import/cars-sample.csv --dry-run --made-up
```

Then run it without `--dry-run`. Running the same file again changes nothing. A different Renter ends the old contract period, which is kept, and starts a new one; a blank name never ends a contract. Visits are never touched. A plate on several rows counts once when the rows say the same thing and is rejected when they disagree. Every row is reported as created, changed, unchanged, repeated or rejected with its reason.

The file is CSV or the owner's own Excel list (`.xlsx` or `.xlsm`), whose first sheet is read; a macro in it is never run. Besides the plate, Cooperative and Renter it reads what the list says about the car: chassis number, brand, model, fuel, Portfolio (พอร์ต) and Rental status (the list's สถานะรถ). `--list-day 2026-12-12` says which day the list was made, and the car's page shows it.

The command makes you say what the file holds, with exactly one of three flags:

- `--made-up`: the file is invented.
- `--without-people`: the real list, with every name, phone and contract date left unread. This is how the cars go in before the workshop has signed the data permission ([issue 35](https://github.com/tradergunny/ratchaphruk-fleet/issues/35)), and only into a private database, never the demo address.
- `--on-this-machine`: the real list with its people before the permission is signed, only into a database on this computer (`localhost`); any other database is refused (M9 decision 49).
- `--permission-signed`: the real list with its people, only once the permission is signed.

With one Workshop in the database it is chosen for you; otherwise name it with `--workshop <id>`.

### A database with real data only

`npm run db:seed` fills a database with the demo: made-up cars, people, Repair Types, parts and logins. A database that will hold a workshop's real data must not be seeded. Start it empty instead, with its Workshop, one Branch and one Manager, and nothing else:

```bash
SETUP_PASSWORD='<10 characters or more>' npm run workshop:setup -- --workshop '<name>' --branch '<name>' --manager-name '<name>' --manager-email '<email>'
```

It refuses a database that already has a Workshop. Leave `DEMO_DATA` unset there, so no screen says the data is a sample. Then import the owner's list, and add the other Branches, people, Repair Types and parts in Settings.

## Connecting LINE

Nothing reaches LINE until the workshop's own LINE Official Account is connected ([issue 32](https://github.com/tradergunny/ratchaphruk-fleet/issues/32)). Only the account's owner, or an Admin on it, can do that. A guided script opens each console page and says what to click:

```bash
./scripts/connect-line.sh
```

It walks through finding who owns the account, turning on its Messaging API, pasting `LINE_OA_BASIC_ID`, `LINE_CHANNEL_SECRET` and `LINE_CHANNEL_ACCESS_TOKEN` into the Vercel project's Production settings by hand, redeploying, pointing the webhook at `/api/line/webhook` with "Use webhook" on, and turning off the account's Auto-response so a driver's link message is not answered twice. The script never asks for the token or the secret.

To check it without sending anything, a Manager opens Settings, then LINE ของอู่ (`/settings/line`). It asks LINE which account the token belongs to and where the webhook points, and never shows the token or the secret. LINE's own Verify button on the webhook gets 200 for its empty test, and nothing changes.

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
