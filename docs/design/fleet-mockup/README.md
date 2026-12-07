# Fleet repair mockup (M9 Step 0)

Throwaway clickable mockup for the Ratchaphruk site visit. One offline file: open `index.html`. Fake data, held in memory, so a reload resets it. No product code depends on this.

Rebuild after editing `mockup.src.html`:

```bash
npm run mockup
```

**Visual world:** pinned by the founder on 2026-11-08 from two fleet-dashboard screenshots ("exactly" this layout and color) and one minimal sign-in. Light grey ground, white rounded cards, pill nav, one blue accent, large car on white, three columns. Recorded as a draft in [DESIGN.md](../../../DESIGN.md) at the repo root (2026-12-08), which waits for the founder's approval.

**Demo path:** sign in → type `5201` (a repeat-repair car with an Appointment on Friday) → keep "do the planned work now" ticked → open a Visit, which starts with the oil change paid by the Cooperative → add `โช้ค` or `สี` → close → the bill totals only what the Contract Holder owes → the car's page.

**Other paths worth showing**
- **A zero-total bill:** pick `ทม 1178` from "นัดวันนี้", open and close it. Only the oil change is on it, so nothing is charged and printing is optional.
- **Switching the Payer:** on any open Visit, flip a line between "ผู้ถือสัญญาจ่าย" and "สหกรณ์จ่าย" and watch the total.
- **The calendar (นัดซ่อม):** confirm one by phone, rebook the missed one, and make an Appointment from the oil-due list.

**Decided on 2026-11-18** (see [ADR-001](../../adr/ADR-001-payer-per-piece-of-work.md) and CONTEXT.md): every taxi is pink over white, each piece of work has a Payer, and Appointments exist in the mockup only.

**Logo:** `logo.webp` is the สหกรณ์ราชพฤกษ์แท็กซี่ จำกัด crest supplied by the founder on 2026-11-08, cut to a round badge because the source has a solid white background. Ask for the vector original at the visit.

**Placeholders to replace**
- The name สมุดซ่อม (`BRAND` at the top of the script).
- The drawn taxi: swap for real photos of their cars taken at the visit. Its pink-over-white scheme follows a reference photo of the fleet's livery.
- Every plate, person, price and count. The Repair Type list is drafted, not theirs, and so is which Repair Types the Cooperative pays for.
- Bill layout and A4 size: compare with their real bill.
- The 30-day gap used after an oil change. The LINE invitation's wording lives in `demo/line-live/lib/core.js`.

**Shown but not promised**
- Repeat warnings, cost per car and oil-change due need past repairs to be importable (brief Step 8). Oil-change due is shown as an estimated date.
- Appointments: "นัดวันนี้" on the counter, the calendar tab, and confirming by phone. Opened as a file, the page cannot send LINE messages; served by [demo/line-live](../../../demo/line-live/README.md) it sends real invitations and shows the driver's answer. They are outside the M9 trial until the site visit confirms the workshop wants them.
- Pins on the car are mockup-only: Repair Groups don't record a location on the car.
