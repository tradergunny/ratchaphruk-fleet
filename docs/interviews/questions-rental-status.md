# Questions for the workshop: rental status

Questions to take to the workshop for [issue 33](https://github.com/tradergunny/ratchaphruk-fleet/issues/33), "Keep rental status up to date when a driver abandons a car". Nothing gets built until the workshop has answered them and a grill session has ruled on the answers.

Fifteen questions, about one visit's worth. Each is in Thai, worded for the counter, with the English below it. Add ครับ or ค่ะ when you ask. Write the answers down as they are given, in a new file in `docs/interviews/`, along with who answered (their role, not their name, until the data permission in [issue 35](https://github.com/tradergunny/ratchaphruk-fleet/issues/35) is signed).

## What we already know

- The workshop raised it after the demo: rental status goes out of date, for example when a driver abandons a car and nobody updates the record. They want it cleared up before it joins the dashboard ([demo feedback, point 5](2026-11-18-demo-feedback.md#the-notes-as-received)). That note is second-hand, a summary of the founder's notes.
- The founder ruled rental status in scope after release 3, once the workshop has answered ([M9 brief, decisions 22 and 37](../milestones/M9-fleet-repair-trial.md#decisions--ruled-by-the-founder-2026-11-20)).
- The cooperative's contract program is the official record of who holds a contract. We take a read-only copy of their database each day and never write to it (M9 brief, [decision 6](../milestones/M9-fleet-repair-trial.md#decisions--ruled-by-the-founder-2026-11-08) and [decision 36](../milestones/M9-fleet-repair-trial.md#decisions--ruled-by-the-founder-2026-11-20)).
- When the Clerk knows better than the records at the counter, the correction changes only who that one Visit charges and is flagged to the office as a **Contract Mismatch**. The Manager settles it, and the office fixes it in their own program ([CONTEXT.md, Contract Holder](../../CONTEXT.md#contract-holder)). That flag may be where rental status starts.
- The brief's draft contract types are rent-to-own, rental, member-owned and unknown ([M9 brief, Step 1](../milestones/M9-fleet-repair-trial.md#step-1--schema)). Only rent-to-own is backed by an interview.
- "ปล่อยผี", a Contract Holder passing the car to someone else, came up with the driving-hour alerts, which are parked ([LATER.md](../LATER.md#parked-after-the-demo-feedback-2026-11-20)). It may or may not be the same problem as an abandoned car.

## 1. What happens today when a driver abandons a car

**1.1** ช่วยเล่าเคสล่าสุดที่คนขับทิ้งรถให้ฟังหน่อย ตั้งแต่ต้นจนจบเกิดอะไรขึ้นบ้าง
Tell us about the last time a driver abandoned a car. What happened, from start to finish?

**1.2** ใครเป็นคนรู้ก่อนว่ารถถูกทิ้ง แล้วรู้ได้ยังไง เช่น ค่าเช่าขาดส่ง รถจอดทิ้งไว้ หรือมีคนมาบอก
Who finds out first that a car has been abandoned, and how? For example rent stops coming in, the car is left parked, or someone tells you.

**1.3** เดือนหนึ่งมีรถถูกทิ้งประมาณกี่คัน
About how many cars are abandoned in a month?

**1.4** มีรถที่ถูกทิ้งไว้ที่อู่บ้างไหม เช่น เอามาซ่อมแล้วไม่มารับ หรือเอามาจอดแล้วหายไปเลย
Are cars ever abandoned at the workshop itself, such as brought in for repair and never collected?

**1.5** ตั้งแต่รถถูกทิ้งจนในโปรแกรมแก้สถานะ ใช้เวลานานแค่ไหน ระหว่างนั้นมีปัญหาอะไรเกิดขึ้น
How long is it between a car being abandoned and the program being updated, and what goes wrong in between?

## 2. Which statuses a car can be in

**2.1** ในโปรแกรมสัญญาตอนนี้ รถคันหนึ่งมีสถานะอะไรได้บ้าง ขอดูหน้าจอหรือรายการสถานะได้ไหม
Which statuses can a car have in the contract program today? Can we see the screen or the list? (Listen for rented, rent-to-own, abandoned, being repaired, waiting for a new driver, and any others.)

**2.2** "ทิ้งรถ" กับ "ปล่อยผี" เป็นเรื่องเดียวกันไหม หรือต่างกันยังไง
Is an abandoned car the same thing as ปล่อยผี, or different? How?

**2.3** รถที่ถูกทิ้งแล้ว ถ้ามีค่าซ่อมค้างอยู่ ใครเป็นคนจ่าย
When an abandoned car still has repair costs owing, who pays them?

## 3. Who updates the status, and where

**3.1** ใครเป็นคนเปลี่ยนสถานะรถในโปรแกรมสัญญา ใช้หน้าจอไหน
Who changes a car's status in the contract program, and on which screen?

**3.2** ก่อนจะแก้ในโปรแกรม จดไว้ที่ไหนก่อนไหม เช่น สมุด Excel หรือกลุ่ม LINE
Before it is changed in the program, is it written down anywhere else first, such as a notebook, Excel or a LINE group?

**3.3** โปรแกรมเก็บวันที่เปลี่ยนสถานะกับเหตุผลไว้ไหม ข้อมูลที่ส่งให้เราทุกวันจะมีสถานะนี้ด้วยไหม
Does the program keep the date and the reason for a status change? Will the daily copy we receive include the status?

## 4. Should the product change the status, or only flag it

**4.1** ถ้าระบบเราเห็นว่ารถคันไหนอาจถูกทิ้ง เช่น ซ่อมเสร็จแล้วไม่มีคนมารับ หรือคนที่เอามาไม่ใช่ผู้เช่า อยากให้ระบบแค่แจ้งสำนักงาน หรืออยากให้เปลี่ยนสถานะในระบบเราเลย (ระบบเราไม่เขียนกลับเข้าโปรแกรมสัญญา)
If our system sees signs that a car may be abandoned, such as nobody collecting it after a repair or someone other than the renter bringing it in, should it only tell the office, or change the status in our system too? (Our system never writes back to the contract program.)

**4.2** ถ้าแจ้ง ใครควรเห็น และใครเป็นคนปิดเรื่อง
If it flags it, who should see the flag, and who closes it?

**4.3** ตอนนี้ถ้าเคาน์เตอร์รู้ว่าผู้เช่าในโปรแกรมไม่ตรงกับคนที่ใช้รถจริง สำนักงานรู้ได้ยังไง ถ้าเรื่องรถถูกทิ้งไปอยู่ในรายการเดียวกันกับเรื่องนี้ จะใช้ได้ไหม
Today, when the counter knows the renter in the program is not the person really using the car, how does the office find out? Would abandoned cars work on the same list? (This is the Contract Mismatch.)

**4.4** ถ้ามีระบบนี้ ใครจะได้ประโยชน์ที่สุด และเรื่องไหนที่ต้องแก้ก่อน
If this existed, who would it help most, and what would need fixing first?
