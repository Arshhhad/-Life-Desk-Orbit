const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const source = fs.readFileSync(path.resolve(__dirname, '../../preview/fusion/assets/model.js'), 'utf8');
const legacySource = fs.readFileSync(path.resolve(__dirname, '../../preview/observatory/assets/model.js'), 'utf8');
const initialTime = Date.parse('2027-01-07T06:00:00Z');
let counter = 0;
function create(options = {}) {
  let now = options.now ?? initialTime;
  const saved = options.saved || new Map();
  const reads = [], writes = [];
  class FakeDate extends Date { constructor(...args) { super(...(args.length ? args : [now])); } static now() { return now; } }
  const storage = {
    getItem(key) { reads.push(key); if (options.blockRead) throw new Error('Blocked'); return saved.get(key) ?? null; },
    setItem(key, value) { writes.push(key); if (options.blockWrite) throw new Error('Quota'); saved.set(key, value); }
  };
  const listeners = new Map();
  const context = vm.createContext({ Date: FakeDate, Intl, URL, location: { search: options.demo ? '?demo=1' : '' }, localStorage: storage, console, addEventListener(type, fn) { listeners.set(type, fn); }, crypto: { randomUUID() { return ('00000000000000000000000000000000' + (++counter)).slice(-32); } } });
  context.window = context;
  vm.runInContext(options.legacy ? legacySource : source, context);
  return { model: context.OrbitModel, saved, reads, writes, storageEvent(key = context.OrbitModel.storageKey) { listeners.get('storage')?.({ key }); }, advance(ms) { now += ms; }, setTime(value) { now = Date.parse(value); }, now() { return now; } };
}
function ok(result) { assert.equal(result.ok, true, result.error); return result; }
function failure(result, pattern) { assert.equal(result.ok, false); if (pattern) assert.match(result.error, pattern); }

// A fresh planner has genuine zero history, but an editable starter plan with sensible anchors.
{
  const { model: m } = create();
  assert.equal(m.today(), '2027-01-07');
  assert.equal(m.nextTask().id, 'reel-script');
  assert.equal(m.weeklySummary(m.today()).completedTasks, 0);
  assert.equal(m.weeklySummary(m.today()).focusMinutes, 0);
  assert.equal(m.getPlan().conflicts.length, 0);
  assert.equal(m.getState().storageStatus.mode, 'saved');
  assert.equal(m.getState().tasks.find(t => t.id === 'reel-script').title, 'Write the first Hinglish script.');
  console.log('PASS starter state, date, priority, honest history and conflict-free anchors');
}

// Persisted task changes survive a page reload, and completion advances the main action.
{
  const first = create(), m = first.model;
  ok(m.dispatch('task.status', { id: 'reel-script', status: 'done' }));
  assert.notEqual(m.nextTask().id, 'reel-script');
  assert.equal(m.projectProgress('reels').next.id, 'learn-export');
  ok(m.dispatch('task.move', { id: 'learn-export', date: m.today(), time: '15:00' }));
  const second = create({ saved: first.saved });
  assert.equal(second.model.getState().tasks.find(t => t.id === 'reel-script').status, 'done');
  assert.equal(second.model.getState().tasks.find(t => t.id === 'learn-export').time, '15:00');
  const external = second.model.getState(); external.tasks[0].title = 'Accidental UI mutation';
  assert.notEqual(second.model.getState().tasks[0].title, external.tasks[0].title);
  console.log('PASS reload persistence, next-task advancement and snapshot isolation');
}

// Any eligible task can enter focus. Time is deadline-based across pause and reload.
{
  const first = create(), m = first.model;
  ok(m.dispatch('focus.start', { taskId: 'automation-problem', minutes: 25 }));
  first.advance(61000);
  assert.equal(m.remainingMs(), 1439000);
  ok(m.dispatch('focus.pause'));
  first.advance(50000);
  assert.equal(m.remainingMs(), 1439000);
  ok(m.dispatch('focus.resume'));
  first.advance(19000);
  const second = create({ saved: first.saved, now: first.now() });
  assert.equal(second.model.remainingMs(), 1420000);
  ok(second.model.dispatch('focus.result', { outcome: 'partial', note: 'Mapped the first handoff.', output: 'Draft workflow notes', outputLink: 'https://example.com/demo' }));
  const state = second.model.getState();
  assert.equal(state.focus.taskId, null);
  assert.equal(state.tasks.find(t => t.id === 'automation-problem').status, 'partial');
  assert.equal(state.sessions[0].durationSeconds, 80);
  assert.equal(state.sessions[0].taskId, 'automation-problem');
  assert.equal(state.sessions[0].logicalDate, '2027-01-07');
  assert.equal(second.model.weeklySummary('2027-01-07').outputs[0].output, 'Draft workflow notes');
  console.log('PASS any-task focus, pause/resume/reload and actual-time result evidence');
}

