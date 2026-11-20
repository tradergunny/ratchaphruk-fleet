# Fleet repair record

A repair record for each car in an in-house taxi fleet workshop, built first with the Ratchaphruk taxi cooperative. No product name is chosen yet. What it is and who it is for: [PRODUCT.md](PRODUCT.md). Its language: [CONTEXT.md](CONTEXT.md).

## Where things are

```
CONTEXT.md                          # glossary: Visit, Repair Bill, Contract Holder, Payer, …
PRODUCT.md                          # users, purpose, principles
docs/
├── MILESTONES.md                   # where the work stands
├── LATER.md                        # ideas deliberately parked
├── adr/                            # decisions that are costly to reverse
├── interviews/                     # what the workshop told us, as received
├── milestones/M9-fleet-repair-trial.md   # the current brief
└── design/fleet-mockup/            # clickable mockup for the site visit
```

## See the mockup

Open `docs/design/fleet-mockup/index.html` in a browser. It is one offline file with fake data.

After editing `mockup.src.html`, rebuild it:

```bash
npm install
npm run mockup
```

## History

This repo was split out of [tradergunny/AutomotiveOA](https://github.com/tradergunny/AutomotiveOA) on 2026-11-18, so the fleet product and the garage product each have their own folder. The fleet work there up to the split is commits `c513736` (M9 brief), `11d18c6` (mockup) and `7c90c3e` (logo). There is no product code here yet. What to bring over from AutomotiveOA was ruled on 2026-11-20 (decision 39 in the brief), and [issue 11](https://github.com/tradergunny/ratchaphruk-fleet/issues/11) sets the product up.
