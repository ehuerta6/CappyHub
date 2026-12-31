import type { AcademicPeriodData, AcademicPeriod } from "./academic-periods";

// Mirrors private.warning_period_key. An unfiltered directory still needs a
// single review threshold, so its KPI uses today's window.
export function warningPeriodKey(
  period: AcademicPeriod | null,
  data: AcademicPeriodData,
) {
  if (period) return String(period.id);
  if (data.currentPeriodId != null) return String(data.currentPeriodId);
  if (!data.periods.length) return "unconfigured";
  return data.periods.some((item) => item.starts_on > data.currentDate)
    ? "before"
    : "after";
}