// Reaching zero is never a fabricated completion; recording the result is explicit.
{
  const x = create(), m = x.model;
  ok(m.dispatch('focus.start', { taskId: 'learn-export', minutes: 1 }));
  x.advance(180000);
  assert.equal(m.remainingMs(), 0);
  assert.equal(m.getState().focus.running, false);
  assert.equal(m.getState().tasks.find(t => t.id === 'learn-export').status, 'in_progress');
  assert.equal(m.getState().sessions.length, 0);
  failure(m.dispatch('focus.resume'), /complete/);
  ok(m.dispatch('focus.result', { outcome: 'done', output: 'An export checklist.' }));
  assert.equal(m.getState().sessions[0].durationSeconds, 60);
  assert.equal(m.getState().tasks.find(t => t.id === 'learn-export').status, 'done');
  console.log('PASS expired timer does not auto-complete, and elapsed recording is capped');
}

// The early morning belongs to the preceding planned evening, including real session history.
{
  const x = create({ now: Date.parse('2027-01-07T19:20:00Z') }), m = x.model;
  assert.equal(m.today(), '2027-01-07'); // India: 00:50 on Jan 8.
  assert.equal(m.minuteOfDay('00:50'), 1490);
  const plan = m.getPlan('2027-01-07');
  assert.equal(plan.tasks.find(t => t.id === 'play-0').nextDay, true);
  assert.equal(plan.anchors.find(a => a.id === 'anchor-work').end, 1470);
  ok(m.dispatch('focus.start', { taskId: 'play-0', minutes: 1 })); x.advance(60000);
  ok(m.dispatch('focus.result', { outcome: 'done' }));
  assert.equal(m.getState().sessions[0].logicalDate, '2027-01-07');
  assert.equal(m.weeklySummary('2027-01-07').completedTasks, 1);
  x.setTime('2027-01-08T00:30:00Z'); // India: 06:00.
  assert.equal(m.today(), '2027-01-08');
  console.log('PASS cross-midnight plan, work anchor and completion-day attribution');
}

// Dependencies cannot be skipped, and undo cascades while preserving real session evidence.
{
  const x = create(), m = x.model;
  failure(m.dispatch('task.status', { id: 'reel-voice', status: 'done' }), /prerequisites/);
  failure(m.dispatch('focus.start', { taskId: 'reel-voice' }), /prerequisites/);
  ok(m.dispatch('task.status', { id: 'reel-script', status: 'done' }));
  ok(m.dispatch('task.status', { id: 'reel-voice', status: 'done' }));
  ok(m.dispatch('focus.start', { taskId: 'reel-audio', minutes: 1 }));
  x.advance(10000); ok(m.dispatch('focus.result', { outcome: 'done' }));
  ok(m.dispatch('task.status', { id: 'reel-script', status: 'planned' }));
  for (const id of ['reel-script', 'reel-voice', 'reel-audio']) assert.equal(m.getState().tasks.find(t => t.id === id).status, 'planned');
  assert.equal(m.getState().sessions.length, 1);
  failure(m.dispatch('task.delete', { id: 'reel-script' }), /depending/);
  console.log('PASS prerequisite enforcement, cascading undo and history preservation');
}

// Moving tasks exposes collisions; ideas become scheduled, editable work.
{
  const m = create().model;
  ok(m.dispatch('task.move', { id: 'reel-script', date: m.today(), time: '16:45' }));
  assert(m.getPlan().conflicts.some(c => c.taskId === 'reel-script' && c.otherId === 'anchor-work'));
  ok(m.dispatch('idea.add', { title: 'Try a quieter narration', note: 'Compare clarity.' }));
  const idea = m.getState().ideas[0];
  const r = ok(m.dispatch('idea.schedule', { id: idea.id, date: m.today(), time: '11:20', duration: 20, projectId: 'reels', kind: 'learn' }));
  assert.equal(m.getState().ideas.some(i => i.id === idea.id), false);
  assert.equal(m.getState().tasks.find(t => t.id === r.data.taskId).notes, 'Compare clarity.');
  assert(m.getPlan().conflicts.some(c => c.taskId === r.data.taskId && c.otherId === 'walk-0'));
  ok(m.dispatch('focus.start', { taskId: r.data.taskId, minutes: 1 }));
  ok(m.dispatch('focus.result', { outcome: 'reschedule', date: m.addDays(m.today(), 1), time: '15:00', note: 'Continue tomorrow.' }));
  assert.equal(m.getState().tasks.find(t => t.id === r.data.taskId).date, m.addDays(m.today(), 1));
  assert.equal(m.getState().tasks.find(t => t.id === r.data.taskId).status, 'planned');
  console.log('PASS overlap visibility, idea-to-task conversion and rescheduling results');
}

