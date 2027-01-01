# Warning workflow

**Status:** Period attribution and permanent deletion implemented in this branch.

**Actors:** Admins create, correct, delete, and review Warnings; Officers see eligible Warnings on their own profiles; historical approvers remain relevant only for legacy records.

Admins create effective Warnings and may correct reasons. New records do not wait for leadership votes. Older pending/rejected statuses and approval assignments remain visible where needed for historical compatibility; an edit does not convert those records into approved Warnings. Authorized deletion is permanent. The approved sources are [Warnings](../../docs/product/warnings.md), [Administration and audit history](../../docs/product/administration-audit.md), and decisions for [#335 and #336](../../docs/product/planned-accepted.md).

Under [#417](https://github.com/ehuerta6/CappyHub/issues/417), thresholds and groups use the same [period context](academic-periods.md). Groups of three active Negative Points in one period can create an Automatic Warning linked to those transactions. Removing the linked Warning removes its linked Negative Points; removing a linked Negative Point removes the Warning while preserving the other transactions. Eligible groups can use a newly freed slot. Manual Warnings do not change Points. Warnings connect to Officer profiles and review decisions but do not control Officer access automatically. Three active Warnings flag the Officer for Admin review; they do not deactivate the Officer. Keep warning counts, Officer lifecycle and account authorization distinct (see [Officers](officers.md) and [Identity and access](identity-access.md)).

Implementation evidence: [Warning actions](../../app/%28protected%29/officers/warning-actions.ts), [Negative Points and Automatic Warnings migration](../../supabase/migrations/20261108000000_negative_points_automatic_warnings.sql), [permanent deletion migration](../../supabase/migrations/20261231060000_permanent_point_warning_delete.sql), [legacy lifecycle migration](../../supabase/migrations/20260929041159_warning_lifecycle.sql), and [database tests](../../supabase/tests/database/negative_points_automatic_warnings.test.sql). The retirement of the everyday approval workflow did not erase historical rows.

**Aliases:** discipline, warning, threshold, active warning, Automatic Warning, Negative Points, pending/rejected legacy approval, Void, delete, Admin review.
