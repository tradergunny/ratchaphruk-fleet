-- A signed Parts Requisition cannot be deleted either, nor any of its rows
-- (issue 18): the freeze now covers DELETE as well as INSERT and UPDATE.
--
-- The one way past it is removing a whole Workshop's data on purpose, which
-- the tests do when they clean up after themselves: in one transaction, set
-- fleet.purging_workshop to that Workshop's id with set_config(..., true).
-- No client in lib/ sets it.
CREATE OR REPLACE FUNCTION "refuse_signed_requisition_change"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'DELETE'
       AND current_setting('fleet.purging_workshop', true) = OLD."workshop_id" THEN
        RETURN OLD;
    END IF;
    IF TG_TABLE_NAME = 'parts_requisitions' THEN
        IF OLD."status" = 'SIGNED' THEN
            RAISE EXCEPTION 'a signed Parts Requisition cannot be changed' USING ERRCODE = 'check_violation';
        END IF;
    ELSIF (TG_OP <> 'DELETE' AND EXISTS (
        SELECT 1 FROM "parts_requisitions"
        WHERE "id" = NEW."requisition_id" AND "status" = 'SIGNED'
    )) OR (TG_OP <> 'INSERT' AND EXISTS (
        SELECT 1 FROM "parts_requisitions"
        WHERE "id" = OLD."requisition_id" AND "status" = 'SIGNED'
    )) THEN
        RAISE EXCEPTION 'a signed Parts Requisition cannot be changed' USING ERRCODE = 'check_violation';
    END IF;
    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER "parts_requisitions_signed_frozen" ON "parts_requisitions";
CREATE TRIGGER "parts_requisitions_signed_frozen"
    BEFORE UPDATE OR DELETE ON "parts_requisitions"
    FOR EACH ROW EXECUTE FUNCTION "refuse_signed_requisition_change"();

DROP TRIGGER "requisition_lines_signed_frozen" ON "requisition_lines";
CREATE TRIGGER "requisition_lines_signed_frozen"
    BEFORE INSERT OR UPDATE OR DELETE ON "requisition_lines"
    FOR EACH ROW EXECUTE FUNCTION "refuse_signed_requisition_change"();