// Invalid and unsafe backups fail atomically. Imported running sessions resume paused.
{
  const x = create(), m = x.model;
  const original = m.exportJSON();
  const badLink = JSON.parse(original); badLink.tasks[0].outputLink = 'javascript:alert(1)';
  failure(m.importJSON(JSON.stringify(badLink)), /http/);
  assert.equal(m.getState().tasks[0].outputLink, '');
  const badDate = JSON.parse(original); badDate.tasks[0].date = '2027-02-30';
  failure(m.importJSON(JSON.stringify(badDate)), /date/);
  const cycle = JSON.parse(original); cycle.tasks.find(t => t.id === 'reel-script').dependsOn = ['reel-voice'];
  failure(m.importJSON(JSON.stringify(cycle)), /cycle/);
  const duplicate = JSON.parse(original); duplicate.tasks.push(duplicate.tasks[0]);
  failure(m.importJSON(JSON.stringify(duplicate)), /unique/);
  const badRef = JSON.parse(original); badRef.tasks[0].projectId = 'missing';
  failure(m.importJSON(JSON.stringify(badRef)), /project/);
  failure(m.dispatch('goal.save', { saved: NaN, target: 1000 }), /finite/);
  failure(m.dispatch('task.save', { id: 'reel-script', duration: Infinity }), /finite/);
  ok(m.dispatch('focus.start', { taskId: 'reel-script', minutes: 25 })); x.advance(15000);
  const exported = m.exportJSON(); assert.equal(JSON.parse(exported).focus.running, false);
  const m2 = create().model; ok(m2.importJSON(exported));
  assert.equal(m2.getState().focus.running, false); assert.equal(m2.remainingMs(), 1485000);
  console.log('PASS atomic import, unsafe URL/ref/date/cycle validation and paused backup restore');
}

// Storage failures are honest, and malformed existing data is not silently overwritten.
{
  const blocked = create({ blockRead: true, blockWrite: true }).model;
  assert.equal(blocked.getState().storageStatus.mode, 'memory');
  ok(blocked.dispatch('idea.add', { title: 'Keep this in memory' }));
  assert.equal(blocked.getState().storageStatus.mode, 'memory');
  const saved = new Map([['orbit.fusion.v3', '{broken json'], ['unrelated-app-key', 'do not touch']]);
  const recovered = create({ saved }).model;
  assert.equal(recovered.getState().storageStatus.mode, 'memory');
  ok(recovered.dispatch('idea.add', { title: 'A new note' }));
  assert.equal(saved.get('orbit.fusion.v3'), '{broken json');
  ok(recovered.dispatch('data.reset'));
  assert.equal(recovered.getState().storageStatus.mode, 'saved');
  assert.equal(saved.get('unrelated-app-key'), 'do not touch');
  const quota = create({ blockWrite: true }).model;
  ok(quota.dispatch('task.status', { id: 'reel-script', status: 'done' }));
  assert.equal(quota.getState().storageStatus.mode, 'memory');
  console.log('PASS blocked/quota storage, protected malformed data and scoped reset');
}

