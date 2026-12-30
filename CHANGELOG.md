# Changelog

All notable changes to `agy-gradient` will be documented in this file.

## [0.3.0] - 2026-12-30

### Added
- **Lightweight Compositor-Only Dynamic Gradients (`Aurora Flow` & `Soft Breathe`)**:
  - Independent progressive-disclosure **Dynamic Gradient** toggle in both native **Settings → Appearance** and the Aux Pane studio (sub-controls for mode & pace stay cleanly hidden until enabled; defaults to `off` with guaranteed zero extra GPU layer, zero oversize backing texture, and zero event listeners);
  - **Aurora Flow (`flow`)**: GPU-composited `transform`-only slow orbit sized to the exact minimal viewport diagonal (`hypot(100vw, 100vh)`), zero per-frame repaints;
  - **Soft Breathe (`breathe`)**: combines slow aurora orbit with a pre-computed harmonious neighbor palette cross-fading strictly via GPU `opacity` (zero `filter: hue-rotate`, avoiding acid-green shifts on gold/yellow palettes and preserving dark/neutral anchors);
  - **Three pace presets** (`Slow` / `Medium` / `Brisk`) and automatic **background & browser-hole pause** (`visibilitychange` + `animation-play-state: paused`).
- **Independent Liquid Glass Toggle (`liquidGlass`)**: turn off iridescent Prism Liquid Glass borders, highlights, and colored glows anytime to switch the entire interface (including Settings, Automations, Plugins, Sidebar, Bubbles, and Aux Pane) to a clean 1px-hairline flat translucent style while preserving active gradients, dynamic motion, accents, corner radius, and single-row composer (also disables macOS/Linux `backdrop-filter` blur when off).
- **Upgraded Host Selector & Token Probe (`scripts/probe-host.mjs`)**: now distinguishes core vs view-scoped selectors (including Automations & Plugins pages), reports live Tailwind v4 `--color-background` / `--color-primary` token bindings, and prints active AGY Gradient runtime state (`glass`, `bgMotion`, `bgSpeed`, `bgPaused`, `wpMode`).

### Changed
- **Streamlined Interaction Motion**: removed the redundant 3-way `Motion (Full / Reduced / Off)` row from Settings and Aux Pane UI in favor of the crisp built-in `Reduced` (`70–90ms`) cadence (preserving backwards compatibility with legacy `prefs.json` and automatic recovery when enabling Dynamic Gradient), replacing that row seamlessly with the new **Liquid Glass** toggle with zero added card height.

## [0.2.0] - 2026-12-29

### Added
- **Native Settings → Appearance Embedded Card**: mounts an interactive Prism Liquid Glass appearance block («背景与液态玻璃» / «Backdrop & Liquid Glass») directly inside Antigravity's native Settings → Appearance view (language-independent anchor), providing pure solid, 12 curated gradients, 2–3 color custom gradient editor, saved custom presets, custom wallpaper upload/drag-drop/clear + blur slider, opacity/scrim sliders, 7 WCAG AA accents, corner radius, single-row composer toggle, motion, CJK scale, and reset — persisted live via a loopback CDP binding (`__agyGradientBridge`) and synced with the Aux Pane.
- **Saved Custom Gradient Presets (Up to 12)**: save, name, apply, and hover-delete custom 2–3 stop gradient presets in both native Settings → Appearance and the Aux Pane studio, persisted atomically in `prefs.json`.
- **Local Custom Wallpaper + Automatic On-Device Palette Matching**: upload your own PNG / JPEG / WebP wallpaper (`<= 8 MiB`, validated via real file-header magic bytes, stored locally only) with an optional `0–32px` blur slider; an offscreen 24×24 canvas automatically extracts left/right dominant hues so Prism Liquid Glass edges harmonize with the image (falling back to universal silver-crystal glass for monochrome wallpapers).
- **Full Unified Prism Liquid Glass Coverage**:
  - Settings modal backdrop now renders the active gradient/wallpaper + readability scrim seamlessly on an opaque theme base (zero chat bleed-through);
  - Glassified General Interface Layout radio cards (`Knowledge Work` / `Software Engineering`), segmented troughs (`toggle-group`), active convex lenses, dropdown pills, hex color inputs, switches, and sidebar search trough;
  - Glassified **Automations** & **Plugins** (Marketplace + Installed) pages with translucent gradient/wallpaper pass-through, recessed search field, tab lenses, filter pill, featured spotlight card, plugin cards, and primary/secondary glass buttons;
  - Glassified changed-files summary header & `Review` pill, sidebar icon actions (`+`, `⋯`, archive), composer microphone & stop buttons, AI/user message action hover pills (timestamps intentionally preserved), and floating compact tooltips.
