import type { Payer } from "../lib/generated/prisma/enums";

/**
 * A DRAFTED Repair Type list, in Repair Groups (issue 15). It is ours, not
 * the workshop's: the same draft the mockup showed at the site visit. The
 * workshop's real list replaces it once they give it to us. Which Repair
 * Types the Cooperative pays for is drafted too (CONTEXT.md: Payer).
 */
export const DRAFT_REPAIR_TYPES: { group: string; types: [name: string, payer?: Payer][] }[] = [
  { group: "บำรุงตามระยะ", types: [["ถ่ายน้ำมันเครื่องพร้อมกรอง", "COOPERATIVE"], ["ตรวจเช็กตามระยะ", "COOPERATIVE"]] },
  {
    group: "ช่วงล่าง",
    types: [["เปลี่ยนโช้คอัพหน้า"], ["เปลี่ยนโช้คอัพหลัง"], ["เปลี่ยนลูกหมากปีกนกล่าง"], ["เปลี่ยนบูชปีกนก"], ["ตั้งศูนย์ถ่วงล้อ"]],
  },
  { group: "เบรก", types: [["เปลี่ยนผ้าเบรกหน้า"], ["เปลี่ยนผ้าเบรกหลัง"], ["เจียรจานเบรก"]] },
  {
    group: "เครื่องยนต์",
    types: [["เปลี่ยนยางแท่นเครื่อง"], ["เปลี่ยนสายพานหน้าเครื่อง"], ["ล้างหัวฉีด"], ["เปลี่ยนหม้อน้ำ"]],
  },
  { group: "เกียร์", types: [["เปลี่ยนน้ำมันเกียร์"], ["ซ่อมเกียร์ออโต้"]] },
  { group: "ยาง", types: [["เปลี่ยนยาง 1 เส้น"], ["ปะยาง"]] },
  { group: "ไฟฟ้า", types: [["เปลี่ยนแบตเตอรี่ 12V"], ["เปลี่ยนไดชาร์จ"]] },
  { group: "แอร์", types: [["เติมน้ำยาแอร์"], ["เปลี่ยนคอมเพรสเซอร์แอร์"]] },
  { group: "แก๊ส", types: [["ซ่อมระบบแก๊ส"]] },
  { group: "แบตเตอรี่ EV", types: [["ตรวจโมดูลแบตเตอรี่ EV"]] },
  {
    group: "ตัวถังและสี",
    types: [
      ["เคาะพ่นสีบานประตู"],
      ["พ่นสีกันชนหน้า"],
      ["พ่นสีกันชนหลัง"],
      ["เคาะพ่นสีแก้มหน้า"],
      ["พ่นสีฝากระโปรงหน้า"],
      ["ซ่อมสีรอยขูด"],
    ],
  },
];
