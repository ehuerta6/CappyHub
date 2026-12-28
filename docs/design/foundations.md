# Design foundations

## Purpose and product scope

Cappy Hub is the Coding Interview Club's internal administrative application. It is a desktop-first working tool for existing Officer, Event, Task, Calendar, Points, and Admin workflows. The Dashboard summarizes club activity rather than introducing a separate analytics system.

The repository is the authority for what currently exists. This guide is the authority for its visual direction. Keep those roles distinct: visual guidance never changes requirements, permissions, records, or business rules by itself.

### Existing UI inventory

| Surface            | Route                                                    | Existing responsibility                                                                                |
| ------------------ | -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Dashboard          | `/`                                                      | Club summary, personal points, action items, upcoming Events, and recent point activity.               |
| Events             | `/events`                                                | Find Events, review participation groups, and use eligible signup actions.                             |
| Event detail       | `/events/[id]`                                           | Review an Event, participation, related Tasks, and its point history.                                  |
| Create/edit Event  | `/events/new`, `/events/[id]/edit`                       | Maintain Event details and existing recurrence controls.                                               |
| Tasks              | `/tasks`                                                 | Find assigned and available Tasks and use eligible assignment actions.                                 |
| Task detail        | `/tasks/[id]`                                            | Review a Task, its assignments, completion, linked Events, and existing recurrence actions.            |
| Create/edit Task   | `/tasks/new`, `/tasks/[id]/edit`                         | Maintain Task details and existing recurrence controls.                                                |
| Calendar           | `/calendar`                                              | View existing Events and Task due dates with visibility controls.                                      |
| Officers           | `/officers`, `/officers?view=activity`                   | Search and filter the Officer directory (`All officers`, `Activity`, `My branch`, `3+ warnings`).      |
| Officer detail     | `/officers/[id]`                                         | Review a profile, related work, and available Officer sections.                                        |
| Add/edit Officer   | `/officers/new`, `/officers/[id]/edit`                   | Maintain Officer record fields and branch assignments.                                                 |
| Officer catalogs   | `/officers/catalogs`                                     | Maintain existing positions, branches, Event Types, Task Types, reusable locations, and Cappy Phrases. |
| Points             | `/points`, `/points?view=history`                        | View period ranking and history; Admins can use the existing adjustment entry when permitted.          |
| Admin & System Log | `/admin`, `/admin/periods`, `/system-log`                | Reach existing administration areas, manage academic periods, and inspect the Admin-only audit trail.  |
| Public check-in    | `/check-in/[token]`                                      | Public Member Event check-in surface with dynamic Open Graph preview metadata.                         |
| Login and recovery | `/login`, `/access-denied`, error and not-found surfaces | Sign in, explain access or loading problems, and provide existing recovery actions.                    |

Admin-only destinations and mutation controls remain subject to server-enforced authorization. The UI must reflect those permissions, but hiding a control is never an authorization boundary. See the product specification for exact role rules.

## Design direction

Cappy Hub is a calm, capable utility. Its foundation is monochrome, its primary accent is the blue already used by Calendar, and semantic colors distinguish real statuses and outcomes. The CIC logo and Geist typeface keep it recognizable. Hierarchy comes from typography, alignment, and purposeful spacing before decoration.

- Keep the canvas and main surfaces black/white/gray in both themes; theme changes affect tokens, not component structure or behavior.
- Use blue for navigation selection, focus, current-period identity, and informative states. Use other colors only for meaningful semantic states.
- Spend emphasis on the page title, primary action, current selection, and record state. Keep ordinary metadata quiet.
- Use the available desktop width while maintaining a shared page edge and a comfortable reading width for forms and records.
- Prefer purposeful panels, grouped fields, and useful tables over decorative cards or oversized page chrome.
- Reuse components and tokens so a shared control has the same geometry and interaction everywhere.

## Design review lens

Each page and named section should have one primary job. Use these questions when designing or reviewing it:

