# CONTEXT.md — Domain Glossary

Canonical language for the fleet repair record. These terms are used consistently in code, UI, and docs.

## Product shape

A per-vehicle repair record for in-house fleet workshops, built first with the Ratchaphruk taxi cooperative (founder ruling, 2026-11-08). No name is chosen yet. One Workshop is the tenant. The UI is Thai.

Split out of AutomotiveOA on 2026-11-18. The garage product keeps its own glossary there; where a term below says it replaces a garage term, that names AutomotiveOA's nearest equivalent.

## Core concepts

### Driver
Any person who drives a taxi or brings one in for repair. Being a Driver says nothing about owing money: a friend who brings the car in is a Driver and is recorded on the visit as the person who brought it.

### Contract Holder
The Driver responsible for a car under a contract, for a stated period. Work the Contract Holder pays for (see **Payer**) is charged to whoever is the car's Contract Holder at the time of the visit, not to whoever brought it in. The car's history stays with the car when its Contract Holder changes.

The cooperative's contract program is the official record of who holds a contract. If the clerk knows better at the counter, the correction changes who that one Visit charges and is flagged to the office as a **Contract Mismatch**; it does not change the car's Contract Holder, and the office settles it in their own program. A closed Visit keeps the name it charged, whatever the records say later. Working assumption pending the site visit (ruled 2026-11-08): the interviews support this only for rent-to-own; ordinary rentals, members' own cars and a car with no current contract are unconfirmed.

### Visit
One car's stay at the workshop, from arrival to the bill. A Visit is either open or closed, and nothing in between. It is opened on arrival with the car, its mileage and the symptom, and closed when the work, parts and cost are recorded and the Repair Bill is issued. Mileage is required to open a Visit unless the Clerk records why it could not be read, such as a broken display. The open Visits are the list of cars currently in the workshop. A Visit records what happened; it does not track work as it moves through the workshop (ruled 2026-11-08). Replaces AutomotiveOA's Repair Case and its Stages.

### Repair Bill
The statement that closes a Visit: what was done, the parts, the cost, and the **Payer** of each piece of work. One Repair Bill lists all the work on the Visit. Work paid by the Cooperative is marked as such, and the total is only what the Contract Holder owes. When the Contract Holder owes nothing the total is zero and printing is optional; otherwise the bill is printed (ruled 2026-11-18). It records what a repair cost, not whether it has been paid, and it is not a receipt: official receipts stay with the cooperative's own program. Collecting the money and tracking instalments stay in the cooperative's own program (ruled 2026-11-08).

### Clerk
The person at the repair counter who opens and closes Visits and prints the Repair Bill. The Clerk enters everything about a Visit, including the work, parts and cost reported by the mechanic; mechanics do not use the system (ruled 2026-11-08). Replaces AutomotiveOA's Service Advisor.

### Repair Type
An entry in the workshop's own short list of common repairs, in its own words, each belonging to a **Repair Group** such as suspension, engine, gearbox or brakes. The Clerk picks a Repair Type for each piece of work and may add a note, or types freely when nothing fits. Parts used are recorded in that note, with no separate parts cost (ruled 2026-11-08). Repeat repairs are recognised by matching Repair Types and Repair Groups, so freely typed work counts toward history but not toward those warnings (ruled 2026-11-08). Each Repair Type names its usual **Payer**.

A Repair Type may carry a suggested price. The Clerk can change the price on any Visit without approval, because the same repair can cost different amounts (a reconditioned part costs less than a new one). Every changed price stays visible to the manager, with who changed it and from what amount. Working assumption pending the site visit: how they set prices today is unconfirmed.

### Payer
Who bears the cost of one piece of work on a Visit: the car's Contract Holder or the car's Cooperative. Routine maintenance, such as an oil change or a periodic service, is paid by the Cooperative. Wear repairs, such as shock absorbers and brakes, and all accident damage are paid by the Contract Holder (ruled 2026-11-18). One Visit can hold work for both Payers. The Payer comes from the Repair Type, and the Clerk can change it on any piece of work. Freely typed work is paid by the Contract Holder unless the Clerk says otherwise.

Workshop staff stated this split at a survey visit. It conflicts with the earlier interview, in which rent-to-own drivers bear their repair costs and no exception was mentioned. Working assumption pending the site visit: whether the split depends on the contract type is unconfirmed, and so is who pays for maintenance on a car that is not Ratchaphruk's. Every Ratchaphruk car carries third-party-only insurance (ประกันชั้น 3), which is why a Contract Holder pays for damage to their own car. Body work paid through an insurance claim is not a separate Payer (ruled 2026-11-18).

### Appointment
A planned day for a car to come to the Workshop, with the work expected. Only the Workshop starts an Appointment; the driver can accept it or ask for another day, and cannot book one unprompted. An Appointment is not a Visit: the Visit still opens when the car arrives, and a car with no Appointment is served as before (ruled 2026-11-18).

An Appointment names a day and either the morning or the afternoon, not an hour, and no half-day has a limit. The Clerk makes one by hand for any work, or from a suggestion that a car's oil change is due. The invitation goes to whoever is the car's Contract Holder at the time, on LINE or by a phone call from the Clerk, who then records the answer (ruled 2026-11-18). An oil change is due on an estimated date, worked out from the Workshop's change interval and how far that car travels per day between its recorded mileage readings; today's mileage is never assumed.

An Appointment is waiting for an answer, confirmed, arrived or missed. It has arrived once a Visit is opened for it, and it is missed when its half-day passes without the car. A waiting or missed Appointment stays in front of the Clerk to phone or rebook, and nothing chases the driver automatically. When a car comes in before its Appointment, the Clerk can do the planned work on that Visit, which counts as the Appointment having arrived (ruled 2026-11-18). Working assumption pending the site visit: whether the workshop wants this is unconfirmed, so it is outside the M9 trial. Not AutomotiveOA's Arrival, which is a customer's own notice that they are already at the shop.

### Workshop
One physical repair location and the tenant, replacing AutomotiveOA's Shop. A Workshop serves every car that comes to its counter, whichever Cooperative the car belongs to (ruled 2026-11-08).

### Cooperative
The organisation a car belongs to, such as Ratchaphruk or Boworn, shown as a label on the car. One Workshop can serve cars from several Cooperatives. Working assumption pending the site visit: that both use this Workshop, who can approve sharing each one's data, and whether each needs its own bills are unconfirmed.
