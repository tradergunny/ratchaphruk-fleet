# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Staff of an in-house taxi fleet workshop in Thailand with several Branches (roles ruled 2026-11-20). The **Clerk** sits at the office counter, handles roughly 30–40 cars a day, opens and closes Visits, and sees everything, prices included. The **Mechanic** records their own work and requests parts on a shared tablet. The **Storekeeper** hands parts over in the parts room. **Sales** makes Appointments and writes down the driver's problem. The **Manager**, the garage's owner and management, reads the Daily Overview, settles Contract Mismatches and sees changed prices. Mechanics, Storekeepers and Sales never see prices. Many mechanics do not work comfortably in English. Drivers do not sign in: they meet the product only on LINE, for Appointments, and some older drivers have phones without screens.

## Product Purpose

A repair record for each car, created as a by-product of the workshop's own work. The Clerk finds a car by plate and opens a Visit, the Mechanic records the work and requests parts, the Storekeeper hands them over against a signature, and the Clerk closes the Visit and prints a Repair Bill. What was used each day reaches the Manager with nobody retyping it: the workshop's clearest complaint is the daily Excel of parts used that staff compile by hand. Each car keeps its history when its Contract Holder changes. Success is less work than paper plus retyping, so the record actually gets kept: the workshop's own earlier repair module went unused because it was hard to use.

## Positioning

The car, not the customer, is the centre of the product. No name is chosen yet. Canonical language lives in [CONTEXT.md](CONTEXT.md).

## Operating Context

A Thai-language workshop: an office counter and shared tablets. The workshop can provide perhaps one tablet per floor, on two floors, so one tablet may have to serve both the Mechanics and the parts room. Thai taxi plates, baht, Buddhist-era dates. One Workshop has several Branches and serves cars from several Cooperatives. The cooperative's contract program remains the official record of who holds a contract, and its programs handle payments, instalments and receipts. We copy from its database each day and never write to it.

## Capabilities and Constraints

Built in this order (ruled 2026-11-20): (1) logins for five roles, opening a Visit, Mechanics recording work, Parts Requisitions signed on a tablet and kept as a PDF, and the Daily Overview with its Excel file; (2) closing a Visit and a printed Thai Repair Bill that lists parts and does not read as a receipt; (3) Appointments on LINE; (4) rental status, then revenue reports. Repeat warnings, cost per car and oil-change due need past repairs to be importable. Out: live tracking, quotations, payments, receipts, stock counting, driving-hour alerts. No real personal data goes in before the workshop signs a data permission. See [docs/milestones/M9-fleet-repair-trial.md](docs/milestones/M9-fleet-repair-trial.md).

## Brand Commitments

Founder's pinned reference (2026-11-08): the layout and color of a clean fleet dashboard, namely a light grey ground, white rounded cards, a pill-shaped nav, one blue accent and a large car on white. Minimal and not generic-looking. The old name, amber accent, dark-only rule and ClaimTrack skin are retired. Working files are in [docs/design/fleet-mockup](docs/design/fleet-mockup).

## Evidence on Hand

One machine-transcribed interview at Ratchaphruk, and the workshop's feedback on the demo of 2026-11-18, held as a GPT summary of the founder's notes in [docs/interviews](docs/interviews/2026-11-18-demo-feedback.md). No clerk, mechanic or driver has been interviewed, and no price has been discussed. No testimonials, benchmarks or pricing claims may be invented. All mockup data is fake.

## Product Principles

- Faster than paper, or it will not be used.
- The plate box is always the way in.
- The history belongs to the car.
- A Repair Bill states a cost, never a payment.
- Warn the Clerk, never block the Clerk.
