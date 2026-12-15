# M9 — Fleet repair trial

The first milestone of the new direction. Goal: one Clerk at one workshop counter records every car's Visit faster than paper plus retyping, each car gains a history that stays with it when its driver changes, and the manager can decide whether that is worth paying for. Decided in the 2026-11-08 grill session after the Ratchaphruk taxi cooperative interview. The fleet product replaces the garage product; CONTEXT.md gains **Driver**, **Contract Holder**, **Contract Mismatch**, **Visit**, **Repair Bill**, **Clerk**, **Repair Type**, **Repair Group**, **Workshop** and **Cooperative**.

> **2026-11-18: moved to its own repo.** The founder split the fleet product out of AutomotiveOA into this repo and said it is not meant to replace the garage product. Decision 1, Step 7 (hide the garage product), and the proposal to build new tables beside the garage ones assumed one shared codebase; revisit them, and decide which AutomotiveOA code to bring over, before Step 1. Code links below point at AutomotiveOA as of the split. The rest of this brief is unchanged.

> **2026-11-18: Payer added, Appointments shown in the mockup only.** After a survey visit to the workshop (not the Step 0 site visit), a grill session ruled that each piece of work has a **Payer**: see decisions 16–20 and [ADR-001](../adr/ADR-001-payer-per-piece-of-work.md). Steps 1, 4, 6 and 8 are amended below. **Appointments** are in CONTEXT.md and the mockup, and stay out of this milestone's build.

