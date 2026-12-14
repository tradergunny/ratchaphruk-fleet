# CONTEXT.md — Domain Glossary

Canonical language for the fleet repair record. These terms are used consistently in code, UI, and docs.

## Product shape

A per-vehicle repair record for in-house fleet workshops, built first with the Ratchaphruk taxi cooperative (founder ruling, 2026-11-08). No name is chosen yet. One Workshop is the tenant. The UI is Thai.

Split out of AutomotiveOA on 2026-11-18. The garage product keeps its own glossary there; where a term below says it replaces a garage term, that names AutomotiveOA's nearest equivalent.

## Core concepts

### Driver
Any person who drives a taxi or brings one in for repair. Being a Driver says nothing about owing money: a friend who brings the car in is a Driver and is recorded on the visit as the person who brought it.

A car can name the Drivers who regularly drive it without holding its contract, such as a second-shift driver. A Driver has a name and may have a LINE contact, which belongs to the person and not to the car (ruled 2026-11-20).

### Renter
The Driver responsible for a car under a contract, for a stated period. Work the Renter pays for (see **Payer**) is charged to whoever is the car's Renter at the time of the visit, not to whoever brought it in. The car's history stays with the car when its Renter changes. In Thai the Renter is **ผู้เช่า**, the workshop's own word. The owner's list of cars heads this person ชื่อคนขับ; that column is the person on the contract, not whoever is driving (confirmed by the founder, 2026-12-14). Called Contract Holder (ผู้ถือสัญญา) until 2026-12-14; that term is no longer used. A Renter is not simply a Driver (คนขับ): a friend who brings the car in is a Driver and is never charged.

The cooperative's contract program is the official record of who holds a contract. If the clerk knows better at the counter, the correction changes who that one Visit charges and is flagged to the office as a **Contract Mismatch**; it does not change the car's Renter, and the office settles it in their own program. Paused by the founder (2026-12-09): the Manager no longer sees or settles Contract Mismatches, and the counter is no longer told the office will check; the correction itself, charging the name the Clerk types, stays. While paused, a Contract Mismatch is still recorded whenever a Visit charges a name other than the recorded Renter's, including when the car has no Renter on record; names are compared as written, so the same person spelled differently also raises one. A closed Visit keeps the name it charged, whatever the records say later. Working assumption pending the site visit (ruled 2026-11-08): the interviews support this only for rent-to-own; ordinary rentals, members' own cars and a car with no current contract are unconfirmed.

When a driver seems to have left a car, staff flag it to the office, and the Manager sees the flagged cars in a list. The flag changes nothing about the Renter: the office sorts it out in the cooperative's own program (ruled 2026-12-08). Paused by the founder (2026-12-09) until the workshop says what happens today and who finds out first: no one can flag a car meanwhile.

### Visit
One car's stay at a **Branch**, from arrival to the bill. A Visit is either open or closed, and nothing in between. It is opened on arrival with the car, its mileage and the symptom, and closed when the work, parts and cost are recorded and the Repair Bill is issued. Mileage is required to open a Visit unless the Clerk records why it could not be read, such as a broken display. The open Visits are the list of cars currently in the workshop. A Visit records what happened; it does not track work as it moves through the workshop (ruled 2026-11-08). The Mechanic or the Clerk can add photos to a Visit, such as the damage on arrival or the worn part. They show in the car's history, and are neither printed on the Repair Bill nor sent to the driver (ruled 2026-11-20). Replaces AutomotiveOA's Repair Case and its Stages.

### Repair status
Where a car's repair stands (สถานะซ่อม), shown because the fleet's owner asked for it (2026-12-09). It is read from the record and never typed in: รอซ่อม while the open Visit has no work yet, ซ่อมอยู่ once it has, รออะไหล่ while the parts room has not handed over a Parts Requisition, and ซ่อมเสร็จ when the Visit is closed. A Visit is still only open or closed, so a car whose repair is finished but whose Visit is not closed reads ซ่อมอยู่. Called Car status (สถานะรถ) until 2026-12-14, when the owner's own list turned out to use those words for **Rental status**. The bare words สถานะรถ are no longer used for either.

