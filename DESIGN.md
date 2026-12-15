---
name: สมุดซ่อม (fleet repair record)
description: A calm, light fleet dashboard for a Thai taxi workshop, where the car is the centre of every screen.
colors:
  ground: "#e9e9ea"
  ground-deep: "#c9c9cb"
  card: "#ffffff"
  soft: "#f4f4f5"
  soft-pressed: "#ececee"
  ink: "#111113"
  ink-muted: "#5c5d63"
  ink-faint: "#77787e"
  line: "#e6e6e8"
  blue: "#0a6fe6"
  blue-hi: "#1a86f4"
  blue-lo: "#0559c6"
  blue-soft: "#e9f2fe"
  ok: "#16a34a"
  warn: "#ad4a08"
  warn-dot: "#c4560c"
  warn-soft: "#fdf2e8"
  bad: "#b42318"
  plate-yellow: "#fcd535"
  plate-ink: "#1b1700"
typography:
  display:
    fontFamily: "Geist, IBM Plex Sans Thai, Leelawadee UI, Noto Sans Thai, system-ui, sans-serif"
    fontSize: "32px"
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: "-0.022em"
  figure:
    fontFamily: "Geist, IBM Plex Sans Thai, system-ui, sans-serif"
    fontSize: "28px"
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: "-0.02em"
  title:
    fontFamily: "Geist, IBM Plex Sans Thai, system-ui, sans-serif"
    fontSize: "18px"
    fontWeight: 600
    lineHeight: 1.3
  body:
    fontFamily: "Geist, IBM Plex Sans Thai, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "Geist, IBM Plex Sans Thai, system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.45
rounded:
  plate: "5px"
  field: "12px"
  inner: "14px"
  row: "18px"
  card: "22px"
  pill: "999px"
spacing:
  row-gap: "10px"
  column-gap: "16px"
  shell-gap: "18px"
  card-pad: "20px"
  main-pad: "24px 28px"
components:
  card:
    backgroundColor: "{colors.card}"
    rounded: "{rounded.card}"
    padding: "20px"
  nav:
    backgroundColor: "{colors.card}"
    rounded: "{rounded.pill}"
    padding: "6px"
  nav-item:
    textColor: "{colors.ink-muted}"
    rounded: "{rounded.pill}"
    padding: "8px 18px"
  nav-item-active:
    backgroundColor: "{colors.blue}"
    textColor: "{colors.card}"
  button-primary:
    backgroundColor: "{colors.blue}"
    textColor: "{colors.card}"
    rounded: "{rounded.inner}"
    height: "46px"
    padding: "0 22px"
  button-secondary:
    backgroundColor: "{colors.soft}"
    textColor: "{colors.ink}"
    rounded: "{rounded.inner}"
    height: "46px"
    padding: "0 22px"
  input:
    backgroundColor: "{colors.soft}"
    textColor: "{colors.ink}"
    rounded: "{rounded.field}"
    padding: "9px 12px"
  plate-box:
    backgroundColor: "{colors.soft}"
    rounded: "16px"
    height: "62px"
  car-row:
    backgroundColor: "{colors.soft}"
    rounded: "{rounded.row}"
    padding: "11px 14px"
  plate-chip:
    backgroundColor: "{colors.plate-yellow}"
    textColor: "{colors.plate-ink}"
    rounded: "{rounded.plate}"
    padding: "1px 8px"
  chip:
    backgroundColor: "{colors.soft}"
    textColor: "{colors.ink-muted}"
    rounded: "{rounded.pill}"
    padding: "4px 12px"
  chip-selected:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.card}"
---

# Design System: สมุดซ่อม

> **Draft, 2026-12-08.** Taken from the clickable mockup the founder pinned on 2026-11-08 ([docs/design/fleet-mockup](docs/design/fleet-mockup), source of every value: `mockup.src.html`) and from `app/globals.css`, which already carries its colours, fonts, card radius and shadow. Waiting for the founder's approval. The name and the two lines marked *to confirm* are proposals.

## Overview

**Creative North Star: "The Workshop's Whiteboard"** *(to confirm)*

One board the whole counter reads at a glance: who is booked today, which cars are in the workshop, and one large box to type the next plate into. Everything sits as white cards on a quiet grey wall. Blue marks the one thing to do next, and the yellow plate marks the car. Nothing else competes for attention.

The look is the founder's pinned reference (PRODUCT.md, Brand Commitments): a clean fleet dashboard with a light grey ground, white rounded cards, a pill-shaped nav, one blue accent and a large car on white. It is minimal and must not look generic. The retired looks stay retired: the old amber accent, the dark-only theme and the ClaimTrack skin.

The mockup is the reference for layout as well as colour. A new screen starts from the mockup screen nearest to it, and only departs from it for a reason written in the pull request.

**Key Characteristics:**
- Light only. There is no dark theme.
- White cards on a grey ground; the plate box across the top of a desktop counter.
- One blue accent, used for the next action and the current selection.
- The car leads: the yellow plate chip names it, and the plate box is always the way in.
- Thai first. Numbers, money and dates line up in tabular figures.
- Dense enough for 30 to 40 cars a day, with nothing decorative.

## Colors

Greys carry the structure, one blue carries intent, and yellow belongs to the plate alone.

### Primary
- **Counter Blue** (`#0a6fe6`, with `#1a86f4` above and `#0559c6` below): the filled primary button and the active nav pill, as a top-to-bottom gradient from the lighter to the darker. Also the focus ring, the selected car's outline, "today" in a chart, and filled progress segments.
- **Blue Wash** (`#e9f2fe`): the halo around a selected car row, the small "Cooperative pays" tag with `#0559c6` text, and the round icon behind a section heading or a Renter.

### Neutral
- **Workshop Grey** (`#e9e9ea`, deepening to `#c9c9cb` at the bottom edge): the ground behind everything, as a fixed gradient that stays flat for the top 62%.
- **Card White** (`#ffffff`): every card, the nav pill, the user chip, and a focused field.
- **Soft Grey** (`#f4f4f5`, `#ececee` on hover): rows inside a card, resting fields, secondary buttons, unselected chips, empty chart bars.
- **Ink** (`#111113`): text, and the fill of a selected chip or selected Payer.
- **Muted Ink** (`#5c5d63`): secondary text and inactive nav items.
- **Faint Ink** (`#77787e`): placeholders and field icons.
- **Hairline** (`#e6e6e8`): dividers between rows inside a card. Never a card's outline.

