-- CreateTable
CREATE TABLE "line_links" (
    "id" TEXT NOT NULL,
    "workshop_id" TEXT NOT NULL,
    "car_id" TEXT NOT NULL,
    "driver_id" TEXT NOT NULL,
    "token_hash" TEXT NOT NULL,
    "created_by_staff_id" TEXT NOT NULL,
    "created_by_name" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "used_at" TIMESTAMP(3),
    "line_user_id" TEXT,
    "unlinked_at" TIMESTAMP(3),
    "unlinked_by_name" TEXT,

    CONSTRAINT "line_links_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "line_links_token_hash_key" ON "line_links"("token_hash");

-- CreateIndex
CREATE INDEX "line_links_workshop_id_car_id_idx" ON "line_links"("workshop_id", "car_id");

-- CreateIndex
CREATE INDEX "line_links_workshop_id_line_user_id_idx" ON "line_links"("workshop_id", "line_user_id");

-- AddForeignKey
ALTER TABLE "line_links" ADD CONSTRAINT "line_links_workshop_id_fkey" FOREIGN KEY ("workshop_id") REFERENCES "workshops"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "line_links" ADD CONSTRAINT "line_links_workshop_id_car_id_fkey" FOREIGN KEY ("workshop_id", "car_id") REFERENCES "cars"("workshop_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "line_links" ADD CONSTRAINT "line_links_workshop_id_driver_id_fkey" FOREIGN KEY ("workshop_id", "driver_id") REFERENCES "drivers"("workshop_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "line_links" ADD CONSTRAINT "line_links_workshop_id_created_by_staff_id_fkey" FOREIGN KEY ("workshop_id", "created_by_staff_id") REFERENCES "staff"("workshop_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Hand-written (issue 28). A LINE link is made unused by staff, used once by
-- the person it names before it expires, and may then be unlinked. The rules
-- below hold whoever writes the row, so nobody is linked to a car without a
-- link from staff (lib/line-link.ts).

-- A link is born unused and expires after it is made.
ALTER TABLE "line_links" ADD CONSTRAINT "line_links_expires_after_created"
  CHECK ("expires_at" > "created_at");
-- Only a used link can be unlinked.
ALTER TABLE "line_links" ADD CONSTRAINT "line_links_unlinked_after_used"
  CHECK ("unlinked_at" IS NULL OR "used_at" IS NOT NULL);
-- The LINE user is held exactly while the link stands.
ALTER TABLE "line_links" ADD CONSTRAINT "line_links_line_user_while_linked"
  CHECK (("line_user_id" IS NOT NULL) = ("used_at" IS NOT NULL AND "unlinked_at" IS NULL));

-- One standing link per person per car.
CREATE UNIQUE INDEX "line_links_one_standing_per_person_and_car"
  ON "line_links" ("workshop_id", "car_id", "driver_id")
  WHERE "used_at" IS NOT NULL AND "unlinked_at" IS NULL;

CREATE FUNCTION keep_line_link_one_time() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW."used_at" IS NOT NULL THEN
      RAISE EXCEPTION 'a LINE link is made unused (link %)', NEW."id"
        USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW."workshop_id" <> OLD."workshop_id" OR NEW."car_id" <> OLD."car_id"
     OR NEW."driver_id" <> OLD."driver_id" OR NEW."token_hash" <> OLD."token_hash"
     OR NEW."expires_at" <> OLD."expires_at" OR NEW."created_at" <> OLD."created_at" THEN
    RAISE EXCEPTION 'a LINE link does not change whom it is for (link %)', OLD."id"
      USING ERRCODE = 'check_violation';
  END IF;
  -- Used once: the moment it was used never changes, and neither does the
  -- LINE user it was used by.
  IF OLD."used_at" IS NOT NULL AND (
    NEW."used_at" IS DISTINCT FROM OLD."used_at"
    OR (NEW."line_user_id" IS NOT NULL AND NEW."line_user_id" IS DISTINCT FROM OLD."line_user_id")
  ) THEN
    RAISE EXCEPTION 'a LINE link works once (link %)', OLD."id"
      USING ERRCODE = 'check_violation';
  END IF;
  -- Columns are UTC timestamps without a time zone, as Prisma writes them.
  IF OLD."used_at" IS NULL AND NEW."used_at" IS NOT NULL
     AND OLD."expires_at" <= (now() AT TIME ZONE 'UTC') THEN
    RAISE EXCEPTION 'a LINE link has expired (link %)', OLD."id"
      USING ERRCODE = 'check_violation';
  END IF;
  IF OLD."unlinked_at" IS NOT NULL AND NEW."unlinked_at" IS DISTINCT FROM OLD."unlinked_at" THEN
    RAISE EXCEPTION 'an unlinked LINE link stays unlinked (link %)', OLD."id"
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "line_links_one_time"
  BEFORE INSERT OR UPDATE ON "line_links"
  FOR EACH ROW EXECUTE FUNCTION keep_line_link_one_time();
