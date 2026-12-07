-- CreateEnum
CREATE TYPE "AppointmentRequestStatus" AS ENUM ('DRAFT', 'PENDING', 'CONFIRMED', 'OFFERED', 'CLOSED');

-- CreateTable
CREATE TABLE "appointment_requests" (
    "id" TEXT NOT NULL,
    "workshop_id" TEXT NOT NULL,
    "branch_id" TEXT NOT NULL,
    "car_id" TEXT NOT NULL,
    "driver_id" TEXT NOT NULL,
    "driver_name" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "half" "HalfDay" NOT NULL,
    "problem" TEXT,
    "status" "AppointmentRequestStatus" NOT NULL DEFAULT 'DRAFT',
    "sent_at" TIMESTAMP(3),
    "appointment_id" TEXT,
    "answered_at" TIMESTAMP(3),
    "answered_by_name" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "appointment_requests_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "appointment_requests_workshop_id_branch_id_status_idx" ON "appointment_requests"("workshop_id", "branch_id", "status");

-- CreateIndex
CREATE INDEX "appointment_requests_workshop_id_driver_id_status_idx" ON "appointment_requests"("workshop_id", "driver_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "appointment_requests_workshop_id_id_key" ON "appointment_requests"("workshop_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "appointment_requests_workshop_id_appointment_id_key" ON "appointment_requests"("workshop_id", "appointment_id");

-- AddForeignKey
ALTER TABLE "appointment_requests" ADD CONSTRAINT "appointment_requests_workshop_id_fkey" FOREIGN KEY ("workshop_id") REFERENCES "workshops"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointment_requests" ADD CONSTRAINT "appointment_requests_workshop_id_branch_id_fkey" FOREIGN KEY ("workshop_id", "branch_id") REFERENCES "branches"("workshop_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointment_requests" ADD CONSTRAINT "appointment_requests_workshop_id_car_id_fkey" FOREIGN KEY ("workshop_id", "car_id") REFERENCES "cars"("workshop_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointment_requests" ADD CONSTRAINT "appointment_requests_workshop_id_driver_id_fkey" FOREIGN KEY ("workshop_id", "driver_id") REFERENCES "drivers"("workshop_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointment_requests" ADD CONSTRAINT "appointment_requests_workshop_id_appointment_id_fkey" FOREIGN KEY ("workshop_id", "appointment_id") REFERENCES "appointments"("workshop_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Hand-written (issue 30). The rules a driver's request keeps even when
-- requests overlap: a tap in LINE delivered twice, the driver typing while
-- the Clerk answers, Sales and the Clerk answering the same request at once.

-- One unsent request per person: asking again replaces it.
CREATE UNIQUE INDEX "appointment_requests_one_draft_per_driver"
  ON "appointment_requests" ("workshop_id", "driver_id")
  WHERE "status" = 'DRAFT';

-- One request waiting for staff per car.
CREATE UNIQUE INDEX "appointment_requests_one_pending_per_car"
  ON "appointment_requests" ("workshop_id", "car_id")
  WHERE "status" = 'PENDING';

ALTER TABLE "appointment_requests"
  ADD CONSTRAINT "appointment_requests_sent_complete" CHECK (
    ("status" = 'DRAFT' AND "problem" IS NULL AND "sent_at" IS NULL)
    OR ("status" <> 'DRAFT' AND length(btrim("problem")) > 0 AND "sent_at" IS NOT NULL)
  ),
  ADD CONSTRAINT "appointment_requests_answer_complete" CHECK (
    ("status" IN ('DRAFT', 'PENDING') AND "appointment_id" IS NULL AND "answered_at" IS NULL AND "answered_by_name" IS NULL)
    OR ("status" IN ('CONFIRMED', 'OFFERED') AND "appointment_id" IS NOT NULL AND "answered_at" IS NOT NULL AND "answered_by_name" IS NOT NULL)
    OR ("status" = 'CLOSED' AND "appointment_id" IS NULL AND "answered_at" IS NOT NULL AND "answered_by_name" IS NOT NULL)
  );

-- Once answered or closed, a request no longer changes, and its Appointment
-- is for the same car at the same Branch.
CREATE FUNCTION keep_appointment_request_answered() RETURNS trigger AS $$
DECLARE
  appointment_car TEXT;
  appointment_branch TEXT;
BEGIN
  IF TG_OP = 'UPDATE' AND OLD."status" IN ('CONFIRMED', 'OFFERED', 'CLOSED') THEN
    RAISE EXCEPTION 'appointment request % was answered and no longer changes', OLD."id"
      USING ERRCODE = 'check_violation';
  END IF;
  IF NEW."appointment_id" IS NOT NULL THEN
    SELECT "car_id", "branch_id" INTO appointment_car, appointment_branch FROM "appointments"
      WHERE "workshop_id" = NEW."workshop_id" AND "id" = NEW."appointment_id";
    IF appointment_car IS DISTINCT FROM NEW."car_id" OR appointment_branch IS DISTINCT FROM NEW."branch_id" THEN
      RAISE EXCEPTION 'appointment request % can only be answered with an Appointment of its own car and Branch', NEW."id"
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "appointment_requests_answered"
  BEFORE INSERT OR UPDATE ON "appointment_requests"
  FOR EACH ROW EXECUTE FUNCTION keep_appointment_request_answered();
