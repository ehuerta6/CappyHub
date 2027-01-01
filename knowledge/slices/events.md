# Events

**Status:** Implemented in the repository, including [permanent deletion under #425](https://github.com/ehuerta6/CappyHub/issues/425).
**Actors:** Event managers; Officers using signup; trusted processing for participation.
**Aliases:** Event management, occurrence administration.
**Slice boundary:** Covers the canonical Event occurrence lifecycle; participation, Task workflows, series mechanics, internal Calendar, and the external mirror have dedicated slices.

## End-to-end shape

An Event is a materialized occurrence with its own schedule, Branch scope, signup roster, optional Volunteer Time Slots, and optional external resource links. Event managers create or edit it through `/events`; Officers use the same canonical Event record to sign up or leave while eligible. Trusted database processing derives participation Points from confirmed signups and the occurrence schedule. Permanent deletion removes linked Points and participation records while leaving Officers and Tasks intact. Recurring Events are still individual rows governed by a series definition (see [recurrence](recurrence.md)). A successful saved Event operation also mirrors its eligible state to Google Calendar (see [Google Calendar integration](google-calendar-integration.md)).

An Event's optional Signup sheet is only a URL. The native `event_officers` roster remains authoritative; there is no sheet import/export or roster synchronization. Event detail pages include a platform-neutral **Copy details** summary action (`lib/event-summary.ts`), and public Member check-in routes (`/check-in/[token]`) expose dynamic Open Graph metadata and a generated preview image (`app/check-in/[token]/opengraph-image.tsx`). Filtered Events CSV downloads (`/api/exports/events`) and authorized manager roster CSV downloads (`/api/exports/events/[id]/roster`, UTEP email only plus Volunteer Time Slots) read from native Cappy Hub records rather than external signup sheets.

## Boundaries and status

- **Current:** ordinary Event management, signups, capacities, volunteer Time Slots, participation processing/corrections, and permanent deletion. Time Slot signups and capacity are occurrence-specific; they are not Presenter assignments.
- **Historical:** Presenter Slot and Event waitlist workflows are retired; retained rows and audit evidence do not turn them back into current Event behavior. See [historical Event workflows](historical-event-workflows.md).
- **Historical:** cancelled and archived states retain their distinct legacy meaning; they are not interchangeable with permanent deletion.

## Sources

- Canonical behavior: [Events and participation](../../docs/product/events.md), [Points](../../docs/product/points.md), [recurrence/lifecycles](../../docs/product/recurrence-lifecycles.md).
- Application: [Event actions](../../app/%28protected%29/events/actions.ts), [Event application files](../../app/%28protected%29/events/), [Time Slot actions](../../app/%28protected%29/events/time-slot-actions.ts), [Event summary helper](../../lib/event-summary.ts), [Check-in Open Graph image](../../app/check-in/%5Btoken%5D/opengraph-image.tsx).
- Database evidence: [permanent occurrence deletion](../../supabase/migrations/20261231040000_permanent_occurrence_delete.sql), [20261020120000_event_time_slots.sql](../../supabase/migrations/20261020120000_event_time_slots.sql), [20261030043612_reconcile_event_participation.sql](../../supabase/migrations/20261030043612_reconcile_event_participation.sql), [20261031000000_event_delete_restore.sql](../../supabase/migrations/20261031000000_event_delete_restore.sql), [20261019190000_remove_event_waitlist_contracts.sql](../../supabase/migrations/20261019190000_remove_event_waitlist_contracts.sql), [20261030220000_retire_presenter_slots.sql](../../supabase/migrations/20261030220000_retire_presenter_slots.sql).
- Checks: [events-actions.test.ts](../../tests/events-actions.test.ts), [event-roster-controls.test.tsx](../../tests/event-roster-controls.test.tsx), [event-time-slots.test.ts](../../tests/event-time-slots.test.ts), [event-summary.test.ts](../../tests/event-summary.test.ts), [google-calendar-sync.test.ts](../../tests/google-calendar-sync.test.ts).
- Related journey: [Event permanent deletion and Points](../../docs/user-journeys/event-delete-restore.md).
