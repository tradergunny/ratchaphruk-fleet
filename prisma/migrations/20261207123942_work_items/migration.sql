-- CreateEnum
CREATE TYPE "Payer" AS ENUM ('CONTRACT_HOLDER', 'COOPERATIVE');

-- CreateTable
CREATE TABLE "repair_groups" (
    "id" TEXT NOT NULL,
    "workshop_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "repair_groups_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "repair_types" (
    "id" TEXT NOT NULL,
    "workshop_id" TEXT NOT NULL,
    "group_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "payer" "Payer" NOT NULL DEFAULT 'CONTRACT_HOLDER',
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "repair_types_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "work_items" (
    "id" TEXT NOT NULL,
    "workshop_id" TEXT NOT NULL,
    "branch_id" TEXT NOT NULL,
    "visit_id" TEXT NOT NULL,
    "repair_type_id" TEXT,
    "title" TEXT NOT NULL,
    "note" TEXT,
    "added_by_staff_id" TEXT NOT NULL,
    "added_by_name" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "work_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "repair_groups_workshop_id_id_key" ON "repair_groups"("workshop_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "repair_groups_workshop_id_name_key" ON "repair_groups"("workshop_id", "name");

-- CreateIndex
CREATE INDEX "repair_types_workshop_id_group_id_idx" ON "repair_types"("workshop_id", "group_id");

-- CreateIndex
CREATE UNIQUE INDEX "repair_types_workshop_id_id_key" ON "repair_types"("workshop_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "repair_types_workshop_id_name_key" ON "repair_types"("workshop_id", "name");

-- CreateIndex
CREATE INDEX "work_items_workshop_id_visit_id_created_at_idx" ON "work_items"("workshop_id", "visit_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "work_items_workshop_id_id_key" ON "work_items"("workshop_id", "id");

-- AddForeignKey
ALTER TABLE "repair_groups" ADD CONSTRAINT "repair_groups_workshop_id_fkey" FOREIGN KEY ("workshop_id") REFERENCES "workshops"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "repair_types" ADD CONSTRAINT "repair_types_workshop_id_fkey" FOREIGN KEY ("workshop_id") REFERENCES "workshops"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "repair_types" ADD CONSTRAINT "repair_types_workshop_id_group_id_fkey" FOREIGN KEY ("workshop_id", "group_id") REFERENCES "repair_groups"("workshop_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_items" ADD CONSTRAINT "work_items_workshop_id_fkey" FOREIGN KEY ("workshop_id") REFERENCES "workshops"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_items" ADD CONSTRAINT "work_items_workshop_id_branch_id_fkey" FOREIGN KEY ("workshop_id", "branch_id") REFERENCES "branches"("workshop_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_items" ADD CONSTRAINT "work_items_workshop_id_visit_id_fkey" FOREIGN KEY ("workshop_id", "visit_id") REFERENCES "visits"("workshop_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_items" ADD CONSTRAINT "work_items_workshop_id_repair_type_id_fkey" FOREIGN KEY ("workshop_id", "repair_type_id") REFERENCES "repair_types"("workshop_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_items" ADD CONSTRAINT "work_items_workshop_id_added_by_staff_id_fkey" FOREIGN KEY ("workshop_id", "added_by_staff_id") REFERENCES "staff"("workshop_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Names and work are never blank.
ALTER TABLE "repair_groups" ADD CONSTRAINT "repair_groups_name_present" CHECK (btrim("name") <> '');
ALTER TABLE "repair_types" ADD CONSTRAINT "repair_types_name_present" CHECK (btrim("name") <> '');
ALTER TABLE "work_items" ADD CONSTRAINT "work_items_title_present" CHECK (btrim("title") <> '');
