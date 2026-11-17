# Live LINE demo for the Appointment mockup

Throwaway. It lets the mockup's calendar send a real invitation through a LINE Official Account and show the driver's answer. Appointments are still outside the M9 trial (see `CONTEXT.md`); this exists to demonstrate the idea, not to ship.

```text
calendar page (public/index.html)
  POST /api/invite   -> pushes the invitation to a linked phone
  GET  /api/state    -> polled every 2 s for answers
LINE
  POST /api/webhook  -> someone added the account, or tapped "สะดวก" / "เลือกวันอื่น"
```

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