// Carry-over sleep/work reservations are visible, and dated tasks cannot straddle the day boundary.
{
  const m = create().model;
  ok(m.dispatch('task.move', { id: 'reel-script', date: m.today(), time: '07:00' }));
  const plan = m.getPlan();
  assert(plan.conflicts.some(c => c.taskId === 'reel-script' && c.otherId === 'anchor-sleep-carry'));
  assert.equal(plan.anchors.find(a => a.id === 'anchor-sleep-carry').time, '06:00');
  assert.equal(plan.anchors.find(a => a.id === 'anchor-sleep-carry').end, 630);
  failure(m.dispatch('task.save', { id: 'reel-script', time: '05:50', duration: 20 }), /06:00/);
  assert.equal(m.getState().tasks.find(t => t.id === 'reel-script').time, '07:00');
  ok(m.dispatch('profile.save', { wake: '05:00', sleep: '22:00', workStart: '23:00', workEnd: '09:00', workDays: [3] }));
  const amended = m.getPlan(); // Thursday inherits Wednesday's work, not a fictitious Thursday shift.
  assert(amended.conflicts.some(c => c.taskId === 'reel-script' && c.otherId === 'anchor-work-carry'));
  assert.equal(amended.anchors.some(a => a.id === 'anchor-work'), false);
  assert(amended.availableMinutes >= 0 && amended.availableMinutes <= 1440);
  console.log('PASS sleep/work carry-over, weekday attribution and bounded dated tasks');
}

// Malformed focus deadlines cannot manufacture time, and undo cannot silently discard an active session.
{
  const x = create(), m = x.model;
  ok(m.dispatch('task.status', { id: 'reel-script', status: 'done' }));
  ok(m.dispatch('focus.start', { taskId: 'reel-voice', minutes: 25 }));
  x.advance(10000);
  failure(m.dispatch('task.status', { id: 'reel-script', status: 'planned' }), /focus session/);
  assert.equal(m.getState().focus.taskId, 'reel-voice');
  assert.equal(m.getState().tasks.find(t => t.id === 'reel-script').status, 'done');
  const invalidDeadline = JSON.parse(x.saved.get(m.storageKey));
  invalidDeadline.focus.deadline += 1000000000;
  failure(m.importJSON(JSON.stringify(invalidDeadline)), /deadline/);
  const invalidElapsed = JSON.parse(m.exportJSON());
  invalidElapsed.focus.elapsedMs += 50000;
  failure(m.importJSON(JSON.stringify(invalidElapsed)), /duration/);
  assert.equal(m.remainingMs(), 1490000);
  ok(m.dispatch('focus.reset'));
  assert.equal(m.getState().focus.taskId, null);
  assert.equal(m.getState().tasks.find(t => t.id === 'reel-voice').status, 'planned');
  console.log('PASS focus backup consistency and protection from silent session loss');
}

// Reset dates follow the reset profile's India time zone, even after a different zone was selected.
{
  const x = create({ now: Date.parse('2027-01-07T23:00:00Z') }), m = x.model;
  ok(m.dispatch('profile.save', { timezone: 'Pacific/Auckland' }));
  assert.equal(m.today(), '2027-01-08');
  ok(m.dispatch('data.reset'));
  assert.equal(m.today(), '2027-01-07');
  assert.equal(m.getState().tasks.find(t => t.id === 'reel-script').date, '2027-01-07');
  console.log('PASS reset uses its own profile time zone for starter dates');
}

// Two tabs cannot silently erase each other's newly saved tasks or focus session.
{
  const first = create(), second = create({ saved: first.saved }), a = first.model, b = second.model;
  ok(a.dispatch('idea.add', { title: 'Captured in the first tab' }));
  ok(a.dispatch('focus.start', { taskId: 'automation-problem', minutes: 25 }));
  failure(b.dispatch('idea.add', { title: 'Captured in the stale tab' }), /another tab/);
  assert.equal(b.getState().focus.taskId, 'automation-problem');
  assert.equal(b.getState().ideas.some(i => i.title === 'Captured in the first tab'), true);
  assert.equal(b.getState().ideas.some(i => i.title === 'Captured in the stale tab'), false);
  ok(b.dispatch('idea.add', { title: 'Captured in the stale tab' }));
  assert.equal(JSON.parse(first.saved.get(a.storageKey)).focus.taskId, 'automation-problem');
  first.storageEvent();
  assert.equal(a.getState().ideas.some(i => i.title === 'Captured in the stale tab'), true);
  failure(a.dispatch('focus.pause'), /another tab/);
  ok(a.dispatch('focus.pause'));
  assert.equal(a.getState().focus.taskId, 'automation-problem');
  assert.equal(a.getState().focus.running, false);
  second.storageEvent('unrelated-app-key');
  assert.equal(b.getState().focus.running, true, 'Unrelated storage events do not mutate this app');
  console.log('PASS two-tab stale-write protection, live adoption and focus preservation');
}

