---
version: alpha
name: DocVeil Archival Ink
description: Local-first bilingual document redaction workbench built on cool architectural stone surfaces, deep spruce ink accents, and shadcn/ui primitives.
---

# DocVeil Design System

## Overview

DocVeil (隐墨) is a 100% browser-local bilingual AI document redaction and restoration workbench. Its aesthetic direction, **Archival Ink & Seal**, pairs the calm authority of legal and editorial paper with the crisp precision of a modern engineering tool.

- **Audience & tone**: Legal teams, researchers, engineers, and everyday knowledge workers handling sensitive Chinese and English documents prior to external AI review. The interface feels calm, trustworthy, transparent, and immediate.
- **Format commitment**: As a focused utility workbench, DocVeil opens directly into the live two-pane workspace (`WorkbenchPage` / `RestorePage`) with zero marketing hero banners or decorative telemetry.
- **Zero-request privacy boundary**: Every visual choice reinforces local-only execution. Typography relies strictly on native OS system stacks rather than external font CDNs, keeping `Fetch/XHR` network traffic at zero.

## Colors

The palette is anchored in cool architectural stone neutrals, crisp white document sheets, deep carbon ink typography, and a single authoritative **Deep Spruce** (`#1B4D47`) primary accent reserved for redaction actions and active controls. Semantic colors (success green, warning amber, destructive crimson) appear exclusively for genuine verification status, model loading alerts, unmatched tokens, and destructive confirmations.

- **Primary (`#1B4D47`)**: Deep Spruce ink used for primary actions, active redaction badges, checkboxes, switches, and focus rings.
- **Secondary (`#EEF1F0`)**: Cool stone recess for segmented tab rails, subtle counters, and secondary action surfaces.
- **Neutral / Surface (`#F7F8F7` & `#FFFFFF`)**: `#F7F8F7` forms the outer workbench canvas; `#FFFFFF` forms crisp editing and review sheets separated by `1px` hairline borders (`#DFE4E2`).
- **On-Surface (`#141918` & `#52605C`)**: Deep carbon ink for primary text (`15.8:1` on white) and graphite slate for muted labels (`6.3:1` on white, meeting WCAG AA `4.5:1`).

```yaml
colors:
  primary: "#1B4D47"
  on-primary: "#FFFFFF"
  primary-hover: "#143B36"
  secondary: "#EEF1F0"
  on-secondary: "#141918"
  neutral: "#F7F8F7"
  surface: "#F7F8F7"
  on-surface: "#141918"
  on-surface-muted: "#52605C"
  surface-container: "#FFFFFF"
  surface-container-low: "#EEF1F0"
  border: "#DFE4E2"
  input-border: "#D2D9D6"
  accent: "#E6F0EE"
  on-accent: "#143B36"
  success: "#166534"
  success-subtle: "#ECFDF3"
  success-border: "#BBF7D0"
  warning: "#92400E"
  warning-subtle: "#FEFCE8"
  warning-border: "#FDE68A"
  error: "#B91C1C"
  on-error: "#FFFFFF"
  error-subtle: "#FEF2F2"
  error-border: "#FECACA"
```

## Typography

DocVeil enforces a strict **3-step typographic scale** (`16px`, `14px`, `13px`) using native CJK + Latin system UI fonts and a system monospace stack reserved exclusively for redaction placeholder tokens (such as `[人名1]` or `[PERSON_1]`) and rule wordlists. Numeric counters apply `tabular-nums` (`font-variant-numeric: tabular-nums`) so counts never jitter during live redaction updates. Zero text smaller than `13px` appears above the fold.

- **Brand & Dialog Titles (`16px` / `600`)**: Anchors the `DocVeil` wordmark, modal titles, and page headings.
- **Body & Navigation (`14px` / `400–500`)**: Governs source text, redacted preview prose, rule item titles, and primary navigation links.
- **Controls & Metadata (`13px` / `400–500`)**: Used uniformly across buttons, filter pills, badges, character counts, helper copy, and monospace tokens.

