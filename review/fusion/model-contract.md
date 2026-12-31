# Orbit Fusion model contract

`assets/model.js` exposes the frozen `window.OrbitModel` API. The frontend never mutates returned snapshots. A mutation returns `{ok:true,state,data?,message}` or `{ok:false,error}`; validation completes before the in-memory plan or saved plan changes.

## Storage and migration

- Schema: `3`. Browser key: `orbit.fusion.v3`.
- If the new key is empty, the model may read `orbit.observatory.v2` and copy a valid schema 2 plan into schema 3. It retains user tasks, dates, project definitions, completed history, recorded sessions, ideas, settings and goal values. It does not insert the new starter activities into a migrated plan.
- The legacy key is never written. A copied active focus timer is paused and its elapsed time is preserved; the two app versions cannot independently continue that copied timer by default.
- Once a v3 plan exists, loading does not read the legacy key again. `getState().migration` explains a migration during the current page load. A malformed legacy record is left untouched; a fresh Fusion starter can still open.
- Existing v3 data that cannot be read is left untouched. Edits stay in memory until explicit reset/import. Storage failures are surfaced through `getState().storageStatus`.
- Existing cross-tab conflict protection is preserved: a stale action adopts the newest valid plan and asks the caller to retry, instead of erasing newer work.
- Backups accept validated schema 2 or 3. Import is atomic. Exports identify the application as `Orbit Fusion`; current timers are paused in the backup snapshot.

## Sample mode

Open the page with `?demo=1` for ephemeral sample data. This mode performs **zero browser-storage reads or writes**, including migration, mutations, timer actions, reset and import. Storage events are not subscribed to. Reload starts a fresh sample.

`M.isDemo` and `getState().demo` are booleans. Sample storage status is `{mode:"demo",message:"Sample data · changes are not saved"}`. The UI must display a sample marker and the unsaved status. `data.reset` restores the sample day while in sample mode.

The current logical day has six activities; morning reset and walk are completed only in sample mode. Previous sample tasks are marked as sample in their titles/notes. There are no invented stopwatch sessions or output records. Times use the actual current clock and default India timezone; no fixed display date is embedded.

Exports from sample mode carry `sampleData:true`. A real plan rejects those backups, so illustrative history cannot accidentally become real history through a normal import. Sample mode can explicitly open a supplied backup in memory, but never reads another plan implicitly from storage.

## Health records

```js
M.getHealth(date = M.today())
// {
//   date,
//   waterGlasses: null | integer,
//   sleepHours: null | number,
//   movementMinutes: number,
//   movementTaskCount: integer
// }

M.dispatch('health.save', {
  date: '2027-01-07', // optional; defaults to current logical day
  waterGlasses: 5,   // optional; integer 0–100, or null to clear
  sleepHours: 7.5    // optional; number 0–24, or null to clear
});

M.dispatch('health.water', { date: '2027-01-07', delta: 1 });
M.dispatch('health.water', { date: '2027-01-07', delta: -1 });
```

Absent water or sleep is `null`, distinct from a user-recorded zero. An update merges only the supplied fields. Clearing both removes that date’s log. Entries persist as `{date,waterGlasses,sleepHours,updatedAt}` in `healthLogs`; duplicate dates and invalid bounds reject an entire backup or mutation.

Movement is the sum of the planned durations of `kind:"move"` tasks explicitly completed on the selected logical day. It is not sensor-measured exercise or inferred from an uncompleted plan. Undoing completion removes its contribution. The UI labels this basis. There are no prescribed health targets or independent fabricated movement values.

## Habits and activity

```js
M.getHabits(weekStart)
// {
//   start, end, days: ['YYYY-MM-DD', ...], sample: boolean,
//   rows: [
//     {id:'move', label:'Move', days:[{date,done,count,minutes}, ...]},
//     {id:'learn', label:'Learn', days:[...]},
//     {id:'create', label:'Create', days:[...]}
//   ]
// }

M.getWeeklyActivity(startDate)
// {
//   start, end, sample: boolean,
//   unit:'completed planned minutes',
//   days:[{date,move,learn,create,total}, ...],
//   totals:{move,learn,create,total}
// }
```

Both helpers return seven days, starting at the requested date. Contributions follow the task’s **completion timestamp in the profile timezone**, not its planned date. Category mapping: `move` → Move; `learn` and `career` → Learn; `create` and `business` → Create. Play, rest and personal tasks do not add to these three activity groups. No separate habit checkbox state or synthetic streak is maintained.

These activity minutes are **completed planned durations**, not stopwatch measurements. `weeklySummary(startDate)` remains the source of actual elapsed focus minutes and user-recorded session outputs. Marking a task done without using focus adds zero focus time and creates no session output record.

## Starter and existing operations

The fresh real plan has six uncompleted activities today: Morning reset at 10:30, Walk outside at 11:15, the first Hinglish script at 12:00, an automation map at 12:45, voice-export learning at 14:15, and Gaming at 00:50 the next morning. Later project steps and daily walk/play entries remain editable.

Work defaults to 16:30–00:30 on weekdays and rest to 02:30–10:30. Planning days run from 06:00 to the following 06:00. The morning reset is explicitly linked to the wake routine with `anchorId:"anchor-wake"`, which avoids flagging that intentional overlap. Other task/anchor collisions remain visible.

The existing task, idea, profile, goal, display-setting, focus, date, plan, project-progress, subscription, backup and reset APIs remain available. Focus uses real-clock deadlines and explicit result recording; timer expiry never completes a task automatically. Invalid prerequisites, unsupported links, impossible dates, inconsistent focus histories and malformed backups reject atomically.

## Verification

Run `node orbit-fusion-review-tools/model-test.cjs` and `node orbit-fusion-review-tools/ui-test.cjs` from the workspace. The model suite has 21 meaningful check groups. The DOM-shell suite exercises the actual model and frontend against a small DOM implementation; it does not establish browser layout, WebGL rendering or animation smoothness.

`browser-smoke.cjs` is a separate bounded Playwright script for a real Chromium environment. It uses a local Node HTTP server, writes screenshots/report to `test-results`, and needs `playwright` plus its Chromium binary supplied by the runner. Its default app directory is `preview/fusion`, overridden with `ORBIT_APP_DIR`. It makes no frame-rate or general device-performance claim.
