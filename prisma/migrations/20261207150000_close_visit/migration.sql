-- AlterTable
ALTER TABLE "repair_types" ADD COLUMN     "suggested_price_satang" INTEGER;

-- AlterTable
ALTER TABLE "visits" ADD COLUMN     "closed_by_name" TEXT,
ADD COLUMN     "closed_by_staff_id" TEXT,
ADD COLUMN     "no_repair_reason" TEXT,
ADD COLUMN     "total_satang" INTEGER;

-- AlterTable
ALTER TABLE "work_items" ADD COLUMN     "payer" "Payer" NOT NULL DEFAULT 'CONTRACT_HOLDER',
ADD COLUMN     "price_changed_at" TIMESTAMP(3),
ADD COLUMN     "price_changed_by_name" TEXT,
ADD COLUMN     "price_changed_by_staff_id" TEXT,
ADD COLUMN     "price_changed_from_satang" INTEGER,
ADD COLUMN     "price_satang" INTEGER;

-- CreateTable
CREATE TABLE "part_charges" (
    "id" TEXT NOT NULL,
    "workshop_id" TEXT NOT NULL,
    "branch_id" TEXT NOT NULL,
    "visit_id" TEXT NOT NULL,
    "work_item_id" TEXT NOT NULL,
    "requisition_line_id" TEXT NOT NULL,
    "payer" "Payer",
    "unit_price_satang" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "part_charges_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "visit_reopenings" (
    "id" TEXT NOT NULL,
    "workshop_id" TEXT NOT NULL,
    "branch_id" TEXT NOT NULL,
    "visit_id" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "reopened_by_staff_id" TEXT NOT NULL,
    "reopened_by_name" TEXT NOT NULL,
    "closed_at" TIMESTAMP(3) NOT NULL,
    "closed_by_name" TEXT,
    "total_satang" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "visit_reopenings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "part_charges_workshop_id_visit_id_idx" ON "part_charges"("workshop_id", "visit_id");

-- CreateIndex
CREATE UNIQUE INDEX "part_charges_workshop_id_requisition_line_id_key" ON "part_charges"("workshop_id", "requisition_line_id");

-- CreateIndex
CREATE INDEX "visit_reopenings_workshop_id_visit_id_created_at_idx" ON "visit_reopenings"("workshop_id", "visit_id", "created_at");

-- AddForeignKey
ALTER TABLE "visits" ADD CONSTRAINT "visits_workshop_id_closed_by_staff_id_fkey" FOREIGN KEY ("workshop_id", "closed_by_staff_id") REFERENCES "staff"("workshop_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_items" ADD CONSTRAINT "work_items_workshop_id_price_changed_by_staff_id_fkey" FOREIGN KEY ("workshop_id", "price_changed_by_staff_id") REFERENCES "staff"("workshop_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "part_charges" ADD CONSTRAINT "part_charges_workshop_id_fkey" FOREIGN KEY ("workshop_id") REFERENCES "workshops"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "part_charges" ADD CONSTRAINT "part_charges_workshop_id_branch_id_fkey" FOREIGN KEY ("workshop_id", "branch_id") REFERENCES "branches"("workshop_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "part_charges" ADD CONSTRAINT "part_charges_workshop_id_visit_id_fkey" FOREIGN KEY ("workshop_id", "visit_id") REFERENCES "visits"("workshop_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "part_charges" ADD CONSTRAINT "part_charges_workshop_id_work_item_id_fkey" FOREIGN KEY ("workshop_id", "work_item_id") REFERENCES "work_items"("workshop_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "part_charges" ADD CONSTRAINT "part_charges_workshop_id_requisition_line_id_fkey" FOREIGN KEY ("workshop_id", "requisition_line_id") REFERENCES "requisition_lines"("workshop_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "visit_reopenings" ADD CONSTRAINT "visit_reopenings_workshop_id_fkey" FOREIGN KEY ("workshop_id") REFERENCES "workshops"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "visit_reopenings" ADD CONSTRAINT "visit_reopenings_workshop_id_branch_id_fkey" FOREIGN KEY ("workshop_id", "branch_id") REFERENCES "branches"("workshop_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "visit_reopenings" ADD CONSTRAINT "visit_reopenings_workshop_id_visit_id_fkey" FOREIGN KEY ("workshop_id", "visit_id") REFERENCES "visits"("workshop_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "visit_reopenings" ADD CONSTRAINT "visit_reopenings_workshop_id_reopened_by_staff_id_fkey" FOREIGN KEY ("workshop_id", "reopened_by_staff_id") REFERENCES "staff"("workshop_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Hand-written (issue 23) ---------------------------------------------------

-- Work recorded before Payers were kept takes its Repair Type's Payer; typed
-- work stays with the Contract Holder.
UPDATE "work_items" w SET "payer" = t."payer"
FROM "repair_types" t
WHERE t."workshop_id" = w."workshop_id" AND t."id" = w."repair_type_id";

-- Money is never negative.
ALTER TABLE "repair_types" ADD CONSTRAINT "repair_types_suggested_price_range"
  CHECK ("suggested_price_satang" IS NULL OR "suggested_price_satang" >= 0);
ALTER TABLE "work_items" ADD CONSTRAINT "work_items_price_range"
  CHECK (("price_satang" IS NULL OR "price_satang" >= 0)
     AND ("price_changed_from_satang" IS NULL OR "price_changed_from_satang" >= 0));
ALTER TABLE "part_charges" ADD CONSTRAINT "part_charges_unit_price_range"
  CHECK ("unit_price_satang" IS NULL OR "unit_price_satang" >= 0);

-- A changed price records who, from what, and when, all together.
ALTER TABLE "work_items" ADD CONSTRAINT "work_items_price_change_together"
  CHECK ((("price_changed_by_staff_id" IS NULL) = ("price_changed_by_name" IS NULL))
     AND (("price_changed_by_name" IS NULL) = ("price_changed_at" IS NULL))
     AND ("price_changed_from_satang" IS NULL OR "price_changed_at" IS NOT NULL));

-- A closed Visit names who closed it, and has either a bill total or the
-- reason the car left without a repair, never both. An open one has none.
-- NOT VALID: checked on every new write, not on rows already there.
ALTER TABLE "visits" ADD CONSTRAINT "visits_closed_together"
  CHECK (CASE WHEN "closed_at" IS NULL
    THEN "closed_by_staff_id" IS NULL AND "closed_by_name" IS NULL
         AND "total_satang" IS NULL AND "no_repair_reason" IS NULL
    ELSE "closed_by_staff_id" IS NOT NULL AND "closed_by_name" IS NOT NULL
         AND (("total_satang" IS NULL) <> ("no_repair_reason" IS NULL))
  END) NOT VALID;
ALTER TABLE "visits" ADD CONSTRAINT "visits_total_range"
  CHECK ("total_satang" IS NULL OR "total_satang" >= 0);

-- A closed Visit keeps the name it charged, whatever the records say later
-- (decision 6). Reopening it first is the only way to change it.
CREATE FUNCTION keep_closed_visit_charged() RETURNS trigger AS $$
BEGIN
  IF OLD."closed_at" IS NOT NULL AND NEW."closed_at" IS NOT NULL
     AND (NEW."charged_name" IS DISTINCT FROM OLD."charged_name"
          OR NEW."charged_driver_id" IS DISTINCT FROM OLD."charged_driver_id") THEN
    RAISE EXCEPTION 'a closed Visit keeps the name it charged (visit %)', OLD."id"
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "visits_keep_closed_charged"
  BEFORE UPDATE ON "visits"
  FOR EACH ROW EXECUTE FUNCTION keep_closed_visit_charged();
