# Life Desk · Orbit

A standalone, space-themed planning prototype with a daily timeline, project steps, ideas, personal growth goals and a focus timer. The planet uses native WebGL and falls back to a local image when interactive graphics are unavailable.

## Data and behavior

- The initial plan and projects are **example content**.
- Changes exist **only in the current page’s memory**. Reloading or closing the page resets tasks, ideas, goals and timer state.
- There is no account, database, browser storage, synchronization or analytics.
- The site works independently of a Mac or any other local computer being switched on.
- All runtime assets are included locally. The application does not call external APIs.

## Publish with GitHub Pages

Place this directory’s contents at the root of the repository’s **main** branch. Keep index.html, .nojekyll and the assets directory together.

In the repository, open **Settings → Pages** and choose:

1. **Source:** Deploy from a branch.
2. **Branch:** main.
3. **Folder:** / (root).

Save the settings. GitHub will display the site address when deployment finishes. This bundle does not create a repository or enable Pages itself.

All asset URLs are relative, so the site supports a repository-based Pages path without configuration.

## Prototype limits

This is an interactive review prototype, not a durable personal planner. The schedule is illustrative and is not generated from a calendar. Savings values are entered manually; no financial accounts are connected.

The focus timer uses elapsed time and does not automatically mark tasks complete. It stops when the page is closed. System reduced-motion preferences are respected. Rotation controls are unavailable when the static planet fallback is active.

**Preview checks** includes a short, local frame-interval sample. It is not a device benchmark or a guarantee of smoothness across browsers.

## Files

- **index.html** — the application document.
- **assets/orbit.css** — layout, appearance and responsive styles.
- **assets/app.js** — navigation and memory-only interactions.
- **assets/planet.js** — the native WebGL scene.
- **assets/planet-fallback.png** — the scene’s static fallback.
- **assets/vendor/lucide-1.8.0.js** — the included icon library.

## Third-party icons

Lucide version **1.8.0** is included locally in a browser wrapper around its distributed CommonJS bundle. Its license, including the notice for icons derived from Feather, is included in assets/vendor/LUCIDE-LICENSE.txt.

## Validation

The source scripts passed JavaScript syntax checks. The inherited prototype interactions were checked with a DOM shell and a mock clock, including the graphics fallback. Native planet shaders were compiled and rendered separately.

A complete browser layout, Safari compatibility and end-to-end animation performance check have not been performed in this environment. Review the deployed page on the devices you intend to use.
