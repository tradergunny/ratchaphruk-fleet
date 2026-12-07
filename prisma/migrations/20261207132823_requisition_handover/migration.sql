-- AlterTable
ALTER TABLE "parts_requisitions" ADD COLUMN     "handed_over_at" TIMESTAMP(3),
ADD COLUMN     "handed_over_by_name" TEXT,
ADD COLUMN     "handed_over_by_staff_id" TEXT,
ADD COLUMN     "received_by_name" TEXT,
ADD COLUMN     "received_by_staff_id" TEXT,
ADD COLUMN     "signature" TEXT,
ADD COLUMN     "signed_at" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "requisition_lines" ADD COLUMN     "given_name" TEXT,
ADD COLUMN     "given_part_id" TEXT,
ADD COLUMN     "given_quantity" INTEGER;

-- AddForeignKey
ALTER TABLE "parts_requisitions" ADD CONSTRAINT "parts_requisitions_workshop_id_handed_over_by_staff_id_fkey" FOREIGN KEY ("workshop_id", "handed_over_by_staff_id") REFERENCES "staff"("workshop_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "parts_requisitions" ADD CONSTRAINT "parts_requisitions_workshop_id_received_by_staff_id_fkey" FOREIGN KEY ("workshop_id", "received_by_staff_id") REFERENCES "staff"("workshop_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "requisition_lines" ADD CONSTRAINT "requisition_lines_workshop_id_given_part_id_fkey" FOREIGN KEY ("workshop_id", "given_part_id") REFERENCES "parts"("workshop_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Each step of the parts flow carries exactly what it needs: who handed
-- over and when from HANDED_OVER on; who signed, when and the signature
-- only once SIGNED.
ALTER TABLE "parts_requisitions" ADD CONSTRAINT "parts_requisitions_steps" CHECK (
    (("handed_over_by_staff_id" IS NULL) = ("status" = 'WAITING'))
    AND (("handed_over_by_name" IS NULL) = ("status" = 'WAITING'))
    AND (("handed_over_at" IS NULL) = ("status" = 'WAITING'))
    AND (("received_by_staff_id" IS NULL) = ("status" <> 'SIGNED'))
    AND (("received_by_name" IS NULL) = ("status" <> 'SIGNED'))
    AND (("signed_at" IS NULL) = ("status" <> 'SIGNED'))
    AND (("signature" IS NULL) = ("status" <> 'SIGNED'))
);

-- What was handed over is named and counted together; 0 is "unavailable".
ALTER TABLE "requisition_lines" ADD CONSTRAINT "requisition_lines_given_together"
    CHECK (("given_name" IS NULL) = ("given_quantity" IS NULL)
       AND ("given_part_id" IS NULL OR "given_name" IS NOT NULL));
ALTER TABLE "requisition_lines" ADD CONSTRAINT "requisition_lines_given_name_present"
    CHECK ("given_name" IS NULL OR btrim("given_name") <> '');
ALTER TABLE "requisition_lines" ADD CONSTRAINT "requisition_lines_given_quantity_range"
    CHECK ("given_quantity" IS NULL OR "given_quantity" >= 0);

-- After signing, nothing on the requisition can be changed (issue 18): not
-- the requisition, and not its rows, whatever client sends the change.
CREATE FUNCTION "refuse_signed_requisition_change"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF TG_TABLE_NAME = 'parts_requisitions' THEN
        IF OLD."status" = 'SIGNED' THEN
            RAISE EXCEPTION 'a signed Parts Requisition cannot be changed' USING ERRCODE = 'check_violation';
        END IF;
        RETURN NEW;
    END IF;
    IF EXISTS (
        SELECT 1 FROM "parts_requisitions"
        WHERE "id" = NEW."requisition_id" AND "status" = 'SIGNED'
    ) OR (TG_OP = 'UPDATE' AND EXISTS (
        SELECT 1 FROM "parts_requisitions"
        WHERE "id" = OLD."requisition_id" AND "status" = 'SIGNED'
    )) THEN
        RAISE EXCEPTION 'a signed Parts Requisition cannot be changed' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER "parts_requisitions_signed_frozen"
    BEFORE UPDATE ON "parts_requisitions"
    FOR EACH ROW EXECUTE FUNCTION "refuse_signed_requisition_change"();

CREATE TRIGGER "requisition_lines_signed_frozen"
    BEFORE INSERT OR UPDATE ON "requisition_lines"
    FOR EACH ROW EXECUTE FUNCTION "refuse_signed_requisition_change"();
