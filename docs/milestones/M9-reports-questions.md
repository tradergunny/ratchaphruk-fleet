# Revenue report: what to ask the workshop

One page to carry to the meeting, beside the [site visit checklist](M9-site-visit-checklist.md). The report at `/reports` (issue 34) was built before the workshop said what it wants. Every row below is a guess already in the app. Show the page, ask the question, and write the answer down. Nothing here needs a decision from the workshop before the report can be used.

## Before you go
- [ ] Sign in as the Manager and open รายงาน (`/reports`). Check it shows figures for this month.
- [ ] Tap รายวัน, รายเดือน, รายคัน once each, and download ไฟล์ Excel once, so you know where they are.
- [ ] Print this page.

## How to show it
1. Open รายงาน. Say: "นี่คือยอดจากใบแจ้งค่าซ่อมของงานที่ปิดแล้ว ไม่ใช่เงินที่รับจริง" (these are Repair Bill totals of closed Visits, not money received).
2. Point at the two boxes: ผู้ถือสัญญา and สหกรณ์.
3. Tap รายวัน → รายเดือน → รายคัน.
4. Open the Excel file.
5. Watch which one they look at longest. Then ask the questions in order.

## The questions

Each one has: what the app does today, what to ask, and what we change for each answer.

### 1. Which report do they actually use?
- **In the app today:** three views of the same figures: by day, by month, by car. It opens on this month, by day.
- **Ask:** "ปกติดูยอดแบบไหน รายวัน รายเดือน หรือรายคัน แล้วใครเป็นคนดู ดูบ่อยแค่ไหน"
- **Also ask:** is there a report they make by hand today? Ask for a photo of it.
- **If they say:** one view → we open on that one and may drop the others. A view we do not have (per mechanic, per Cooperative, per repair type) → write down exactly what the rows and columns are.
- Answer: ______________________________________________

### 2. Is "เหลือหลังหักอะไหล่" a number they want?
- **In the app today:** revenue minus parts at the Parts List price. Parts are charged at that same price, so what is left is always just the work prices. It is not a real profit.
- **Ask:** "ราคาอะไหล่ที่คิดกับคนขับ เท่ากับราคาที่อู่ซื้อมาไหม หรือบวกกำไร" and "ค่าแรงช่าง นับเป็นต้นทุนไหม"
- **If they say:** they want real profit → we need the price the workshop pays for each part (a new column on the Parts List), and maybe a labour cost. That is new work; ask who would keep those prices up to date. They do not care about profit here → we remove the line.
- Answer: ______________________________________________

### 3. Which day does a part's cost belong to?
- **In the app today:** this report counts a part on the day the Visit was **closed**. The Daily Overview (ภาพรวมรายวัน) counts it on the day it was **signed for**. A car that takes two days shows up on different days in the two screens.
- **Ask:** "ถ้ารถซ่อมสองวัน เบิกอะไหล่วันจันทร์ ปิดงานวันอังคาร ค่าอะไหล่ควรนับเป็นของวันไหน"
- **If they say:** the day it closed → nothing to change. The day it was handed out → we change this report to match the Daily Overview.
- Answer: ______________________________________________

### 4. Do workshop supplies count as cost?
- **In the app today:** parts signed "for the workshop" (rags, gloves, tools) are on no Repair Bill, so they are not in this report at all.
- **Ask:** "ของที่เบิกใช้ในอู่ เช่น ผ้า ถุงมือ เครื่องมือ ต้องนับเป็นต้นทุนในรายงานนี้ไหม"
- **If they say:** yes → we add them as a separate cost line (they belong to no car, so they would not appear in the by-car view). No → nothing to change.
- Answer: ______________________________________________

### 5. Parts typed by hand, with no price
- **In the app today:** a part the Mechanic types that is not on the Parts List has no price. The report counts how many there were and adds nothing to revenue or cost.
- **Ask:** "อะไหล่ที่ไม่มีในรายการ ปกติคิดเงินคนขับไหม ใครเป็นคนตั้งราคา"
- **If they say:** they are charged → the Clerk needs a way to put a price on them when closing the Visit. That is new work. They are rare or free → nothing to change.
- Answer: ______________________________________________

### 6. Is the Excel file useful, and is it the right shape?
- **In the app today:** one file with three sheets (รายวัน, รายเดือน, รายคัน), each with a totals row. Both the Manager and the Clerk can download it.
- **Ask:** "ไฟล์นี้เอาไปใช้ต่อไหม ส่งให้ใคร ต้องมีคอลัมน์อะไรเพิ่ม หรือตัดอะไรออก"
- **If they say:** they send it to someone → ask who, and for a sample of what that person expects. Nobody would open it → we remove it.
- Answer: ______________________________________________

### 7. Who should see it? (confirm only)
- **In the app today:** the Manager sees every Branch; a Clerk sees only their own Branch. Mechanics, the Storekeeper and Sales do not see it.
- **Ask:** "พนักงานหน้าร้านควรเห็นยอดของสาขาตัวเองไหม"
- **If they say:** no → we make it the Manager's alone.
- Answer: ______________________________________________

## Do not promise
- **Money actually received.** The app records what a repair cost, not whether it was paid. Payments stay in the cooperative's own program.
- **Real profit**, until question 2 is answered.

## After
- [ ] Type the answers into issue 34 on GitHub, one line per question.
- [ ] Interviewee's name and role, and the date: ______________________
