import "server-only";
import { cookies } from "next/headers";
import { dayOf, formatDay, TIME_ZONE_COOKIE, validTimeZone } from "./dates";

/** The student's time zone: a server's own would date an interview after midnight in India to the day before. */
export const studentTimeZone = async () => validTimeZone((await cookies()).get(TIME_ZONE_COOKIE)?.value);

/** Formats moments as the student's calendar days, such as "5 Jan 2027". */
export async function dayFormatter(month: "short" | "long" = "short"): Promise<(at: Date) => string> {
  const tz = await studentTimeZone();
  return (at) => formatDay(dayOf(at, tz), { day: "numeric", month, year: "numeric" });
}