- **Purpose:** Does every visible element support the task, hierarchy, or a meaningful brand detail?
- **Agency:** Can people tell what an action does and what state the system is in? Can they recover through an existing path?
- **Responsibility:** Does the UI reflect actual permissions and server results? Never imply data, synchronization, access, or reversibility that is not real.
- **Role composition:** When a role lacks an action, does the remaining content use the available space well instead of leaving an empty column?
- **Familiarity:** Do navigation, back links, headers, tables, filters, forms, statuses, confirmation, and feedback follow shared patterns?
- **Flexibility:** Do realistic laptop widths, long names, long titles, many rows, multiple branches, browser zoom, keyboard use, and both themes remain understandable?
- **Simplicity:** Can a redundant label, status, border, heading, icon, or container be removed without losing clarity?
- **Craft:** Are spacing, alignment, wording, empty states, focus, pending states, and visual rhythm intentional?

Review in this order: accessibility and correctness; workflow familiarity; information hierarchy; interaction feedback; visual craft and CIC identity; final polish.

## Color system

Use semantic tokens from `app/globals.css`. Do not hard-code route-specific palettes.

| Role           | Dark theme | Light theme | Use                                                         |
| -------------- | ---------- | ----------- | ----------------------------------------------------------- |
| Background     | `#09090b`  | `#fafafa`   | Application canvas                                          |
| Surface        | `#111113`  | `#ffffff`   | Dialogs, grouped panels, and primary input surfaces         |
| Muted surface  | `#18181b`  | `#f4f4f5`   | Inputs, quiet controls, and secondary rows                  |
| Foreground     | `#f4f4f5`  | `#18181b`   | Primary text                                                |
| Secondary text | `#d4d4d8`  | `#3f3f46`   | Labels and controls                                         |
| Muted text     | `#a1a1aa`  | `#52525b`   | Descriptions and supporting metadata                        |
| Border         | `#27272a`  | `#e4e4e7`   | Separators and component boundaries                         |
| Brand / info   | `#a6c5df`  | `#315f82`   | Calendar identity, selection, focus, and informative states |
| Success        | `#91c6a0`  | `#286443`   | Earned points and successful outcomes                       |
| Warning        | `#fbbf24`  | `#a16207`   | Attention needed or time-sensitive state                    |
| Danger         | `#e0a29a`  | `#a7463c`   | Errors, removals, and destructive meaning                   |
| Teal           | `#8ac4b4`  | `#25675d`   | Existing secondary positive category accents                |
| Violet         | `#c4b5fd`  | `#6d28d9`   | Archived or deleted record states                           |

Keep surfaces monochrome. Pair color with text or an icon so state is never communicated by color alone. Light and dark themes use the same components and status meanings; check contrast in both.

## Design system glossary (mandatory reference)

**Following these standards is mandatory for every UI and UX change in Cappy Hub.** Maximize reuse of shared primitives and tokens; do not introduce raw, unstyled markup, one-off text sizes, or hardcoded palettes.

### Typography scale and hierarchy

| Element / role                      | Mandatory classes / tokens                                                                             | Rules & notes                                                                                                                              |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Page title (`h1`)                   | `PageHeader` (`text-2xl` / `1.5rem`, `font-bold`, `tracking-tight`, `text-foreground`)                 | One per page, with slim blue left rule and bottom divider.                                                                                 |
| Section heading (`h2`)              | `SectionHeading` (`text-base` `font-semibold text-foreground`, optional `text-xs text-muted` subtitle) | Pairs with a subtle `15px` `text-subtle` Lucide icon or the small blue dot.                                                                |
| KPI figure                          | `text-2xl font-semibold tracking-tight tabular-nums text-foreground`                                   | Use `text-success`, `text-danger`, or `text-warning` only for signed net or alert totals.                                                  |
| KPI label & caption                 | Label: `text-xs font-medium text-muted` (sentence case); caption: `text-xs text-muted`                 | Pair label with a `14px` (`h-3.5 w-3.5`) `text-subtle` Lucide icon on the left. Never use uppercase KPI headers or `text-[11px]` captions. |
| Primary body & table cells          | `text-sm` (`14px`) `text-foreground`                                                                   | Use `font-medium` for entity titles/names and regular weight for descriptions/reasons.                                                     |
| Secondary metadata, labels & tabs   | `text-xs` (`12px`) `text-muted` (or `text-secondary` for interactive labels)                           | Applies to helper text, timestamps, filter labels, captions, and tab text. **No arbitrary `text-[11px]` drift.**                           |
| Table headers (`th`) & status pills | `0.6875rem` (`11px`) uppercase `tracking-wide` (`th`) or `.status-badge` pill text                     | Reserve `11px` strictly for table column headers and `.status-badge` pills.                                                                |

