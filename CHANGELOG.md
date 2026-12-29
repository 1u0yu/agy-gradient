# Changelog

All notable changes to `agy-gradient` will be documented in this file.

## [0.2.0] - 2026-12-29

### Added
- **Native Settings → Appearance Embedded Card**: mounts an interactive Prism Liquid Glass appearance block directly inside Antigravity's native Settings → Appearance view (language-independent anchor), providing pure solid, 12 curated gradients, 2–3 color custom gradient editor, custom wallpaper upload/drag-drop/clear + blur slider, opacity/scrim sliders, 7 WCAG AA accents, corner radius, single-row composer toggle, motion, CJK scale, and reset — persisted live via a loopback CDP binding (`__agyGradientBridge`) and synced with the Aux Pane.
- **Local Custom Wallpaper Support (Zero Bundled Images)**: users can upload their own PNG / JPEG / WebP wallpaper (`<= 8 MiB`), validated via real file-header magic bytes and stored atomically in the local sidecar data directory only, with an optional `0–32px` background blur slider (pure-CSS gradients remain 0-blur).
- **Full Unified Prism Liquid Glass for Native Settings & Message Action Buttons**: styled native Settings segmented troughs (`toggle-group`), active convex lenses, dropdown pills, hex color inputs, switches, and sidebar search trough in cohesive Prism Liquid Glass; converted AI reply (`copy / fork / thumbs`) and user bubble (`copy / revert`) action buttons to circular Prism Liquid Glass hover pills while leaving message timestamps untouched.

### Fixed
- **Maximized Aux Pane / Three-Layer Slide Text Overlap**: hides `[data-split-overlaid="true"]` and main content beneath `[data-side-panel-maximized]` under wallpaper mode and lifts sliding/peek drawer surfaces to `--ag-wp-drawer` so chat text and composer never bleed through a maximized side panel.
- **Windows In-Place Upgrade While Sidecar Is Running**: refactored `scripts/install.ps1` from recursive folder deletion to in-place file-level sync + stale file prune so upgrading `agy-gradient` never fails on Antigravity's locked sidecar working directory.

## [0.1.0] - 2026-12-29

### Added
- **Standard Antigravity UI Plugin & Native Aux Pane Sidecar** (`plugin.json` + `sidecars/gradient_studio/sidecar.json`): installs directly under `~/.gemini/config/plugins/agy-gradient` with live theme-synced appearance studio UI in the native auxiliary pane.
- **Prism Liquid Glass & Pure-CSS Mesh Gradient Engine**: 12 curated Light/Dark adaptive pure-CSS mesh gradients plus a 2–3 color custom gradient editor (`mesh` / `linear` / `radial`, 0–360° angle, opacity & contrast scrim sliders), 7 WCAG AA accents, and 3 corner radius scales — zero bundled image assets and zero `backdrop-filter` on Windows.
- **Full Native Antigravity Surface Coverage**: consistent glass & translucency across welcome/home screen, topbar & breadcrumbs, virtualized sidebar & sticky headers, chat stream & code blocks, native model selector, native context usage indicator, native Overview panel (both full-screen docked and small-screen floating overlay with bleed-through protection), native Settings & Plugins pages, and floating dialogs/menus.
- **Single-Row Merged Liquid Glass Composer Footer**: zero-React-DOM-mutation single-row layout (`[+ Add context] [Model] [Permissions] ... [Context] [Voice/Send]`) with 4-tier `ResizeObserver` narrow-screen compression and an independent enable/disable toggle.
- **Safe Pure-CDP Injector & Coexistence**: loopback-only `127.0.0.1` attachment with frozen `window.electronNative` host verification, automatic safe yield when AGY Studio is active, instant clean teardown on disable, and non-destructive Windows/macOS installers & CLI.