> **2026-11-20: the trial is dropped and the real product starts.** The workshop saw the demo on 2026-11-18 ([their feedback](../interviews/2026-11-18-demo-feedback.md)) and asked for it to be deployed. A grill session then ruled decisions 21–38 below. They replace decisions 8, 15 and 20, the "files only" rule and the two-week trial. **Steps 0–9, "What the site visit must settle" and "Done when" still describe the dropped trial.** They stay for the record only. The work is now in GitHub issues, one parent per release: [release 1](https://github.com/tradergunny/ratchaphruk-fleet/issues/7), [release 2](https://github.com/tradergunny/ratchaphruk-fleet/issues/8), [release 3](https://github.com/tradergunny/ratchaphruk-fleet/issues/9) and [release 4](https://github.com/tradergunny/ratchaphruk-fleet/issues/10). Where the steps below disagree with decisions 21–38 or with an issue, the decisions and the issue win.

**Branch:** `m9-fleet-repair-trial` · **Gate:** a two-week trial at one counter meets the pass marks below, and a named decision-maker answers on price. *Replaced 2026-11-20 by decision 21.*

**How to work this brief.** Step 0 happens first and involves no product code, because most of this brief rests on one machine-transcribed interview. It can change or stop everything after it. Steps 1–9 follow M7.10's rules: one commit or a few per step, tests written before the wiring they test, and `npm test`, `npm run lint` and `npx tsc --noEmit` green before the next step. If a step needs a decision this brief does not make, stop and ask.

## Read first
- [CONTEXT.md](../../CONTEXT.md) — the terms above. Older terms still describe the garage product.
- The interview findings, site visit plan and transcripts in Google Drive: Project Seed > Interviews > Ratchaphruk Taxi CO-CP LTD.
- [lib/tenant.ts](https://github.com/tradergunny/AutomotiveOA/blob/7fa0fce/lib/tenant.ts) — every new model must be classified, and [tests/tenant-guard.test.ts](https://github.com/tradergunny/AutomotiveOA/blob/7fa0fce/tests/tenant-guard.test.ts) extended.
- [lib/case-reference.ts](https://github.com/tradergunny/AutomotiveOA/blob/7fa0fce/lib/case-reference.ts) (transactional numbering), [lib/normalize.ts](https://github.com/tradergunny/AutomotiveOA/blob/7fa0fce/lib/normalize.ts) (plates), [lib/money.ts](https://github.com/tradergunny/AutomotiveOA/blob/7fa0fce/lib/money.ts) (satang), [lib/permissions.ts](https://github.com/tradergunny/AutomotiveOA/blob/7fa0fce/lib/permissions.ts) (roles) — reuse these.
- [app/(app)/cases/[id]/quotations](https://github.com/tradergunny/AutomotiveOA/blob/7fa0fce/app/(app)/cases/%5Bid%5D/quotations) and [components/blocks/print-button.tsx](https://github.com/tradergunny/AutomotiveOA/blob/7fa0fce/components/blocks/print-button.tsx) — the existing printable-document pattern.
- [prisma/schema.prisma](https://github.com/tradergunny/AutomotiveOA/blob/7fa0fce/prisma/schema.prisma) `Vehicle`, `Customer`, `RepairCase`, `Job`, `ServiceCatalogItem` — see the proposal below for why new models sit beside them.
- [AGENTS.md](https://github.com/tradergunny/AutomotiveOA/blob/7fa0fce/AGENTS.md) — read the Next.js guide in `node_modules/next/dist/docs/` before writing code.

## Scope (in)

### Step 0 — Site visit and clickable mockup
Before the visit, tag the current `main` as `garage-v1` so the garage product stays recoverable. Build a clickable mockup with fake data, showing the counter screen, the car's page with repeat warnings, and the Repair Bill, using the founder's visual reference if it has arrived. Take it to the workshop and collect every answer under **What the site visit must settle**. Update CONTEXT.md and this brief with what changes. Measure the baseline before anything else changes: minutes per Visit on paper plus retyping, with receipt time timed separately.
**Do not start Step 1 until** the founder has reviewed the answers and the workshop has agreed to the trial and to sharing its data.

### Step 1 — Schema
New models, all tenant-classified: `Driver`, `ContractAssignment`, `Cooperative`, `RepairGroup`, `RepairType`, `Visit`, `VisitLine`, `ContractMismatch`.
- `Vehicle` gains its `Cooperative`, and its `primaryCustomerId` and `bodyType` become optional, because imported cars have neither. Handle the resulting type errors in garage code with the smallest guards that compile; do not restyle or extend that code.
- `Driver` has a name and an optional phone. Phone is not an identity key here: their data may lack phones, and drivers may share them.
- `ContractAssignment` links a `Vehicle` and a `Driver` with a contract reference, contract type (`RENT_TO_OWN`, `RENTAL`, `MEMBER_OWNED`, `UNKNOWN`) and start and end dates.
- `Visit` has a per-Workshop reference, opened and closed timestamps, staff attribution, the symptom, `mileageKm`, `mileageMissingReason`, and a snapshot of the charged name. Exactly one of `mileageKm` and `mileageMissingReason` is set.
- `VisitLine` has an optional `RepairType`, a title snapshot, a note (parts go here), the price, the suggested price at the time, and who changed it when they differ.
- `RepairType` has a default Payer and `VisitLine` has a Payer (`CONTRACT_HOLDER` or `COOPERATIVE`). A line with no `RepairType` starts as `CONTRACT_HOLDER`.
**Tests:** migration applies on a fresh database; tenant guard passes; a Visit with neither mileage nor a reason is rejected; a line takes its Repair Type's default Payer.

### Step 2 — Import, then correct
A command-line script (`npm run fleet:import -- <file>`) reads their list of cars and Contract Holders, in whatever columns Step 0 discovers. It is idempotent, reports what it created, changed and rejected, and never touches a closed Visit. A changed holder ends the old `ContractAssignment` and starts a new one. Run by us for the trial, regularly, likely weekly; no upload screen. The same script path loads the Repair Types the workshop gave us.
**Tests:** re-running a file changes nothing; a changed holder keeps the old assignment's dates; a clerk's Visit correction survives an import and stays a mismatch; closed Visits keep their charged name; a duplicate plate in one Workshop is rejected and reported (`Vehicle` is unique on plate per Shop, ignoring province).

### Step 3 — Open a Visit
The Clerk's home screen is the open Visits list plus one plate box. Typing a plate shows the car, its Cooperative and Contract Holder, and the last few repairs. The Clerk confirms or corrects the holder, enters mileage or a reason, enters the symptom, and optionally who brought it in. A plate that is not found can be created there and then, for the first-visit fallback. A mileage below the car's last reading asks the Clerk to check, and does not block.
**Tests:** one per rule; a correction produces one `ContractMismatch` and leaves the car's holder unchanged; the fallback creates a car with no holder.

### Step 4 — Close a Visit and print the Repair Bill
Add lines by typing a few letters and picking a Repair Type, or by typing freely. A suggested price fills in and can be edited with no approval. Close the Visit and print the Repair Bill in Thai: car, Contract Holder, work, part notes, cost, date and reference. It must not read as a receipt. Each line shows its Payer, which the Clerk can change. The bill lists every line, marks the ones the Cooperative pays, and totals only what the Contract Holder owes. When that total is zero the Visit still closes, and printing is optional.
**Tests:** closing with no lines is rejected; an edited price records who and from what; a closed Visit cannot be edited by the Clerk; the bill never shows payment status; Cooperative-paid lines are left out of the total; a Visit with only Cooperative-paid lines closes with a zero total.

### Step 5 — The car's page
One page per car: Cooperative, current Contract Holder and since when, last mileage, and every Visit newest first with who was charged. History stays when the holder changes. No warnings here unless Step 8 is on.
**Tests:** two holders on one car show one history with the right name on each Visit.

### Step 6 — Manager's lists and the office file
For the Manager login: Contract Mismatches to settle, changed prices, and the trial's counts (free-text share, mileage exceptions, Visits entered the same day). A button exports closed Visits for a date range as a file the office can use to enter charges into their instalment program. The file carries only what Contract Holders owe: Cooperative-paid lines are left out, and so is a Visit whose total is zero.
**Tests:** a Clerk cannot see these; the export holds each Visit's charged name and the Contract Holder's total; a Visit with only Cooperative-paid lines is not exported; settled mismatches leave the list.

### Step 7 — Hide the garage product
Navigation shows only the fleet screens. Garage routes, customer LINE sending, Arrivals and public document links are turned off for a fleet Workshop but stay in the code. No deletions during the trial. Fleet Workshop setup needs a real login for the Clerk and Manager, seeded by script.
**Tests:** a fleet login cannot reach a garage route; no LINE message can be sent; the tenant guard still passes.

### Step 8 — Past repairs, only if Step 0 found usable records
Load past repairs as closed Visits, marked as imported, and match their descriptions to Repair Types where possible. Then turn on repeat warnings on the car's page, the "keeps coming back" and cost-per-car lists, and the oil-change due list. Cost per car is split by Payer. Oil-change due is an estimated date, never a countdown from a mileage we have not read. **Skip this whole step if the data is not usable**: the trial then tests speed and adoption only, the mockup shows the rest, and these features wait.
**Tests:** a car with three matching repairs in the window warns; freely typed work never triggers a warning; imported Visits are labelled.

### Step 9 — Trial readiness
Taken from M8, only what a trial with real people's data needs: a production database with working backups, a real deploy, restricted logins, and a written permission from the workshop covering the personal data we hold, what it is for, who can see it, and how it is deleted if the trial stops. Have someone qualified check this against Thailand's personal data law (PDPA). Train the Clerk, then run the first week beside the paper logbook and the second without it.

## Scope (out — do not build)
- **Rebrand and visual redesign.** The name, colors and look change, but after the founder's reference arrives, in their own milestone. The trial may use the reference if it is ready, and stays plain if not. M7.11 is cancelled.
- **Live tracking through the workshop:** stages, quality check and the board.
- **Quotations, approvals, Damage Map and Inspection** in the fleet flow.
- **Payments, instalments and receipts.** Those stay in their program. A Repair Bill is not a receipt.
- ~~**Mechanic logins or mechanic screens.**~~ *In scope since 2026-11-20, decision 23.*
- **Stock, suppliers and counting parts on the shelf.** *Separate parts rows and part prices are in scope since 2026-11-20, decisions 24–28.*
- ~~**Appointments and driver-facing LINE messages.**~~ *In scope since 2026-11-20, decision 33.* Some older drivers' phones have no screens, and drivers change often.
- **An insurer as a Payer.** Body work paid through an insurance claim is not modelled.
- **Writing to their program's database.** *Since 2026-11-20 we take a read-only copy each day, decision 36.*
- **Rent, GPS, fines and ride-hailing.** The fine and tax-sticker rule is a question to raise with them, not a feature. Driving-hour alerts need GPS and are parked in [LATER.md](../LATER.md).
- **Upload screens for imports, and a second Workshop.** *Branches of one Workshop are in scope since 2026-11-20, decision 30.*

## Decisions — ruled by the founder 2026-11-08
1. The fleet product replaces the garage product, rather than running beside it.
2. The brand and whole look change; the visual reference comes later.
3. Repairs charge the Contract Holder, not whoever brought the car in. *Amended 2026-11-18 by decision 16: this now covers only the work the Contract Holder pays for.*
4. The trial records Visits (open, closed) and does not track them live.
5. Cars and Contract Holders are imported and corrected by the Clerk; typing at first visit is the fallback.
6. Their contract program is the official record. A Clerk's correction changes that one Visit and raises a Contract Mismatch. Closed Visits never change who they charged.
7. The trial stops at the Repair Bill. Instalments stay in their program, with a file of closed Visits for the office.
8. The Clerk enters everything; mechanics do not use the system. *Replaced 2026-11-20 by decision 23.*
9. Work is picked from a Repair Type list with free text as the fallback.
10. Prices are suggested and editable with no approval, and changes are visible to the manager.
11. Warnings and manager reports join the trial only if past repairs can be imported.
12. The trial covers every car at this counter, labelled by Cooperative.
13. Mileage is required, with a recorded exception.
14. Their program keeps issuing receipts; receipt time is measured separately.
15. Parts are a simple note on the work. *Replaced 2026-11-20 by decision 24.*

## Decisions — ruled by the founder 2026-11-18
16. Each piece of work has a Payer, the Contract Holder or the Cooperative. Routine maintenance defaults to the Cooperative; wear repairs and accident damage default to the Contract Holder. The default comes from the Repair Type and the Clerk can change it.
17. The Payer rule ignores the contract type until the site visit says otherwise.
18. An insurance claim is not a Payer.
19. One Repair Bill lists all the work, marks what the Cooperative pays, and totals only what the Contract Holder owes. The office file carries only what Contract Holders owe.
20. Appointments are started only by the workshop, and are shown in the mockup without being built in this milestone. *Replaced 2026-11-20 by decision 33.*

## Decisions — ruled by the founder 2026-11-20
After the workshop's [feedback on the demo](../interviews/2026-11-18-demo-feedback.md). Terms are defined in [CONTEXT.md](../../CONTEXT.md).

**How we proceed**

21. The real product is built now. The mockup-first gate and the two-week trial with pass marks are dropped. Two conditions stay: no real person's name, phone or LINE goes in before the workshop signs a permission for the personal data we hold, and daily use on real data starts only after a named person agrees a price. *The second condition was amended 2026-12-14 by decision 41.*
22. Release order: (1) logins and roles, cars copied in, the Clerk opens a Visit, the Mechanic adds work, Parts Requisition, handover, signature, the frozen copy, the Daily Overview and its Excel file; (2) closing a Visit and the Repair Bill with parts and Payers; (3) Appointments on LINE; (4) rental status, then revenue reports.

**Mechanics and parts**

23. Mechanics use the system. They share tablets in the repair area and sign in with their name and a PIN. A Mechanic adds work by picking a Repair Type or typing, with an optional note, sees no prices, and does not mark work as finished.
24. Parts are recorded on a Parts Requisition, each part on its own row. A requisition for a car needs an open Visit and names the piece of work the parts are for. A requisition "for the workshop" has no car, for things not used on one car.
25. The Mechanic picks parts from the Parts List or types a name. The Storekeeper can match a typed name to the list at handover.
26. The Storekeeper may change a quantity, swap an item or mark one as unavailable. The Mechanic signs for what was received, and only that is reported as used. The original request stays visible.
27. The Mechanic signs with a finger on the parts-room tablet, after name and PIN. Signing freezes a PDF with no prices. Nothing is printed. The Storekeeper, Clerk and Manager can open it later.
28. Parts have prices on the Parts List. Only the Clerk and the Manager see them. Each part takes the Payer of its piece of work, the Clerk can change it, and parts are listed on the Repair Bill.

**People and places**

29. Five roles: Clerk (the office counter, sees everything), Mechanic, Storekeeper, Sales (makes Appointments and writes the driver's problem, nothing else) and Manager (the garage's owner and management). Mechanic, Storekeeper and Sales never see prices.
30. A Workshop has several Branches, each with its own parts room. Each Clerk, Mechanic, Storekeeper and Sales person belongs to one Branch. The Manager sees all of them. A car can come to any Branch.
31. Cars come from more Cooperatives than Ratchaphruk and Boworn. Each is an organisation, never a single person, so the term Cooperative stays.
32. "Renter" is the Contract Holder. A car can also name the Drivers who regularly drive it. A LINE contact belongs to the person.

**Appointments, photos, reports and data**

33. Appointments are in scope. Sales or the Clerk starts one. A driver can also ask for a day on LINE, which is a request until staff confirm it. A person is linked to a car by a one-time link from staff, and only the Contract Holder and the car's named Drivers can be linked.
34. The Mechanic or the Clerk can add photos to a Visit. They show in the car's history, not on the Repair Bill.
35. The Manager's Daily Overview is per Branch and per day: cars in and finished, parts handed out with their cost, by car and by Mechanic, and requisitions still waiting. Its Excel file uses the columns of the Excel the staff type today. The founder has a copy of that file.
36. We take a read-only copy of their database each day: cars, Contract Holders and the Parts List. We never write to it. Their program stays the official record.
37. Rental status upkeep and revenue, cost and profit reports are in scope after release 3. Both need answers from the workshop first. *Reports ruled by the founder 2026-12-08 (issue 34):* revenue is both what Contract Holders are charged and what the Cooperative pays, side by side, split by Payer; cost is parts at the Parts List price only, with no purchase cost and no labour cost, and the report says so; the Manager and the Clerk read it. Which reports the workshop wants (per day, per month, per car) is still to confirm at the next visit. Until then the report adds the same closed Visits up all three ways and can be downloaded as an Excel file (built 2026-12-09, provisional); the questions to ask are in [M9-reports-questions.md](M9-reports-questions.md).
38. Driving-hour alerts and stock counting are parked in [LATER.md](../LATER.md).

**What comes over from AutomotiveOA**

39. Bring over login, tenancy, roles, Thai/English, plate handling, money in satang, reference numbering, printing and deployment. This product gets its own new tables; the garage's `RepairCase`, `Job` and `Customer` are not brought over. Copy what is needed and do not edit AutomotiveOA. This settles the first proposal below and the question left open by the 2026-11-18 split.

## Decisions — ruled by the founder 2026-12-07
40. A driver who asks for a repair day on LINE picks the Branch, as well as the car, the day, the half-day and the problem. Only that Branch's Sales and Clerk, and the Manager, see the request and confirm it or offer another day. Settles the question left open in issue 30.

## Decisions — ruled by the founder 2026-12-14
After the fleet's owner sent their list of cars and a 14-day free pilot was agreed.

41. A 14-day free pilot comes before the price is agreed. It amends decision 21's second condition, that daily use on real data starts only after a named person agrees a price. Three things are fixed before day one: a named person at the workshop who answers yes or no on day 14, the price they are answering on, told to them before the pilot starts, and what happens on day 15 with no answer (the logins are switched off and their data is deleted as the permission says). Decision 21's first condition is unchanged: no real person's name, phone or LINE goes in before the permission is signed (issue 35). The named person and the price are settled in issue 36.
42. The owner's list uses สถานะรถ for whether a car is rented out. That is **Rental status** (สถานะเช่า), a label on the car read from the list and never typed here. What was Car status becomes **Repair status** (สถานะซ่อม). Keeping Rental status right when a driver abandons a car still waits on the workshop (issue 33).
43. The Contract Holder is renamed the **Renter** (ผู้เช่า), and the old term is no longer used. The owner's ชื่อคนขับ column is this person. A name on a car whose Rental status is คืนรถ or รถยึด is not loaded as its Renter, and with no start date in the list a contract period starts on the day of the import. Text and docs change first; the code identifiers are renamed in a pull request of their own.
44. The owner's พอร์ต is a **Portfolio**, a label on the car and nothing more for the pilot. Whether a Portfolio's owner bears what the Cooperative is said to pay is a question for the owner.
45. The cars are loaded now without names or phones, into a new private database with its own passwords and PINs: plate, chassis number, Cooperative, Portfolio, Rental status, brand, model and fuel. Names and phones follow once issue 35 is signed. A plate repeated in the list with identical rows counts once; rows that disagree are rejected and reported to the owner (this replaces Step 2's rule that every row of a repeated plate is rejected).
46. A car shows its maker's mark beside the plate chip, never inside it: a small monochrome SVG in Ink, stored in this repo and not fetched from another site, with the model and fuel in words on a quiet line. A car with no brand in the list shows no mark. Nothing printed carries a mark. The list has two brands, Toyota and MG, so the model and fuel tell cars apart more than the mark does.
47. The owner is not asked to re-send the list during the pilot. One fresh list is asked for when issue 35 is signed, and the names and phones are loaded from that one. A stale Renter is corrected by the Clerk at the counter, a new car is added there, and Rental status is only a label, so an old list stops no work. The car's page says the day the list was read. The daily copy of decision 36 stays the long-term answer (issue 22).
48. The pilot starts at one Branch, with all five roles there from day one. Mechanics and Storekeepers appear on the Tablets under the names the workshop calls them by. The permission of issue 35 gains a line about the staff's own names. Other Branches join after day 14 if the answer on price is yes.
49. The founder's own machine may hold the owner's list with its names and phones before issue 35 is signed, so the screens can be seen as the pilot will show them (ruled 2026-12-14, the same evening). This is the one exception to decision 21's first condition and to decision 45. It covers a database on that machine only: the import refuses to read people into any database that is not local unless the permission is signed, and nothing real goes to the demo address or any hosted database. The local copy is deleted if the permission is refused. The same evening, a screen that lists every car was added (รถทั้งหมด), since a list of 3,813 cars could only be reached one plate at a time.

## Proposals for the founder to veto (not yet ruled)
- **Build new tables beside the garage ones.** *Ruled 2026-11-20, decision 39: new tables, in this repo.* `RepairCase` and `Job` carry stages, payers, authorization and a mandatory quality check, and `Customer` requires a unique phone, all of which the fleet product rules out. New `Visit` and `Driver` models are simpler than bending those. This means less code carries over directly than the findings doc implies: login, tenancy, roles, Thai/English, plates, money, numbering, printing and deployment carry over, while most garage screens do not. Old tables stay untouched until after the trial.
- **Code names.** New code uses the new glossary. Renaming or removing garage code waits until the trial has passed.
- **Fixing a closed Visit.** Clerks cannot edit one. A Manager can reopen it with a reason, which is recorded, and the bill reprints with a revision mark. Otherwise a typo on a bill has no remedy.
- **A car with no Contract Holder** (members' own cars, cars between contracts). The Clerk types the name to charge, and it is flagged as a Contract Mismatch for the office.
- **A car that leaves without a repair.** The Clerk closes the Visit with a reason and no lines, with no bill. This is the one exception to Step 4's rule that a closing Visit needs lines.
- **Who brought the car in** is an optional typed name, so it never slows the counter and does not create a Driver.

## What the site visit must settle
**Whether the trial can happen at all**
- Who decides, who pays, and what would this be worth per month?
- Can they export cars and current Contract Holders? How current is that list, and does it include plates?
- Can they export past repairs? How far back, and what do they look like?
- Who can approve sharing each Cooperative's data?
- Why was their earlier repair module not used? Would their own developers build this next?

**Whether the rulings hold**
- Whose name goes on the bill when a friend brings the car in? Who pays on ordinary rentals and members' own cars?
- Do both Cooperatives' cars come to this workshop? Do they need separate bills?
- How do they know which cars are still in the workshop, and for how long?
- Who writes down what was repaired, and when? Can we see a real mechanic's note?
- How do they set prices? Is there a price list, and who can change a price?
- Do they record mileage today? Who could most easily read it when a car arrives?
- What does their repair program print? Is it an official receipt, and does accounting need it?
- How does a repair charge reach the instalment program, and who enters it?
- Do repair days extend a contract? (Part 6 is unclear.)
- Can drivers repair elsewhere, and do those repairs ever get recorded?
- Would they want parts spending per car? Who would enter it?

**Whether the 2026-11-18 rulings hold**
- Which work does the Cooperative pay for, exactly? Is it only oil changes and periodic service, and where do shock absorbers and brakes fall?
- Does who pays depend on the contract type? The interview said rent-to-own drivers bear their own repair costs.
- Who pays for maintenance on a car that is not Ratchaphruk's?
- Is body work ever paid through an insurance claim, and what happens at the counter when it is?
- How often is the oil changed: by kilometres or by weeks?
- Would they call cars in ahead of time? How do they reach a driver today, and would drivers answer on LINE?
- Are paint, shock absorbers and oil changes really the three most common jobs?

**What we need to collect**
- Their 30–50 most common repairs, in their own words, with groups and typical prices.
- Photos of a blank and a filled-in paper form, a real mechanic's note and a driver's bill.
- Any problems caused by unpaid fines at tax renewal since August 2026.
- The interviewee's name and role, and the first visit's date.

## Done when
**Before the trial:** on a fresh clone, an import loads a sample file, and a Clerk login opens a Visit by plate, closes it and prints a Thai Repair Bill. A Manager sees the mismatch, changed-price and count lists and exports the file. No fleet login can reach a garage screen or send a LINE message. All tests green; PR opened for founder review.

**Trial pass marks, over two weeks at one counter:**
- At least 90% of Visits entered the same day, with plate, work, cost, and mileage or a recorded exception.
- Median time from arrival to Repair Bill is lower than the Step 0 baseline, with receipt time reported separately.
- Each Visit is typed once, and the paper logbook is no longer used by the end of week two.
- A named decision-maker agrees to a price. If Step 8 was skipped, a smaller commitment to the next stage counts.

Report the share of freely typed work, mileage exceptions and changed prices beside these marks, since each one shows where the design needs work. Record the result in [MILESTONES.md](../MILESTONES.md). If the trial misses these marks, the founder decides between revising, stopping, or returning to `garage-v1`.