// If unsaved memory-only work exists, an external write is held for explicit resolution.
{
  const first = create(), second = create({ saved: first.saved, blockWrite: true }), a = first.model, b = second.model;
  ok(b.dispatch('idea.add', { title: 'Unsaved work in this tab' }));
  ok(a.dispatch('idea.add', { title: 'Saved work elsewhere' }));
  second.storageEvent();
  assert.equal(b.getState().storageStatus.mode, 'memory');
  assert.equal(b.getState().ideas.some(i => i.title === 'Unsaved work in this tab'), true);
  assert.match(b.getState().storageStatus.message, /unsaved changes/);
  assert.equal(JSON.parse(first.saved.get(a.storageKey)).ideas.some(i => i.title === 'Saved work elsewhere'), true);
  console.log('PASS external changes preserve unsaved memory-only work');
}

// Fusion starts with the six editable activities, no pre-completed history or inferred health logs.
{
  const m = create().model, day = m.today(), plan = m.getPlan(day), health = m.getHealth(day);
  assert.equal(m.storageKey, 'orbit.fusion.v3');
  assert.equal(m.getState().schema, 3);
  assert.equal(m.isDemo, false);
  assert.equal(m.getState().demo, false);
  assert.equal(plan.tasks.length, 6);
  assert.equal(plan.tasks.filter(t => t.status === 'done').length, 0);
  assert.equal(plan.tasks.find(t => t.id === 'morning-reset').time, '10:30');
  assert.equal(plan.tasks.find(t => t.id === 'walk-0').time, '11:15');
  assert.equal(plan.tasks.find(t => t.id === 'reel-script').time, '12:00');
  assert.equal(plan.tasks.find(t => t.id === 'automation-problem').time, '12:45');
  assert.equal(plan.tasks.find(t => t.id === 'learn-export').time, '14:15');
  assert.equal(plan.tasks.find(t => t.id === 'play-0').time, '00:50');
  assert.equal(plan.tasks.find(t => t.id === 'play-0').nextDay, true);
  assert.equal(plan.conflicts.length, 0);
  assert.equal(health.movementMinutes, 0);
  assert.equal(health.waterGlasses, null);
  assert.equal(health.sleepHours, null);
  assert.equal(m.getWeeklyActivity(m.addDays(day, -6)).totals.total, 0);
  assert.equal(m.getHabits(day).rows.every(row => row.days.every(cell => !cell.done)), true);
  assert.equal(m.getState().goal.target, 0);
  console.log('PASS Fusion six-activity starter, explicit overnight play and genuine empty history');
}

// A real v2 plan migrates once, preserves records, and never mutates the original key.
{
  const legacy = create({ legacy: true }), old = legacy.model;
  ok(old.dispatch('profile.save', { name: 'My working plan', workStart: '17:00', sleep: '03:00' }));
  ok(old.dispatch('settings.save', { motion: 'reduced', scene: false }));
  ok(old.dispatch('goal.save', { saved: 300, target: 900 }));
  ok(old.dispatch('idea.add', { title: 'A personal idea', note: 'Keep this during migration.' }));
  ok(old.dispatch('task.save', { id: 'reel-script', title: 'My edited script task', output: 'A personal deliverable' }));
  ok(old.dispatch('focus.start', { taskId: 'reel-script', minutes: 25 }));
  legacy.advance(120000);
  ok(old.dispatch('focus.result', { outcome: 'done', output: 'A completed draft', note: 'My evidence.' }));
  ok(old.dispatch('focus.start', { taskId: 'learn-export', minutes: 25 }));
  legacy.advance(30000);
  const oldRaw = legacy.saved.get(old.storageKey), oldExport = JSON.parse(old.exportJSON());
  const migrated = create({ saved: legacy.saved, now: legacy.now() }), m = migrated.model, after = m.getState();
  assert.equal(after.schema, 3);
  for (const key of ['profile', 'projects', 'ideas', 'sessions', 'goal', 'settings']) {
    assert.deepEqual(JSON.parse(JSON.stringify(after[key])), oldExport[key], key + ' is preserved');
  }
  const tasksWithoutAnchor = JSON.parse(JSON.stringify(after.tasks));
  tasksWithoutAnchor.forEach(task => { assert.equal(task.anchorId, null); delete task.anchorId; });
  assert.deepEqual(tasksWithoutAnchor, oldExport.tasks);
  assert.equal(after.healthLogs.length, 0);
  assert.equal(after.tasks.length, oldExport.tasks.length, 'Migration must not insert extra starter tasks');
  assert.equal(after.focus.taskId, 'learn-export');
  assert.equal(after.focus.running, false);
  assert.equal(after.focus.remainingMs, 1470000);
  assert.equal(after.focus.elapsedMs, 30000);
  assert.equal(after.migration.from, old.storageKey);
  assert(after.migration.copiedAt);
  assert.equal(legacy.saved.get(old.storageKey), oldRaw);
  assert.equal(migrated.writes.every(key => key === 'orbit.fusion.v3'), true);
  ok(m.dispatch('health.save', { date: m.today(), waterGlasses: 4, sleepHours: 7.5 }));
  const copiedV3 = legacy.saved.get(m.storageKey);
  ok(old.dispatch('idea.add', { title: 'Only changed in old Orbit' }));
  const reloaded = create({ saved: legacy.saved, now: legacy.now() });
  assert.equal(reloaded.saved.get(m.storageKey), copiedV3);
  assert.equal(reloaded.reads.includes(old.storageKey), false, 'Existing v3 wins without reading v2 again');
  assert.equal(reloaded.model.getState().ideas.some(i => i.title === 'Only changed in old Orbit'), false);
  assert.equal(reloaded.model.getHealth(m.today()).waterGlasses, 4);
  assert.equal(reloaded.model.getState().migration, null);
  console.log('PASS one-time v2 migration, preserved user records, paused copied timer and untouched legacy key');
}

