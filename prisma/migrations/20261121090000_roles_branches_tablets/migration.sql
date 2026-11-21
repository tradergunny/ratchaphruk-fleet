-- Issue 12: five roles, Branches, Tablets and PINs.
-- Written by hand because it moves data: the role moves from users to staff,
-- and every Staff member who is not a Manager is placed in a Branch.

-- The role enum: renamed, and three roles added.
ALTER TYPE "UserRole" RENAME TO "StaffRole";
ALTER TYPE "StaffRole" ADD VALUE 'MECHANIC';
ALTER TYPE "StaffRole" ADD VALUE 'STOREKEEPER';
ALTER TYPE "StaffRole" ADD VALUE 'SALES';

-- CreateTable
CREATE TABLE "branches" (
    "id" TEXT NOT NULL,
    "workshop_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "branches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tablets" (
    "id" TEXT NOT NULL,
    "workshop_id" TEXT NOT NULL,
    "branch_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "token_hash" TEXT NOT NULL,
    "paired_by_staff_id" TEXT NOT NULL,
    "revoked_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "tablets_pkey" PRIMARY KEY ("id")
);

-- Staff gains a Branch, a role and a PIN. The role is filled in below, then
-- made required.
ALTER TABLE "staff"
    ADD COLUMN "branch_id" TEXT,
    ADD COLUMN "role" "StaffRole",
    ADD COLUMN "pin_hash" TEXT,
    ADD COLUMN "pin_set_at" TIMESTAMP(3),
    ADD COLUMN "pin_failed_count" INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN "pin_locked_until" TIMESTAMP(3);

-- Every Staff row so far has a login, and the login held the role.
UPDATE "staff" s SET "role" = u."role" FROM "users" u WHERE u."staff_id" = s."id";
-- A Staff row with no login cannot exist yet. If one does, it is a Clerk.
UPDATE "staff" SET "role" = 'CLERK' WHERE "role" IS NULL;
ALTER TABLE "staff" ALTER COLUMN "role" SET NOT NULL;
ALTER TABLE "users" DROP COLUMN "role";

-- Each Workshop that has anyone but Managers gets a first Branch, and they
-- are placed in it.
INSERT INTO "branches" ("id", "workshop_id", "name", "updated_at")
SELECT 'br' || md5(random()::text || w."id"), w."id", 'สาขา 1', CURRENT_TIMESTAMP
FROM "workshops" w
WHERE EXISTS (
    SELECT 1 FROM "staff" s WHERE s."workshop_id" = w."id" AND s."role" <> 'MANAGER'
);
UPDATE "staff" s SET "branch_id" = b."id"
FROM "branches" b
WHERE b."workshop_id" = s."workshop_id" AND s."role" <> 'MANAGER';

-- A Manager belongs to no Branch; everyone else belongs to exactly one.
ALTER TABLE "staff" ADD CONSTRAINT "staff_branch_matches_role"
    CHECK (("role" = 'MANAGER') = ("branch_id" IS NULL));

-- CreateIndex
CREATE UNIQUE INDEX "branches_workshop_id_id_key" ON "branches"("workshop_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "branches_workshop_id_name_key" ON "branches"("workshop_id", "name");

-- CreateIndex
CREATE UNIQUE INDEX "tablets_token_hash_key" ON "tablets"("token_hash");

-- CreateIndex
CREATE INDEX "tablets_workshop_id_branch_id_idx" ON "tablets"("workshop_id", "branch_id");

-- CreateIndex
CREATE INDEX "staff_workshop_id_branch_id_idx" ON "staff"("workshop_id", "branch_id");

-- AddForeignKey
ALTER TABLE "branches" ADD CONSTRAINT "branches_workshop_id_fkey" FOREIGN KEY ("workshop_id") REFERENCES "workshops"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staff" ADD CONSTRAINT "staff_workshop_id_branch_id_fkey" FOREIGN KEY ("workshop_id", "branch_id") REFERENCES "branches"("workshop_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tablets" ADD CONSTRAINT "tablets_workshop_id_fkey" FOREIGN KEY ("workshop_id") REFERENCES "workshops"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tablets" ADD CONSTRAINT "tablets_workshop_id_branch_id_fkey" FOREIGN KEY ("workshop_id", "branch_id") REFERENCES "branches"("workshop_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tablets" ADD CONSTRAINT "tablets_workshop_id_paired_by_staff_id_fkey" FOREIGN KEY ("workshop_id", "paired_by_staff_id") REFERENCES "staff"("workshop_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
