-- AlterTable
ALTER TABLE "parts_requisitions" ADD COLUMN     "pdf" BYTEA;

-- A signed requisition carries its frozen PDF, and only a signed one does.
-- NOT VALID: a requisition signed before this migration has none, and the
-- signed-is-frozen trigger rightly refuses to add one now. Every row signed
-- from here on is checked.
ALTER TABLE "parts_requisitions" ADD CONSTRAINT "parts_requisitions_pdf_when_signed"
    CHECK (("pdf" IS NULL) = ("status" <> 'SIGNED')) NOT VALID;
