import type { ReactNode } from "react";
import Link from "next/link";
import type { Route } from "next";
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  Award,
  CalendarDays,
  CheckSquare,
  ClipboardCheck,
  Users,
} from "lucide-react";
import {
  formatCalendarDate,
  formatDate,
  formatEventSchedule,
  formatRelativeDayCue,
  formatTaskDueTime,
} from "@/lib/presentation";
import { requireCurrentOfficer } from "@/lib/current-officer";
import { canEditEvent, canSeeAllBranches, isLead } from "@/lib/authorization";
import { createClient } from "@/lib/supabase/server";
import {
  displayPoints,
  formatEventPointsSummary,
  formatPoints,
  formatPointsAria,
} from "@/lib/participation";
import { eventSignupCountLabel } from "@/lib/event-list";
import {
  Badge,
  CatalogValueBadge,
  PageHeader,
  PointValue,
  SectionHeading,
  StatusBadge,
  buttonClassName,
} from "@/components/ui";
import { ExportCsvButton } from "@/components/ui/export-csv-button";
import { OfficerAvatar } from "@/components/officers/officer-avatar";
import { CappyEmptyState, CappyMascot } from "@/components/mascot/cappy-mascot";
import { CappyPeek } from "@/components/mascot/cappy-peek";
import { TopRankPill } from "@/components/points/ranking-visuals";
import { getTopRankTier } from "@/lib/points-ranking";
import { currentDenverWeek } from "@/lib/current-denver-week";
import { SelfSignupForm } from "./events/event-controls";
import { TaskSelfCompletionForm } from "./tasks/task-action-form";
import { loadDashboardActionItems } from "./dashboard-action-items";
import { DASHBOARD_PREVIEW_LIMIT } from "./dashboard-limits";
import {
  DashboardTodayBanner,
  type TodayEventItem,
} from "./dashboard-today-banner";
import {
  academicPeriodForDate,
  getAcademicPeriodData,
  resolveAcademicPeriod,
} from "@/lib/academic-periods";
import styles from "./dashboard.module.css";

