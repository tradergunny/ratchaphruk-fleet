-- Hand-written (issue 28, Codex review of PR 55). One LINE account stands
-- for one person in a Workshop. lib/line-link.ts checks it before using a
-- link, but two webhook requests from the same LINE account at once could
-- both pass that check. Here the check is made again under a lock on the
-- Workshop and LINE account, held until the transaction ends, so a second
-- request waits for the first and then sees its link.
CREATE FUNCTION keep_line_account_one_person() RETURNS trigger AS $$
BEGIN
  IF NEW."line_user_id" IS NULL OR NEW."line_user_id" IS NOT DISTINCT FROM OLD."line_user_id" THEN
    RETURN NEW;
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('line_links:' || NEW."workshop_id" || ':' || NEW."line_user_id"));
  IF EXISTS (
    SELECT 1 FROM "line_links"
    WHERE "workshop_id" = NEW."workshop_id"
      AND "line_user_id" = NEW."line_user_id"
      AND "driver_id" <> NEW."driver_id"
      AND "id" <> NEW."id"
  ) THEN
    RAISE EXCEPTION 'this LINE account stands for another person (link %)', NEW."id"
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "line_links_one_account"
  BEFORE UPDATE ON "line_links"
  FOR EACH ROW EXECUTE FUNCTION keep_line_account_one_person();
