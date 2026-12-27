# Audit and provenance

**Status:** Audit records, trusted writers, and the Admin-only **System log** viewer (`/system-log`, linked from `/admin`) are implemented in the repository. (The legacy System Log page was previously retired under [Issue #367 / PR #372](https://github.com/ehuerta6/cappy-hub/pull/372) and later replaced by the harmonized Admin-only viewer.) Repository evidence does not establish production deployment.

**Actors:** Trusted server/database writers record mutations; Admins inspect the immutable audit trail via `/system-log` and rely on provenance when reviewing authorized corrections and lifecycle changes.

**Slice boundary:** Covers audit storage, attribution, and the read-only Admin System Log viewer shared across domains; domain workflows own their mutation rules.

Audit is a cross-cutting record of meaningful changes: actor, target, context, and time preserve accountability and explain corrections, lifecycle transitions, and derived Point provenance. The Admin-only `/system-log` page (`app/(protected)/system-log/page.tsx`, `system-log-client.tsx`, `lib/audit-log.ts`) provides read-only inspection of `audit_logs` with 24h/7d/total counts, search/actor/timeframe/category filters, day-grouped entries in America/Denver time, batched entity name enrichment (Events, Tasks, Officers, Point transactions), and expandable metadata details. Non-Admins are denied access at the server boundary.

Treat deactivation, recoverable catalog retirement, Warning void/delete, and Point corrections as domain operations that preserve history and relationships; audit evidence complements each vertical slice but does not replace its product contract. Read [Administration and audit history](../../docs/product/administration-audit.md) and [Authorization and trusted boundaries](../../docs/product/authorization.md) for canonical expectations.

Implementation evidence: [System log route](../../app/%28protected%29/system-log/page.tsx), [System log client](../../app/%28protected%29/system-log/system-log-client.tsx), [audit log helpers](../../lib/audit-log.ts), [audit migration](../../supabase/migrations/20260928143748_audit_system_log.sql), [stable Officer actor attribution](../../supabase/migrations/20261003214231_stable_officer_actor_attribution.sql), [mutable Point actor attribution](../../supabase/migrations/20261003223000_resync_mutable_point_actor_attribution.sql), [audit/System Log database tests](../../supabase/tests/database/audit_system_log.test.sql), [audit-log unit tests](../../tests/audit-log.test.ts), and [System Log route tests](../../tests/system-log-route.test.ts).

**Aliases:** audit log, System log, provenance, actor attribution, mutation history, history preservation.
