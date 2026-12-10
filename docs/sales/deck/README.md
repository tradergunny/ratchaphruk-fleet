# Pitch deck for the cooperative meeting

Twenty-two Thai slides for the owners of สหกรณ์ราชพฤกษ์แท็กซี่ จำกัด, about 20 minutes with the live demo after slide 22. The look is [DESIGN.md](../../../DESIGN.md)'s. The wording matches the printed documents in [docs/sales](../README.md).

| File | What it is |
|---|---|
| `deck.html` | The source. Edit this one. |
| `present.html` | Built. One file with the fonts and pictures inside it: copy it to the laptop and open it in Chrome, no internet needed. |
| `deck.pdf` | Built. The 22 slides, one per page, to print. |
| `script.md` | The short presenter script, two or three lines a slide, the same text as the speaker notes. |
| `deck-notes.pdf` | Built. Each slide with its Thai speaker note under it. |
| `build.mjs` | `node build.mjs` rebuilds the three built files and lists the screenshots still missing. |

## Presenting

Open `present.html`. `→` or Space goes on, `←` goes back, `F` is full screen, `N` shows the speaker note for the slide.

## Screenshots

The product pictures are real screens of the app running on the made-up demo data, taken by the demo session on 2026-12-10 and copied into `docs/sales/screenshots/` under the same names. A missing file shows as a rust "รอภาพหน้าจอ" box, and `node build.mjs` lists it.

| Slide | File | Shows |
|---|---|---|
| 3 | `28-car-history.png` | A car's history: three Visits at two Branches |
| 4 | `10-mechanic-work-recorded.png` | The Mechanic's Visit page on a tablet |
| 5 | `17-requisition-signed.png` | A signed Parts Requisition, with a close-up of the signature and the PDF button |
| 6 | `12-mechanic-parts-request.png`, `15-storekeeper-queue.png`, `16-mechanic-signs.png` | The requisition in three steps: request, hand out, sign |
| 7 | `19c-status-board-end.png` | The status board, with a close-up of ซ่อมอยู่ and ซ่อมเสร็จ |
| 8 | `19c-status-board-end.png` | The board's four figures, above the drawing of how a car moves |
| 9 | `19c-status-board-end.png` | Detail: the cars waiting for parts, and the cars that left today |
| 10 | `29-daily-overview-top.png` | The Daily Overview |
| 11 | `29-daily-overview-top.png` | Detail: the per-Branch table, parts cost per car and per Mechanic |
| 12 | `21b-revenue-report-end.png` | The revenue report: what was billed, the daily chart, what is left after parts cost |

## Excel slides

Slides 13 to 17 show every file the app produces. Slide 13 lists them: three Excel files and the signed requisition's PDF. Slides 14 to 17 show each sheet as a table drawn from the real file, not a picture:

| Slide | File in `docs/sales/excel-samples/` | Sheet |
|---|---|---|
| 14 | `parts.xlsx` | สรุป |
| 15 | `parts.xlsx` | รายการเบิก |
| 16 | `revenue.xlsx` | รายวัน (the tabs name รายเดือน and รายคัน) |
| 17 | `office.xlsx` | งานซ่อมที่ปิดแล้ว |

The three files were downloaded from the app on the made-up demo data on 2026-12-10, for 1 to 10 December 2569, every Branch. They can be opened in the meeting. `sheets.py` (needs `openpyxl`) turns a sheet into the table's HTML: run it when a sample file changes and paste the output over the matching `<div class="xl">` in `deck.html`. The revenue and office layouts are still provisional in the code (`lib/reports-file.ts`, `lib/office-file.ts`), and the speaker notes ask the owners which columns they want.

The revenue screen on slide 12 is `21b-revenue-report-end.png`, taken on 2026-12-10 after the demo story finished (the demo script's own `21-revenue-report.png` is one Visit earlier), so it agrees with the Excel on slide 16: 13 closed Visits, 26,065 baht.

Slides 6, 9 and 11 are detail slides: each follows a product slide and shows parts of the same screens, cut out with a `.crop` box whose position and scale are set in the slide's `style`.

A close-up is the same file shown again, larger, in a `.zoom` box; its position is set in the slide's `style`.

## Where each claim comes from

- **Slide 2, the daily Excel typed by hand:** the workshop's feedback of 2026-11-18 ([notes](../../interviews/2026-11-18-demo-feedback.md)), which are second-hand. No time or error figure is claimed.
- **Slide 6, how a status moves:** `carStatus()` in `lib/car-status.ts`. A car reads รออะไหล่ only while the parts room holds a requisition, and ซ่อมเสร็จ only once the Clerk closes the Visit.
- **Slide 20, Fleetio:** fleetio.com/pricing, read on 2026-12-10: Essential $4 per vehicle per month billed annually ($5 monthly), Professional $7, Premium $10. Fleetio's footnote says these assume a fleet of 5 vehicles and that price depends on fleet size, so the slide gives no baht figure and no total for a fleet. Check the page again before a later meeting.
- **Slides 19 to 22, the pilot:** the founder's decisions of 2026-12-10 recorded in [docs/sales/README.md](../README.md). The cooperative's database is not connected yet, and slide 21 says so.
