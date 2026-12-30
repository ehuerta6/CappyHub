import { withReturnTo } from "@/lib/return-context";
import { IntentLink } from "@/components/ui/intent-link";
import type { Tables } from "@/lib/database.types";
import { formatCalendarDate, formatDate } from "@/lib/presentation";
import { OfficerAvatar } from "@/components/officers/officer-avatar";
import { CappyEmptyState } from "@/components/mascot/cappy-mascot";
import {
  AwardTypeBadge,
  PointValue,
  StatusBadge,
  TableFrame,
} from "@/components/ui";
import PointActions, {
  PrematureParticipationConfirmation,
} from "./point-actions";
import { PointHistoryAmount, PointHistoryState } from "./point-history-state";

type HistoryRow = Pick<
  Tables<"point_history">,
  | "activity_date"
  | "award_type"
  | "created_by"
  | "created_by_name"
  | "event_id"
  | "event_name"
  | "id"
  | "officer_id"
  | "officer_name"
  | "participation_attendance_withdrawn"
  | "participation_schedule_suspended"
  | "participation_superseded_at"
  | "points"
  | "premature_confirmation_available"
  | "reason"
  | "removed_at"
  | "removed_by_name"
  | "task_id"
  | "task_title"
>;

function OfficerLink({
  transaction,
  returnTo,
}: {
  transaction: HistoryRow;
  returnTo?: string;
}) {
  if (!transaction.officer_id) {
    return (
      <span className="text-sm font-medium text-foreground">
        {transaction.officer_name}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-2">
      <OfficerAvatar
        officerId={transaction.officer_id}
        name={transaction.officer_name ?? "Officer"}
        size="xs"
      />
      <IntentLink
        href={withReturnTo(`/officers/${transaction.officer_id}`, returnTo)}
        className="text-sm font-medium text-foreground"
      >
        {transaction.officer_name}
      </IntentLink>
    </span>
  );
}

function TransactionSource({
  transaction,
  returnTo,
}: {
  transaction: HistoryRow;
  returnTo?: string;
}) {
  if (transaction.event_id)
    return (
      <IntentLink
        href={withReturnTo(`/events/${transaction.event_id}`, returnTo)}
        className="break-words text-xs font-medium text-secondary"
      >
        {transaction.event_name}
      </IntentLink>
    );
  if (transaction.task_id)
    return (
      <IntentLink
        href={withReturnTo(`/tasks/${transaction.task_id}`, returnTo)}
        className="break-words text-xs font-medium text-secondary"
      >
        {transaction.task_title}
      </IntentLink>
    );
  return <span className="text-xs text-subtle">—</span>;
}

function actorName(transaction: HistoryRow) {
  return (
    transaction.created_by_name ??
    (transaction.created_by ? "Unlinked account" : "System")
  );
}

export default function HistoryTable({
  returnTo,
  transactions,
  isAdmin,
  canMutate = isAdmin,
  emptyMessage,
  hasFilters = false,
}: {
  returnTo?: string;
  transactions: HistoryRow[];
  isAdmin: boolean;
  canMutate?: boolean;
  emptyMessage: string;
  hasFilters?: boolean;
}) {
  if (!transactions.length) {
    return (
      <CappyEmptyState
        scene={hasFilters ? "detective" : "trophy"}
        role="status"
        title={emptyMessage}
        description={
          hasFilters
            ? "Try clearing or adjusting one of your filters."
            : undefined
        }
      />
    );
  }
  return (
    <TableFrame compact label="Point history">
      <PointHistoryState
        initialAmounts={transactions.flatMap((transaction) =>
          transaction.id == null
            ? []
            : [
                {
                  transactionId: transaction.id,
                  points: transaction.points ?? 0,
                },
              ],
        )}
      >
        <table className="point-history-table">
          <thead>
            <tr>
              <th scope="col">Officer</th>
              <th scope="col">Event / task</th>
              <th scope="col">Reason</th>
              <th scope="col" className="text-right">
                Points
              </th>
              <th scope="col">Type</th>
              <th scope="col">Activity date</th>
              {isAdmin && <th scope="col">Actor / status</th>}
              {canMutate && (
                <th scope="col" className="text-right">
                  Action
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {transactions.map((transaction) => (
              <tr key={transaction.id}>
                <td className="min-w-[11rem]">
                  <OfficerLink transaction={transaction} returnTo={returnTo} />
                </td>
                <td className="min-w-[8.5rem]">
                  <TransactionSource
                    transaction={transaction}
                    returnTo={returnTo}
                  />
                </td>
                <td className="max-w-[20rem] break-words text-xs leading-snug text-muted">
                  {transaction.reason}
                </td>
                <td className="whitespace-nowrap text-right text-sm font-semibold tabular-nums">
                  {transaction.id == null ? (
                    <PointValue value={transaction.points ?? 0} />
                  ) : (
                    <PointHistoryAmount
                      transactionId={transaction.id}
                      fallback={transaction.points ?? 0}
                    />
                  )}
                </td>
                <td className="whitespace-nowrap">
                  <AwardTypeBadge type={transaction.award_type ?? ""} />
                </td>
                <td className="whitespace-nowrap text-xs tabular-nums text-muted">
                  {transaction.activity_date
                    ? formatCalendarDate(transaction.activity_date)
                    : "—"}
                </td>
                {isAdmin && (
                  <td className="text-xs text-muted">
                    <div className="whitespace-nowrap font-medium text-secondary">
                      {actorName(transaction)}
                    </div>
                    {transaction.removed_at && (
                      <div className="mt-1 space-y-1">
                        {transaction.participation_attendance_withdrawn ? (
                          <>
                            <StatusBadge status="removed" />
                            <div>
                              Excluded from totals until attendance is confirmed
                              again and the Event has ended.
                            </div>
                          </>
                        ) : transaction.participation_schedule_suspended ? (
                          <>
                            <StatusBadge status="suspended" />
                            <div>
                              Temporarily excluded from totals; eligible credit
                              is reconciled after the corrected Event ends.
                            </div>
                          </>
                        ) : (
                          <>
                            <StatusBadge status="removed" />
                            <div>
                              Removed by{" "}
                              {transaction.removed_by_name ??
                                "Unlinked account"}
                            </div>
                          </>
                        )}
                        <div className="tabular-nums">
                          {formatDate(transaction.removed_at)}
                        </div>
                      </div>
                    )}
                  </td>
                )}
                {canMutate && (
                  <td className="min-w-0">
                    {transaction.id &&
                      transaction.premature_confirmation_available && (
                        <PrematureParticipationConfirmation
                          transactionId={transaction.id}
                        />
                      )}
                    {transaction.participation_superseded_at && (
                      <span className="text-xs text-muted">
                        Confirmed premature; history preserved
                      </span>
                    )}
                    {transaction.id && !transaction.removed_at && (
                      <PointActions
                        transactionId={transaction.id}
                        points={transaction.points ?? 0}
                      />
                    )}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </PointHistoryState>
    </TableFrame>
  );
}
