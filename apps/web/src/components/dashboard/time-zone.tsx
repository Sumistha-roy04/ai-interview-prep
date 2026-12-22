"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { TIME_ZONE_COOKIE } from "@/lib/dashboard/dates";

/** Tells the server the student's time zone, so days, streaks and "today" match their clock. */
export function TimeZoneSync({ current }: { current: string | null }) {
  const router = useRouter();
  useEffect(() => {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (!tz || tz === current) return;
    document.cookie = `${TIME_ZONE_COOKIE}=${tz}; path=/; max-age=31536000; samesite=lax`;
    if (document.cookie.includes(`${TIME_ZONE_COOKIE}=`)) router.refresh();
  }, [current, router]);
  return null;
}