// Migration failures leave the legacy bytes untouched; blocked writes remain usable in memory.
{
  const brokenRaw = '{invalid old plan', saved = new Map([['orbit.observatory.v2', brokenRaw]]);
  const m = create({ saved }).model;
  assert.equal(saved.get('orbit.observatory.v2'), brokenRaw);
  assert.equal(m.getState().schema, 3);
  assert.match(m.getState().migration.error, /left untouched/);
  assert.equal(m.getPlan().tasks.length, 6);
  const legacy = create({ legacy: true }), oldRaw = legacy.saved.get(legacy.model.storageKey);
  const blocked = create({ saved: legacy.saved, blockWrite: true }).model;
  assert.equal(blocked.getState().storageStatus.mode, 'memory');
  assert.equal(blocked.getState().tasks.length, legacy.model.getState().tasks.length);
  assert.equal(legacy.saved.get(legacy.model.storageKey), oldRaw);
  assert.equal(legacy.saved.has('orbit.fusion.v3'), false);
  assert.equal(JSON.parse(blocked.exportJSON()).schema, 3);
  console.log('PASS malformed legacy protection and recoverable migration when storage is full');
}

// Water and sleep are per-day user records; absent values stay distinct from a recorded zero.
{
  const x = create(), m = x.model, day = m.today(), previous = m.addDays(day, -1);
  ok(m.dispatch('health.water', { date: day, delta: 1 }));
  ok(m.dispatch('health.water', { date: day, delta: 1 }));
  ok(m.dispatch('health.water', { date: day, delta: -1 }));
  assert.equal(m.getHealth(day).waterGlasses, 1);
  ok(m.dispatch('health.save', { date: day, sleepHours: 7.75 }));
  ok(m.dispatch('health.save', { date: previous, waterGlasses: 0, sleepHours: 0 }));
  assert.equal(m.getHealth(day).waterGlasses, 1);
  assert.equal(m.getHealth(day).sleepHours, 7.75);
  assert.equal(m.getHealth(previous).waterGlasses, 0);
  assert.equal(m.getHealth(previous).sleepHours, 0);
  const beforeInvalid = m.exportJSON();
  failure(m.dispatch('health.save', { date: day, waterGlasses: 5, sleepHours: 24.01 }), /range/);
  failure(m.dispatch('health.save', { date: day, waterGlasses: -1 }), /range/);
  failure(m.dispatch('health.save', { date: day, waterGlasses: 1.5 }), /range/);
  failure(m.dispatch('health.save', { date: day, waterGlasses: 101 }), /range/);
  failure(m.dispatch('health.save', { date: day, sleepHours: NaN }), /finite/);
  failure(m.dispatch('health.save', { date: '2027-02-30', sleepHours: 7 }), /date/);
  failure(m.dispatch('health.water', { date: previous, delta: -1 }), /range/);
  failure(m.dispatch('health.water', { date: day, delta: 0 }), /glass/);
  assert.equal(m.exportJSON(), beforeInvalid, 'Rejected health changes are atomic');
  const reloaded = create({ saved: x.saved }).model;
  assert.equal(reloaded.getHealth(day).waterGlasses, 1);
  assert.equal(reloaded.getHealth(day).sleepHours, 7.75);
  ok(reloaded.dispatch('health.save', { date: day, waterGlasses: null }));
  assert.equal(reloaded.getHealth(day).waterGlasses, null);
  assert.equal(reloaded.getHealth(day).sleepHours, 7.75);
  ok(reloaded.dispatch('health.save', { date: day, sleepHours: null }));
  assert.equal(reloaded.getState().healthLogs.some(entry => entry.date === day), false);
  assert.equal(reloaded.getHealth(previous).sleepHours, 0);
  console.log('PASS dated water/sleep, increment/undo, null clearing, reload and atomic bounds validation');
}

