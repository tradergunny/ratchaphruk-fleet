-- CreateTable
CREATE TABLE "abandoned_car_flags" (
    "id" TEXT NOT NULL,
    "workshop_id" TEXT NOT NULL,
    "car_id" TEXT NOT NULL,
    "note" TEXT,
    "flagged_by_staff_id" TEXT NOT NULL,
    "flagged_by_name" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "cleared_at" TIMESTAMP(3),
    "cleared_by_staff_id" TEXT,
    "cleared_by_name" TEXT,

    CONSTRAINT "abandoned_car_flags_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "abandoned_car_flags_workshop_id_cleared_at_idx" ON "abandoned_car_flags"("workshop_id", "cleared_at");

-- CreateIndex
CREATE INDEX "abandoned_car_flags_workshop_id_car_id_idx" ON "abandoned_car_flags"("workshop_id", "car_id");

-- AddForeignKey
ALTER TABLE "abandoned_car_flags" ADD CONSTRAINT "abandoned_car_flags_workshop_id_fkey" FOREIGN KEY ("workshop_id") REFERENCES "workshops"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "abandoned_car_flags" ADD CONSTRAINT "abandoned_car_flags_workshop_id_car_id_fkey" FOREIGN KEY ("workshop_id", "car_id") REFERENCES "cars"("workshop_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "abandoned_car_flags" ADD CONSTRAINT "abandoned_car_flags_workshop_id_flagged_by_staff_id_fkey" FOREIGN KEY ("workshop_id", "flagged_by_staff_id") REFERENCES "staff"("workshop_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "abandoned_car_flags" ADD CONSTRAINT "abandoned_car_flags_workshop_id_cleared_by_staff_id_fkey" FOREIGN KEY ("workshop_id", "cleared_by_staff_id") REFERENCES "staff"("workshop_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Issue 33: a car has at most one flag the office has not yet cleared, so
-- two people flagging it at the same moment cannot both add one.
CREATE UNIQUE INDEX "abandoned_car_flags_one_open_per_car"
  ON "abandoned_car_flags"("workshop_id", "car_id") WHERE "cleared_at" IS NULL;

-- Cleared means when and by whom, together; and a note is never only blanks.
ALTER TABLE "abandoned_car_flags" ADD CONSTRAINT "abandoned_car_flags_cleared_check"
  CHECK (("cleared_at" IS NULL) = ("cleared_by_staff_id" IS NULL)
     AND ("cleared_at" IS NULL) = ("cleared_by_name" IS NULL));
ALTER TABLE "abandoned_car_flags" ADD CONSTRAINT "abandoned_car_flags_note_check"
  CHECK ("note" IS NULL OR (length(btrim("note")) > 0 AND length("note") <= 500));