type DashboardPageProps = {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

export default async function DashboardPage({
  searchParams,
}: DashboardPageProps) {
  const officer = await requireCurrentOfficer();
  const supabase = await createClient();
  const [params, periodData] = await Promise.all([
    searchParams ??
      Promise.resolve<Record<string, string | string[] | undefined>>({}),
    getAcademicPeriodData(),
  ]);
  const periodSelection = resolveAcademicPeriod(params.period, periodData);
  const selectedPeriod = periodSelection.period;
  const periodHref = params.period
    ? `?period=${encodeURIComponent(String(params.period))}`
    : "";

  if (selectedPeriod && selectedPeriod.id !== periodData.currentPeriodId) {
    const [events, tasks, pointSummary] = await Promise.all([
      supabase
        .from("events")
        .select("id", { count: "exact", head: true })
        .gte("event_date", selectedPeriod.starts_on)
        .lte("event_date", selectedPeriod.ends_on)
        .is("deleted_at", null)
        .neq("status", "cancelled"),
      supabase
        .from("tasks")
        .select("id", { count: "exact", head: true })
        .gte("due_date", selectedPeriod.starts_on)
        .lte("due_date", selectedPeriod.ends_on)
        .is("removed_at", null),
      supabase
        .rpc("academic_period_point_summary", {
          p_period_id: selectedPeriod.id,
        })
        .single(),
    ]);
    if (events.error || tasks.error || pointSummary.error)
      throw new Error("Failed to load academic period summary");
    const rankedOfficers = (
      pointSummary.data.ranking as Array<{
        officer_id: number;
        officer_name: string;
        points: number;
      }>
    ).map((row) => ({
      id: row.officer_id,
      name: row.officer_name,
      points: row.points,
    }));

    return (
      <div className={styles.dashboard} data-page-width="wide">
        <PageHeader
          title={selectedPeriod.name}
          description={
            periodSelection.isHistorical
              ? "Historical view · read only"
              : "Future period overview"
          }
          action={
            <Badge tone={periodSelection.isHistorical ? "blue" : "amber"}>
              {periodSelection.isHistorical ? "Historical" : "Upcoming period"}
            </Badge>
          }
        />

        {!periodSelection.isHistorical && (
          <div
            role="status"
            className="flex flex-wrap items-center gap-3 rounded-lg border border-info-border bg-info-bg/60 px-4 py-2.5 text-sm text-foreground"
          >
            <CappyMascot scene="welcome" height={40} priority />
            <span>
              Planning ahead for <strong>{selectedPeriod.name}</strong> — new
              semester, fresh points leaderboard.
            </span>
          </div>
        )}

        <section aria-label="Period summary">
          <dl className={styles.metricGrid}>
            <MetricCard
              label="Events"
              icon={<CalendarDays size={14} aria-hidden="true" />}
              value={events.count ?? 0}
              href={`/events${periodHref}` as Route}
            />
            <MetricCard
              label="Tasks"
              icon={<CheckSquare size={14} aria-hidden="true" />}
              value={tasks.count ?? 0}
              href={`/tasks${periodHref}` as Route}
            />
            <MetricCard
              label="Net points"
              icon={<Award size={14} aria-hidden="true" />}
              value={<PointValue value={pointSummary.data.net_points} />}
              href={`/points${periodHref}` as Route}
            />
          </dl>
        </section>

        <section className={styles.panel} aria-label="Period ranking">
          <SectionHeading
            title="Points leaderboard"
            description="Officer totals for this academic period"
            action={
              <ExportCsvButton
                href={
                  params.period
                    ? `/api/exports/points/leaderboard?period=${encodeURIComponent(String(params.period))}`
                    : "/api/exports/points/leaderboard"
                }
                label="Export leaderboard CSV"
                emptyMessage="No matching officers to export for this period."
              />
            }
          />
          {rankedOfficers.length === 0 ? (
            <CappyEmptyState
              scene="trophy"
              title="No active Points in this period yet."
              compact
            />
          ) : (
            <div
              className={styles.tableWrap}
              role="region"
              aria-label="Period ranking"
              tabIndex={0}
            >
              <table className={styles.rankingTable}>
                <thead>
                  <tr>
                    <th scope="col">Rank</th>
                    <th scope="col">Officer</th>
                    <th scope="col" className={styles.alignRight}>
                      Net points
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rankedOfficers.map((row, index) => {
                    const rank = index + 1;
                    const tier = getTopRankTier(rank);
                    const isMe = row.id === officer.id;
                    const rowClass = [
                      tier ? `ranking-row-tier-${tier}` : null,
                      isMe ? "bg-brand-bg/35" : null,
                    ]
                      .filter(Boolean)
                      .join(" ");
                    return (
                      <tr
                        key={row.id}
                        data-rank-tier={tier ?? undefined}
                        className={rowClass || undefined}
                      >
                        <td>
                          <span
                            className={`${styles.rankNumber} ${[styles.rank1, styles.rank2, styles.rank3][index] ?? ""}`}
                          >
                            {String(rank).padStart(2, "0")}
                          </span>
                        </td>
                        <td>
                          <span className="inline-flex flex-wrap items-center gap-2">
                            <OfficerAvatar
                              officerId={row.id}
                              name={row.name}
                              size="xs"
                            />
                            <Link
                              href={`/officers/${row.id}${periodHref}`}
                              className={styles.personLink}
                            >
                              {row.name}
                            </Link>
                            {tier && <TopRankPill tier={tier} />}
                            {isMe && <Badge tone="blue">You</Badge>}
                          </span>
                        </td>
                        <td className={styles.alignRight}>
                          <strong className={styles.pointsValue}>
                            <PointValue value={row.points} />
                          </strong>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    );
  }

  const canReviewBranch =
    canSeeAllBranches(officer) ||
    (isLead(officer) && officer.branchIds.length > 0);
  const canReviewCalendar = canEditEvent(officer);
  const pendingApprovalsQuery = () => {
    let query = supabase
      .from("tasks")
      .select(
        "id,title,due_date,points,branch_id,task_officer_assignments!inner(officer_id,completion_approval_pending,removed_at)",
      )
      .is("removed_at", null)
      .is("no_longer_needed_at", null)
      .eq("task_officer_assignments.completion_approval_pending", true)
      .is("task_officer_assignments.removed_at", null)
      .order("due_date")
      .limit(5);
    if (!canSeeAllBranches(officer) && officer.branchIds.length > 0)
      query = query.in("branch_id", officer.branchIds);
    return query;
  };
  const now = new Date();
  const nowIso = now.toISOString();
  const { today } = currentDenverWeek(now);
  let upcomingEventsQuery = supabase
    .from("events")
    .select(
      "id,name,starts_at,ends_at,max_volunteers,participation_points_per_hour_at_end,participation_rate_version,event_types(name,color),event_time_slots(id),active_signup:event_officers!left(officer_id,removed_at),signups:event_officers(count)",
    )
    .eq("active_signup.officer_id", officer.id)
    .is("active_signup.removed_at", null)
    .is("active_signup", null)
    .is("signups.removed_at", null)
    .neq("status", "cancelled")
    .is("deleted_at", null)
    .gt("starts_at", nowIso);
  let todayEventsQuery = supabase
    .from("events")
    .select(
      "id,name,starts_at,ends_at,location,checkin_token,max_volunteers,event_types(name,color),my_signup:event_officers!left(officer_id,removed_at),signups:event_officers(count)",
    )
    .eq("event_date", today)
    .eq("my_signup.officer_id", officer.id)
    .is("my_signup.removed_at", null)
    .is("signups.removed_at", null)
    .neq("status", "cancelled")
    .is("deleted_at", null)
    .gte("ends_at", nowIso);
  if (selectedPeriod) {
    upcomingEventsQuery = upcomingEventsQuery
      .gte("event_date", selectedPeriod.starts_on)
      .lte("event_date", selectedPeriod.ends_on);
    todayEventsQuery = todayEventsQuery
      .gte("event_date", selectedPeriod.starts_on)
      .lte("event_date", selectedPeriod.ends_on);
  }
  const [
    periodPoints,
    summary,
    events,
    transactions,
    total,
    actionItems,
    pendingApprovalTasksResult,
    calendarFailuresResult,
    todayEventsResult,
  ] = await Promise.all([
    selectedPeriod
      ? supabase
          .rpc("academic_period_point_summary", {
            p_period_id: selectedPeriod.id,
          })
          .single()
      : Promise.resolve(null),
    supabase.from("dashboard_summary").select("*").single(),
    upcomingEventsQuery
      .order("starts_at")
      .order("id")
      .limit(DASHBOARD_PREVIEW_LIMIT),
    supabase
      .from("point_transactions")
      .select(
        "id,points,reason,created_at,officers!point_transactions_officer_id_fkey(id,name),events(id,name,event_date,deleted_at),tasks(id,title,due_date,removed_at)",
      )
      .is("removed_at", null)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(DASHBOARD_PREVIEW_LIMIT),
    supabase
      .from("officer_point_totals")
      .select("total_points")
      .eq("id", officer.id)
      .single(),
    Promise.resolve().then(() =>
      loadDashboardActionItems(supabase, officer, periodData, selectedPeriod),
    ),
    canReviewBranch
      ? pendingApprovalsQuery()
      : Promise.resolve({ data: [], error: null }),
    canReviewCalendar
      ? supabase
          .from("event_calendar_sync_failures")
          .select("event_id,event:events(id,name,event_date,deleted_at)")
          .limit(5)
      : Promise.resolve({ data: [], error: null }),
    todayEventsQuery.order("starts_at").order("id").limit(4),
  ]);
  const pendingApprovalTasks =
    pendingApprovalTasksResult.error || !pendingApprovalTasksResult.data
      ? []
      : pendingApprovalTasksResult.data;
  const calendarSyncFailures =
    calendarFailuresResult.error || !calendarFailuresResult.data
      ? []
      : calendarFailuresResult.data.filter((failure) => failure.event);
  const todayEvents: TodayEventItem[] =
    todayEventsResult.error || !todayEventsResult.data
      ? []
      : todayEventsResult.data.map((event) => {
          const confirmed = event.signups?.[0]?.count;
          const mySignups = Array.isArray(event.my_signup)
            ? event.my_signup
            : event.my_signup
              ? [event.my_signup]
              : [];
          return {
            id: event.id,
            name: event.name,
            startsAt: event.starts_at,
            endsAt: event.ends_at,
            location: event.location,
            checkinToken: event.checkin_token,
            attendanceEnabled: Boolean(event.checkin_token),
            maxVolunteers: event.max_volunteers,
            confirmedCount: confirmed == null ? null : Number(confirmed),
            isSignedUp: mySignups.length > 0,
            eventType: event.event_types,
          };
        });
  if (periodPoints?.error) throw new Error("Failed to load period Points");
  const currentPeriodPoints: number | null = periodPoints
    ? periodPoints.data.net_points
    : null;
  const periodRanking =
    (periodPoints?.data?.ranking as
      Array<{ officer_id: number; points: number }> | undefined) ?? [];
  const myRankingIndex = periodRanking.findIndex(
    (row) => row.officer_id === officer.id,
  );
  const myPeriodPoints = selectedPeriod
    ? myRankingIndex >= 0
      ? periodRanking[myRankingIndex].points
      : 0
    : null;
  const myRank = myRankingIndex >= 0 ? myRankingIndex + 1 : null;
  const discoveryEvents = events.data ?? [];

  return (
    <div className={styles.dashboard} data-page-width="wide">
      <PageHeader
        title="Dashboard"
        description={
          <>
            {officer.name} <span aria-hidden="true">·</span>{" "}
            {officer.positionName}
          </>
        }
        action={
          <Link
            href={`/officers/${officer.id}`}
            className={`${styles.personalCard} flex items-center gap-3`}
          >
            <OfficerAvatar
              officerId={officer.id}
              name={officer.name}
              size="md"
            />
            <span className={styles.personalInfo}>
              <span className={styles.personalLabel}>
                {selectedPeriod
                  ? `Your points · ${selectedPeriod.name}`
                  : "Your points"}
                {myRank !== null ? ` · #${myRank}` : ""}
              </span>
              {total.error ? (
                <span role="alert" className={styles.personalError}>
                  Unavailable · reload to retry
                </span>
              ) : (
                <>
                  <span className={styles.personalValue}>
                    <PointValue
                      value={myPeriodPoints ?? total.data.total_points ?? 0}
                    />
                    <span>pts</span>
                  </span>
                  {selectedPeriod &&
                    myPeriodPoints !== null &&
                    (total.data.total_points ?? 0) !== myPeriodPoints && (
                      <span className="text-xs text-muted">
                        All-time: {displayPoints(total.data.total_points ?? 0)}
                      </span>
                    )}
                </>
              )}
            </span>
            <span className="sr-only">View your profile</span>
          </Link>
        }
      />

      <section aria-label="Club summary" className="relative md:mt-3 lg:mt-0">
        <CappyPeek
          height={46}
          priority
          className="summary-peek absolute -top-[42px] left-1/2 hidden -translate-x-1/2 md:block lg:static lg:mx-auto lg:w-fit lg:translate-x-0"
        />
        {summary.error ? (
          <p role="alert" className={styles.inlineError}>
            Summary unavailable. Reload this page to retry.
          </p>
        ) : (
          <dl className={styles.metricGrid}>
            <MetricCard
              label="Active officers"
              icon={<Users size={14} aria-hidden="true" />}
              value={summary.data.active_officer_count ?? 0}
              href="/officers"
            />
            <MetricCard
              label="Upcoming events"
              icon={<CalendarDays size={14} aria-hidden="true" />}
              value={summary.data.upcoming_event_count ?? 0}
              href="/events"
            />
            <MetricCard
              label="Points this period"
              icon={<Award size={14} aria-hidden="true" />}
              value={
                currentPeriodPoints === null
                  ? "—"
                  : displayPoints(currentPeriodPoints)
              }
              href="/points"
            />
          </dl>
        )}
      </section>

      <p className={styles.periodNote}>
        {selectedPeriod
          ? `Points include signed transactions attributed to ${selectedPeriod.name}.`
          : "No current period. Dashboard activity is unfiltered."}
      </p>

      <DashboardTodayBanner
        events={todayEvents}
        periodHref={periodHref}
        nowMs={now.getTime()}
      />

      {(canReviewBranch || canReviewCalendar) &&
        (pendingApprovalTasks.length > 0 ||
          calendarSyncFailures.length > 0) && (
          <section
            className={`${styles.panel} ${styles.actionsPanel}`}
            aria-labelledby="manager-review-title"
          >
            <SectionHeading
              title="Needs your review"
              id="manager-review-title"
              action={
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                  {pendingApprovalTasks.length > 0 && (
                    <Link
                      href={"/tasks?status=needs_approval" as Route}
                      className={`${styles.textLink} inline-flex items-center gap-1`}
                    >
                      <span>Review approvals</span>
                      <ArrowUpRight aria-hidden="true" size={13} />
                    </Link>
                  )}
                  {calendarSyncFailures.length > 0 && (
                    <Link
                      href="/events"
                      className={`${styles.textLink} inline-flex items-center gap-1`}
                    >
                      <span>Calendar recovery</span>
                      <ArrowUpRight aria-hidden="true" size={13} />
                    </Link>
                  )}
                </div>
              }
            />
            <ul className={styles.actionList}>
              {pendingApprovalTasks.map((task) => {
                const pendingCount = task.task_officer_assignments.filter(
                  (a) => a.completion_approval_pending && a.removed_at == null,
                ).length;
                const taskInSelectedPeriod =
                  !selectedPeriod ||
                  (task.due_date >= selectedPeriod.starts_on &&
                    task.due_date <= selectedPeriod.ends_on);
                const taskPeriod = taskInSelectedPeriod
                  ? undefined
                  : academicPeriodForDate(task.due_date, periodData.periods);
                const taskHref = taskInSelectedPeriod
                  ? `/tasks/${task.id}`
                  : `/tasks/${task.id}?period=${taskPeriod?.id ?? "none"}`;
                return (
                  <li key={`review-task-${task.id}`}>
                    <Link href={taskHref as Route} className={styles.actionRow}>
                      <span className="flex min-w-0 items-start gap-2.5">
                        <span
                          aria-hidden="true"
                          className="mt-0.5 inline-flex size-6 shrink-0 items-center justify-center rounded-md border border-warning-border bg-warning-bg text-warning"
                        >
                          <ClipboardCheck size={13} />
                        </span>
                        <span className={styles.actionMain}>
                          <span className={styles.actionTitle}>
                            {task.title}
                          </span>
                          <span className={styles.actionMeta}>
                            <span>{pendingCount} pending approval</span>
                            {typeof task.points === "number" &&
                              Number.isFinite(task.points) &&
                              task.points > 0 && (
                                <span
                                  aria-label={`${formatPointsAria(task.points)} on completion`}
                                  className="font-medium tabular-nums text-success"
                                >
                                  {" · "}
                                  {formatPoints(task.points)}
                                </span>
                              )}
                          </span>
                        </span>
                      </span>
                      <span className="flex shrink-0 items-center gap-2">
                        <Badge tone="amber">
                          <span className="inline-flex items-center gap-1">
                            Review
                            <ArrowRight aria-hidden="true" size={11} />
                          </span>
                        </Badge>
                      </span>
                    </Link>
                  </li>
                );
              })}
              {calendarSyncFailures.map((failure) => {
                const eventPeriod = academicPeriodForDate(
                  failure.event!.event_date,
                  periodData.periods,
                );
                const failureHref = `/events/${failure.event!.id}?period=${eventPeriod?.id ?? "none"}`;
                return (
                  <li key={`review-cal-${failure.event_id}`}>
                    <Link
                      href={failureHref as Route}
                      className={styles.actionRow}
                    >
                      <span className="flex min-w-0 items-start gap-2.5">
                        <span
                          aria-hidden="true"
                          className="mt-0.5 inline-flex size-6 shrink-0 items-center justify-center rounded-md border border-danger-border bg-danger-bg text-danger"
                        >
                          <AlertTriangle size={13} />
                        </span>
                        <span className={styles.actionMain}>
                          <span className={styles.actionTitle}>
                            {failure.event!.name}
                          </span>
                          <span className={styles.actionMeta}>
                            <span>Calendar sync failed</span>
                          </span>
                        </span>
                      </span>
                      <span className="flex shrink-0 items-center gap-2">
                        <Badge tone="red">
                          <span className="inline-flex items-center gap-1">
                            Retry
                            <ArrowRight aria-hidden="true" size={11} />
                          </span>
                        </Badge>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        )}

      <section
        className={`${styles.panel} ${styles.actionsPanel}`}
        aria-labelledby="action-items-title"
      >
        <SectionHeading
          title="Your action items"
          id="action-items-title"
          action={
            <div className="flex items-center gap-4">
              <Link
                href="/notifications"
                className={`${styles.textLink} inline-flex items-center gap-1`}
              >
                <span>View notifications</span>
                <ArrowUpRight aria-hidden="true" size={13} />
              </Link>
              <Link
                href="/tasks"
                className={`${styles.textLink} inline-flex items-center gap-1`}
              >
                <span>View tasks</span>
                <ArrowUpRight aria-hidden="true" size={13} />
              </Link>
            </div>
          }
        />
        {Object.values(actionItems.unavailableSources).some(Boolean) ? (
          <div className={styles.alertBox} role="alert">
            <span>Some action items are unavailable. Reload to retry.</span>
            <span>Showing available items only.</span>
          </div>
        ) : null}
        {actionItems.items.length === 0 ? (
          Object.values(actionItems.unavailableSources).some(Boolean) ? (
            <div className={styles.emptyState}>
              <p>Available action items may be incomplete. Reload to retry.</p>
            </div>
          ) : (
            <CappyEmptyState
              scene="zen"
              title="You’re all caught up."
              description="No open action items or pending tasks right now."
              compact
            />
          )
        ) : (
          <ul className={styles.actionList}>
            {actionItems.items.map((item) => {
              const ItemIcon =
                item.kind === "warning"
                  ? AlertTriangle
                  : item.kind === "event"
                    ? CalendarDays
                    : CheckSquare;
              const isOverdue = item.status === "Overdue";
              return (
                <li key={item.key} className={styles.actionRow}>
                  <Link
                    href={
                      (periodHref && !item.href.includes("?")
                        ? `${item.href}${periodHref}`
                        : item.href) as Route
                    }
                    className="flex min-w-0 items-start gap-2.5 hover:underline underline-offset-3"
                  >
                    <span
                      aria-hidden="true"
                      className={`mt-0.5 inline-flex size-6 shrink-0 items-center justify-center rounded-md border ${
                        item.kind === "warning" || isOverdue
                          ? "border-warning-border bg-warning-bg text-warning"
                          : item.kind === "event"
                            ? "border-brand-border bg-brand-bg text-brand"
                            : "border-border bg-surface-muted text-secondary"
                      }`}
                    >
                      <ItemIcon size={13} />
                    </span>
                    <span className={styles.actionMain}>
                      <span className={styles.actionTitle}>{item.title}</span>
                      <span className={styles.actionMeta}>
                        {item.dueDate ? (
                          <time dateTime={item.dueDate}>
                            {formatCalendarDate(item.dueDate)}
                            {item.dueTime
                              ? ` · ${formatTaskDueTime(item.dueTime)}`
                              : ""}
                            {!isOverdue &&
                            !item.pendingApproval &&
                            formatRelativeDayCue(item.dueDate)
                              ? ` · ${formatRelativeDayCue(item.dueDate)}`
                              : ""}
                          </time>
                        ) : item.detail ? (
                          <span>{item.detail}</span>
                        ) : item.reminder ? (
                          <span>{item.reminder}</span>
                        ) : (
                          <span>Needs your attention</span>
                        )}
                        {item.pointsLabel && (
                          <span
                            title={item.pointsTitle}
                            aria-label={item.pointsAriaLabel}
                            className="font-medium tabular-nums text-success"
                          >
                            {" · "}
                            {item.pointsLabel}
                          </span>
                        )}
                        {item.dueDate && item.reminder && (
                          <span aria-label="Reminder due"> · Reminder</span>
                        )}
                      </span>
                    </span>
                  </Link>
                  <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
                    {item.kind === "task" &&
                      item.taskId !== undefined &&
                      !item.pendingApproval &&
                      !periodSelection.isHistorical && (
                        <TaskSelfCompletionForm taskId={item.taskId} />
                      )}
                    <StatusBadge status={item.status} label={item.status} />
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        {actionItems.hasMore && (
          <p className={styles.listFootnote}>
            Showing the first {DASHBOARD_PREVIEW_LIMIT} items. Open the related
            Event, Task, Points, or Officer record for details.
          </p>
        )}
      </section>

      <div className={styles.contentGrid}>
        <section className={styles.panel} aria-label="Upcoming events">
          <SectionHeading
            title="Upcoming events"
            action={
              <Link
                href={`/events${periodHref}` as Route}
                className={`${styles.textLink} inline-flex items-center gap-1`}
              >
                <span>View events</span>
                <ArrowUpRight aria-hidden="true" size={13} />
              </Link>
            }
          />
          {events.error ? (
            <div className={styles.alertBox} role="alert">
              Upcoming events unavailable. Reload this page to retry.
            </div>
          ) : !discoveryEvents.length ? (
            <CappyEmptyState
              scene="calendar"
              title="No upcoming events."
              compact
            />
          ) : (
            <ul className={styles.eventList}>
              {discoveryEvents.map((event) => {
                const confirmedCount = event.signups[0]?.count;
                const isFull =
                  event.max_volunteers != null &&
                  confirmedCount != null &&
                  Number(confirmedCount) >= event.max_volunteers;
                const hasTimeSlots = (event.event_time_slots?.length ?? 0) > 0;
                return (
                  <li key={event.id} className={styles.eventRow}>
                    <Link
                      href={`/events/${event.id}${periodHref}` as Route}
                      className={`${styles.eventMain} hover:underline underline-offset-3`}
                    >
                      <span className="flex flex-wrap items-center gap-2">
                        <span className={styles.eventTitle}>{event.name}</span>
                        {event.event_types && (
                          <CatalogValueBadge color={event.event_types.color}>
                            {event.event_types.name}
                          </CatalogValueBadge>
                        )}
                      </span>
                      <span className={styles.eventMeta}>
                        <span className="whitespace-nowrap">
                          {formatEventSchedule(event.starts_at, event.ends_at)}
                        </span>
                        {hasTimeSlots ? (
                          <>
                            {" · "}
                            <span
                              aria-label="Points awarded per selected time slot"
                              className="whitespace-nowrap font-medium text-secondary"
                            >
                              Per slot
                            </span>
                          </>
                        ) : (
                          (() => {
                            const pts = formatEventPointsSummary(
                              event.starts_at,
                              event.ends_at,
                              event,
                            );
                            return pts ? (
                              <>
                                {" · "}
                                <span
                                  title={pts.title}
                                  aria-label={pts.ariaLabel}
                                  className="whitespace-nowrap font-medium tabular-nums text-success"
                                >
                                  {pts.label}
                                </span>
                              </>
                            ) : null;
                          })()
                        )}
                        {" · "}
                        <span className="whitespace-nowrap">
                          {confirmedCount == null
                            ? "Signups unavailable"
                            : eventSignupCountLabel({
                                max_volunteers: event.max_volunteers,
                                confirmed_count: Number(confirmedCount),
                              })}
                        </span>
                      </span>
                    </Link>
                    <span className={styles.eventDetails}>
                      {!hasTimeSlots && !periodSelection.isHistorical ? (
                        <SelfSignupForm
                          eventId={event.id}
                          eventName={event.name}
                          compact
                          full={isFull}
                        />
                      ) : (
                        <Link
                          href={`/events/${event.id}${periodHref}` as Route}
                          className={buttonClassName({
                            variant: "secondary",
                            size: "sm",
                          })}
                        >
                          <span>{hasTimeSlots ? "Choose slots" : "View"}</span>
                          <ArrowRight aria-hidden="true" size={13} />
                        </Link>
                      )}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className={styles.panel} aria-label="Recent point activity">
          <SectionHeading
            title="Recent point activity"
            action={
              <Link
                href="/points?view=history"
                className={`${styles.textLink} inline-flex items-center gap-1`}
              >
                <span>View history</span>
                <ArrowUpRight aria-hidden="true" size={13} />
              </Link>
            }
          />
          {transactions.error ? (
            <div className={styles.alertBox} role="alert">
              Recent point activity unavailable. Reload this page to retry.
            </div>
          ) : !transactions.data.length ? (
            <CappyEmptyState
              scene="trophy"
              title="No point transactions yet."
              compact
            />
          ) : (
            <ul className={styles.pointList}>
              {transactions.data.map((transaction) => (
                <li key={transaction.id}>
                  <div className={styles.pointRow}>
                    <span className={styles.pointMain}>
                      <Link
                        href={`/officers/${transaction.officers.id}`}
                        className={`${styles.pointOfficer} inline-flex items-center gap-2`}
                      >
                        <OfficerAvatar
                          officerId={transaction.officers.id}
                          name={transaction.officers.name}
                          size="xs"
                        />
                        <span>{transaction.officers.name}</span>
                      </Link>
                      <span className={styles.pointReason}>
                        {transaction.events ? (
                          !transaction.events.deleted_at &&
                          (!selectedPeriod ||
                            !transaction.events.event_date ||
                            (transaction.events.event_date >=
                              selectedPeriod.starts_on &&
                              transaction.events.event_date <=
                                selectedPeriod.ends_on)) ? (
                            <Link
                              href={
                                `/events/${transaction.events.id}${periodHref}` as Route
                              }
                            >
                              {transaction.events.name}
                            </Link>
                          ) : (
                            <span>{transaction.events.name}</span>
                          )
                        ) : transaction.tasks ? (
                          !transaction.tasks.removed_at &&
                          (!selectedPeriod ||
                            !transaction.tasks.due_date ||
                            (transaction.tasks.due_date >=
                              selectedPeriod.starts_on &&
                              transaction.tasks.due_date <=
                                selectedPeriod.ends_on)) ? (
                            <Link
                              href={
                                `/tasks/${transaction.tasks.id}${periodHref}` as Route
                              }
                            >
                              {transaction.tasks.title}
                            </Link>
                          ) : (
                            <span>{transaction.tasks.title}</span>
                          )
                        ) : (
                          transaction.reason
                        )}
                      </span>
                    </span>
                    <span className={styles.pointRight}>
                      <strong
                        className={`${styles.pointAmount} ${transaction.points < 0 ? styles.negativeText : styles.positiveText}`}
                      >
                        <PointValue value={transaction.points} />
                      </strong>
                      <time dateTime={transaction.created_at}>
                        {formatDate(transaction.created_at)}
                      </time>
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}

function MetricCard({
  label,
  value,
  href,
  icon,
}: {
  label: string;
  value: ReactNode;
  href?: Route;
  icon?: ReactNode;
}) {
  const header = (
    <dt
      className={`${styles.metricLabel} flex items-center justify-between gap-2`}
    >
      <span className="inline-flex items-center gap-1.5">
        {icon && <span className="text-subtle">{icon}</span>}
        <span>{label}</span>
      </span>
      {href && (
        <ArrowUpRight
          size={13}
          aria-hidden="true"
          className="text-subtle opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
        />
      )}
    </dt>
  );
  if (href) {
    return (
      <div className={styles.metricCard}>
        <Link href={href} className={`${styles.metricCardLink} group`}>
          {header}
          <dd className={styles.metricValue}>{value}</dd>
        </Link>
      </div>
    );
  }
  return (
    <div className={styles.metricCard}>
      {header}
      <dd className={styles.metricValue}>{value}</dd>
    </div>
  );
}
