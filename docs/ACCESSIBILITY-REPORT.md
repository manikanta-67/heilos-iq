# Frontend accessibility report — Alpha 9.12

**Status:** Source-level refinements and automated static checks included; runtime WCAG conformance still outstanding.

## Changes in this release

- Added a final typography/accessibility layer that raises compact captions and metadata to readable sizes, improves 320–520px layout behavior, and keeps text controls comfortably readable.
- Updated light-theme foreground tokens for primary, brass, sage, copper and muted text to meet 4.5:1 contrast on the surfaces checked by the automated script. Updated dark-theme semantic text colors and verified the same matrix.
- Added `scripts/verify-accessibility.cjs`, which measures 34 light/dark text-token pairs. The minimum measured contrast is 4.57:1.
- Made the closed mobile navigation drawer `visibility:hidden` within the mobile breakpoint so off-screen controls are not reachable by keyboard or assistive technology.
- Added focus containment, Escape handling, background scroll locking and trigger-focus restoration for the open drawer.
- Set coarse-pointer controls to a 44px minimum touch target.
- Added an E2E scenario for mobile drawer focus order and return behavior, and updated the 320px navigation scenario.
- Preserved the skip link, semantic landmarks, reduced-motion handling, forced-colors refinements, command-palette keyboard navigation, button names and native form labels.

## Static audit results

- 310 event handlers scanned; no empty/no-op handlers detected by the static scanner.
- 182/182 buttons have statically detectable accessible names.
- 81/81 native form fields have an associated label or accessible name.
- 15/15 forms have explicit submit handlers.
- 34 light/dark color-token contrast pairs pass the 4.5:1 normal-text threshold; minimum 4.57:1.
- Browser tests are authored for mobile focus containment, navigation, command palette, skip link and all workspace destinations.

## Outstanding runtime verification

- Run axe or an equivalent automated accessibility scan against every workspace.
- Verify all 13 core workspaces with keyboard-only navigation.
- Check screen-reader order, dialog focus return, table headers and chart descriptions with NVDA/VoiceOver.
- Test 200% zoom and 320 CSS-pixel viewport behavior in real browsers.
- Verify color contrast on every actual rendered combination, including status pills, chart labels and hover/focus states; the token matrix is not a full page-level contrast audit.

A passing static audit is not WCAG certification. Runtime checks require the frontend dependencies and browser test environment.
