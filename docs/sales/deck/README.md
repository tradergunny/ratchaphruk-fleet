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

Four slides show the product. Each looks for a file in `docs/sales/screenshots/` and shows a rust "รอภาพหน้าจอ" box until it is there. Use made-up data only, 16:9 or wider, cropped to the part that matters.

| Slide | File | Shows |
|---|---|---|
| 3 | `car-history.png` | A car's history page with several Visits |
| 4 | `mechanic-tablet.png` | The Mechanic's Visit page on a tablet |
| 5 | `requisition-signed.png` | A signed Parts Requisition with its signature |
| 7 | `daily-overview.png` | The Manager's Daily Overview with the Excel button |

## Where each claim comes from

- **Slide 2, the daily Excel typed by hand:** the workshop's feedback of 2026-11-18 ([notes](../../interviews/2026-11-18-demo-feedback.md)), which are second-hand. No time or error figure is claimed.
- **Slide 6, how a status moves:** `carStatus()` in `lib/car-status.ts`. A car reads รออะไหล่ only while the parts room holds a requisition, and ซ่อมเสร็จ only once the Clerk closes the Visit.
- **Slide 10, Fleetio:** fleetio.com/pricing, read on 2026-12-10: Essential $4 per vehicle per month billed annually ($5 monthly), Professional $7, Premium $10. Fleetio's footnote says these assume a fleet of 5 vehicles and that price depends on fleet size, so the slide gives no baht figure and no total for a fleet. Check the page again before a later meeting.
- **Slides 9 to 12, the pilot:** the founder's decisions of 2026-12-10 recorded in [docs/sales/README.md](../README.md). The cooperative's database is not connected yet, and slide 11 says so.
