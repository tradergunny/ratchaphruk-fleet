# Live LINE demo for the Appointment mockup

Throwaway. It lets the mockup's calendar send a real invitation through a LINE Official Account and show the driver's answer. Appointments are still outside the M9 trial (see `CONTEXT.md`); this exists to demonstrate the idea, not to ship.

```text
calendar page (public/index.html)
  POST /api/invite   -> pushes the invitation to a linked phone
  GET  /api/state    -> polled every 2 s for answers
LINE
  POST /api/webhook  -> someone added the account, typed, tapped a card button or a rich menu button
```

## What the driver sees

| Moment | Message |
|---|---|
| Adds the account | Welcome card by name, three steps of what happens next. "Welcome back" after an unblock. |
| Clerk sends an Appointment | Invitation card: day and half-day, plate, work, who pays. Buttons สะดวก / เลือกวันอื่น. |
| Taps สะดวก, or picks another day | "Thanks" line, then the appointment card (ใบนัด) with นำทางไปอู่, โทรหาอู่, ขอเปลี่ยนวัน, then a map pin. |
| Taps the same answer again | The card again. Nothing new reaches the calendar. |
| Types a message | "Nobody reads this chat, call …" with quick buttons, at most once every 10 minutes. |
| Rich menu | นัดของฉัน (cards for their appointments), แผนที่อู่ (map pin), โทรหาอู่ (dials), เวลาทำการ (address, hours, phone). |

All wording lives in `lib/messages.js`. The workshop's name, address, map pin, phone and hours come from the `WORKSHOP_*` variables in `.env.example`; any left empty are left out.

## Rich menu

The picture is `richmenu/richmenu.png`, drawn from `richmenu/template.html`. The tap areas are in `lib/richmenu.js` and must match the picture's tiles.

```bash
npm run richmenu:image   # redraw the picture after editing the template (needs Google Chrome)
npm run line:check       # LINE validates every message, nothing is sent (needs the token in .env.local)
npm run richmenu         # install it as everyone's default; replaces only this demo's older menu
npm run line:samples     # write each message as JSON for LINE's Flex Message Simulator
```

To use a designed picture instead, keep the layout: one full-width tile on top (2500 × 843), three tiles below (833 / 834 / 833 × 843), 2500 × 1686 in all, PNG or JPEG under 1 MB.

`public/index.html` is written by `npm run mockup` at the repo root. Do not edit it here.

## Try it with no LINE account

```bash
DEMO_FAKE_LINE=1 DEMO_KEY=local npm run dev
```

Open http://localhost:8790/#/appts and enter `local` as the demo key. Nothing reaches LINE: calls are recorded at `/__line/sent`.

## Tests

```bash
npm test
```

## Going live

The demo is hosted at https://fleet-line-demo.vercel.app (Vercel project `fleet-line-demo`, root directory `demo/line-live`). Connecting it to a LINE Official Account takes steps only the account owner can do. Run the guided script, which opens each console page and says what to click:

```bash
./setup.sh
```

It needs a LINE Official Account with the Messaging API enabled and a shared store (Upstash Redis REST), because serverless functions do not share memory. The variables are listed in `.env.example`.

Use your own phone. Messaging real drivers means holding their LINE identity, which the M9 brief puts behind written permission and a PDPA check.
