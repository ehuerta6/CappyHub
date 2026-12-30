"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { Route } from "next";
import {
  ArrowRight,
  ArrowUpRight,
  MapPin,
  QrCode,
  Users,
} from "lucide-react";
import { Badge, CatalogValueBadge, buttonClassName } from "@/components/ui";
import { eventSignupCountLabel } from "@/lib/event-list";
import { formatEventSchedule } from "@/lib/presentation";

export type TodayEventItem = {
  id: number;
  name: string;
  startsAt: string;
  endsAt: string;
  location: string | null;
  checkinToken: string | null;
  attendanceEnabled: boolean;
  maxVolunteers: number | null;
  confirmedCount: number | null;
  isSignedUp: boolean;
  eventType: { name: string; color: string | null } | null;
};

function formatCountdownLabel(startsAt: string, endsAt: string, nowMs: number) {
  const startMs = new Date(startsAt).getTime();
  const endMs = new Date(endsAt).getTime();

  if (nowMs >= startMs && nowMs < endMs) {
    return { isLive: true, label: "Live now" };
  }

  const diffMinutes = Math.max(1, Math.ceil((startMs - nowMs) / 60_000));
  if (diffMinutes < 60) {
    return { isLive: false, label: `Today · Starts in ${diffMinutes}m` };
  }

  const hours = Math.floor(diffMinutes / 60);
  const mins = diffMinutes % 60;
  return {
    isLive: false,
    label:
      mins > 0
        ? `Today · Starts in ${hours}h ${mins}m`
        : `Today · Starts in ${hours}h`,
  };
}

export function DashboardTodayBanner({
  events: scheduled,
  periodHref,
  nowMs: initialNow,
}: {
  events: TodayEventItem[];
  periodHref: string;
  nowMs: number;
}) {
  const [nowMs, setNowMs] = useState(initialNow);
  useEffect(() => {
    if (!scheduled.length) return;
    let timer: number;
    function tick() {
      window.clearTimeout(timer);
      const now = Date.now();
      setNowMs(now);
      let delay = Infinity;
      for (const event of scheduled) {
        const untilStart = Date.parse(event.startsAt) - now;
        const untilEnd = Date.parse(event.endsAt) - now;
        if (untilEnd <= 0) continue;
        // Wake only when a displayed minute or live status changes.
        delay = Math.min(
          delay,
          untilStart > 0 ? untilStart % 60_000 || 60_000 : untilEnd,
        );
      }
      if (Number.isFinite(delay)) timer = window.setTimeout(tick, delay);
    }
    timer = window.setTimeout(tick, 0);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [scheduled]);
  const events = scheduled.filter((event) => Date.parse(event.endsAt) > nowMs);
  if (events.length === 0) return null;

  return (
    <section
      aria-label="Events happening today"
      className="rounded-lg border border-border bg-surface"
    >
      <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-2.5">
        <div className="flex items-center gap-2">
          <span
            aria-hidden="true"
            className="inline-flex size-2 rounded-full bg-brand"
          />
          <h2 className="text-xs font-semibold tracking-wide text-secondary uppercase">
            {events.length === 1
              ? "Happening today"
              : `Happening today · ${events.length}`}
          </h2>
        </div>
        <Link
          href={`/events${periodHref}` as Route}
          className="inline-flex items-center gap-1 text-xs font-medium text-secondary hover:text-foreground hover:underline underline-offset-3"
        >
          <span>All events</span>
          <ArrowUpRight aria-hidden="true" size={13} />
        </Link>
      </div>

      <ul className="divide-y divide-border">
        {events.map((event) => {
          const timing = formatCountdownLabel(
            event.startsAt,
            event.endsAt,
            nowMs,
          );
          const signupText =
            event.confirmedCount == null
              ? null
              : eventSignupCountLabel({
                  max_volunteers: event.maxVolunteers,
                  confirmed_count: event.confirmedCount,
                });

          return (
            <li
              key={event.id}
              className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  {timing.isLive ? (
                    <Badge tone="green" className="gap-1.5">
                      <span
                        aria-hidden="true"
                        className="size-1.5 rounded-full bg-success animate-pulse"
                      />
                      {timing.label}
                    </Badge>
                  ) : (
                    <Badge tone="blue">{timing.label}</Badge>
                  )}
                  {event.eventType && (
                    <CatalogValueBadge color={event.eventType.color}>
                      {event.eventType.name}
                    </CatalogValueBadge>
                  )}
                  {event.isSignedUp && <Badge tone="green">Signed up</Badge>}
                </div>

                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                  <Link
                    href={`/events/${event.id}${periodHref}` as Route}
                    className="text-sm font-semibold text-foreground hover:underline underline-offset-3"
                  >
                    {event.name}
                  </Link>
                  <span className="text-xs text-muted">
                    {formatEventSchedule(event.startsAt, event.endsAt)}
                  </span>
                </div>

                {(event.location || signupText) && (
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
                    {event.location && (
                      <span className="inline-flex items-center gap-1">
                        <MapPin size={12} aria-hidden="true" />
                        <span>{event.location}</span>
                      </span>
                    )}
                    {signupText && (
                      <span className="inline-flex items-center gap-1">
                        <Users size={12} aria-hidden="true" />
                        <span>{signupText}</span>
                      </span>
                    )}
                  </div>
                )}
              </div>

              <div className="flex shrink-0 flex-wrap items-center gap-2">
                {event.checkinToken && event.attendanceEnabled && (
                  <Link
                    href={`/check-in/${event.checkinToken}` as Route}
                    className={buttonClassName({
                      variant: "secondary",
                      size: "sm",
                    })}
                  >
                    <QrCode size={14} aria-hidden="true" />
                    Check-in
                  </Link>
                )}
                <Link
                  href={`/events/${event.id}${periodHref}` as Route}
                  className={buttonClassName({
                    variant: timing.isLive ? "primary" : "secondary",
                    size: "sm",
                  })}
                >
                  Open event
                  <ArrowRight size={14} aria-hidden="true" />
                </Link>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
