# Alpha 9 frontend judge-readiness matrix

**Release:** 2.0.0-alpha.18\
**Scope:** Existing frontend evidence plus current cloud-backend implementation status\
**Goal:** Prepare credible evidence for a high-scoring hackathon demonstration. This document does not assign or guarantee a judge score.

## Evaluation evidence

| Evaluation area | Evidence present in this frontend | Evidence still required |
|---|---|---|
| Innovation and core intelligence | 13 domain workspaces; continuity graph; evidence/proof ladder; commitments; contradiction review; source-linked continuity briefs; explainable demo Copilot; derived operational signals | Browser walkthrough proving each journey; live model/Hindsight functionality remains a separately implemented backend concern |
| Hindsight experience | Memory Explorer and Memory Impact Lab interfaces; explicit API boundary; missing-provider and provider-error states are surfaced rather than fabricated | Configure the included Hindsight backend; verify retain, cross-session recall, tenant scoping, provenance and recovery with real provider responses |
| Technical implementation | Strict TypeScript settings; modular workspace and CSS architecture; source/import/export checks; 310-handler interaction scan and 29 security-policy cases plus 39 API-validation, 28 idempotency/worker and 10 Hindsight content-safety cases; domain regression suite; 43 authored browser scenarios | Dependency-backed full application typecheck, production build, dependency audit and executed Playwright tests |
| UI/UX and design | Shared design tokens; responsive styling; light/dark/system themes; semantic landmarks; readable typography layer; 34 checked light/dark theme text-token pairs; keyboard-managed mobile drawer | Real browser visual review on desktop/tablet/mobile; 320px and 200% zoom; rendered-state contrast and screen-reader testing |
| Accessibility and interaction | 182 named buttons; 81 labelled native fields; 15 submit handlers; zero detected empty/no-op callbacks; Escape/focus containment/return in mobile drawer; skip-link and command-palette keyboard scenarios | Run axe or equivalent on every workspace, keyboard-only and screen-reader walkthroughs, and verify actual focus/contrast in browsers |
| Real-world impact | Customer continuity, support cases, decisions, commitments, evidence, audit and workflow demonstrations using connected sample domain data | Complete the remaining workspace APIs, verify tenant isolation against Supabase and conduct a realistic user pilot |

## Recent engineering corrections

- Deadline metrics and activity series now receive a live timestamp, refreshed every minute and when the tab becomes visible. This fixes the prior case where a render-only timer did not invalidate memoized deadline calculations.
- The mobile drawer is hidden from keyboard/assistive navigation while closed; when open, it takes focus, contains Tab navigation, closes on Escape, locks background scrolling and restores focus to its trigger.
- The create-case shortcut is now `Alt+Shift+N`, avoiding a conflict with the common browser `Ctrl/Cmd+Shift+N` private-window shortcut.
- Light and dark semantic text tokens pass a static 4.5:1 contrast matrix across 34 selected token pairs; the minimum is 4.57:1. This is not a rendered page-level WCAG audit.

## Recommended live demonstration sequence

1. Start in Command Centre and explain that headline metrics are derived from shared browser-local sample records.
2. Open a customer and trace related cases and commitments through Continuity Graph.
3. Add a support interaction and record a troubleshooting attempt in Support Inbox.
4. Review a promise in Promise Ledger and demonstrate named human approval/rejection.
5. Open Resolution Intelligence and show that outcome verification requires a confirmer and an evidence source.
6. Open Contradiction Watch and demonstrate reasoned review rather than silently closing a conflict.
7. Use the command palette with keyboard navigation; open mobile navigation and demonstrate focus containment and Escape close.
8. Show Memory Explorer and Hindsight API boundaries honestly; do not present local preview data as live provider memory.

## Release gate

This package provides source-level and domain-test evidence. The 43 Playwright scenarios are authored but **not executed** in the current packaging environment. Before a judged demo, run `pnpm check:frontend` in a clean dependency-complete environment, resolve all browser failures, complete accessibility checks and demonstrate the separate backend where the scoring rubric expects live AI or provider functionality. A target score must never be represented as a measured result.