- **Open-Source Release Readiness**: added GitHub CI/Release workflows (`.github/workflows/{ci,release}.yml`), Issue/PR templates, bilingual README overview with showcase screenshots, and non-affiliation disclaimer.

### Fixed
- **Tailwind v4 `--color-*` Accent & Surface Propagation**: bound `--color-background`, `--color-primary`, `--color-primary-foreground`, `--color-link`, `--color-sidebar`, and `--color-border` so Automations/Plugins pages never render opaque white backdrops and all primary buttons react live to all 7 accent palettes.
- **Maximized Aux Pane Text Overlap & Sidebar Slide Flash**: hides `[data-split-overlaid="true"]` and main content beneath `[data-side-panel-maximized]` under wallpaper mode, and clips sliding fill panes cleanly at the moving sash edge (`clip-path: inset(0%)`) instead of flashing an opaque drawer background during left/right sidebar transitions.
- **Sidebar Section Headers under Custom Gradients & Wallpapers**: keeps the non-sticky `Conversations` header seamless/transparent and renders the sticky `Projects` header as a luminous Prism Glass bar with a light-mode luminance floor so dark custom stops never produce concrete-gray bars.
- **Accent Swatches & CJK Model Selector Clipping**: excluded plugin accent swatches from native Settings radio-card glass overrides and preserved vertical overflow (`overflow-x: clip; overflow-y: visible`) on the model selector label so CJK descenders (e.g. `极高`) never clip.
- **Windows In-Place Upgrade While Sidecar Is Running**: refactored `scripts/install.ps1` from recursive folder deletion to in-place file-level sync + stale file prune so upgrading `agy-gradient` never fails on Antigravity's locked sidecar working directory.

## [0.1.0] - 2026-12-29

### Added
- **Standard Antigravity UI Plugin & Native Aux Pane Sidecar** (`plugin.json` + `sidecars/gradient_studio/sidecar.json`): installs directly under `~/.gemini/config/plugins/agy-gradient` with live theme-synced appearance studio UI in the native auxiliary pane.
- **Prism Liquid Glass & Pure-CSS Mesh Gradient Engine**: 12 curated Light/Dark adaptive pure-CSS mesh gradients plus a 2–3 color custom gradient editor (`mesh` / `linear` / `radial`, 0–360° angle, opacity & contrast scrim sliders), 7 WCAG AA accents, and 3 corner radius scales — zero bundled image assets and zero `backdrop-filter` on Windows.
- **Full Native Antigravity Surface Coverage**: consistent glass & translucency across welcome/home screen, topbar & breadcrumbs, virtualized sidebar & sticky headers, chat stream & code blocks, native model selector, native context usage indicator, native Overview panel (both full-screen docked and small-screen floating overlay with bleed-through protection), native Settings & Plugins pages, and floating dialogs/menus.
- **Single-Row Merged Liquid Glass Composer Footer**: zero-React-DOM-mutation single-row layout (`[+ Add context] [Model] [Permissions] ... [Context] [Voice/Send]`) with 4-tier `ResizeObserver` narrow-screen compression and an independent enable/disable toggle.
- **Safe Pure-CDP Injector & Coexistence**: loopback-only `127.0.0.1` attachment with frozen `window.electronNative` host verification, automatic safe yield when AGY Studio is active, instant clean teardown on disable, and non-destructive Windows/macOS installers & CLI.
