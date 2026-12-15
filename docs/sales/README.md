# Printed documents for the cooperative meeting

Four Thai documents the founder takes to the owners of สหกรณ์ราชพฤกษ์แท็กซี่ จำกัด. Each is an A4 page in HTML (the source) with a PDF beside it, ready to print. They share `print.css` and the app's own fonts in `app/fonts/`.

| Document | Print | Pages |
|---|---|---|
| One-page leave-behind | [1-one-pager.pdf](1-one-pager.pdf) | 1 |
| Question sheet (issue 37) | [2-questions.pdf](2-questions.pdf) | 2, one sheet printed on both sides |
| Pilot terms | [3-pilot-terms.pdf](3-pilot-terms.pdf) | 1 |
| Data permission, **draft** | [4-data-permission-draft.pdf](4-data-permission-draft.pdf) | 1 |

The data permission is a draft. Nobody qualified has checked it against the PDPA ([issue 35](https://github.com/tradergunny/ratchaphruk-fleet/issues/35)). It says so in Thai at the top, carries a ร่าง watermark, and asks only for the signers' names, not signatures. The owners take it away to read.

## Fill in by hand before or at the meeting

- **One-pager:** your name, phone, LINE and the date, at the bottom.
- **Question sheet:** the date at the top. The answers are written in at the meeting.
- **Pilot terms:** the provider's name (you or a company) in the first line, the Branch, and both signature blocks. Signing it at the meeting is optional; it can go home with the permission draft.
- **Permission draft:** the provider's name in the first line. The owners write the signer's name and position for Ratchaphruk, and for other Cooperatives if they know them.

## What the founder decided (2026-12-10)

- The one-pager leads with the daily Excel of parts used.
- The 14 days count from the first day staff use it at the counter. Connecting the database starts the day the permission is signed and does not count.
- On day 14 the system stays on and free until a per-car-per-month price is agreed in writing, or the cooperative says stop.
- If they stop: their records go back as Excel and PDF files, and we delete everything within 30 days and confirm it in writing. The 30 days is the founder's choice, not a legal finding.
- The pilot sends no LINE messages to drivers and holds no driver's LINE contact.
- One signer block per Cooperative. A car from a Cooperative that has not signed is recorded by plate only, with no person's name or phone.

## To check before a version is signed

- The PDPA check itself (issue 35).
- Where the data is stored. The draft says "cloud service providers"; the reviewer must know which, and whether any is outside Thailand.
- Whether a Cooperative can give this permission for its Contract Holders, Drivers and staff, or whether those people must be told or asked themselves.
- Whether 30 days covers backups.
- "Plate only" for unsigned Cooperatives, the return of records as files, and photos on repairs are promises on paper. Confirm the product does each before the pilot starts.
- The Thai spelling of Boworn is written บวร in the question sheet. Confirm it with the cooperative.

## Rebuilding the PDFs

After editing an HTML file, from this folder:

```bash
for f in 1-one-pager 2-questions 3-pilot-terms 4-data-permission-draft; do "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --no-pdf-header-footer --allow-file-access-from-files --print-to-pdf="$PWD/$f.pdf" "file://$PWD/$f.html"; done
```