```yaml
typography:
  headline-md:
    fontFamily: ui-sans-serif, -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Segoe UI", sans-serif
    fontSize: 16px
    fontWeight: 600
    lineHeight: 1.35
    letterSpacing: -0.02em
  body-md:
    fontFamily: ui-sans-serif, -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Segoe UI", sans-serif
    fontSize: 14px
    fontWeight: 400
    lineHeight: 1.65
  body-sm:
    fontFamily: ui-sans-serif, -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Segoe UI", sans-serif
    fontSize: 13px
    fontWeight: 400
    lineHeight: 1.5
  label-md:
    fontFamily: ui-sans-serif, -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Segoe UI", sans-serif
    fontSize: 13px
    fontWeight: 500
    lineHeight: 1.25
    fontFeature: '"tnum"'
  token-mono:
    fontFamily: ui-monospace, "SF Mono", "JetBrains Mono", Menlo, Monaco, Consolas, monospace
    fontSize: 13px
    fontWeight: 500
    lineHeight: 1.4
    fontFeature: '"tnum"'
```

## Layout

The application runs inside a full-viewport (`100vh`) shell consisting of a `56px` single-line top navigation bar, an optional conditional model-status strip, and a flexible workspace area:

- **Workbench & Restore views**: Split horizontally on desktop (`lg`, 2 equal columns) with `44px` pane toolbars aligned across left and right sheets, stacking vertically on smaller viewports.
- **Rules configuration view**: Centered single-column reading container capped at `960px` with `24px` vertical section spacing and a `4px` base grid.

```yaml
spacing:
  xs: 4px
  sm: 8px
  md: 12px
  lg: 16px
  xl: 24px
  topbar-height: 56px
  toolbar-height: 44px
  max-content-width: 960px
  sm:
    columns: 1
    padding: 12px
    gap: 12px
  lg:
    columns: 2
    padding: 16px
    gap: 24px
```

## Elevation & Depth

Visual hierarchy relies on **tonal surface layering** and crisp **`1px` hairline borders** (`#DFE4E2`) rather than heavy drop shadows:

- **Base layer (`#F7F8F7`)**: Application canvas and secondary review/preview background.
- **Sheet layer (`#FFFFFF`)**: Primary editing panes, navigation header, toolbars, and rule cards.
- **Floating layer (`#FFFFFF` + `shadow-lg` / `shadow-xl`)**: Reserved strictly for transient overlays that sit above the document plane, including inline selection/edit popovers, `Dialog`, `AlertDialog`, `Sheet` drawer, `Select` menus, and copy-confirmation toasts.

## Shapes

Corner radii follow **Measured Precision** (`8px` base radius with `6px` for interactive controls and `4px` for inline redaction tokens and checkboxes), keeping buttons, inputs, and document cards cohesive without mixing overly round pills and sharp corners arbitrarily. Full capsule rounding (`9999px`) is reserved for switches, progress bars, category filter toggles, and the local-only verification status pill.

```yaml
rounded:
  none: 0px
  sm: 4px
  md: 6px
  lg: 8px
  xl: 12px
  full: 9999px
```

## Motion & Micro-interaction

Motion is brisk, understated, and strictly functional:

- **What moves**: Hover color shifts (`150ms`), checkbox/switch state transitions (`150ms`), progress bar translation (`200ms`), and dialog/sheet enter/exit transitions (`150ms–200ms`).
- **Explicit properties only**: CSS transitions target explicit properties (`color`, `background-color`, `border-color`, `opacity`, `transform`), never `transition: all`.
- **Accessibility**: `@media (prefers-reduced-motion: reduce)` collapses all durations to `0.01ms` across the entire document.

```yaml
motion:
  state-change:
    duration: 150ms
    delay: 0ms
    timingFunction: cubic-bezier(0.22, 1, 0.36, 1)
  surface-enter:
    duration: 200ms
    delay: 0ms
    timingFunction: cubic-bezier(0.22, 1, 0.36, 1)
  surface-exit:
    duration: 150ms
    delay: 0ms
    timingFunction: cubic-bezier(0.3, 0, 1, 1)
```

## Voice & Content Strategy

