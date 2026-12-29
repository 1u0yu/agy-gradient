# Changelog

All notable changes to `agy-gradient` will be documented in this file.

## [0.1.0] - 2026-12-29

### Added
- **Standard Antigravity UI Plugin & Native Aux Pane Sidecar** (`plugin.json` + `sidecars/gradient_studio/sidecar.json`): installs directly under `~/.gemini/config/plugins/agy-gradient` with live theme-synced appearance studio UI in the native auxiliary pane.
- **Prism Liquid Glass & Pure-CSS Mesh Gradient Engine**: 12 curated Light/Dark adaptive pure-CSS mesh gradients plus a 2–3 color custom gradient editor (`mesh` / `linear` / `radial`, 0–360° angle, opacity & contrast scrim sliders), 7 WCAG AA accents, and 3 corner radius scales — zero bundled image assets and zero `backdrop-filter` on Windows.
- **Full Native Antigravity Surface Coverage**: consistent glass & translucency across welcome/home screen, topbar & breadcrumbs, virtualized sidebar & sticky headers, chat stream & code blocks, native model selector, native context usage indicator, native Overview panel (both full-screen docked and small-screen floating overlay with bleed-through protection), native Settings & Plugins pages, and floating dialogs/menus.
- **Single-Row Merged Liquid Glass Composer Footer**: zero-React-DOM-mutation single-row layout (`[+ Add context] [Model] [Permissions] ... [Context] [Voice/Send]`) with 4-tier `ResizeObserver` narrow-screen compression and an independent enable/disable toggle.
- **Safe Pure-CDP Injector & Coexistence**: loopback-only `127.0.0.1` attachment with frozen `window.electronNative` host verification, automatic safe yield when AGY Studio is active, instant clean teardown on disable, and non-destructive Windows/macOS installers & CLI.
