-- What the owner's own list of cars says about each car (M9 decisions 42 to
-- 47): chassis number, maker, model, fuel, Portfolio, Rental status, and the
-- day of the newest list the car was in. All optional: a car typed in at the
-- counter has none of them.
ALTER TABLE "cars"
  ADD COLUMN "chassis_number" TEXT,
  ADD COLUMN "brand" TEXT,
  ADD COLUMN "model" TEXT,
  ADD COLUMN "fuel" TEXT,
  ADD COLUMN "portfolio" TEXT,
  ADD COLUMN "rental_status" TEXT,
  ADD COLUMN "list_read_on" DATE;
