# Orbit Observatory · working preview v2

Orbit is a personal planner for your day, projects, ideas and focused work. This version uses a quiet observatory design: an open navy workspace, an original planetary horizon, readable typography and restrained amber actions.

It is a static website. The complete application lives in this folder and uses plain HTML, CSS and JavaScript. No account, database, Python installation or build process is required to use the hosted preview.

## What you can use

- **Today:** a real dated plan, a clear next task, an adjustable schedule and visible overlap feedback. Tasks after midnight stay with the day they were planned for and show “+1 day”.
- **Week:** seven actual dates with task details and work anchors. Navigate weeks and add or reschedule tasks.
- **Projects:** a sequence of tasks, prerequisite information, actual completion counts and recorded outputs. Any eligible task can start a focus session.
- **Review:** actual completed tasks, recorded focus time and session notes or links. The optional savings goal is entered manually; no financial account is connected.
- **Ideas:** capture a thought and turn it into a dated task when you are ready.
- **Focus:** a session for the selected task, pause and continue, and explicit results: finished, made progress or needs more time. Longer tasks begin with a focus block of up to 90 minutes. Time reaching zero never marks a task complete.
- **Settings:** wake, rest, working hours, working days and existing meal breaks; optional name; motion and scene preferences; JSON export, import and reset.

The starter plan is labeled. It begins with no fabricated completed work, recorded focus sessions or savings. The sample project outputs describe intended results, not work already completed.

## Use it on your Mac

Open the hosted preview in a current Safari, Chrome, Firefox or Edge browser. Use the same browser and URL when you return to your plan.

For a local copy, keep `index.html` and the complete `assets` folder together. The files can be served by any ordinary static web server or your editor’s local preview feature. A server is useful for keeping a stable local address; it is not an application backend. Directly opening `index.html` may also work, but storage for `file:` addresses varies by browser, so export a backup before relying on that route.

There are no CDN requests, remote fonts or runtime package downloads. The locally bundled assets include the original scene and static fallback, fonts and Lucide icons.

## Your data

Tasks, ideas, profile settings and sessions are stored in this browser under the versioned key `orbit.observatory.v2`. They are not written back into the downloaded folder or a GitHub repository. Other browsers, different site origins and other devices keep separate plans.

**Settings → Export backup** downloads a JSON copy of the current plan. An active session is exported as a paused snapshot. Import validates the file and asks before replacing the plan currently saved in this browser. Reset also asks before changing data. Clearing browser storage can remove the plan, so keep exported copies if you want a separate backup.

If browser storage is unavailable or full, the footer says that changes are held in memory. Export remains available. The application does not clear unrelated browser storage. Another tab’s changes are checked by the model so stale writes do not silently replace a newer plan.

Output links accept complete HTTP or HTTPS addresses. Opening one follows the link you supplied in a separate tab.

## Planning and session behavior

The starter profile uses a late workday: wake at 10:30, work from 16:30 to 00:30 and rest at 02:30, in Asia/Kolkata. These times are editable. The logical planning day begins at 06:00, so a 00:50 activity belongs to the preceding planned date. The schedule includes reservations continuing from the preceding day, such as sleep after 06:00.

Overlaps are shown without silently moving tasks. A task that would continue beyond the next 06:00 boundary must be split across dates. Task duration can be 1–720 minutes. Earlier steps can be selected in the task editor; the model validates missing prerequisites and cycles.

The focus countdown uses a saved deadline, rather than counting how often the browser runs an interval. Returning from another tab or reloading recalculates the remaining time. Recording the session result adds evidence to Review; discarding the session leaves the task available and records no focus time. Completion and undo update the project and the next available step.

## Design and accessibility

The scene is an original, locally rendered WebGL environment with a static fallback. It changes composition between Today and Focus. The task headline remains the same DOM element during that transition. Initial entry and view transitions are finite; there is no loading gate or required animation loop in the UI.

The interface includes native buttons, date and time inputs, a native modal dialog, form labels, a skip link, visible keyboard focus and reduced-motion handling. System reduced-motion preferences take priority over the selected motion setting. The scene can also be hidden entirely. Responsive rules cover narrow phones, tablets and larger Mac displays; practical browser layout checks remain part of reviewing this preview.

## Files

| File | Purpose |
| --- | --- |
| `index.html` | Accessible application shell and local asset references |
| `assets/app.js` | Views, forms, dialogs, focus presentation and interactions |
| `assets/model.js` | Validated persistent state, planning logic, sessions and backup format |
| `assets/styles.css` | Observatory visual design, typography and responsive layouts |
| `assets/scene.js` | Original planet renderer and scene lifecycle |
| `assets/observatory-fallback.png` | Static scene used when WebGL is unavailable |
| `assets/fonts/` | Local Fraunces, Manrope and DM Mono fonts and license notices |
| `assets/vendor/` | Local Lucide icons and license notices |

## Review status

JavaScript syntax, model behavior and actual app/model interactions are checked separately from visual rendering. The review tooling lives outside the publishable folder in `orbit-v2-review-tools/`. The DOM shell checks exercise real application code with controlled DOM, storage and timer substitutes; they do not measure native browser layout or animation frame rates.

A full browser screenshot was not available in the build environment. Any accompanying generated image is a **design preview**, not a captured screenshot or a browser performance result. The live preview is the place to assess the actual type sizes, spacing, rendering, keyboard flow and motion on your Mac before promoting this version to the main site.

## Licenses

Fraunces, Manrope and DM Mono are bundled with their Open Font License notices. Lucide is bundled with its license notice. The planetary scene uses original procedural materials.
