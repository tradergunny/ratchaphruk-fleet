-- CreateTable
CREATE TABLE "visit_photos" (
    "id" TEXT NOT NULL,
    "workshop_id" TEXT NOT NULL,
    "branch_id" TEXT NOT NULL,
    "visit_id" TEXT NOT NULL,
    "added_by_staff_id" TEXT NOT NULL,
    "added_by_name" TEXT NOT NULL,
    "image" BYTEA NOT NULL,
    "width" INTEGER NOT NULL,
    "height" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "visit_photos_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "visit_photos_workshop_id_visit_id_created_at_idx" ON "visit_photos"("workshop_id", "visit_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "visit_photos_workshop_id_id_key" ON "visit_photos"("workshop_id", "id");

-- AddForeignKey
ALTER TABLE "visit_photos" ADD CONSTRAINT "visit_photos_workshop_id_fkey" FOREIGN KEY ("workshop_id") REFERENCES "workshops"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "visit_photos" ADD CONSTRAINT "visit_photos_workshop_id_branch_id_fkey" FOREIGN KEY ("workshop_id", "branch_id") REFERENCES "branches"("workshop_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "visit_photos" ADD CONSTRAINT "visit_photos_workshop_id_visit_id_fkey" FOREIGN KEY ("workshop_id", "visit_id") REFERENCES "visits"("workshop_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "visit_photos" ADD CONSTRAINT "visit_photos_workshop_id_added_by_staff_id_fkey" FOREIGN KEY ("workshop_id", "added_by_staff_id") REFERENCES "staff"("workshop_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Hand-written below (issue 26).

-- A photo is a real, small image: made smaller on the device before upload
-- (lib/photos.ts keeps it under MAX_PHOTO_BYTES; this is the last line).
ALTER TABLE "visit_photos"
  ADD CONSTRAINT "visit_photos_image_size" CHECK (octet_length("image") BETWEEN 1 AND 2097152),
  ADD CONSTRAINT "visit_photos_dimensions" CHECK ("width" BETWEEN 1 AND 4096 AND "height" BETWEEN 1 AND 4096),
  ADD CONSTRAINT "visit_photos_added_by_name" CHECK (btrim("added_by_name") <> '');

-- Photos are added and removed only while the Visit is open, and never
-- changed. The one way past it is removing a whole Workshop's data on
-- purpose, as the tests do when they clean up (fleet.purging_workshop, see
-- 20261207135000_signed_requisition_no_delete). No client in lib/ sets it.
CREATE FUNCTION keep_closed_visit_photos() RETURNS trigger AS $$
DECLARE
  row_visit text;
  row_workshop text;
  visit_closed timestamp(3);
BEGIN
  IF TG_OP = 'UPDATE' THEN
    RAISE EXCEPTION 'a Visit photo is never changed (photo %)', OLD."id"
      USING ERRCODE = 'check_violation';
  END IF;
  IF TG_OP = 'DELETE' THEN
    IF current_setting('fleet.purging_workshop', true) = OLD."workshop_id" THEN
      RETURN OLD;
    END IF;
    row_visit := OLD."visit_id";
    row_workshop := OLD."workshop_id";
  ELSE
    row_visit := NEW."visit_id";
    row_workshop := NEW."workshop_id";
  END IF;
  -- Locking the Visit row waits for a closing in progress (closing takes
  -- the same row first, lib/closing.ts), so a photo never slips in after it.
  -- Adding takes it exclusively, so two additions are counted one after the
  -- other and the limit below holds.
  IF TG_OP = 'INSERT' THEN
    SELECT "closed_at" INTO visit_closed FROM "visits"
      WHERE "workshop_id" = row_workshop AND "id" = row_visit
      FOR UPDATE;
  ELSE
    SELECT "closed_at" INTO visit_closed FROM "visits"
      WHERE "workshop_id" = row_workshop AND "id" = row_visit
      FOR SHARE;
  END IF;
  IF visit_closed IS NOT NULL THEN
    RAISE EXCEPTION 'a closed Visit''s photos do not change (visit %)', row_visit
      USING ERRCODE = 'check_violation';
  END IF;
  -- MAX_PHOTOS_PER_VISIT in lib/photos.ts: keep the two the same.
  IF TG_OP = 'INSERT' AND (
    SELECT count(*) FROM "visit_photos" WHERE "workshop_id" = row_workshop AND "visit_id" = row_visit
  ) >= 40 THEN
    RAISE EXCEPTION 'a Visit holds at most 40 photos (visit %)', row_visit
      USING ERRCODE = 'check_violation';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "visit_photos_keep_closed"
  BEFORE INSERT OR UPDATE OR DELETE ON "visit_photos"
  FOR EACH ROW EXECUTE FUNCTION keep_closed_visit_photos();
