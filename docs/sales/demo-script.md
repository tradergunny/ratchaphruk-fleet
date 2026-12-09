# Demo script: one car, from the counter to the owner's Excel

For the pitch to the two owners. About 6 minutes. Thai lines are what to say; English is what to do. Every name, plate and phone on screen is made up, and the Workshop's name carries "(ตัวอย่าง)".

Site: https://ratchaphruk-fleet.vercel.app · Car: **ทก 1201** (บุญมี ตัวอย่าง) · Fault: **เบรกมีเสียงดัง**

## Morning of the pitch (10 minutes before leaving)

1. Reseed, so "today" is today and ทก 1201 is not yet in the workshop. It wipes the demo Workshop and takes about a minute:

   ```bash
   (set -a; . ./.env.demo.local; set +a; unset SEED_PASSWORD SEED_PIN; DEMO_DATA=1 SEED_RESET=1 npm run db:seed)
   ```

2. Open three Chrome windows and sign in. The password is `demo1234` and the PIN is `1234`, the same as on a laptop (the `unset` above keeps it so). Switch windows with **Cmd+`**.

   | Window | Chrome profile | Sign in | Leave open on |
   | --- | --- | --- | --- |
   | 1 เจ้าของ | normal | `manager@demo.test` (สมศรี) | tab A สถานะรถ, tab B เพิ่มเติม → ภาพรวม |
   | 2 เคาน์เตอร์ | second profile | `clerk@demo.test` (นิภา) | หน้าแรก |
   | 3 แท็บเล็ต | third profile | `clerk@demo.test`, then เพิ่มเติม → แท็บเล็ต → ชื่อเรียกเครื่อง "ชั้น 1" → ตั้งเป็นแท็บเล็ต | the screen of names |

3. Click through each window once: the database sleeps, and the first click after a pause takes a few seconds.
4. Check the board reads **รออะไหล่ 2 · รอซ่อม 1 · ซ่อมอยู่ 3 · ซ่อมเสร็จ 2**. If it does not, reseed again.

The story can be told once per reseed. To rehearse, reseed afterwards.

## The story

The board refreshes itself every 30 seconds. Do not wait for it: press **Cmd+R** each time you switch to Window 1.

| # | Do | Say | Board after (รออะไหล่ · รอซ่อม · ซ่อมอยู่ · ซ่อมเสร็จ) |
| --- | --- | --- | --- |
| 0 | Window 1, สถานะรถ | "นี่คือรถทุกคันที่อยู่ในอู่ตอนนี้ ทั้งสองสาขา เจ้าของเปิดดูได้จากที่ไหนก็ได้ จำตัวเลขสี่ตัวนี้ไว้นะครับ" | 2 · 1 · 3 · 2 |
| 1 | Window 2. Type `ทก 1201`, Enter. Point at the Contract Holder. Click **เปิดงานซ่อม**. Point at "ครั้งก่อน 158,900 กม." and ซ่อมล่าสุด. Type เลขไมล์ `162180`, อาการ `เบรกมีเสียงดัง`. Click **เปิดงานซ่อม** | "รถเข้ามา คุณนิภาที่เคาน์เตอร์พิมพ์ทะเบียน เห็นผู้ถือสัญญา ประวัติซ่อม และเลขไมล์ครั้งก่อนทันที ใส่เลขไมล์กับอาการ จบ" | |
| | Window 1, Cmd+R | "รอซ่อม เพิ่มเป็น 2 เพราะเปิดงานแล้ว แต่ยังไม่มีช่างรับ" | 2 · **2** · 3 · 2 |
| 2 | Window 3. Tap **สมชาย**, PIN. Tap **ทก 1201**. In ค้นหางาน type `ผ้าเบรก`, pick เปลี่ยนผ้าเบรกหน้า, **เพิ่มงาน** | "ช่างไม่ต้องจำรหัสผ่าน แตะชื่อตัวเอง ใส่เลข 4 หลัก แล้วบันทึกงานที่ทำ" | |
| | Window 1, Cmd+R | "รถย้ายจากรอซ่อมไปซ่อมอยู่ เพราะช่างบันทึกงานแล้ว" | 2 · **1** · **4** · 2 |
| 3 | Window 3. **เบิกอะไหล่**, type `ผ้าเบรก`, pick ผ้าเบรกหน้า (ชุด), **ส่งใบเบิก** | "ช่างเบิกอะไหล่จากหน้าเดียวกัน สังเกตว่าช่างไม่เห็นราคา" | |
| | Window 1, Cmd+R | "รถไปอยู่รออะไหล่ เจ้าของเห็นทันทีว่าคันไหนค้างเพราะรอของ" | **3** · 1 · **3** · 2 |
| 4 | Window 3. **ออกจากระบบ**. Tap **วิไล**, PIN. Tap the ทก 1201 request, **ส่งของให้ช่าง**. Tap **สมชาย**, sign with the trackpad, **ต่อไป**, PIN. Click **เปิด PDF** | "ห้องอะไหล่จ่ายของ ช่างเซ็นรับด้วยนิ้ว ได้ใบเบิกเป็น PDF ทันที เซ็นแล้วแก้ไม่ได้ ใครเบิก ใครจ่าย ใครรับ กี่โมง อยู่ครบ" | |
| | Window 1, Cmd+R | "ได้ของแล้ว รถกลับมาซ่อมอยู่" | **2** · 1 · **4** · 2 |
| 5 | Window 2. In รถในอู่ click **ทก 1201**. Point at ค่าแรง ฿400 and อะไหล่ ฿900. Click **ปิดงาน**, then **พิมพ์ใบแจ้งค่าซ่อม** (cancel the print dialog) | "ซ่อมเสร็จ เคาน์เตอร์ปิดงาน ราคาอะไหล่มาจากใบเบิกเอง ไม่ต้องพิมพ์ซ้ำ ได้ใบแจ้งค่าซ่อม 1,300 บาท" | |
| | Window 1, Cmd+R | "ซ่อมเสร็จเพิ่มเป็น 3 ทั้งหมดนี้ไม่มีใครโทรถามใคร" | 2 · 1 · **3** · **3** |
| 6 | Window 1, tab B ภาพรวม, Cmd+R. Point at สาขา 1: รถเข้า 4, เสร็จ 3, ฿5,260. Scroll to อะไหล่ที่จ่ายและเซ็นรับแล้ว: the ทก 1201 line is there. Click **ดาวน์โหลด Excel**, open the file | "สิ้นวัน เจ้าของเปิดภาพรวม เห็นรถเข้า รถเสร็จ อะไหล่ที่เบิก แยกตามรถและตามช่าง กดครั้งเดียวได้ Excel แบบเดียวกับที่พี่ทำอยู่ทุกวัน ไม่ต้องนั่งพิมพ์อีก" | |

Close: "ขอทดลองใช้ฟรี 14 วัน ที่สาขาเดียว ถ้าไม่ช่วย ก็เลิกได้เลยครับ"

If asked, these are filled too, but stay out of the story: รายงาน, งานสำนักงาน (a Contract Mismatch, a changed price, a car left in the workshop), นัดซ่อม and the oil-change list, สต็อก, photos on ทข 3410 and ทญ 9044. LINE is shown only on the founder's phone.

## If something goes wrong

- **A page is slow or the internet drops:** keep talking and play the clips in `docs/sales/clips/` from the laptop (they have Thai captions and sound: soft music and click sounds, so turn the volume down if you talk over them): clip 1 covers step 1, clip 2 steps 2 to 4, clip 3 step 6. Step 5 has no clip: show `screenshots/19a-visit-closed.png` and `19b-repair-bill.png`.
- **No internet at all, with time to spare:** run it on the laptop: `npx prisma dev`, `SEED_RESET=1 npm run db:seed`, `npm run dev`, then the same three windows at `http://localhost:3000` (password `demo1234`, PIN `1234`).
- **A number on the board is off by one:** someone clicked ahead. Say what the number should be and carry on; the car's own row shows its status.
- **A wrong click in the story:** do not reseed in front of the owners. Use the clips for the rest.

## Files

- `clips/clip-1-counter-opens-visit.mp4` (33 s), `clip-2-mechanic-parts-signature.mp4` (57 s), `clip-3-owner-overview-excel.mp4` (22 s). Each opens on a title card. The app sits in a browser or Tablet frame; a panel beside it says who is using it, which screen, and what is happening; and a tracker along the bottom shows where ทก 1201 is in its repair (รอซ่อม, ซ่อมอยู่, รออะไหล่, ซ่อมเสร็จ). The footage zooms toward the action and dims the rest of the screen. Sound is synthesized: clicks, key taps, a chime when the car's status moves, and a soft music bed. Screen work is sped up 1.15× (counter, owner) and 1.35× (Tablet); the board shots play at normal speed. Recorded on a local copy with the same seed, by a script driving Chrome; the edit lives in the v2 project `~/Movies/ratchaphruk-pitch-clips`.
- `screenshots/`: 35 stills at 2880×1800 (Tablet 2360×1640). `01`, `07`, `11`, `14`, `19c` are the board at each step; `02` to `06` the counter; `08` to `17b` the Tablet, signature and PDF; `18` to `19b` closing and the Repair Bill; `20` to `32` the owner's screens and the Excel.
