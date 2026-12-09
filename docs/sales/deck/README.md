# Pitch deck for the cooperative meeting

Twelve Thai slides for the owners of สหกรณ์ราชพฤกษ์แท็กซี่ จำกัด, about 20 minutes with the live demo after slide 12. The look is [DESIGN.md](../../../DESIGN.md)'s. The wording matches the printed documents in [docs/sales](../README.md).

| File | What it is |
|---|---|
| `deck.html` | The source. Edit this one. |
| `present.html` | Built. One file with the fonts and pictures inside it: copy it to the laptop and open it in Chrome, no internet needed. |
| `deck.pdf` | Built. The 12 slides, one per page, to print. |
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
| 6 | `14-status-board-waiting-parts-3.png` | The four figures of the status board, above the drawing |
| 7 | `29-daily-overview-top.png` | The Daily Overview, with a close-up of the Excel download |

A close-up is the same file shown again, larger, in a `.zoom` box; its position is set in the slide's `style`.

## Where each claim comes from

- **Slide 2, the daily Excel typed by hand:** the workshop's feedback of 2026-11-18 ([notes](../../interviews/2026-11-18-demo-feedback.md)), which are second-hand. No time or error figure is claimed.
- **Slide 6, how a status moves:** `carStatus()` in `lib/car-status.ts`. A car reads รออะไหล่ only while the parts room holds a requisition, and ซ่อมเสร็จ only once the Clerk closes the Visit.
- **Slide 10, Fleetio:** fleetio.com/pricing, read on 2026-12-10: Essential $4 per vehicle per month billed annually ($5 monthly), Professional $7, Premium $10. Fleetio's footnote says these assume a fleet of 5 vehicles and that price depends on fleet size, so the slide gives no baht figure and no total for a fleet. Check the page again before a later meeting.
- **Slides 9 to 12, the pilot:** the founder's decisions of 2026-12-10 recorded in [docs/sales/README.md](../README.md). The cooperative's database is not connected yet, and slide 11 says so.
