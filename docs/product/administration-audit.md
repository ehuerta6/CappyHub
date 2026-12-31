# Administration and audit history

## Admin and audit history

### Current / shipped

The Admin landing page is an Admin-only directory to the existing workflows: Officer access and warning management, Position/Branch/reusable Event location catalogs, academic period configuration, Point configuration and corrections, and the Admin-only **System log** (`/system-log`). It does not duplicate those workflows or provide a separate analytics area.

Admins may permanently delete an unreferenced custom Position, Branch, Event Type, Task Type or reusable Event location after reviewing its impact and typing `DELETE`. The database rechecks the target, current Admin and references, including historical and notification relationships. The six system Positions remain protected. Retired values and legacy unavailable records keep their original IDs and references without an ordinary Restore action. Retirement and Officer deactivation remain separate. Officers, Auth identities and Academic Periods have no new deletion permission. [Database ownership](../database/relationships.md) lists the safeguards.

Admins can choose a preset or custom six-digit HEX color for Branch, Event Type and Task Type values; the selected color stays with that catalog value and appears with its readable name in existing labels and badges. Values without a saved color use a safe slate default. The color is a reinforcing cue and is not the value's only identifier.

**Cappy Phrases** manages the Regular and Dizzy speech bubbles on the signed-out login page and protected pages. Admins can edit and permanently delete individual phrases; there is no Deleted values view or Restore action. The public reader (`get_active_cappy_phrases`) returns only active text grouped by category. Catalog records and changes require an Admin. Cappy loads the phrases once when it appears and cycles through them locally. A missing or unavailable group hides its bubble without blocking the page.

- **Add phrases** appends one or more lines to the selected group. Commas and quotes are literal text.
- **Edit all** starts with every active phrase in the group, including filtered-out entries. Omitted lines are permanently deleted. Rewriting deletes the old line and adds a new one. Reordering has no effect.
- Both editors trim lines, skip blanks and report exact duplicates within the group. Review additions, unchanged entries, skipped duplicates and permanent deletions before saving. Any removal requires typing `DELETE`. The batch commits together. If another Admin changed the group, refresh its contents and review the preserved draft again.
- **Export CSV** downloads both groups’ active phrases with their group and text. CSV is export-only.

**System Log (`/system-log`):** After the legacy System Log page was retired under #367, an Admin-only **System log** viewer linked from `/admin` provides read-only inspection of the immutable `audit_logs` trail (`lib/audit-log.ts`). It displays 24-hour, 7-day, and total loaded counts, supports search, actor, time-window, and category filters (`Officers`, `Events`, `Tasks`, `Points`, `Warnings`, `Catalogs`), groups entries by day in America/Denver time, enriches target IDs with human-readable Event, Task, Officer, and Point transaction titles, and lets Admins expand raw metadata details per entry. Non-Admins are denied access at the server boundary.

## Audit and history expectations

Meaningful mutations should retain enough context to understand what changed, who acted, which record was affected, and when. Audit rows and trusted writers remain available to the application for provenance, accountability, historical compatibility, and Admin inspection via `/system-log`. Actor attribution should refer to the Officer identity where supported and retain system attribution for scheduled processing. Routine reads and navigation are not audit events.

Logical removal, deactivation, cancellation, correction, retirement, void, and restore transitions preserve prior history rather than rewriting unrelated relationships. A correction changes the current effective data through an explicit action; it does not make the original action disappear. Historical compatibility fields and older audit event names may remain in data without defining a current workflow.
