# Orbit Observatory v2 preview

## Changes

- Full-page navy observatory layout with local display typography and an original WebGL horizon scene.
- Dated Today and Week plans, editable tasks and prerequisites, overnight anchors and visible overlap feedback.
- Any eligible task can enter Focus, record a finished or partial result, or be rescheduled.
- Project evidence, weekly session records, idea capture and a manually entered savings goal.
- Browser-local persistence, validated JSON backups, storage-error handling and protection against stale updates from another tab.
- Reduced-motion settings, static visual fallback, keyboard controls and responsive layouts.

## Verification

The release passed JavaScript syntax checks, 14 model scenario groups and 10 app/model DOM-shell workflow groups. The original 3D scene was rendered from the production shaders and camera in native GLES with no GL errors. Local asset references and bundled font/icon licenses were checked.

The generated dashboard image is a design preview. Full browser layout, Safari/Chrome appearance and animation frame rate still require review on the target device.

The original site remains at the repository root. This working version lives at `preview/observatory/` and uses a separate browser storage key.
