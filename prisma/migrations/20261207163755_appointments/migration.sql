-- CreateEnum
CREATE TYPE "AppointmentAnswer" AS ENUM ('WAITING', 'CONFIRMED');

-- CreateEnum
CREATE TYPE "HalfDay" AS ENUM ('MORNING', 'AFTERNOON');

-- CreateEnum
CREATE TYPE "AppointmentChannel" AS ENUM ('LINE', 'PHONE');

-- CreateTable
CREATE TABLE "appointments" (
    "id" TEXT NOT NULL,
    "workshop_id" TEXT NOT NULL,
    "branch_id" TEXT NOT NULL,
    "car_id" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "half" "HalfDay" NOT NULL,
    "work" TEXT NOT NULL,
    "repair_type_id" TEXT,
    "problem" TEXT,
    "status" "AppointmentAnswer" NOT NULL DEFAULT 'WAITING',
    "revision" INTEGER NOT NULL DEFAULT 1,
    "invitee_driver_id" TEXT,
    "invitee_name" TEXT,
    "invited_via" "AppointmentChannel" NOT NULL,
    "invited_at" TIMESTAMP(3) NOT NULL,
    "answered_at" TIMESTAMP(3),
    "answered_via" "AppointmentChannel",
    "answer_recorded_by_name" TEXT,
    "visit_id" TEXT,
    "cancelled_at" TIMESTAMP(3),
    "cancelled_by_name" TEXT,
    "created_by_staff_id" TEXT NOT NULL,
    "created_by_name" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "appointments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "appointments_workshop_id_branch_id_day_idx" ON "appointments"("workshop_id", "branch_id", "day");

-- CreateIndex
CREATE INDEX "appointments_workshop_id_car_id_idx" ON "appointments"("workshop_id", "car_id");

-- CreateIndex
CREATE UNIQUE INDEX "appointments_workshop_id_id_key" ON "appointments"("workshop_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "appointments_workshop_id_visit_id_key" ON "appointments"("workshop_id", "visit_id");

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_workshop_id_fkey" FOREIGN KEY ("workshop_id") REFERENCES "workshops"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_workshop_id_branch_id_fkey" FOREIGN KEY ("workshop_id", "branch_id") REFERENCES "branches"("workshop_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_workshop_id_car_id_fkey" FOREIGN KEY ("workshop_id", "car_id") REFERENCES "cars"("workshop_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_workshop_id_repair_type_id_fkey" FOREIGN KEY ("workshop_id", "repair_type_id") REFERENCES "repair_types"("workshop_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_workshop_id_invitee_driver_id_fkey" FOREIGN KEY ("workshop_id", "invitee_driver_id") REFERENCES "drivers"("workshop_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_workshop_id_visit_id_fkey" FOREIGN KEY ("workshop_id", "visit_id") REFERENCES "visits"("workshop_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_workshop_id_created_by_staff_id_fkey" FOREIGN KEY ("workshop_id", "created_by_staff_id") REFERENCES "staff"("workshop_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Hand-written (issue 29). The rules an Appointment keeps even when two
-- requests overlap: two staff booking the same car, a driver tapping in LINE
-- while the Clerk records a phone answer, two Visits opened for it at once.

-- A car has at most one Appointment still to come: one not arrived and not
-- cancelled. Rebooking moves that one instead of adding another.
CREATE UNIQUE INDEX "appointments_one_to_come_per_car"
  ON "appointments" ("workshop_id", "car_id")
  WHERE "visit_id" IS NULL AND "cancelled_at" IS NULL;

ALTER TABLE "appointments"
  ADD CONSTRAINT "appointments_work_present" CHECK (length(btrim("work")) > 0),
  ADD CONSTRAINT "appointments_revision_positive" CHECK ("revision" >= 1),
  ADD CONSTRAINT "appointments_answer_complete" CHECK (
    ("status" = 'WAITING' AND "answered_at" IS NULL AND "answered_via" IS NULL)
    OR ("status" = 'CONFIRMED' AND "answered_at" IS NOT NULL AND "answered_via" IS NOT NULL)
  ),
  ADD CONSTRAINT "appointments_not_both_arrived_and_cancelled" CHECK (
    "visit_id" IS NULL OR "cancelled_at" IS NULL
  );

-- An Appointment arrives once, for a Visit of its own car. Once arrived or
-- cancelled it no longer changes, so a late answer in LINE or a second
-- Visit cannot rewrite what happened.
CREATE FUNCTION keep_appointment_settled() RETURNS trigger AS $$
DECLARE
  visit_car TEXT;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF OLD."visit_id" IS NOT NULL OR OLD."cancelled_at" IS NOT NULL THEN
      RAISE EXCEPTION 'appointment % has arrived or was cancelled and no longer changes', OLD."id"
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  IF NEW."visit_id" IS NOT NULL THEN
    SELECT "car_id" INTO visit_car FROM "visits"
      WHERE "workshop_id" = NEW."workshop_id" AND "id" = NEW."visit_id";
    IF visit_car IS DISTINCT FROM NEW."car_id" THEN
      RAISE EXCEPTION 'appointment % can only arrive with a Visit of its own car', NEW."id"
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "appointments_settled"
  BEFORE INSERT OR UPDATE ON "appointments"
  FOR EACH ROW EXECUTE FUNCTION keep_appointment_settled();