### Font, color, icon, radius, and spacing rules

- **Fonts & numerals:** Use Geist Sans for all interface copy and Geist Mono (`font-mono` / `var(--font-geist-mono)`) strictly for fixed-width technical values (HEX/RGB color inputs, raw audit payloads, code/identifiers). Always apply `tabular-nums` to KPI values, point totals, counts, percentages, ranks, and dates.
- **Semantic colors:** Always use CSS variable tokens (`foreground`, `secondary`, `muted`, `subtle`, `brand`, `success`, `warning`, `danger`, `teal`, `violet`, `surface`, `surface-muted`, `border`). Never use raw Tailwind palette classes (`text-zinc-*`, `bg-blue-*`, etc.) except on intentional high-contrast print/projector surfaces such as white QR check-in cards.
- **Iconography:** Use Lucide icons at `14px`–`15px` (`h-3.5 w-3.5` / `h-[15px] w-[15px]`) in `text-subtle` with `aria-hidden="true"` on `ViewTabs`, `SectionHeading`, KPI labels, and view switchers. Keep icons quiet visual anchors, never loud decorative badges.
- **Border radius:** `0.5rem` (`rounded-lg`) for cards, panels, dialogs, popup surfaces, and `.segmented-control` tracks; `0.375rem` (`rounded-md`) for inputs, buttons, `CatalogValueBadge` tags, segments, and popup options; `rounded-full` for passive status pills (`Badge`, `StatusBadge`, `AwardTypeBadge`), `FilterPill` chips, and avatars.
- **Filter bar & control alignment:** Inside `.list-filter-bar`, text inputs, `<select>`, `SearchableSelect`, and the `Apply filters` button share a flush `min-height: 2.65rem`. `SearchableSelect` uses `flex min-w-0 flex-col gap-1.5` so its hidden form input never introduces phantom vertical offset.
- **Spacing & density:** Keep `space-y-5` between major page sections, `p-4` or `p-5` on standard cards and KPI tiles, and `px-4 py-3.5` on standard table cells (`px-3 py-2` on compact detail tables). Prefer compact single-line table rows over stacked pill clutter.
- **Scrolling:** Use natural document scrolling for long pages instead of in-page detail pagination or nested scrolling regions, paired with `ScrollToTop` on long lists and detail views.

## Application frame and navigation

On desktop (1024 CSS pixels and wider), the shell owns the horizontal gutters. Leave 24px per side through 1279px and 36px from 1280px, with no additional page padding inside those gutters. Keep the existing centered width limits for forms and records. Use 16px vertical and 20px horizontal padding on desktop form fieldsets. Compact table body cells use 8px vertical and 12px horizontal padding. Events retains its narrower 0.55rem horizontal padding to make room for row actions.

The protected application uses a fixed desktop left sidebar (`SiteNavigation`) with the existing CIC mark and Cappy Hub name, icon-paired navigation links (Dashboard, Events, Tasks, Calendar, Officers, Points, and Admin when authorized), the notification bell popover, theme toggle, academic-period selector, clickable self-profile account link, and Sign out. On narrow viewports, the shell collapses into a compact top bar with a Menu toggle for account and period controls. The selected destination uses the Calendar blue accent and `aria-current="page"`.

Navigation and utility controls share height, padding, border, radius, text weight, hover, disabled, and keyboard-focus treatments. Do not add a second header or navigation treatment to an individual page.

Every protected page renders inside the shared content area with `PageHeader` for a title, a short description when helpful, and an action where one exists. `PageHeader` uses the slim blue left rule and bottom divider. Historical academic periods surface the shared read-only banner (`HistoricalPeriodBanner`).

Use the shared width rules: main work areas up to `108rem` with consistent horizontal padding; forms up to `76rem`; record details up to `92rem` when their information benefits from extra columns. Keep the page aligned to the same left and right edge.

Contextual return links use `ContextualBackLink`, including its shared arrow, spacing, focus state, and safe return context. Avoid plain text “Back to …” links with a separate visual treatment.
