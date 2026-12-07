import { describe, expect, it } from "vitest";
import {
  formatPhone,
  isValidPhone,
  normalizePhone,
  normalizePlate,
  splitPlate,
} from "@/lib/normalize";

describe("normalizePhone", () => {
  it("strips formatting to bare digits", () => {
    expect(normalizePhone("081-234-5678")).toBe("0812345678");
    expect(normalizePhone("081 234 5678")).toBe("0812345678");
    expect(normalizePhone("(02) 123 4567")).toBe("021234567");
  });

  it("folds the +66 country code to the domestic leading 0", () => {
    expect(normalizePhone("+66 81 234 5678")).toBe("0812345678");
    expect(normalizePhone("66812345678")).toBe("0812345678");
    expect(normalizePhone("+66 2 123 4567")).toBe("021234567");
  });

  it("leaves domestic numbers that merely start with 06 alone", () => {
    expect(normalizePhone("066-123-4567")).toBe("0661234567");
  });

  it("does not fold short digit runs", () => {
    expect(normalizePhone("6681")).toBe("6681");
  });
});

describe("isValidPhone", () => {
  it("accepts 10-digit mobiles and 9-digit landlines", () => {
    expect(isValidPhone("0812345678")).toBe(true);
    expect(isValidPhone("021234567")).toBe(true);
  });

  it("rejects wrong lengths and missing leading 0", () => {
    expect(isValidPhone("812345678")).toBe(false);
    expect(isValidPhone("08123456789")).toBe(false);
    expect(isValidPhone("")).toBe(false);
  });
});

describe("formatPhone", () => {
  it("formats mobiles 3-3-4 and landlines 2-3-4", () => {
    expect(formatPhone("0812345678")).toBe("081-234-5678");
    expect(formatPhone("021234567")).toBe("02-123-4567");
  });

  it("passes anything else through untouched", () => {
    expect(formatPhone("12345")).toBe("12345");
  });
});

describe("normalizePlate", () => {
  it("strips spacing and punctuation", () => {
    expect(normalizePlate("กข 1234")).toBe("กข1234");
    expect(normalizePlate("1 กข 1234")).toBe("1กข1234");
    expect(normalizePlate("ab-1234")).toBe("AB1234");
  });

  it("uppercases Latin and leaves Thai intact", () => {
    expect(normalizePlate("kd 55")).toBe("KD55");
    expect(normalizePlate("ฆค 999")).toBe("ฆค999");
  });

  it("reads a taxi plate the same however the Clerk types it", () => {
    // Made-up plates in the shape Bangkok taxis carry.
    expect(normalizePlate("ทม 1178")).toBe("ทม1178");
    expect(normalizePlate(" ทม-1178 ")).toBe("ทม1178");
    expect(normalizePlate("1มก 5201")).toBe("1มก5201");
    expect(normalizePlate("1 มก.5201")).toBe("1มก5201");
  });
});

describe("splitPlate", () => {
  it("splits the letters from the final number, for display", () => {
    expect(splitPlate("ทก1234")).toEqual({ prefix: "ทก", number: "1234" });
    expect(splitPlate("1กข5201")).toEqual({ prefix: "1กข", number: "5201" });
  });

  it("shows anything else whole", () => {
    expect(splitPlate("1234")).toEqual({ prefix: "", number: "1234" });
    expect(splitPlate("ทก")).toEqual({ prefix: "", number: "ทก" });
  });
});
