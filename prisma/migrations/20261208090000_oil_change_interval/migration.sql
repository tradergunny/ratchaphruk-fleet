-- Issue 31: oil change due by mileage.

-- The Workshop's oil-change interval in km. It starts unset: the workshop's
-- own interval is not known yet, and nothing is due until a Manager sets it.
ALTER TABLE "workshops" ADD COLUMN "oil_change_interval_km" INTEGER;
ALTER TABLE "workshops" ADD CONSTRAINT "workshops_oil_change_interval_km_check"
  CHECK ("oil_change_interval_km" IS NULL OR "oil_change_interval_km" > 0);

-- Which Repair Types are an oil change.
ALTER TABLE "repair_types" ADD COLUMN "counts_as_oil_change" BOOLEAN NOT NULL DEFAULT false;

-- Our drafted Repair Type list (prisma/repair-types.ts) has one oil change;
-- mark it where that draft was loaded. The Manager can change this in the
-- settings, and the workshop's own list replaces the draft.
UPDATE "repair_types" SET "counts_as_oil_change" = true WHERE "name" = 'ถ่ายน้ำมันเครื่องพร้อมกรอง';
