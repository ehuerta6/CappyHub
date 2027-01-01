import { expect, it } from "vitest";
import { warningPeriodKey } from "@/lib/warning-period";

it("keeps selected, current and uncovered Warning counts independent", () => {
  const fall = {
    id: 1,
    name: "Fall",
    starts_on: "2025-08-16",
    ends_on: "2026-01-11",
    created_at: "",
    updated_at: "",
  };
  const spring = {
    ...fall,
    id: 2,
    name: "Spring",
    starts_on: "2026-01-12",
    ends_on: "2026-08-15",
  };
  const data = {
    periods: [spring, fall],
    currentDate: "2026-05-18",
    currentPeriodId: 2,
  };
  expect(warningPeriodKey(fall, data)).toBe("1");
  expect(warningPeriodKey(null, data)).toBe("2");
  const outside = { ...data, currentPeriodId: null };
  expect(warningPeriodKey(null, { ...outside, periods: [] })).toBe(
    "unconfigured",
  );
  expect(
    warningPeriodKey(null, { ...outside, currentDate: "2024-01-01" }),
  ).toBe("before");
  expect(
    warningPeriodKey(null, { ...outside, currentDate: "2027-01-01" }),
  ).toBe("after");
});
