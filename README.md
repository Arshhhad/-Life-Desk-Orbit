# Orbit Fusion · Life Desk

[Open your planner](https://arshhhad.github.io/-Life-Desk-Orbit/) · [Try a temporary sample day](https://arshhhad.github.io/-Life-Desk-Orbit/?demo=1)

The main site uses the Fusion application in `preview/fusion/`. The earlier [Observatory preview](https://arshhhad.github.io/-Life-Desk-Orbit/preview/observatory/) remains available.

## About the application

A personal planner with an indigo and apricot space theme, a compact interactive orb, and connected daily activities, projects, habits and focus sessions. It is a static website: there is no application server, account, database service, package installation or build step required to use the published page.

## What works

- **Today:** select a planning date, see the next eligible task, complete or undo activities, edit their time and duration, and see genuine daily completion. The selected task, orbital marker, percentage and habit record share the same data.
- **Weekly habits:** Move, Learn and Create show recorded activity completions for the selected week. Clicking a cell opens its day. These are derived records, not an independent set of checkboxes.
- **Health:** log water and sleep for a selected date. Unknown values say “Not logged”; an entered zero remains zero. Emptying a field clears that entry. Movement comes from completed movement tasks; the Plan control creates an editable movement activity.
- **Calendar and anchors:** navigate days and months, see work and rest, and adjust your rhythm in Settings. Overnight times are identified with “+1 day”.
- **Creation studio:** a real project, its ordered tasks, completion states and next step. Open a milestone to edit, complete or focus on it.
- **Explore and build:** open the next business experiment, capture an idea, or turn an idea into a scheduled task.
- **Activity chart:** seven days of completed Move, Learn and Create activities, using their planned task durations. This is separate from the measured focus time recorded in Review.
- **Week, Projects, Review and Ideas:** full planning views, project dependencies, recorded session outputs, an optional manually entered savings goal, and idea capture and scheduling.
- **Focus:** start, pause, resume, finish or reschedule a session. A timer reaching zero does not complete the task automatically. Record the result to create a session entry and, when appropriate, complete the task.
- **Settings and backups:** name, workdays, wake/rest/work hours, meal breaks, motion preference, scene visibility, JSON export/import and a confirmed reset.

## Real plan and sample day

The ordinary URL opens your real browser plan. A new plan includes editable starter activities and projects, with **no fabricated completions, focus history, water, sleep or savings**.

Append `?demo=1` to preview an illustrative sample day. The page clearly labels sample data. Sample mode does not read or write your saved real plan, including the older version’s storage. Changes in sample mode disappear on reload. The footer switches between the sample day and your real plan.

Sample exports are labelled in their filename and JSON metadata. The real planner refuses to import a sample-data backup, so preview history cannot silently become your personal history.

## Running the folder

Keep `index.html` beside the complete `assets` directory. Publish that directory with GitHub Pages, or serve it with an ordinary local static server or an editor’s preview feature. A local server only supplies the files to the browser; it is not an application backend. You can choose the local serving tool you already use. Python is not required by this application.

Opening `index.html` directly may work, but browser storage behavior for `file:` URLs varies. A stable `http://localhost` address or the published HTTPS address gives the plan a consistent origin. No third-party CDN, remote font, analytics service or runtime package download is used. The horizon, studio artwork, fallback scene, fonts and icons are local assets.

## Where the data lives

Your tasks, projects, ideas, session results, health entries and settings are saved in browser storage under `orbit.fusion.v3`. They are **not** written into the Mac folder or committed to GitHub. Another device, browser profile or site origin has its own plan. This release does not include phone sync, calendar sync, cloud backups or a service worker.

A web page can be available from GitHub while its personal planning data remains local to your browser. Anyone with the public link can load the application; they do not receive your saved browser data. Clearing browser storage can remove the plan, so use **Settings → Export backup** before moving devices or clearing data.

If an existing `orbit.observatory.v2` plan is present on the same origin and no Fusion plan exists, the model validates and copies it into the new schema. The previous version’s data is left unchanged. A copied active focus session is paused. Invalid saved data is preserved rather than overwritten silently; the interface reports when changes are held only in memory.

Importing a backup requires confirmation because it replaces the current plan. Cross-tab changes are checked before writes to avoid silently overwriting a newer plan. Exported files include your personal entries; keep them somewhere appropriate for that information.

## What the numbers mean

Daily completion counts the selected day’s non-skipped activities. A habit check is based on an actual completion timestamp, assigned to the planning day in the configured timezone. Learn includes learning and career activities; Create includes creative and business activities. Move includes movement tasks.

The activity chart and movement log sum the planned durations of completed tasks. They do not claim to measure exercise intensity, steps, calories or actual elapsed work. Review’s focus minutes come from recorded timer sessions instead. Water and sleep are entered by you and do not connect to a health device or service.

The default timezone is Asia/Kolkata. The planning day continues until 06:00, so a 00:50 activity belongs to the previous evening’s plan. Work, rest and meal anchors participate in overlap warnings. The starter morning reset is explicitly linked to its wake anchor; its intentional overlap is not treated as a scheduling collision.

## Visuals, motion and accessibility

The design uses local Manrope UI typography, small DM Mono time labels, a shallow celestial horizon and a compact orbital object. The native WebGL scene uses original procedural materials and geometry. It receives actual task statuses and the selected next task; it is not a video or a screenshot of the interface.

If WebGL is unavailable, an original static orb appears with an HTML status strip driven by the same activities. The fallback has no baked-in completion markers. All meaningful progress is also available as ordinary text. The same canvas moves between Today and Focus without recreating its rendering context on each task update.

The interface uses native buttons, labelled form controls, a native modal dialog, a skip link and visible keyboard focus. Motion preferences include gentle motion, reduced motion and still. The operating system’s reduced-motion preference takes priority. The scene can be hidden completely. UI transitions are finite; the scene pauses rendering when appropriate.

## Files

| File | Purpose |
| --- | --- |
| `index.html` | Application shell, navigation and local asset loading |
| `assets/app.js` | Views, dialogs, forms and interactions |
| `assets/model.js` | Validated data, storage, migration, planning and session logic |
| `assets/styles.css` | Fusion composition, theme and responsive layouts |
| `assets/scene.js` | Compact WebGL orb and scene lifecycle |
| `assets/fusion-orb-fallback.png` | Transparent neutral fallback without sample task markers |
| `assets/horizon.png` | Original horizon artwork |
| `assets/studio.png` | Original creation-studio artwork |
| `assets/fonts/` | Local Manrope and DM Mono files and license notices |
| `assets/vendor/` | Local Lucide icons and license notice |

## Verification status

JavaScript syntax, model regression tests and actual app/model interaction tests have been checked. The DOM integration harness uses controlled browser, storage and timer substitutes; it verifies behavior but does not measure native layout, animation frame rate or device rendering.

The [Chromium review](https://github.com/Arshhhad/-Life-Desk-Orbit/actions/runs/52935125144) passed on 31 December 2026. It checked navigation, task completion, health forms, persistence, zero-storage-access sample isolation, reduced motion and JavaScript/asset errors. Layout checks included visible element bounds at 1440, 390 and 320 pixels. Desktop and mobile screenshots and a JSON report are available in that run’s `fusion-browser-review` artifact. These checks cover Chromium and do not establish Safari compatibility or measured frame rate on a particular Mac or iPhone. A generated design reference is not an application screenshot.

Manrope and DM Mono are included with their Open Font License notices. Lucide is included with its license notice. The planetary renderer and decorative artwork are original to this build.
