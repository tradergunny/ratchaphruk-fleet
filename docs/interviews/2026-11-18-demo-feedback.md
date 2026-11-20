# Demo feedback at the workshop, 2026-11-18

What the garage said after seeing the clickable mockup and the LINE demo. They liked it, want it deployed, and offered access to their database.

**How reliable this is.** The notes below are a GPT summary of the founder's own notes, pasted on 2026-11-20. There is no recording or transcript in this repo, and the people spoken to were not recorded. Treat each line as second-hand until the garage confirms it. The founder's rulings that came out of it are in the [M9 brief](../milestones/M9-fleet-repair-trial.md#decisions--ruled-by-the-founder-2026-11-20) and in [CONTEXT.md](../../CONTEXT.md).

This was not the Step 0 site visit of the M9 brief: no baseline was timed, and who decides, who pays and what it is worth were not answered.

## The notes as received

**Overall goal.** Reduce manual work at the garage by letting staff record repairs and parts usage directly, then turn those records into a daily overview for management.

**1. Repair management**
- Let mechanics enter their own work details.
- Support attaching photos.
- Allow repair appointments through LINE Official Account (LINE@).
- Link each vehicle's registration number with its driver, renter, and owner, including their names and LINE contacts.
- Support vehicles belonging to different owners/co-owners, beyond Ratchapruek and Baworn.
- Track oil changes based on mileage.

**2. Parts requisition workflow**
1. The mechanic requests parts against a vehicle registration number.
2. The parts room receives a notification.
3. Parts staff deliver the requested items.
4. The mechanic signs for receipt on a tablet.
5. The system saves the signed requisition as a PDF, without printing.

Inventory should be separated by branch. The expensive inventory system they mentioned is not a requirement to pursue.

**3. Daily reporting, the clearest pain point.** Currently, employees manually compile an Excel report of the parts and equipment used by the garage each day. The requested improvement is to generate this report automatically from recorded usage, with:
- A simple daily overview for the owner.
- Parts/equipment used during the day.
- Associated vehicle registration and responsible person.
- Excel export.

This clarifies the earlier reporting note: the confirmed need is daily parts/equipment usage reporting. Revenue, repair costs, and profit reporting still need separate confirmation.

**4. Roles and permissions**

| Role | Access and responsibilities |
|---|---|
| Mechanic | Record work, request parts, and sign for receipt. Cannot see prices. |
| Sales | Book repair appointments; potentially record the driver's reported problem. Cannot see prices. |
| Parts-room staff | Receive requests and process parts delivery. |
| Counter staff | See all information, including pricing. |
| Owner / management | Easily review daily activity and reports. |

**5. Rental management needs.** They also raised a problem with rental status becoming outdated, such as when a driver abandons a vehicle and nobody updates the record. This is a separate workflow to clarify before including it in the dashboard scope.

**6. Future project: driving-hour alerts.** Outside the current dashboard project, but something they want in the future.
- Monitor how long a vehicle is being driven.
- Trigger an alert when driving exceeds a limit discussed as 10–12 hours.
- Excessive driving hours may suggest that the registered renter has passed the vehicle to another driver or rented it out again, what they called "ปล่อยผี".
- The alert would flag suspected activity for investigation; driving hours alone would not confirm unauthorized subletting.

**7. Data integration.** They mentioned SQL for transferring existing data. The database structure and transfer method still need technical confirmation.

**Suggested focus for the next demo:** show one complete flow from mechanic requests parts → parts delivered and signed for → usage automatically appears in the daily overview and Excel export.

## Added by the founder on 2026-11-20

- The garage let us call their engineer to connect the database, and "really want us to deploy".
- Mechanics request parts (แจ้งเบิกอะไหล่) and see no prices. Sales only books repairs (นัดซ่อม), may write down what the driver says is wrong, and sees no prices. The counter, in the office, sees everything.
- The other owners are organisations, not single people.
- The garage has several branches.
- The founder has a copy of their daily Excel. It is not in this repo yet.
- The garage has tablets and can provide perhaps one for each floor. There are two floors.
- Their existing data "has something to do with SQL". Nothing more is known about it.

## Still to ask the garage

- How many Branches there are, and where.
- Which Cooperatives other than Ratchaphruk and Boworn send cars.
- Which SQL database their data is in, how we get a read-only login or a backup, and whether it holds a parts list with prices and past repairs.
- Whether "two floors, one tablet each" is one Branch or all of them, and which floor the parts room is on. If the parts room shares a floor's tablet with the Mechanics, one tablet serves both.
- What "equipment" covers in their daily Excel.
- Rental status: what happens today when a driver abandons a car, who should update the record, and what the statuses are.
- Revenue, repair cost and profit: which reports they want, and for whom.
- Who signs the permission for the personal data we will hold, and who agrees the price.
- The names and jobs of the people at this visit.
