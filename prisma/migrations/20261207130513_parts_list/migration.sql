-- CreateTable
CREATE TABLE "parts" (
    "id" TEXT NOT NULL,
    "workshop_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "price_satang" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "parts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "parts_workshop_id_id_key" ON "parts"("workshop_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "parts_workshop_id_name_key" ON "parts"("workshop_id", "name");

-- AddForeignKey
ALTER TABLE "parts" ADD CONSTRAINT "parts_workshop_id_fkey" FOREIGN KEY ("workshop_id") REFERENCES "workshops"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- A part always has a name and a price of zero or more.
ALTER TABLE "parts" ADD CONSTRAINT "parts_name_present" CHECK (btrim("name") <> '');
ALTER TABLE "parts" ADD CONSTRAINT "parts_price_not_negative" CHECK ("price_satang" >= 0);
