-- CreateEnum
CREATE TYPE "StockEntryKind" AS ENUM ('OPENING', 'RECEIVED', 'CORRECTION');

-- AlterTable
ALTER TABLE "parts" ADD COLUMN     "counted" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "stock_entries" (
    "id" TEXT NOT NULL,
    "workshop_id" TEXT NOT NULL,
    "branch_id" TEXT NOT NULL,
    "part_id" TEXT NOT NULL,
    "kind" "StockEntryKind" NOT NULL,
    "quantity" INTEGER NOT NULL,
    "day" DATE NOT NULL,
    "note" TEXT,
    "recorded_by_staff_id" TEXT NOT NULL,
    "recorded_by_name" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "stock_entries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "stock_entries_workshop_id_branch_id_part_id_created_at_idx" ON "stock_entries"("workshop_id", "branch_id", "part_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "stock_entries_workshop_id_id_key" ON "stock_entries"("workshop_id", "id");

-- AddForeignKey
ALTER TABLE "stock_entries" ADD CONSTRAINT "stock_entries_workshop_id_fkey" FOREIGN KEY ("workshop_id") REFERENCES "workshops"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_entries" ADD CONSTRAINT "stock_entries_workshop_id_branch_id_fkey" FOREIGN KEY ("workshop_id", "branch_id") REFERENCES "branches"("workshop_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_entries" ADD CONSTRAINT "stock_entries_workshop_id_part_id_fkey" FOREIGN KEY ("workshop_id", "part_id") REFERENCES "parts"("workshop_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_entries" ADD CONSTRAINT "stock_entries_workshop_id_recorded_by_staff_id_fkey" FOREIGN KEY ("workshop_id", "recorded_by_staff_id") REFERENCES "staff"("workshop_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Issue 61: what an entry may hold.
ALTER TABLE "stock_entries" ADD CONSTRAINT "stock_entries_quantity_check"
  CHECK ("quantity" <> 0 AND ("kind" = 'CORRECTION' OR "quantity" > 0));
ALTER TABLE "stock_entries" ADD CONSTRAINT "stock_entries_correction_reason_check"
  CHECK ("kind" <> 'CORRECTION' OR length(btrim(coalesce("note", ''))) > 0);

-- An entry is only for a counted part; an opening count is only a Branch's
-- first entry for that part; and nothing is changed or deleted afterwards:
-- a mistake is corrected by a new entry with its reason.
--
-- The one way past the last rule is removing a whole Workshop's data on
-- purpose, which the tests do when they clean up after themselves (see
-- 20261207135000_signed_requisition_no_delete). No client in lib/ sets it.
CREATE FUNCTION "guard_stock_entry"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'DELETE'
       AND current_setting('fleet.purging_workshop', true) = OLD."workshop_id" THEN
        RETURN OLD;
    END IF;
    IF TG_OP <> 'INSERT' THEN
        RAISE EXCEPTION 'a stock entry cannot be changed or deleted' USING ERRCODE = 'check_violation';
    END IF;
    -- One entry at a time per Branch and part, so two first entries made at
    -- the same moment cannot both pass the opening-count check below.
    PERFORM pg_advisory_xact_lock(hashtextextended(
        'stock_entries:' || NEW."workshop_id" || ':' || NEW."branch_id" || ':' || NEW."part_id", 0));
    IF NOT EXISTS (
        SELECT 1 FROM "parts"
        WHERE "workshop_id" = NEW."workshop_id" AND "id" = NEW."part_id" AND "counted"
    ) THEN
        RAISE EXCEPTION 'stock is recorded only for a counted part' USING ERRCODE = 'check_violation';
    END IF;
    IF NEW."kind" = 'OPENING' AND EXISTS (
        SELECT 1 FROM "stock_entries"
        WHERE "workshop_id" = NEW."workshop_id" AND "branch_id" = NEW."branch_id" AND "part_id" = NEW."part_id"
    ) THEN
        RAISE EXCEPTION 'an opening count is only the first entry' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER "stock_entries_guard"
    BEFORE INSERT OR UPDATE OR DELETE ON "stock_entries"
    FOR EACH ROW EXECUTE FUNCTION "guard_stock_entry"();

-- And at most one opening count per Branch and part, whatever happens above.
CREATE UNIQUE INDEX "stock_entries_one_opening" ON "stock_entries"("workshop_id", "branch_id", "part_id")
  WHERE "kind" = 'OPENING';