// Malformed health backups cannot partially replace the current plan, and v2 imports still work.
{
  const x = create(), m = x.model;
  ok(m.dispatch('health.save', { waterGlasses: 6, sleepHours: 8.25 }));
  const backup = m.exportJSON();
  const duplicate = JSON.parse(backup); duplicate.healthLogs.push(duplicate.healthLogs[0]);
  failure(m.importJSON(JSON.stringify(duplicate)), /unique/);
  const invalid = JSON.parse(backup); invalid.healthLogs[0].sleepHours = 30;
  failure(m.importJSON(JSON.stringify(invalid)), /range/);
  const missing = JSON.parse(backup); delete missing.healthLogs;
  failure(m.importJSON(JSON.stringify(missing)), /Health entries/);
  assert.equal(m.exportJSON(), backup);
  const imported = create().model;
  ok(imported.importJSON(backup));
  assert.equal(imported.getHealth(m.today()).waterGlasses, 6);
  assert.equal(imported.getHealth(m.today()).sleepHours, 8.25);
  const legacy = create({ legacy: true }).model;
  ok(imported.importJSON(legacy.exportJSON()));
  assert.equal(imported.getState().schema, 3);
  assert.equal(imported.getState().healthLogs.length, 0);
  assert.equal(imported.getState().tasks.length, legacy.getState().tasks.length);
  console.log('PASS v3 health backup validation and atomic v2/v3 imports');
}

// Habits and activity follow completion dates, categories and undo; future plans are not history.
{
  const x = create(), m = x.model, day = m.today(), tomorrow = m.addDays(day, 1);
  ok(m.dispatch('task.status', { id: 'walk-0', status: 'done' }));
  ok(m.dispatch('task.status', { id: 'walk-1', status: 'done' }));
  ok(m.dispatch('task.status', { id: 'reel-script', status: 'done' }));
  ok(m.dispatch('task.status', { id: 'automation-problem', status: 'done' }));
  ok(m.dispatch('task.status', { id: 'learn-export', status: 'done' }));
  ok(m.dispatch('task.status', { id: 'career-explain', status: 'done' }));
  ok(m.dispatch('task.status', { id: 'play-0', status: 'done' }));
  assert.equal(m.getHealth(day).movementMinutes, 60);
  assert.equal(m.getHealth(day).movementTaskCount, 2);
  assert.equal(m.getHealth(tomorrow).movementMinutes, 0, 'Scheduled tomorrow but completed today');
  const activity = m.getWeeklyActivity(day);
  assert.equal(activity.days[0].move, 60);
  assert.equal(activity.days[0].learn, 55);
  assert.equal(activity.days[0].create, 60);
  assert.equal(activity.days[0].total, 175);
  assert.equal(activity.totals.total, 175);
  assert.equal(activity.unit, 'completed planned minutes');
  assert.equal(activity.days.slice(1).every(item => item.total === 0), true);
  assert.equal(m.weeklySummary(day).focusMinutes, 0, 'Completion minutes do not invent stopwatch time');
  assert.equal(m.weeklySummary(day).outputs.length, 0);
  const habits = m.getHabits(day);
  assert.equal(habits.days.length, 7);
  assert.equal(habits.rows.every(row => row.days[0].done && row.days[0].count === 2), true);
  ok(m.dispatch('task.status', { id: 'walk-0', status: 'planned' }));
  ok(m.dispatch('task.status', { id: 'walk-1', status: 'planned' }));
  assert.equal(m.getHealth(day).movementMinutes, 0);
  assert.equal(m.getHabits(day).rows.find(row => row.id === 'move').days[0].done, false);
  assert.equal(m.getWeeklyActivity(day).totals.total, 115);
  x.setTime('2027-01-08T00:30:00Z'); // India: next logical day starts at 06:00.
  ok(m.dispatch('task.status', { id: 'walk-0', status: 'done' }));
  assert.equal(m.getHealth(day).movementMinutes, 0);
  assert.equal(m.getHealth(tomorrow).movementMinutes, 30);
  assert.equal(m.getWeeklyActivity(day).days[1].move, 30);
  console.log('PASS completion-day habits, category mapping, planned-minute labels and undo-derived activity');
}

