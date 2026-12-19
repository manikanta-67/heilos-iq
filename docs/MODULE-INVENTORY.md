# Frontend module inventory

| Module | Primary UI | Main responsibility |
|---|---|---|
| Command Centre | `components/recall-dashboard.tsx` | Navigation, overview metrics, activity and global command palette |
| Customers | `components/workspaces/customers-inbox.tsx` | Customer browse, detail, create and update workflows |
| Support Inbox | `components/workspaces/customers-inbox.tsx` | Cases, conversations, statuses and continuity briefs |
| Continuity Graph | `components/workspaces/operations.tsx`, `lib/continuity-graph.ts` | Relationship graph from linked sample records |
| Promise Ledger | `components/workspaces/operations.tsx`, `lib/commitment-logic.ts` | Due dates, approval and commitment integrity |
| Resolution Intelligence | `components/charts/proof-distribution-chart.tsx` | Evidence maturity and proof-level analysis |
| Contradiction Watch | `components/workspaces/operations.tsx`, `lib/contradiction-review.ts` | Reasoned conflict review and source references |
| AI Copilot | `components/workspaces/intelligence.tsx`, `lib/demo-assistant.ts` | Deterministic, locally grounded demo responses |
| Memory Explorer | `components/hindsight-memory-workspace.tsx` | Backend-mediated Hindsight connection/retain/recall interface |
| Memory Impact Lab | `components/workspaces/intelligence.tsx`, `lib/memory-impact.ts` | Bounded retrieval coverage demonstration |
| Voice Intelligence | `components/workspaces/intelligence.tsx` | Synthetic transcript and browser speech preview |
| Analytics | `components/workspaces/intelligence.tsx`, `lib/analytics.ts` | Data-derived operational trends |
| Security & Audit | `components/workspaces/intelligence.tsx`, `lib/audit.ts` | Browser-local demo activity and security context |
| Workflow Studio | `components/workflow-studio.tsx`, `lib/workflow-studio.ts` | Typed local policy authoring and dry-run preview |
| Settings | `components/workspaces/settings.tsx` | Profile, appearance, preferences, local data and backend connection entry |

Workspace screens are separated by product domain under `components/workspaces/`. Shared primitives and workspace metadata live in `shared.tsx`; `recall-workspaces.tsx` is a small composition layer that wires navigation, global create flows and the workspace modules together.