### Rental status
Whether a car is rented out (สถานะเช่า), in the owner's own words: รถปล่อยเช่า (rented out), คืนรถ (returned), รถยึด (seized), รถพร้อมเช่า (ready to rent, parked at the workshop) and รถซ่อมอุบัติเหตุ (in accident repair). It comes from the owner's list of cars, where it is headed สถานะรถ, and is shown as a label on the car. It is never typed in or changed here (ruled 2026-12-14). Keeping it right when a driver abandons a car is a separate matter that still waits on the workshop's answers (see **Renter**).

### Repair Bill
The statement that closes a Visit: what was done, the parts, the cost, and the **Payer** of each piece of work. One Repair Bill lists all the work on the Visit, and under each piece of work the parts handed out for it with their prices (ruled 2026-11-20). Work paid by the Cooperative is marked as such, and the total is only what the Renter owes. When the Renter owes nothing the total is zero and printing is optional; otherwise the bill is printed (ruled 2026-11-18). It records what a repair cost, not whether it has been paid, and it is not a receipt: official receipts stay with the cooperative's own program. Collecting the money and tracking instalments stay in the cooperative's own program (ruled 2026-11-08).

### Clerk
The person at the office counter who opens and closes Visits, sets the prices and prints the Repair Bill. The Clerk sees everything, prices included. Mechanics record their own work, so the Clerk no longer enters it for them (ruled 2026-11-20, replacing the 2026-11-08 ruling that the Clerk enters everything). Replaces AutomotiveOA's Service Advisor.

### Mechanic
The person who repairs the car (ช่าง). A Mechanic records their own work on a Visit, makes **Parts Requisitions** and signs for the parts received. To record work the Mechanic picks a Repair Type, or types when nothing fits, and may add a note; the Clerk checks the prices when closing the Visit. A Mechanic never sees prices and does not mark work as finished, because a Visit does not track work. Mechanics share tablets in the repair area and say who they are with their name and a PIN (ruled 2026-11-20).

### Storekeeper
The person in a Branch's parts room. The Storekeeper sees the Parts Requisitions made at that Branch and hands the parts over. The Storekeeper never sees prices (ruled 2026-11-20).

### Sales
The person who makes **Appointments** and writes down the problem the driver reports. Sales does nothing else in the system and never sees prices (ruled 2026-11-20).

### Manager
The garage's owner and management. The Manager sees everything the Clerk sees, plus the daily overview, settles Contract Mismatches and sees every changed price (ruled 2026-11-20; settling Contract Mismatches paused 2026-12-09). The revenue report is read by the Manager across every Branch and by the Clerk for their own Branch (ruled 2026-12-08). "Owner" is not used for this person, because the workshop also says it for whoever a car belongs to, which is the **Cooperative**.

### Parts Requisition
A Mechanic's request for parts (ใบเบิกอะไหล่), made at one Branch. It is normally for one piece of work on a car's open Visit, so the Clerk must have opened the Visit before parts can be requested for that car. Each part is its own row, so what was used each day can be reported without retyping (ruled 2026-11-20, replacing the 2026-11-08 ruling that parts are a note on the work). It records what was handed out, not what is left on the shelf.

The Mechanic picks each part from the **Parts List**, or types its name when it is not there, and the Storekeeper can match a typed name to the list at handover. The Storekeeper may change a quantity, swap an item or mark one as unavailable. The Mechanic then signs with a finger on the parts-room tablet for what was actually received, and only that counts as used. The request as first made stays visible.

Signing freezes a copy of the requisition that never changes afterwards: the car, the work, the parts handed over, who gave them, who received them, the signature and the time, with no prices. The workshop keeps this copy in place of a printed form.

Parts take the **Payer** of the piece of work they were requested for, and the Clerk can change it.