### Status
- **OK Green** (`#16a34a`): the dot on a confirmed Appointment.
- **Warning Rust** (`#ad4a08` text, `#c4560c` dot, `#fdf2e8` wash): a repeat-repair warning, a waiting answer, a note the Clerk should read.
- **Refusal Red** (`#b42318`): a field error or a refused action.

### Plate
- **Taxi Yellow** (`#fcd535`) with **Plate Ink** (`#1b1700`): the plate chip, and nothing else.

### Named Rules
**The One Blue Rule.** Blue means "do this next" or "this is selected". It is never decoration, never a heading colour, and never a status.

**The Plate Yellow Rule.** Yellow appears only on a plate chip. A warning is rust, not yellow.

**The Status Is Not Accent Rule.** Green, rust and red say what state something is in. They are not used to brighten a screen.

## Typography

**Latin and digits:** Geist. **Thai:** IBM Plex Sans Thai (400, 500, 600). Both are self-hosted (`app/fonts.ts`) and chained in one stack, so the browser picks per glyph. Fallbacks: Leelawadee UI, Noto Sans Thai, system-ui.

**Character:** plain and even, like a well-kept logbook. Weight does the work that colour and size do elsewhere: 400 for reading, 500 for a name or a label that matters, 600 for a title or a figure.

### Hierarchy
- **Display** (600, 32px, 1.2, -0.022em): a page's one heading, such as the car's plate and model on its page.
- **Figure** (600, 28px to 30px, 1.2, -0.02em): a count or an amount that a card exists to show, such as "215" cars or a bill's total.
- **Title** (600, 18px, 1.3): a card's or a column section's heading. A count beside it is 14px, 400, muted.
- **Body** (400, 15px, 1.5): everything read in a sentence.
- **Emphasis** (500, 15px): a card's small heading, a person's name, a work title.
- **Label** (400, 13px to 13.5px, 1.45, muted): the line under a row, a chip, a hint.
- **Plate** (600, 15px, +0.02em): letters and digits the same size, as painted. The large plate is 28px, with the province under it in 11px, 500.

### Named Rules
**The Tabular Rule.** Every number is set in tabular figures, so prices, counts and dates line up down a column.

**The Three Weights Rule.** Only 400, 500 and 600. No bold above 600, no italics, no uppercase labels, no wide letter spacing on Thai text.

## Layout

The signed-in shell fills the window: 16px above, 24px at the sides, 20px below, with 18px between the top bar and the content.

**Top bar.** Three columns: the round logo (44px) and the name on the left; the pill nav centred; the signed-in person's chip on the right, with their name and role.

**The counter leads with the plate box, then two sides with 16px between them.** It departs from the mockup's three columns (chosen by the founder, 2026-12-08), so the plate box and the taxi get the full width. The two sides follow the Two Sides Rule (founder chose draft A, 2026-12-09; drafts in `docs/design/layout-drafts/home-page.html`).

| Part | Width | Holds |
| --- | --- | --- |
| Plate card | full | The day and Branch, "รถคันไหนเข้ามา", the plate box, and the taxi at the right when no car is chosen. |
| Left, to act | the rest | White cards, each a list of cars to tap: the cars in the workshop as a table (plate, symptom, Visit number, Branch, time in), then today's Appointments. While a plate is typed, both step aside and the cars found take their place (the Slim Search Row). No help lines. |
| Right, to read | 340px | One flat rail: what waits on the counter, what closed today as one line and a thin bar, then the latest bills. |

**Reference screens.** A new screen starts from the mockup screen nearest to it:

| Mockup screen | For |
| --- | --- |
| Counter (`#/counter`) | The counter's home. An open Visit and closing it are the Job Sheet in a Visit Side Sheet instead (founder's choice, 2026-12-09). |
| Appointments (`#/appts`) | The oil-change due list. The Appointments page itself follows the Two Sides Rule instead (founder's choice, 2026-12-09). |
| Cars (`#/cars`), a car's page | Repeat warnings, cost split by Payer. The car's history page itself follows the Two Sides Rule instead (founder's choice, 2026-12-09). |
| Bills (`#/bills`), a bill | The Repair Bill on screen and on A4 |
| Sign-in | The sign-in page |

**Screens the mockup does not show** (Daily Overview, reports, office lists, Parts List, stock, requisitions, Tablet setup, settings) keep the same shell and cards. A reading screen is one centred column no wider than 768px, with 18px between cards.

**The Slim Search Row.** *(founder chose draft B, 2026-12-09.)* A car the plate search finds is one white row, not a full card: the large plate, the Renter over the Cooperative, a green line when the car is in a workshop, then its two ways on (เปิดงานซ่อม in filled blue, or ดูงานซ่อม in green when it is already in; and ประวัติรถ in Soft Grey). Tapping the row opens its people and the counter's changes to them. While a plate is typed, รถในอู่ and today's Appointments step aside so a car is never listed twice. When a car is found but none matches the plate exactly, adding a new car is one quiet line under the rows ("ไม่ใช่คันนี้? เพิ่ม … เป็นรถใหม่") that opens the form; the form shows at once only when nothing is found.

**A car's history page.** *(founder chose its own page, signposted, and draft A for the layout, 2026-12-09.)* The page is opened from the plate search, a Visit and the office lists, so it says where the person is and how to get back. On the ground: a trail in words back to where they came from ("← หน้าแรก › ค้น “3411”" with the search kept, "← งานซ่อม V-1005", "← งานสำนักงาน"), then the title "ประวัติรถ" beside the large plate. The link into the page carries where it came from (`carHref` in `lib/nav.ts`), and the nav keeps that place's item lit. Under it, the Two Sides Rule: the Visits in one white card at the left, and at the right the grey rail with the car (Cooperative, last mileage), its Renter and regular Drivers, and two small white buttons, เชื่อม LINE and แจ้งว่ารถถูกทิ้ง; the second opens its note field, since it is rare. The Visit still open is pinned first under a green "อยู่ในอู่ตอนนี้" band and carries the page's one filled blue button, ดูงานซ่อม. Closed Visits follow as plain rows parted by hairlines, each leading with its date and symptom, the Visit number and Branch on a quiet line under them.

**One List With Tabs on the requisitions page.** *(founder chose draft C, 2026-12-09; drafts in `docs/design/layout-drafts/requisitions-page.html`.)* The counter's ใบเบิก page stays one centred column and holds a single white card. Three tabs in a Soft Grey pill at its top choose the list: รอจ่าย, รอเซ็นรับ, เซ็นรับแล้ว. The selected tab is Blue Soft; a number of things still waiting is rust. Because the tab says where a requisition stands, its rows carry no status pill. A requisition is a plain row everywhere (`RequisitionCard`): no outline, parted from the next by a hairline on a white card, or a white row on a grey rail. A signed row ends in a small PDF button. One requisition and the ask-for-parts form follow the One Job Per Tablet Screen Rule: the car is one quiet line on the ground, one white card opens with its section title, and the one filled blue action is a 64px bar across the bottom, after the card, because it finishes the job. A signed requisition follows the Two Sides Rule: its parts in the white card, who asked, gave and received (with the signature and the PDF) in the grey rail.

**The parts room: stock and the Parts List.** *(decided in the founder's absence, 2026-12-09, waiting for approval; draft in `docs/design/layout-drafts/stock-parts.html`.)* สต็อก is the Storekeeper's, on the Branch's Tablet, and follows the One Job Per Tablet Screen Rule: what and where as one quiet line on the ground (a Manager picks the Branch there, as chips), the filled blue บันทึกของเข้า as a 64px bar at the top, then one white card. Its two tabs at the bottom edge are คงเหลือ and ประวัติ. คงเหลือ is a search box that stays at the top of the screen while the rows scroll and narrows them as it is typed, then plain rows parted by hairlines: the part, and what is left as a 24px tabular figure at the right. A shelf's state is written under the name only when there is something to say, in rust: เหลือน้อย, หมด, ติดลบ; the same rust number sits on the tab, and one chip filters to those rows. Nothing else warns. Tapping a row records stock for that part. Recording is its own screen, like one requisition: every control is 56px, the kind is three choices in a Soft Grey tray (the chosen one Ink; the opening count is offered only before the first entry), the quantity has a minus and a plus because a Tablet's number pad has no minus sign, one line says what will be left, and the filled blue bar comes after the card. Saving opens ประวัติ with the new entry first under a green line. No price is ever read on these screens. รายการอะไหล่ is the counter's and the Manager's, at a desk: one centred column, 940px, with the title on the ground and one table in a white card. The search box and the column heads stay at the top while the rows scroll; the name is at the left, what is left at each Branch and the price at the right, tabular and right-aligned. A part that is not counted shows a faint dash; a low or empty shelf is the figure in rust with its word before it. The Manager's pencil opens a row in place on Soft Grey (name, price, whether its stock is counted). เพิ่มอะไหล่ is the filled blue at rest; while a form is open its own button is the filled blue and เพิ่มอะไหล่ turns white, so the view keeps one. The Clerk has no pencil and no blue button. "Low" is one number for the screen (`app/(app)/stock/stock-level.ts`), not a rule of the stock.

**The three ways in.** *(proposed 2026-12-09, waiting for the founder; draft in `docs/design/layout-drafts/sign-in.html`.)* The screens met before the app share the mark, the taxi and one action each. *Email and password* keeps the mockup's two halves. Left, on the pale page: the mark and the language switch at the top, then "เข้าสู่ระบบ" as the Display heading, who the form is for in one muted line, two white 52px fields, and the filled blue button. A refusal is one red line with an icon between the password and the button, and a red border on the password; the password is never shown back. Under a hairline, the Tablet's way in is a plain row (a round icon, two lines, a chevron), not a card. Right, the grey panel carries the taxi, larger than the panel so its tail runs off the edge, over the product's one promise; the panel leaves below 1024px. *The Tablet* asks its question the way the counter's home does: a white card with the Workshop, Branch and Tablet as icon facts, "แตะชื่อของคุณ", and the taxi at the right. The names follow as white tiles, 112px high, name in 22px, under a plain heading per role, so a tile needs no second line. A name that opens with a leading vowel keeps its consonant in the circle. Typing the PIN is one card in two halves on a Tablet lying down (who, at the left; the keys, 84px each, at the right) and stacked when it stands up. The way back to the names is a 56px Soft Grey pill at the card's top left. A wrong PIN empties the four dots, shakes them once and outlines them red, with one red line under them; "checking" is said in Muted Ink. A PIN is never drawn. The Tablet screens have no filled blue button, because tapping a name or a key is the action; a device that is not a Tablet yet gets one, เข้าสู่ระบบด้วยอีเมล, as that is its next step. *The LINE link page* is drawn for a phone inside LINE, 375px wide, and is the white itself, with no card on a ground: the taxi and the large plate on a Soft Grey panel, the title, what linking does as two plain rows parted by a hairline, the two taps it takes as numbered lines, and the one action fixed to the bottom edge in LINE's own green (`#06c755`), the only place that green appears and the page's only filled button. A link that cannot be used shows no car: a red mark, "ใช้ลิงก์นี้ไม่ได้", and why.

**Rhythm.** 10px between rows in a list, 12px between cards in a rail, 14px between sections inside a card, 16px between columns, 18px between the shell's blocks. Card padding is 20px; the main card is 24px by 28px.

**Smaller screens.** *(to confirm: the mockup is drawn for a desktop counter only.)* On a Tablet or a phone the counter stacks: plate box first (the taxi stays beside it, smaller, from 640px up), then the cars in the workshop and today's Appointments, then the rail, which sets its sections in two columns between 768px and 1024px. The nav pill keeps the active item's word and shows the others as icons; it scrolls sideways only if that still does not fit. Touch targets on a Tablet are at least 44px high.

## Elevation & Depth

Almost flat. Depth comes from white on grey, with one soft shadow that lifts a card off the ground. Inside a card nothing has a shadow: rows are separated by Soft Grey fills or a hairline.

### Shadow Vocabulary
- **Card** (`0 1px 2px rgba(17,17,19,.04), 0 10px 30px -18px rgba(17,17,19,.18)`): every card, the nav pill, the user chip, the logo.
- **Primary fill** (`inset 0 1px 0 rgba(255,255,255,.3), 0 4px 12px -4px rgba(10,111,230,.6)`): the filled blue button and the active nav pill.
- **Floating** (`0 18px 50px -14px rgba(17,17,19,.32), 0 0 0 1px #e6e6e8`): only what floats above a card, such as the plate box's suggestions.

### Named Rules
**The One Lift Rule.** A card is lifted once, off the ground. A card inside a card is a Soft Grey row, never a second shadow.

**The One Job Per Tablet Screen Rule.** *(founder chose draft D with A's headers, 2026-12-09; drafts in `docs/design/layout-drafts/`.)* A Tablet screen does one job at a time: who is signed in as one quiet line on the ground, the one filled blue action at the top, then a single card that opens with its section title (icon, title, count, one line of help). Other jobs are tabs in a white pill bar at the bottom edge; the selected tab is Blue Soft, never the filled blue, so it does not compete with the action.

On the Mechanic's Visit page the tabs are งาน, อะไหล่ and รูป, each with its count (rust while parts still wait). The car is one quiet line on the ground above them. เบิกอะไหล่ is a filled blue bar across each piece of work, 64px high: it is the Mechanic's next step on that work, so it may repeat once per work.

**The Two Sides Rule.** *(founder chose draft A, 2026-12-09.)* The left side is where the person acts and the right side is only read. Left: white lifted cards, each opening with its section heading. Right: one 340px rail, flat on a darker grey (Ink at 5.5%), no shadow, with plain headings (a muted 18px icon and the title, no Blue Wash circle). Buttons in the rail are white and small, never the filled blue. Below 1024px the rail drops under the cards. Add no help line to the rail unless leaving it out would cause a mistake. The counter home follows it: its white cards at the left hold only cars to tap, and its rail holds the day (what waits, closed today, the latest bills) as white rows on the grey. A rail section is `components/blocks/rail-section.tsx`. The counter's Visit no longer follows it: see the Job Sheet.

**The Visit Side Sheet.** *(founder's choice, 2026-12-09; draft in `docs/design/layout-drafts/visit-sheet.html`.)* On the counter, a Visit opened from another page (รถในอู่, a car's history, a list) does not replace that page: it slides in from the right as a white sheet, 940px wide, over the page dimmed with Ink at 35%. The cross, Escape or a tap on the dimmed page goes back. เปิดเต็มหน้า, and the Visit's own address (a refresh, a shared link), show the same sheet as a page: one white card, 940px, centred. Below 1024px the sheet fills the screen. The Mechanic's Visit is never a sheet: it stays One Job Per Tablet Screen. It is built as an intercepted route (`app/(app)/@sheet`, `visit-sheet-frame.tsx`).

**The Job Sheet.** *(founder's choice, 2026-12-09; same draft.)* The counter's Visit is one list, not a work card and a price card. Head: the plate, the Visit number and the status pill, the symptom at 20px, then one line of icon facts (who is charged first, in Ink). Under a hairline, three columns: งานและอะไหล่, ผู้จ่าย, ราคา. Each piece of work is a row parted by hairlines, with its Payer and its price box; the parts signed for sit under it, indented, with their own figure. The Payer is a quiet Soft Grey select, because ผู้เช่า is the usual case; only สหกรณ์ stands out, white with an Ink outline, and its figures turn grey since they are not in the total. A price saves on Enter or on leaving the box. แก้ไข and ลบ are two quiet icon buttons on the row. Parts carry no status of their own: what is still in the parts room is said once, in one rust line that leads down to the Visit's requisitions. The foot stays at the bottom of the sheet: what the Renter owes, large, and the sheet's one filled blue button beside it, ปิดงาน while open and พิมพ์ใบแจ้งค่าซ่อม once closed. A closed Visit shows plain figures and names the Payer only where it is สหกรณ์; เปิดงานใหม่ is a quiet grey button that asks for its reason when tapped.

**Opening a Visit.** *(proposed 2026-12-09, waiting for the founder; draft in `docs/design/layout-drafts/visit-new.html`.)* The counter's เปิดงานซ่อม screen is the Job Sheet's first page, so opening a Visit and reading one are the same sheet: one white card, 940px, centred, with the Job Sheet's head (the round back button, the large plate with its province, เปิดงานซ่อม at 20px where the Visit number will be, the Cooperative as an icon fact). It is a page, not a side sheet, because it is reached from the plate search and goes back to it. Under the hairline, two columns: the form, and at the right, past a vertical hairline, ซ่อมล่าสุด as plain rows to read (300px; under the form below 1024px). The form is rows parted by hairlines, the label at the left in 14px Muted Ink (above its field below 640px), in the order the Clerk asks: สาขา (a Manager only), เรียกเก็บ, ผู้นำรถมา, เลขไมล์, อาการ. Fields are 48px high. เรียกเก็บ is the Renter's name to read, with ชื่อไม่ถูกต้อง as an action pill that opens the name box and its rust note in the same row. Under เลขไมล์ sit the last reading and อ่านเลขไมล์ไม่ได้, which swaps the number for the four reasons as chips. A mileage below the last one is a rust note with its tick; it warns and does not block. An Appointment's planned work is one ticked Blue Wash line above the rows. A refusal is said on the field it is about (red border, one red line); only one about no single field is said at the foot. The foot stays at the bottom of the card and holds the one filled blue button, เปิดงานซ่อม, 56px, full width on a phone. At a desk the cursor starts in the first thing to type. A car already in the workshop gets no form: the green band, one sentence, and ดูงานซ่อม as the filled blue button when the Visit is in the person's reach.

**Two Sides on the Appointments page.** *(founder chose draft A, 2026-12-09; drafts in `docs/design/layout-drafts/appointments-page.html`.)* The title is one quiet line on the ground. Left, three white cards, each with one job: the plate box (นัดซ่อม on a car found is the filled blue), รอคุณตอบ, and นัดที่จะมา, one diary with a heading per day instead of a card per day. Right, the same grey rail, holding the month and the door to the oil-change list. รอคุณตอบ lists everything that waits for staff (a driver's request from LINE, no answer yet, did not come), one line each on Soft Grey with its one filled button, 44px high; the card is not drawn when nothing waits. A car listed there has its button only there: in the diary it shows its status alone, and a car that did not come leaves the diary. Tapping any line opens who and how, and its forms. Below 1024px the rail sits between รอคุณตอบ and the diary, as a two-week strip.

**The Manager's overview.** *(decided while the founder was away, 2026-12-09, to confirm; draft in `docs/design/layout-drafts/overview-page.html`.)* The screen the Manager opens first each morning follows the Two Sides Rule instead of the reading column. On the ground: the title, the day, and the day's steps as white pills at the right (วันก่อน, the date, วันถัดไป). Left, in the order the Manager asks: ใบเบิกที่ยังค้าง, every Parts Requisition still in a parts room at any Branch, oldest first, one line each (plate, work and parts, Branch, when it was asked, รอจ่าย in rust or รอเซ็นรับ in grey), closed by one rust line when a part signed for has no price; then แต่ละสาขา, one line per Branch with the day's four figures (รถเข้า, รถเสร็จ, ใบเบิกค้าง, ค่าอะไหล่) and a total line under them; then the chosen Branch's day under its name on the ground: the cars in and the cars finished side by side in one card, and the parts signed for as a table with its total at the foot. Every row leads on: a requisition to its page, a Branch to its day, a car to its Visit. The chosen Branch is Blue Soft; a zero is Faint Ink so the figures that are not zero stand out; a number of requisitions still waiting is rust. Right, the grey rail: the day's parts cost by car and by Mechanic, and the Excel file as a small white button. The page has no filled blue button, because nothing on it is the Manager's own next step. On a phone a Branch keeps its four figures side by side under its name, each with its label. *Since 2026-12-10 its first two cards are on the Manager's home, and what is left at this address is one Branch's day (see below).*

**The Manager's home.** *(founder chose what it holds and approved the draft, 2026-12-10; built the same day; draft in `docs/design/layout-drafts/manager-home.html`.)* It replaces ภาพรวม and สถานะรถ for the Manager and answers two questions, in two white cards 18px apart, always in this order: แต่ละสาขาวันนี้ (one row per Branch with the four figures and a total line, a rust line under it for parts with no price; a row opens that Branch's day on its own page), and รถในอู่ตอนนี้ (grouped by status in bands, longest wait first, as on the status board). A car with a requisition still waiting says so in its quiet line, oldest first: ใบเบิกรอห้องอะไหล่ and how long in rust, weight 500 from two days, or ใบเบิกรอช่างเซ็นรับ in Muted Ink; the รออะไหล่ band carries ใบเบิกทั้งหมด → at its right end. *Until 2026-12-14 a third card, ใบเบิกที่ยังค้าง, came first; the founder took it out because it listed the same cars as the รออะไหล่ group, the ใบเบิกค้าง column and the rail's count. The part names it showed are one tap away on the car.* On the ground: the day as the title with when the page was read, and the plate search at the right (Ctrl K). It is the counter's own search: while a plate is typed the cards step aside for the Slim Search Rows (ดูงานซ่อม, เปิดงานซ่อม as the filled blue, ประวัติรถ), and the cross brings them back. Booking stays on นัดซ่อม, which has the same search beside its diary. The rail holds only today's count by status and the cars that left today. Colour only where something is wrong: rust for what is held up, faint grey for a zero. No filled blue button. A Branch's day keeps what left the home: a trail back, the Branch as Ink chips and the day steps on the ground, cars in and finished side by side, the parts signed for as a table, and in the rail the cost by car and by Mechanic and the parts Excel. As built, three small departures from the draft: the title carries the year, like every other date in the app; how long a requisition has waited turns rust from two days; and the rust line about parts with no price counts today's, the day the Branch figures show.

**The list of every car.** *(built 2026-12-14 for the founder to see the owner's list; not in the mockup, to confirm.)* รถทั้งหมด is where the whole fleet is read; the plate search still finds one car. It is reached from the home by one quiet blue line (รถทั้งหมด →, under the plate box at the counter and beside the day's facts on the Manager's home), has no menu item, and keeps หน้าแรก lit. It is as wide as the reports page, 1280px. On the ground: the way back in words, the title with the count beside it, then the Rental statuses as white pills with their counts, the chosen one Ink, as the reports page's periods are: the owner counts the fleet this way, so it is the first way to narrow. Then one white bar: a search box for a plate or a Renter's name, selects for Cooperative, Portfolio and maker, and ดู as the page's one filled blue button. Then one white card of plain rows parted by hairlines, fifty to a page, by plate: the plate chip with its mark, the Renter over their phone (or ยังไม่มีผู้เช่า in Muted Ink), the Cooperative over the Portfolio, model and fuel, and the Rental status in words, never as a coloured pill, since no status here is something wrong. A row opens the car's page, whose trail leads back here. The foot says which cars are showing and steps a page at a time with Soft Grey pills. Below 1024px a row stacks: plate and Renter, then the rest. Only the counter and the Manager open it, because it names people.

**The office worklist.** *(drafted 2026-12-09, waiting for the founder; draft in `docs/design/layout-drafts/office-page.html`.)* งานสำนักงาน is a triage inbox and follows the Two Sides Rule, so it is no longer one centred reading column. The title sits on the ground with one line under it: how many things wait, in rust, or a muted "ไม่มีเรื่องรอจัดการ". Left, to act: one white card per kind of thing that waits (สัญญาไม่ตรง, รถที่คนขับน่าจะทิ้ง), each opening with its section heading, count and one help line. A thing that waits is a plain row parted by hairlines, in four columns: the plate chip (the link to the car, made with `carHref(…, "office")`), what is wrong, since when with the days it has waited, and the one thing to do. What is wrong is said as label and name pairs (เรียกเก็บ over ผู้เช่า), never as an arrow between two names, with a quiet line of icon facts under them. จัดการแล้ว is Soft Grey, 44px, one per row: the work itself happens in the cooperative's own program, so the page has no filled blue button. A kind with nothing waiting keeps its card and says so in one muted line. Right, to read: the grey rail with the office's file (two dates and a small white ดาวน์โหลด Excel) and ราคาที่ถูกแก้ as white rows, the latest five showing and the rest folded under "ดูอีก … รายการ". On a phone a row stacks: plate and date, the names, then the button. *Out of the menu since 2026-12-09 (founder's choices): both lists are paused, a changed price shows on its Visit's job sheet ("แก้จาก ฿400 โดย …") instead of in the rail, and the office's file moved to the reports page, so the rail is gone and the address leads to รายงาน while both lists are paused. A list turned back on goes at the top of the Manager's home, not back to this tab.*

**The reports page.** *(drafted while the founder was away, 2026-12-09, waiting for approval; draft in `docs/design/layout-drafts/reports-page.html`.)* รายงานรายรับ is a reporting screen, so it is wider than a reading column: up to 1280px, in four steps down the page. On the ground, the title with the days and the Branch as two icon facts, and ไฟล์ Excel as a small white button. Then one white bar for the period and the Branch: the usual periods (วันนี้, 7 วันล่าสุด, เดือนนี้, เดือนที่แล้ว) are chips, the chosen one Ink; any other days are typed, and ดู is the page's one filled blue button. A Clerk reads one Branch, so they get no Branch box. Then the figures the report exists for in a single white band parted by hairlines, never a card each: everything charged at 32px, each Payer's side with its work and parts, and the Visits closed. The total is split once by a thin bar, Ink for ผู้เช่า and grey for สหกรณ์ as on the Job Sheet; the squares beside the two Payers name its colours. Under it, the Two Sides Rule: at the left the same Visits by day, month or car (tabs as on the requisitions page), as a table with right-aligned tabular figures, a faint ฿0, and a total row under an Ink rule; in the grey rail, what is left after parts as three white lines, and the few things a reader could get wrong (charged is not received; counted by closing day; parts with no price, in rust). For the Manager the rail opens with the office's file, ไฟล์งานซ่อมที่ปิดแล้ว, one row per Visit for collecting: a small white ดาวน์โหลด Excel for the days and Branch chosen above, with no dates of its own (moved here from งานสำนักงาน, founder's choice, 2026-12-09). The Clerk does not see it. The bars follow Small charts, in a grey deep enough to carry a figure (`#c6c7cc`), with today or this month in blue and the highest said in words; they are drawn only where they say more than the table: not for one day, not for more than 62 days, never by car. A car is named by its plate chip, which opens its history. When nothing closed, one short card says so in place of zeros. On a phone the band and the rail stack and each table row becomes its own block.

**Settings as one place.** *(decided while the founder was away, 2026-12-09, for their review; draft in `docs/design/layout-drafts/settings.html`.)* The settings home, a Branch, Cooperatives, the oil change, LINE and the Tablets share one frame (`app/(app)/settings/settings-frame.tsx`): on the ground a way back in words ("← ตั้งค่า"), the title at 28px with a status pill beside it where the page has a verdict, and one line about the page; then one white card, 940px like the Job Sheet, holding titled groups parted by hairlines. A group opens with a plain 18px title, its count and one line, with no Blue Wash circle: the icons live on the home's rows, where they tell the sections apart. The home lists the sections in plain words, each with what it is set to now at the right (rust when it is not set yet); the Branches are listed there directly. A value is read first and edited second: a row is the setting's name in Muted Ink, its value at weight 500, and a quiet word that acts (เปลี่ยนชื่อ, ตั้ง PIN ใหม่). The form unfolds under the row on Soft Grey, saves one thing with an Ink button, shows the action's own error in red under the field, and the row says "บันทึกแล้ว" in green for a moment. Staff are a real table: name, role, how they sign in, and a dot with the state (green ใช้งานอยู่, rust for a locked or missing PIN, grey when turned off). A PIN, password, token or secret is never drawn: it is typed as dots, and the screen says only that it is set and when. The view's one filled blue is the thing that adds (เพิ่มพนักงาน, เพิ่มสหกรณ์), and it steps back to ยกเลิก while its form is open, so the form's own button is the only blue. What stops people working asks once more, in place, on a faint red wash with a filled red button and one line saying what will happen; closing a Branch sits in its own card under the main one. A read-only check (LINE) has no blue at all: each line ends in ผ่าน in green or ยังไม่ผ่าน in red.

## Shapes

Everything is rounded, and the radius grows with the size of the thing: 7px for a plate, 12px for a field, 14px for a button or an inner panel, 16px for the plate box, 18px for a car row, 22px for a card, and a full pill for the nav, chips, status dots and the user chip.

Cards have no border. A border appears only to say something: 2px blue on a focused field or the selected car, 2px red on a field with an error, and the plate's own 1.5px dark outline.

## Components

### Navigation
A white pill with 6px padding and the card shadow. Each item is an icon (18px, 1.75 stroke) and a word, 8px by 18px, weight 500, in Muted Ink. Hover: Soft Grey behind, Ink text. Active: the blue gradient with white text and the primary-fill shadow. The pill holds four items, daily work first (`lib/nav.ts`); a role with more than five pages gets the rest under "เพิ่มเติม", a dropdown at the pill's right end (chosen by the founder, 2026-12-08). When the page on screen is one of those, the "เพิ่มเติม" item carries that page's name and the active fill. A page reached from another one is not in the menu twice: whoever has ตั้งค่า opens แท็บเล็ต from it, and ตั้งค่า stays lit there; the Clerk, with no ตั้งค่า, keeps แท็บเล็ต in the menu. Likewise whoever has อะไหล่ opens สต็อก from it, by a small white ประวัติสต็อก beside เพิ่มอะไหล่ (and บันทึกของเข้า inside a counted part), and อะไหล่ stays lit there; the Storekeeper keeps สต็อก in the menu. And the Manager opens ใบเบิก from the home's ใบเบิกทั้งหมด link and a Branch's day from its row, both keeping หน้าแรก lit; the Clerk keeps ใบเบิก in the menu, lit on its own. Only one item is ever lit: a page's own item if the menu has one, otherwise the item of the page it is reached from (founder's choices, 2026-12-09). งานสำนักงาน left the menu the same day, and สถานะรถ and ภาพรวม on 2026-12-10, when they became the Manager's home: the Manager has five items, so no เพิ่มเติม. On a phone only the active item keeps its word; the others are icons.

### Plate box
The way in, always at the top of the main column. 62px high, 16px radius, Soft Grey, a search icon in Faint Ink. Typed text is 24px, 600; the placeholder is 18px, 400. Focus turns it white with a 2px blue border. The cars found show under it as rows (the Slim Search Row), not as a floating list.

### Plate chip
A Thai taxi plate drawn like the one on the car *(founder chose draft 2, 2026-12-09; drafts in `docs/design/layout-drafts/plate-chip.html`)*: Taxi Yellow, Plate Ink text, and a pressed double rim (a 1px Plate Ink line at the edge, then a faint second line 2px inside it), 5px radius. Letters and digits are the same height, a space between them. The large plate (8px radius), where one car is the subject, carries the province under the number in 11px, as a real plate does. It is the car's name everywhere a car is listed (`components/blocks/plate-chip.tsx`).

### Car mark
The maker's mark of the car *(founder's choice, 2026-12-14; M9 decision 46)*: a one-colour SVG in Ink, 20px beside the plate chip and 28px beside the large plate, at the plate's left with 8px (12px for the large plate) between them (`components/blocks/car-mark.tsx`; the plate chip draws it when given the car's brand). It stands beside the plate and never on it, and it is never in the maker's own colour, so yellow stays the plate's and colour stays for what is wrong. It shows where a car is listed to be picked out or worked on: the plate search's rows, the cars in the workshop, the Manager's home, the Job Sheet's head, opening a Visit and the car's page. It is not printed on the Repair Bill or the frozen requisition. A car with no brand on record, or a brand we hold no mark for, shows the plate alone. The marks are kept in the repo and never fetched from another site. The model and fuel follow in words, as the owner's list writes them ("ALTIS 1.6G AUTO · NGV"): after the Cooperative on a search row, and as an Icon fact on the Job Sheet and the car's page. The fleet has two makers, so the words tell cars apart more than the mark does. On the car's page the rail also carries the Portfolio, the Rental status (สถานะเช่า) and one muted line saying which day's list they come from.

### Car and Appointment rows
Soft Grey, 18px radius, 11px by 14px: the plate chip, then the symptom or the work in Ink, then one muted line (the half-day, how long it has waited). A status sits at the right as a white pill with a coloured dot. Hover darkens to `#ececee`. Selected: white, 2px blue border, 3px Blue Wash halo.

### Repair status pill
Where a car's repair stands, wherever a car is listed (`components/blocks/car-status-pill.tsx`, `lib/car-status.ts`): a full pill with a dot, the status word, and the days in the workshop from the second day on. Grey for รอซ่อม and ซ่อมอยู่, rust for รออะไหล่, green for ซ่อมเสร็จ. Never blue. On the grey ground the grey pill turns white.

**The repair status board.** *(draft in `docs/design/layout-drafts/status-board.html`; waiting for the founder's approval.)* The Manager's board answers one question, where every car stands right now, twice: once to read from across the room and once to work from. The title is one quiet line on the ground, with the time the page was read at its right end. Under it the tally, one white card and not a tile per figure: four figures parted by hairlines, each under the status pill it counts (รออะไหล่, รอซ่อม, ซ่อมอยู่, then ซ่อมเสร็จ for today), 44px so they carry across a room, with one muted line saying how long the longest car has waited. Only the รออะไหล่ figure takes its status colour, rust, while cars are held up; a zero steps back to grey. A figure leads down to its cars. Below, the Two Sides Rule. Left, one white card of the cars in the workshop, grouped by status in the tally's order: what is held up first, then what nobody has started, then what is being worked on. A group opens with a band in its pill's own tone (rust wash, or Soft Grey), so its rows carry no pill of their own; inside it the car that has waited longest comes first. A car is a plain row parted by hairlines: the plate chip, the symptom over one quiet line (Visit number, pieces of work, and in rust the requisitions the parts room still holds), the Branch as an icon fact, and at the right edge the days in the workshop as a 19px figure over the day it came in; a car that came in today says วันนี้ and the time, in Muted Ink. Tapping a row opens its Visit as the Visit Side Sheet, over the board. Right, the grey rail, only read: the cars that left today as white rows (green dot for ซ่อมเสร็จ, grey for ไม่ได้ซ่อม, the time closed), then the cars in the workshop counted by Branch when there is more than one. The page has no filled blue button, because nothing on it is the next thing to do. Below 1024px the tally is two by two and the rail drops under the list; below 640px a row keeps its plate and days on one line with the symptom under them. *Since 2026-12-10 the board is the last card of the Manager's home and its tally is the rail's count there; the address leads to it.*

### Cards
White, 22px radius, 20px padding, the card shadow, no border. A heading in Title or Emphasis, then the content. A card that exists for one number shows it as a Figure with a muted unit beside it.

### Section heading
Every card that holds a list or a form opens with one (`components/blocks/section-title.tsx`): a 36px Blue Wash circle with an 18px blue line icon, the title in 18px 600, a muted count in brackets where the card is a list, and at most one help line under it. The icon names the subject (a calendar for Appointments, a parcel for parts), never decorates. A link or button may sit at the right end.

### Help line
One short line in 14px Muted Ink under a section heading (founder's choice "trim all", 2026-12-08). It says what the reader could get wrong: what is left out, what cannot be undone, what the system will not do by itself. It does not explain the heading again. If it needs a second sentence, the screen is doing too much.

### Icon fact
A small fact in a row is an icon and a word, not a sentence (`components/blocks/fact.tsx`): a 16px line icon, 1.75 stroke, then the word in 14px Muted Ink, facts 16px apart. A place takes a pin, a person a figure, staff who recorded something a pen, a time a clock, a phone or LINE answer its own mark. The full phrase ("นัดโดย …") stays as the hover text and for screen readers. Where two names in one row could be mixed up (who is charged, who opened the Visit), the words stay beside the icons.

### Person mark
A 40px circle with a person icon beside a name (`components/blocks/avatar.tsx`): Blue Wash and blue for the Renter or an active staff member, Soft Grey and Muted Ink for a regular Driver or someone inactive, a fainter circle with an "add person" icon where there is nobody yet.

### Action pill
A secondary action on a row or a card is a small pill, not a full-width bar: Soft Grey, full radius, 6px by 12px, a 16px icon and one or two words in blue, weight 500. It sits at the right end of the row, or under a thin rule at the foot of a card. If it opens a form, the form unfolds in place across the full width on Soft Grey with a 12px to 16px radius. An answer the reader is waited on for ("ตอบ") may use Blue Wash instead of Soft Grey.

### Buttons
- **Primary:** 46px high, 14px radius, 0 by 22px, weight 500, white on the blue gradient. Hover brightens by 7%. One per view.
- **Secondary:** the same shape in Soft Grey with Ink text; hover `#ececee`.
- **Link:** `#0559c6`, weight 500, 13.5px, underlined on hover. For "see all" and other ways onward.

### Inputs
Soft Grey with a transparent 2px border, 12px radius, 9px by 12px. The label sits above in 14px Muted Ink. Focus: white with a blue border. Error: white with a red border and a 13px red message under it.

### Chips and the Payer switch
A chip is a Soft Grey pill, 4px by 12px, 13.5px, Muted Ink. Selected, it is Ink with white text. The Payer switch is the same idea in a white 10px tray: the chosen Payer is Ink on white text, the other is plain.

### Small charts
Bars with rounded tops (9px) in Soft Grey, with today's bar in blue; segments 28px high for "closed of arrived", filled in blue. No axes, no gridlines, no legend: a day letter under each bar and the number in words above.

### Appointment calendar
In the Appointments page's grey rail: five weeks from this week's Sunday (two on a narrow screen), plain day numbers, no grid lines, no caption. Today is a filled blue circle. A day with cars booked is a white cell with one 6px dot per car, up to three: blue for a confirmed car, rust for one still to phone. Such a day links to its own heading in the diary.

### Notes and warnings
A rust note on its wash (`#fdf2e8`), 12px radius, with a small icon. It warns and never blocks (PRODUCT.md: "Warn the Clerk, never block the Clerk").

### The taxi
A large side view of a pink-over-white taxi on the white main card, shown when no car is chosen. It is a drawn placeholder until the workshop's own photos replace it.

### The Repair Bill
*(draft in `docs/design/layout-drafts/repair-bill.html`.)* Two faces of one document. On screen it is a preview: on the ground, a trail in words back to the Visit ("← งานซ่อม V-1004"), the title beside the large plate, and the page's one filled blue button, พิมพ์ใบแจ้งค่าซ่อม; under them the paper itself, a white sheet 794px wide with 53px margins (A4 with the print's 14mm margin at 96dpi), so what the Clerk reads is what the driver gets. The paper is the one white surface with a 6px radius, because it is a sheet and not a card. On paper it is black on white with two greys (`#4b4b4f` for secondary words, `#c8c8cc` for the rule between pieces of work), no blue and no yellow: the plate is drawn as an outline. From the top: the Workshop and Branch at the left and the title, Visit number, revision and date at the right, over a 2px rule; the car and the Renter side by side; one table (ที่, รายการ, จำนวน, ราคาต่อหน่วย, จำนวนเงิน) with each piece of work in 500 and its parts under it in 14px, figures right-aligned and tabular, the heading repeated on every page and a piece of work never split across two. Work the Cooperative pays for carries a small outlined tag and its amount turns grey. The Cooperative's share is one grey line apart, above the total it is not in; the Renter's total stands between two 2px rules, its figure at 32px, with the name charged under the label. Two signature lines (ผู้ออกเอกสาร with the closer's name, ผู้รับรถ) and the statement line sit at the foot of the page. Printed on A4 with a 14mm margin, with the app's chrome hidden. It must not read as a receipt, and no word on it says one.

## Do's and Don'ts

### Do:
- **Do** open the mockup screen nearest to the one being built, and match its columns, card order and spacing.
- **Do** put the plate box first on any counter screen.
- **Do** name a car by its plate chip, digits leading.
- **Do** keep one filled blue button per view; everything else is Soft Grey or a link.
- **Do** take colours, the card radius and the card shadow from the tokens in `app/globals.css` (`bg-card`, `rounded-card`, `shadow-card`, `fill-primary`, `bg-shell`).
- **Do** keep UI text in `messages/th.json` and `messages/en.json`, money through `formatBaht`, and dates through `lib/dates.ts`.
- **Do** say in the pull request where a screen departs from the mockup, and why.
- **Do** open a card with a section heading, and put small facts as icon and word.

### Don't:
- **Don't** add a dark theme, an amber accent, or anything from the retired ClaimTrack skin.
- **Don't** use blue for decoration, or yellow for anything but a plate.
- **Don't** outline a card, or put a shadowed card inside a card.
- **Don't** use emoji as icons: line icons only, so every device draws the same mark.
- **Don't** write a help line longer than one short line, or a dot-joined sentence where icon facts would do.
- **Don't** add a second accent colour, a gradient background, or a decorative glow.
- **Don't** use uppercase labels, wide letter spacing, or a weight above 600.
- **Don't** invent a new layout for a screen the mockup already shows.
- **Don't** show real names, plates, phone numbers or prices in a design or a screenshot until the workshop signs the data permission (issue 35).
