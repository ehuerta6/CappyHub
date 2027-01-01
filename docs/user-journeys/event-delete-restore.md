# Permanently deleting Events and linked Points

1. An authorized Event manager opens an Event in a writable period or outside the configured periods and chooses **Delete**. For a recurring Event, the manager selects one occurrence, this and following occurrences, or the entire series.
2. The manager reviews the named occurrences, signups, shifts, Member check-ins, linked Points and Task links. Cancel or Escape closes the dialog. Typing `DELETE` enables the final button without submitting the form.
3. On confirmation, the database checks authority and period eligibility for every occurrence and recomputes the impact under lock. If the impact changed, the manager must review again. A failed check leaves all records unchanged.
4. A successful transaction removes the occurrences and owned records. Officers, independent Tasks and their awards remain. The audit entry records the affected IDs. There is no Restore action.
5. When the Google Calendar mirror is enabled, the server removes the affected external entries after commit. If cleanup fails, an authorized manager can retry the removal from **Google Calendar needs attention** in Events.

Cancellation is a separate reversible action. The migration leaves legacy archived and logically deleted rows intact.

See [Events](../product/events.md), [authorization](../product/authorization.md), [recurrence](../product/recurrence-lifecycles.md) and [Google Calendar recovery](../google-calendar.md).