In Thai, the parts room **ให้ของ** (hands the parts over) and its Storekeeper is **ผู้ให้ของ**. A requisition is **รอห้องอะไหล่** until the parts are handed over, then **รอช่างเซ็นรับ** until the Mechanic signs. These never use จ่าย, which means "pay" as well as "hand out": จ่าย is kept for money alone (ruled 2026-12-09, after the founder read รอจ่าย as a payment waiting).

A Parts Requisition can instead be "for the workshop", with no car, for things not used on one car such as rags, gloves or a tool. It is signed and reported the same way.

### Parts List
The Workshop's list of parts, each with a name and a price. The Clerk and the Manager see the price; the Mechanic, the Storekeeper and Sales never do (ruled 2026-11-20).

### Daily Overview
The Manager's first screen each morning (the founder chose it as the Manager's home, 2026-12-09, in place of the counter, the status board and the old overview). It answers two questions and no more (founder's choice, 2026-12-14, narrowing the three of 2026-12-10): how each Branch is doing today (cars in, cars finished, requisitions still waiting, parts cost), and where every car in the workshop stands now, cars held up for parts first. What is stuck is read on the cars, not in a list of its own: a Parts Requisition still in a parts room is something the Manager chases but others finish, and its car says how long it has waited. What waits on the Manager alone, things only the Manager can settle, would come first; there is none while Contract Mismatches and flagged cars are paused. One Branch's day in detail is a step away, not on the home: the cars that came in and the cars finished, the parts handed out with their total cost, the same parts by car and by Mechanic. That day can be downloaded as an Excel file that replaces the one staff typed by hand, listing each part with the car's plate and the Mechanic who signed for it (ruled 2026-11-20).

### Repair Type
An entry in the workshop's own short list of common repairs, in its own words, each belonging to a **Repair Group** such as suspension, engine, gearbox or brakes. The Mechanic, or the Clerk, picks a Repair Type for each piece of work and may add a note, or types freely when nothing fits. Parts used are recorded on a **Parts Requisition**, not in that note (ruled 2026-11-20). Repeat repairs are recognised by matching Repair Types and Repair Groups, so freely typed work counts toward history but not toward those warnings (ruled 2026-11-08). Each Repair Type names its usual **Payer**.

A Repair Type may carry a suggested price. The Clerk can change the price on any Visit without approval, because the same repair can cost different amounts (a reconditioned part costs less than a new one). Every changed price stays visible to the manager, with who changed it and from what amount. Working assumption pending the site visit: how they set prices today is unconfirmed.

### Payer
Who bears the cost of one piece of work on a Visit: the car's Renter or the car's Cooperative. Routine maintenance, such as an oil change or a periodic service, is paid by the Cooperative. Wear repairs, such as shock absorbers and brakes, and all accident damage are paid by the Renter (ruled 2026-11-18). One Visit can hold work for both Payers. In Thai the Payer is **ผู้จ่าย**, and จ่าย is used for money and nothing else (see **Parts Requisition**). The record never knows whether a Payer has paid: that stays in the cooperative's own program (see **Repair Bill**). The Payer comes from the Repair Type, and the Clerk can change it on any piece of work. Freely typed work is paid by the Renter unless the Clerk says otherwise.

Workshop staff stated this split at a survey visit. It conflicts with the earlier interview, in which rent-to-own drivers bear their repair costs and no exception was mentioned. Working assumption pending the site visit: whether the split depends on the contract type is unconfirmed, and so is who pays for maintenance on a car that is not Ratchaphruk's. Every Ratchaphruk car carries third-party-only insurance (ประกันชั้น 3), which is why a Renter pays for damage to their own car. Body work paid through an insurance claim is not a separate Payer (ruled 2026-11-18).

### Appointment
A planned day for a car to come to the Workshop, with the work expected. Sales or the Clerk starts an Appointment, and the driver accepts it or asks for another day. A driver can also ask for one on LINE without being invited (ruled 2026-11-20, replacing the 2026-11-18 ruling that only the Workshop starts one). An Appointment is not a Visit: the Visit still opens when the car arrives, and a car with no Appointment is served as before (ruled 2026-11-18).

An Appointment names a day and either the morning or the afternoon, not an hour, and no half-day has a limit. Sales or the Clerk makes one by hand for any work, with the problem the driver reports, or from a suggestion that a car's oil change is due. The invitation goes to whoever is the car's Renter at the time, on LINE or by a phone call from the Clerk, who then records the answer (ruled 2026-11-18). An oil change is due on an estimated date, worked out from the Workshop's change interval and how far that car travels per day between its recorded mileage readings; today's mileage is never assumed.

A driver's own request names a day, a half-day and the problem. It is only a request until Sales or the Clerk confirms it or offers another day. A person is linked to a car on LINE by a one-time link from Sales or the Clerk. Only the car's Renter and its named regular Drivers can be linked, and only they can ask for a day for that car (ruled 2026-11-20). The driver also picks the Branch, and only that Branch's Sales and Clerk, and the Manager, see the request and answer it (ruled 2026-12-07). Confirming it makes a confirmed Appointment; offering another day makes one that waits for the driver's answer, which they give as to any invitation.

An Appointment is waiting for an answer, confirmed, arrived or missed. It has arrived once a Visit is opened for it, and it is missed when its half-day passes without the car. A waiting or missed Appointment stays in front of the Clerk to phone or rebook, and nothing chases the driver automatically. When a car comes in before its Appointment, the Clerk can do the planned work on that Visit, which counts as the Appointment having arrived (ruled 2026-11-18). The workshop asked for Appointments on LINE after seeing the demo, so they are no longer an unconfirmed idea (2026-11-20). Not AutomotiveOA's Arrival, which is a customer's own notice that they are already at the shop.

### Workshop
The garage business and the tenant, replacing AutomotiveOA's Shop. A Workshop has one or more **Branches** and serves every car that comes to them, whichever Cooperative the car belongs to (ruled 2026-11-08; Branches added 2026-11-20).

### Branch
One physical repair location of a Workshop, with its own parts room. A Visit and a Parts Requisition each belong to one Branch, and parts used are reported per Branch. Each Clerk, Mechanic, Storekeeper and Sales person belongs to one Branch and sees only its cars and parts; the Manager sees every Branch. A car can come to any Branch, and its history shows them all (ruled 2026-11-20).

### Tablet
A shared tablet set up for one Branch, in the repair area or the parts room. A Manager, or that Branch's Clerk, sets it up once by signing in on it. After that it shows the names of that Branch's Mechanics and Storekeepers; one of them taps their name and types a four-digit PIN, and signs out with one tap so the next person can use it. A Tablet can be revoked from any computer, for instance when it is lost. One Tablet may serve Mechanics and the Storekeeper in turn (ruled 2026-11-20; how it is set up was proposed while building issue 12, see ADR-002).

### Cooperative
The organisation a car belongs to, such as Ratchaphruk or Boworn, shown as a label on the car. Cars from more Cooperatives than these two come in, and each is an organisation, never a single person (ruled 2026-11-20). One Workshop can serve cars from several Cooperatives. Working assumption pending the site visit: that both use this Workshop, who can approve sharing each one's data, and whether each needs its own bills are unconfirmed.

### Portfolio
The group a car is listed under in the owner's own list of cars (พอร์ต), such as "0005 HQ" or one named for a person. It is shown as a label on the car and can be used to filter. A Portfolio is not a Cooperative: one Portfolio can hold cars of several Cooperatives. It changes nothing about who is charged, and the Repair Bill does not mention it (ruled 2026-12-14). Working assumption until the owner confirms: a Portfolio looks like the cars of one investor, which would mean some cars belong to a person and that person may bear the costs the Cooperative is said to pay (see **Cooperative** and **Payer**).