- **Tone of voice**: Calm, direct, and factual. State what happens locally and never use hype, exclamation marks, or promotional filler.
- **Capitalization**: Sentence case across all English labels, headings, buttons, and tooltips (e.g., `Import file`, `Copy redacted`, `Verify 100% local-only execution`).
- **Terminology**: Use consistent bilingual domain terms: `映射本` / `Vault` for stored placeholder mappings, `脱敏工作台` / `Redact` for the redaction workspace, `结果还原` / `Restore` for restoring AI replies, and `白名单` / `Whitelist` for exclusions.
- **Button and action labels**: Use concise verb phrases naming the concrete outcome (`复制脱敏文本` / `Copy Redacted`, `导出 JSON` / `Export JSON`, `确认清空` / `Confirm Clear`, `标记脱敏` / `Redact`), avoiding vague labels like `OK` or `Submit`.
- **Empty, loading, and error states**: Explain what belongs in empty containers and keep rules/dictionary mode usable immediately while the local ONNX NER model downloads. Errors name the cause directly (e.g., unsupported file format or conflicting placeholder) and offer an immediate recovery action.
- **Numbers and units**: Render all counts, byte sizes, progress percentages, and line totals with `tabular-nums` and separate values from units with a space (`12.4 KB`, `3 / 8`).

## Components

Canonical interactive primitives are implemented in React + Tailwind CSS v4 on top of Radix UI primitives inside `src/components/ui/`:

- **Buttons** (`@src/components/ui/button.tsx`) — `button-primary`, `button-secondary`, `button-outline`, `button-ghost`, `button-destructive`
- **Badges** (`@src/components/ui/badge.tsx`) — `badge-default`, `badge-success`, `badge-warning`, `badge-destructive`
- **Inputs & Textareas** (`@src/components/ui/input.tsx`, `@src/components/ui/textarea.tsx`) — `input-default`, `textarea-default`
- **Selection Controls** (`@src/components/ui/checkbox.tsx`, `@src/components/ui/switch.tsx`, `@src/components/ui/select.tsx`, `@src/components/ui/tabs.tsx`)
- **Overlays & Feedback** (`@src/components/ui/dialog.tsx`, `@src/components/ui/alert-dialog.tsx`, `@src/components/ui/sheet.tsx`, `@src/components/ui/tooltip.tsx`, `@src/components/ui/progress.tsx`, `@src/components/ui/ConfirmDialog.tsx`)
- **Containers** (`@src/components/ui/card.tsx`, `@src/components/ui/separator.tsx`)

```yaml
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    typography: "{typography.label-md}"
    rounded: "{rounded.md}"
    height: 36px
    padding: "{spacing.md}"
  button-primary-hover:
    backgroundColor: "{colors.primary-hover}"
    textColor: "{colors.on-primary}"
  button-secondary:
    backgroundColor: "{colors.surface-container}"
    textColor: "{colors.on-surface}"
    typography: "{typography.label-md}"
    rounded: "{rounded.md}"
    height: 32px
    padding: "{spacing.md}"
  input-default:
    backgroundColor: "{colors.surface-container}"
    textColor: "{colors.on-surface}"
    typography: "{typography.body-sm}"
    rounded: "{rounded.md}"
    height: 32px
    padding: "{spacing.sm}"
  redaction-token:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.primary}"
    typography: "{typography.token-mono}"
    rounded: "{rounded.sm}"
    padding: "{spacing.xs}"
  sheet-drawer:
    backgroundColor: "{colors.surface-container}"
    textColor: "{colors.on-surface}"
    rounded: "{rounded.none}"
    padding: "{spacing.lg}"
```

## Do's and Don'ts

- **Do** keep all font families strictly local (system UI and system monospace) so DevTools Network stays at zero external requests.
- **Do** reserve `#1B4D47` (`primary`) for primary CTA buttons, active filter pills, and redacted tokens so visual priority remains unmistakable.
- **Do** maintain WCAG AA contrast (`>= 4.5:1`) for all muted text (`#52605C` on `#FFFFFF` and `#F7F8F7`) and semantic status banners.
- **Do** use `tabular-nums` for every dynamic counter, character total, and match ratio.
- **Don't** add external `<link>` font requests, CDN assets, or remote icons.
- **Don't** use `transition-all`; always declare explicit CSS transition properties (`transition-colors`, `transition-transform`, `transition-opacity`).
- **Don't** render `< 13px` text above the fold or nest bordered cards inside bordered cards when a `1px` hairline divider (`divide-y divide-border`) suffices.
- **Don't** place marketing hero sections or decorative eyebrow kickers ahead of the workbench panes.
