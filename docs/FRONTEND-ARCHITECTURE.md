# Frontend architecture

## Runtime

- Next.js App Router with React and TypeScript.
- `app/page.tsx` composes the theme and demo-data providers around `RecallDashboard`.
- `components/recall-dashboard.tsx` owns shell navigation, the dashboard overview and command routing.
- `components/recall-workspaces.tsx` is a compact composition layer for global create/edit journeys and navigation state.
- `components/workspaces/` groups workspace screens by customer operations, intelligence, and settings; reusable primitives live in `shared.tsx`.
- `app/globals.css` is an ordered import manifest; the `styles/` directory splits the visual system into smaller cascade-preserving modules.
- `components/demo-data-provider.tsx` is the local demonstration state boundary.
- `lib/` contains pure calculations, state-transition rules, validation, import/export and continuity scoring.

## State ownership

| State | Owner | Persistence |
|---|---|---|
| Demo customers, cases, commitments | DemoDataProvider | Browser storage where available |
| Theme | ThemeProvider | Browser preference |
| Profile and settings | Settings workspace | Browser storage where available |
| Current module and open dialogs | RecallDashboard / workspace | In-memory UI state |
| Cloud authentication and tenant records | Separate backend | Server-managed session and database |
| Hindsight memories | Separate backend + Hindsight | Provider and tenant-scoped database |

Local state is not presented as durable cloud state. The interface labels local/demo activity and separately describes the cloud connection.

## Workspace map

1. Command Centre — current operational view and derived metrics.
2. Customers — customer records and detail context.
3. Support Inbox — cases, filters and case review.
4. Continuity Graph — relationships between customers, interactions, commitments and evidence.
5. Promise Ledger — candidate promises, approval and due-date tracking.
6. Resolution Intelligence — proof-level and evidence inspection.
7. Contradiction Watch — conflict review with rationale and source controls.
8. AI Copilot — local, deterministic response demonstration with context.
9. Memory Explorer — backend-mediated Hindsight status/retain/recall interface.
10. Memory Impact Lab — bounded retrieval coverage demonstration and evaluation notes.
11. Voice Intelligence — synthetic transcript and browser speech preview.
12. Analytics — derived workspace metrics and operational trends.
13. Security & Audit — local demonstration event history and policy context.
14. Workflow Studio — editable workflow demonstration.
15. Settings — profile, appearance, preferences, local data management and cloud integration.

The product describes this as 13 core workspaces plus Command Centre and Settings; the navigation labels are preserved for continuity with the earlier Alpha 9 release.

## Engineering conventions

- Keep domain calculations in pure `lib/` modules rather than inside JSX.
- Treat imported JSON as untrusted input; validate the entire graph before replacing local state.
- Keep tenant authorization, authentication, audit writes and provider credentials server-side.
- Keep visualizations tied to derived records; do not add invented values to dashboards.
- Every visible control should have an action, be a submit control, or be explicitly disabled.
- Preserve keyboard focus indicators and reduced-motion behavior.