// Sample mode is visibly marked, ephemerally seeded and completely isolated from browser storage.
{
  const real = create(), old = create({ legacy: true, saved: real.saved });
  ok(real.model.dispatch('idea.add', { title: 'Private real-plan note' }));
  const savedBefore = JSON.stringify([...real.saved]), actualBackup = real.model.exportJSON();
  const demo = create({ demo: true, saved: real.saved, blockRead: true, blockWrite: true }), m = demo.model;
  assert.equal(m.isDemo, true);
  assert.equal(m.getState().demo, true);
  assert.equal(m.getState().storageStatus.mode, 'demo');
  assert.match(m.getState().storageStatus.message, /not saved/);
  assert.equal(m.getState().migration, null);
  assert.equal(m.getState().ideas.some(i => i.title === 'Private real-plan note'), false);
  assert.equal(m.getPlan().tasks.length, 6);
  assert.equal(m.getPlan().tasks.filter(t => t.status === 'done').length, 2);
  assert.equal(m.getState().tasks.find(t => t.id === 'morning-reset').status, 'done');
  assert.equal(m.getState().tasks.find(t => t.id === 'walk-0').status, 'done');
  assert.equal(m.getState().tasks.find(t => t.id === 'reel-script').status, 'planned');
  assert.equal(m.getHealth().movementMinutes, 30);
  assert.equal(m.getHealth().waterGlasses, null);
  assert.equal(m.getHealth().sleepHours, null);
  assert.equal(m.getWeeklyActivity(m.addDays(m.today(), -6)).sample, true);
  assert(m.getWeeklyActivity(m.addDays(m.today(), -6)).totals.total > 30);
  assert.equal(m.weeklySummary(m.addDays(m.today(), -6)).focusMinutes, 0);
  ok(m.dispatch('health.save', { waterGlasses: 3, sleepHours: 7.5 }));
  ok(m.dispatch('idea.add', { title: 'Temporary sample note' }));
  ok(m.dispatch('focus.start', { taskId: 'reel-script', minutes: 1 }));
  demo.advance(20000);
  assert.equal(m.remainingMs(), 40000);
  ok(m.dispatch('focus.result', { outcome: 'partial', output: 'Temporary sample draft' }));
  const sampleBackup = m.exportJSON();
  assert.equal(JSON.parse(sampleBackup).sampleData, true);
  assert.equal(JSON.parse(sampleBackup).application, 'Orbit Fusion');
  demo.storageEvent(); demo.storageEvent(null); demo.storageEvent(old.model.storageKey);
  assert.equal(m.getState().ideas.some(i => i.title === 'Temporary sample note'), true);
  ok(m.dispatch('data.reset'));
  assert.equal(m.getPlan().tasks.filter(t => t.status === 'done').length, 2);
  assert.equal(m.getHealth().waterGlasses, null);
  ok(m.importJSON(actualBackup)); // Explicit provided backup only; no implicit browser storage access.
  assert.equal(m.getState().ideas.some(i => i.title === 'Private real-plan note'), true);
  assert.equal(m.getState().storageStatus.mode, 'demo');
  assert.equal(JSON.parse(m.exportJSON()).sampleData, true);
  ok(m.importJSON(sampleBackup));
  assert.equal(m.getHealth().waterGlasses, 3);
  assert.deepEqual(demo.reads, []);
  assert.deepEqual(demo.writes, []);
  assert.equal(JSON.stringify([...real.saved]), savedBefore);
  const realBefore = real.model.exportJSON();
  failure(real.model.importJSON(sampleBackup), /sample data/);
  assert.equal(real.model.exportJSON(), realBefore);
  const freshDemo = create({ demo: true, saved: real.saved }).model;
  assert.equal(freshDemo.getHealth().waterGlasses, null);
  assert.equal(freshDemo.getState().ideas.some(i => i.title === 'Temporary sample note'), false);
  console.log('PASS marked sample data, true clock focus, zero storage access and guarded demo backup import');
}

console.log('All 21 meaningful model check groups passed. These are model tests, not browser rendering tests.');
