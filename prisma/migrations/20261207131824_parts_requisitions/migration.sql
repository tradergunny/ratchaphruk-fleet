-- CreateEnum
CREATE TYPE "RequisitionStatus" AS ENUM ('WAITING', 'HANDED_OVER', 'SIGNED');

-- CreateTable
CREATE TABLE "parts_requisitions" (
    "id" TEXT NOT NULL,
    "workshop_id" TEXT NOT NULL,
    "branch_id" TEXT NOT NULL,
    "visit_id" TEXT,
    "work_item_id" TEXT,
    "requested_by_staff_id" TEXT NOT NULL,
    "requested_by_name" TEXT NOT NULL,
    "status" "RequisitionStatus" NOT NULL DEFAULT 'WAITING',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "parts_requisitions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "requisition_lines" (
    "id" TEXT NOT NULL,
    "workshop_id" TEXT NOT NULL,
    "branch_id" TEXT NOT NULL,
    "requisition_id" TEXT NOT NULL,
    "part_id" TEXT,
    "name" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "position" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "requisition_lines_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "parts_requisitions_workshop_id_branch_id_status_created_at_idx" ON "parts_requisitions"("workshop_id", "branch_id", "status", "created_at");

-- CreateIndex
CREATE INDEX "parts_requisitions_workshop_id_requested_by_staff_id_create_idx" ON "parts_requisitions"("workshop_id", "requested_by_staff_id", "created_at");

-- CreateIndex
CREATE INDEX "parts_requisitions_workshop_id_visit_id_idx" ON "parts_requisitions"("workshop_id", "visit_id");

-- CreateIndex
CREATE UNIQUE INDEX "parts_requisitions_workshop_id_id_key" ON "parts_requisitions"("workshop_id", "id");

-- CreateIndex
CREATE INDEX "requisition_lines_workshop_id_requisition_id_position_idx" ON "requisition_lines"("workshop_id", "requisition_id", "position");

-- CreateIndex
CREATE UNIQUE INDEX "requisition_lines_workshop_id_id_key" ON "requisition_lines"("workshop_id", "id");

-- AddForeignKey
ALTER TABLE "parts_requisitions" ADD CONSTRAINT "parts_requisitions_workshop_id_fkey" FOREIGN KEY ("workshop_id") REFERENCES "workshops"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "parts_requisitions" ADD CONSTRAINT "parts_requisitions_workshop_id_branch_id_fkey" FOREIGN KEY ("workshop_id", "branch_id") REFERENCES "branches"("workshop_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "parts_requisitions" ADD CONSTRAINT "parts_requisitions_workshop_id_visit_id_fkey" FOREIGN KEY ("workshop_id", "visit_id") REFERENCES "visits"("workshop_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "parts_requisitions" ADD CONSTRAINT "parts_requisitions_workshop_id_work_item_id_fkey" FOREIGN KEY ("workshop_id", "work_item_id") REFERENCES "work_items"("workshop_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "parts_requisitions" ADD CONSTRAINT "parts_requisitions_workshop_id_requested_by_staff_id_fkey" FOREIGN KEY ("workshop_id", "requested_by_staff_id") REFERENCES "staff"("workshop_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "requisition_lines" ADD CONSTRAINT "requisition_lines_workshop_id_fkey" FOREIGN KEY ("workshop_id") REFERENCES "workshops"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "requisition_lines" ADD CONSTRAINT "requisition_lines_workshop_id_branch_id_fkey" FOREIGN KEY ("workshop_id", "branch_id") REFERENCES "branches"("workshop_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "requisition_lines" ADD CONSTRAINT "requisition_lines_workshop_id_requisition_id_fkey" FOREIGN KEY ("workshop_id", "requisition_id") REFERENCES "parts_requisitions"("workshop_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "requisition_lines" ADD CONSTRAINT "requisition_lines_workshop_id_part_id_fkey" FOREIGN KEY ("workshop_id", "part_id") REFERENCES "parts"("workshop_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- For a car (a Visit and its piece of work) or for the workshop (neither).
ALTER TABLE "parts_requisitions" ADD CONSTRAINT "parts_requisitions_car_or_workshop"
    CHECK (("visit_id" IS NULL) = ("work_item_id" IS NULL));

-- A part is always named and asked for at least once.
ALTER TABLE "requisition_lines" ADD CONSTRAINT "requisition_lines_name_present" CHECK (btrim("name") <> '');
ALTER TABLE "requisition_lines" ADD CONSTRAINT "requisition_lines_quantity_positive" CHECK ("quantity" > 0);
