/* Orbit Fusion — a private, browser-local planning model. */
(function (global) {
  "use strict";
  const KEY = "orbit.fusion.v3";
  const LEGACY_KEY = "orbit.observatory.v2";
  const SCHEMA = 3;
  // Demo mode has no storage reads or writes, including migration.
  const DEMO = /(?:^|[?&])demo=1(?:&|$)/.test(global.location && global.location.search || "");
  const MAX_BYTES = 8 * 1024 * 1024;
  const STATUS = new Set(["planned", "in_progress", "partial", "done", "skipped"]);
  const KINDS = new Set(["create", "learn", "move", "business", "career", "play", "rest", "personal"]);
  const subscribers = new Set();
  let state;
  let storageLocked = false;
  let lastStoredRaw;
  let hasUnsavedChanges = false;
  let externalChangePending = false;
  let migration = null;
  const OTHER_TAB = "Your plan changed in another tab. Review the updated plan and retry this action.";
  let storageStatus = { mode: "saved", message: "Saved in this browser" };
  const copy = value => JSON.parse(JSON.stringify(value));
  const iso = value => new Date(value === undefined ? Date.now() : value).toISOString();
  const object = value => value !== null && typeof value === "object" && !Array.isArray(value);
  const own = (value, key) => Object.prototype.hasOwnProperty.call(value, key);
  function assert(condition, message) { if (!condition) throw new Error(message); }
  function text(value, label, max, required = false) {
    assert(typeof value === "string", label + " must be text.");
    const clean = value.replace(/\u0000/g, "").trim();
    assert(clean.length <= max, label + " is too long.");
    assert(!required || clean.length > 0, label + " is required.");
    return clean;
  }
  function number(value, label, min, max, integer = false) {
    assert(typeof value === "number" && Number.isFinite(value), label + " must be a finite number.");
    assert(value >= min && value <= max && (!integer || Number.isInteger(value)), label + " is outside the allowed range.");
    return value;
  }
  function identifier(value, label = "ID") {
    assert(typeof value === "string" && /^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/.test(value), label + " is invalid.");
    assert(!["__proto__", "constructor", "prototype"].includes(value), label + " is reserved.");
    return value;
  }
  function dateKey(value) {
    assert(typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value), "Use a date in YYYY-MM-DD format.");
    const parsed = new Date(value + "T12:00:00Z");
    assert(Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value, "The date is invalid.");
    assert(value >= "2000-01-01" && value <= "2100-12-31", "Choose a date between 2000 and 2100.");
    return value;
  }
  function clock(value) {
    assert(typeof value === "string" && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value), "Use a valid 24-hour time.");
    return value;
  }
  function timestamp(value, label, nullable = false) {
    if (value === null && nullable) return null;
    assert(typeof value === "string" && Number.isFinite(Date.parse(value)), label + " is invalid.");
    return new Date(value).toISOString();
  }
  function link(value) {
    const clean = text(value || "", "Output link", 2048);
    if (!clean) return "";
    let parsed;
    try { parsed = new URL(clean); } catch (_) { throw new Error("Use a complete http or https output link."); }
    assert(["https:", "http:"].includes(parsed.protocol), "Output links must use http or https.");
    assert(!parsed.username && !parsed.password, "Output links cannot contain a username or password.");
    return parsed.href;
  }
  function addDays(value, amount) {
    dateKey(value); number(amount, "Day offset", -36525, 36525, true);
    const d = new Date(value + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + amount);
    return d.toISOString().slice(0, 10);
  }
  function zonedParts(now, timezone) {
    const values = {};
    new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(now)).forEach(part => { values[part.type] = part.value; });
    return { date: values.year + "-" + values.month + "-" + values.day, minute: Number(values.hour) * 60 + Number(values.minute) };
  }
  function today(now = Date.now()) {
    const p = zonedParts(now, state ? state.profile.timezone : "Asia/Kolkata");
    return p.minute < 360 ? addDays(p.date, -1) : p.date;
  }
  function minuteOfDay(value) {
    clock(value); const [h, m] = value.split(":").map(Number); const raw = h * 60 + m;
    return raw < 360 ? raw + 1440 : raw;
  }
  function formatDate(value, options) {
    dateKey(value);
    return new Intl.DateTimeFormat("en-GB", Object.assign({ timeZone: "UTC", day: "numeric", month: "short" }, options || {})).format(new Date(value + "T12:00:00Z"));
  }
  function id(prefix) {
    let suffix;
    if (global.crypto && typeof global.crypto.randomUUID === "function") suffix = global.crypto.randomUUID().replace(/-/g, "");
    else suffix = Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
    return prefix + "-" + suffix;
  }
  function idleFocus() {
    return { taskId: null, preset: 25, remainingMs: 1500000, deadline: null, running: false, startedAt: null, elapsedMs: 0, lastStartedAt: null };
  }
  function seed() {
    const createdAt = iso();
    const local = zonedParts(Date.now(), "Asia/Kolkata");
    const date = local.minute < 360 ? addDays(local.date, -1) : local.date;
    const projects = [
      { id: "reels", name: "Hinglish Reel Lab", description: "Give one original idea a voice, then make it watchable.", outcome: "A first narrated reel", kind: "create" },
      { id: "automation", name: "Automation Studio", description: "Make one repetitive business task easier with a small demonstration.", outcome: "One useful workflow demonstration", kind: "business" },
      { id: "career", name: "Career & capability", description: "Build something you can explain, demonstrate and improve.", outcome: "A clear system explanation", kind: "career" },
      { id: "life", name: "Life outside work", description: "A rhythm with movement, curiosity, play and breathing room.", outcome: "A day with room to live", kind: "personal" }
    ];
    const tasks = [];
    const add = (taskId, title, projectId, offset, time, duration, priority, kind, output, dependsOn = [], anchorId = null) => tasks.push({ id: taskId, title, projectId, date: addDays(date, offset), time, duration, priority, kind, output, dependsOn, anchorId, status: "planned", notes: "", outputLink: "", completedAt: null, createdAt });
    add("morning-reset", "Morning reset", "life", 0, "10:30", 20, 4, "personal", "A calm start and one clear plan for the day.", [], "anchor-wake");
    add("reel-script", "Write the first Hinglish script.", "reels", 0, "12:00", 25, 1, "create", "A short original script, ready to read aloud.");
    add("reel-voice", "Compare two narration voices", "reels", 1, "12:00", 30, 1, "create", "One preferred voice and a brief reason.", ["reel-script"]);
    add("reel-audio", "Export a usable voice track", "reels", 2, "12:00", 20, 1, "create", "A clearly named voice track, checked from beginning to end.", ["reel-voice"]);
    add("reel-edit", "Assemble the first reel draft", "reels", 3, "12:00", 45, 1, "create", "One complete draft using original visuals, narration and captions.", ["reel-audio"]);
    add("reel-review", "Review and refine the draft", "reels", 4, "12:00", 20, 1, "create", "One reviewed reel with a useful improvement.", ["reel-edit"]);
    add("automation-problem", "Map one small automation", "automation", 0, "12:45", 35, 4, "business", "One repetitive task described with its inputs, handoffs and outcome.");
    add("automation-map", "Map the inputs and handoffs", "automation", 2, "12:45", 30, 4, "business", "A short workflow map using fictional information.", ["automation-problem"]);
    add("automation-build", "Build one useful part", "automation", 4, "12:45", 45, 4, "business", "A working demonstration with a clear result.", ["automation-map"]);
    add("automation-questions", "Prepare questions for a possible user", "automation", 6, "13:00", 20, 2, "business", "Five questions about how the task happens today.", ["automation-build"]);
    add("learn-export", "Learn voice export", "reels", 0, "14:15", 25, 2, "learn", "A small export checklist in your own words.");
    add("career-explain", "Explain one system you know", "career", 3, "14:15", 30, 2, "career", "A one-page explanation without confidential details.");
    add("weekly-review", "Look back and choose what comes next", "life", 6, "14:15", 20, 2, "personal", "One lesson from the week and one next commitment.");
    for (let day = 0; day < 7; day++) {
      add("walk-" + day, "Walk outside", "life", day, "11:15", 30, 3, "move", "Some time outside at a comfortable pace.");
      add("play-" + day, "Gaming", "life", day, "00:50", 60, 5, "play", "Personal time after the workday.");
    }
    return {
      schema: SCHEMA, starter: true,
      profile: { name: "", timezone: "Asia/Kolkata", wake: "10:30", workStart: "16:30", workEnd: "00:30", sleep: "02:30", workDays: [1, 2, 3, 4, 5], breaks: [{ id: "lunch", title: "Lunch & breathing room", time: "13:30", duration: 45 }, { id: "dinner", title: "Dinner break", time: "20:30", duration: 30 }] },
      tasks, projects,
      ideas: [{ id: "idea-voices", title: "One idea, two voices", note: "Explore how a Hinglish script changes with a different delivery.", createdAt }, { id: "idea-workflow", title: "A simpler handoff", note: "Notice a repetitive task and sketch a small experiment using sample data.", createdAt }],
      sessions: [], healthLogs: [], goal: { saved: 0, target: 0 }, focus: idleFocus(), settings: { motion: "full", scene: true }
    };
  }
  function seedDemo() {
    const sample = seed();
    sample.tasks.filter(task => ["morning-reset", "walk-0"].includes(task.id)).forEach(task => { task.status = "done"; task.completedAt = iso(); });
    const date = sample.tasks.find(task => task.id === "reel-script").date;
    // Explicit sample history lives only in demo memory. Real plans start empty.
    for (let offset = 1; offset <= 7; offset++) {
      const day = addDays(date, -offset), endedAt = day + "T12:00:00.000Z";
      const categories = [{ kind: "move", title: "Sample movement", minutes: 20 + offset % 3 * 5 }, { kind: "learn", title: "Sample learning", minutes: 15 + offset % 4 * 5 }, { kind: "create", title: "Sample creation", minutes: 20 + offset % 3 * 10 }];
      categories.forEach((category, index) => sample.tasks.push({ id: "demo-" + category.kind + "-" + offset, title: category.title, projectId: "life", date: day, time: ["11:15", "12:00", "14:15"][index], duration: category.minutes, priority: 3, kind: category.kind, output: "Illustrative sample activity", dependsOn: [], anchorId: null, status: "done", notes: "Sample data for previewing Orbit Fusion.", outputLink: "", completedAt: endedAt, createdAt: endedAt }));
    }
    return sample;
  }
  function validate(raw) {
    assert(object(raw) && [2, SCHEMA].includes(raw.schema), "Choose an Orbit version 2 or Fusion version 3 backup.");
    assert(typeof raw.starter === "boolean", "The starter-plan flag is invalid.");
    assert(object(raw.profile), "Profile data is missing.");
    const p = raw.profile;
    const timezone = text(p.timezone, "Time zone", 80, true);
    try { new Intl.DateTimeFormat("en", { timeZone: timezone }).format(new Date()); } catch (_) { throw new Error("The time zone is not supported."); }
    assert(Array.isArray(p.workDays) && p.workDays.length <= 7, "Workdays are invalid.");
    const workDays = p.workDays.map(day => number(day, "Workday", 0, 6, true));
    assert(new Set(workDays).size === workDays.length, "Workdays must be unique.");
    assert(Array.isArray(p.breaks) && p.breaks.length <= 12, "Breaks are invalid.");
    const breaks = p.breaks.map(item => {
      assert(object(item), "A break is invalid.");
      return { id: identifier(item.id, "Break ID"), title: text(item.title, "Break title", 80, true), time: clock(item.time), duration: number(item.duration, "Break duration", 5, 240, true) };
    });
    assert(new Set(breaks.map(b => b.id)).size === breaks.length, "Break IDs must be unique.");
    const profile = { name: text(p.name, "Name", 60), timezone, wake: clock(p.wake), workStart: clock(p.workStart), workEnd: clock(p.workEnd), sleep: clock(p.sleep), workDays, breaks };
    assert(profile.wake !== profile.sleep, "Wake and sleep times must differ.");
    assert(profile.workStart !== profile.workEnd, "Work start and end times must differ.");
    assert(Array.isArray(raw.projects) && raw.projects.length > 0 && raw.projects.length <= 50, "Projects are missing or exceed the limit.");
    const projects = raw.projects.map(project => {
      assert(object(project), "A project is invalid.");
      assert(KINDS.has(project.kind), "Project category is invalid.");
      return { id: identifier(project.id, "Project ID"), name: text(project.name, "Project name", 100, true), description: text(project.description, "Project description", 1000), outcome: text(project.outcome, "Project outcome", 1000), kind: project.kind };
    });
    const projectIDs = new Set(projects.map(project => project.id));
    assert(projectIDs.size === projects.length, "Project IDs must be unique.");
    assert(Array.isArray(raw.tasks) && raw.tasks.length <= 1000, "Tasks exceed the limit of 1,000.");
    const tasks = raw.tasks.map(task => {
      assert(object(task), "A task is invalid.");
      assert(projectIDs.has(task.projectId), "A task refers to a missing project.");
      assert(STATUS.has(task.status), "Task status is invalid.");
      assert(KINDS.has(task.kind), "Task category is invalid.");
      assert(Array.isArray(task.dependsOn) && task.dependsOn.length <= 25, "Task prerequisites are invalid.");
      const anchorId = task.anchorId === undefined ? null : task.anchorId;
      assert(anchorId === null || anchorId === "anchor-wake", "The linked daily anchor is invalid.");
      return { id: identifier(task.id, "Task ID"), title: text(task.title, "Task title", 160, true), projectId: task.projectId, date: dateKey(task.date), time: clock(task.time), duration: number(task.duration, "Duration", 1, 720, true), priority: number(task.priority, "Priority", 1, 5, true), kind: task.kind, status: task.status, dependsOn: task.dependsOn.map(dependency => identifier(dependency, "Prerequisite ID")), anchorId, notes: text(task.notes, "Task notes", 4000), output: text(task.output, "Expected output", 2000), outputLink: link(task.outputLink), completedAt: timestamp(task.completedAt, "Completion date", true), createdAt: timestamp(task.createdAt, "Task creation date") };
    });
    tasks.forEach(task => assert(minuteOfDay(task.time) + task.duration <= 1800, "A task cannot run past 06:00 the next day. Split it into two tasks across those dates."));
    const taskMap = new Map(tasks.map(task => [task.id, task]));
    assert(taskMap.size === tasks.length, "Task IDs must be unique.");
    const visiting = new Set(), visited = new Set();
    function visit(task) {
      assert(!visiting.has(task.id), "Task prerequisites contain a cycle.");
      if (visited.has(task.id)) return;
      visiting.add(task.id);
      assert(new Set(task.dependsOn).size === task.dependsOn.length, "Task prerequisites must be unique.");
      task.dependsOn.forEach(dep => { assert(dep !== task.id && taskMap.has(dep), "A task prerequisite is missing or refers to itself."); visit(taskMap.get(dep)); });
      assert(task.status !== "done" || task.dependsOn.every(dep => taskMap.get(dep).status === "done"), "A completed task has an unfinished prerequisite.");
      assert(task.status !== "done" || task.completedAt !== null, "A completed task needs a completion date.");
      assert(task.status === "done" || task.completedAt === null, "Only completed tasks can have a completion date.");
      visiting.delete(task.id); visited.add(task.id);
    }
    tasks.forEach(visit);
    assert(Array.isArray(raw.ideas) && raw.ideas.length <= 200, "Ideas exceed the limit of 200.");
    const ideas = raw.ideas.map(idea => {
      assert(object(idea), "An idea is invalid.");
      return { id: identifier(idea.id, "Idea ID"), title: text(idea.title, "Idea title", 160, true), note: text(idea.note, "Idea note", 2000), createdAt: timestamp(idea.createdAt, "Idea creation date") };
    });
    assert(new Set(ideas.map(idea => idea.id)).size === ideas.length, "Idea IDs must be unique.");
    assert(Array.isArray(raw.sessions) && raw.sessions.length <= 5000, "Sessions exceed the limit of 5,000.");
    const sessions = raw.sessions.map(session => {
      assert(object(session), "A session is invalid.");
      assert(["done", "partial", "reschedule"].includes(session.outcome), "Session outcome is invalid.");
      assert(projectIDs.has(session.projectId), "A session refers to a missing project.");
      const startedAt = timestamp(session.startedAt, "Session start"), endedAt = timestamp(session.endedAt, "Session end");
      assert(Date.parse(endedAt) >= Date.parse(startedAt), "A session ends before it starts.");
      const durationSeconds = number(session.durationSeconds, "Session duration", 0, 86400);
      assert(durationSeconds * 1000 <= Date.parse(endedAt) - Date.parse(startedAt) + 1000, "A session duration exceeds its elapsed time.");
      return { id: identifier(session.id, "Session ID"), taskId: identifier(session.taskId, "Session task ID"), taskTitle: text(session.taskTitle, "Session task title", 160, true), projectId: session.projectId, logicalDate: dateKey(session.logicalDate), startedAt, endedAt, durationSeconds, outcome: session.outcome, note: text(session.note, "Session note", 4000), output: text(session.output, "Session output", 2000), outputLink: link(session.outputLink) };
    });
    assert(new Set(sessions.map(session => session.id)).size === sessions.length, "Session IDs must be unique.");
    const rawHealth = raw.schema === 2 ? [] : raw.healthLogs;
    assert(Array.isArray(rawHealth) && rawHealth.length <= 4000, "Health entries are invalid or exceed the limit of 4,000 days.");
    const healthLogs = rawHealth.map(entry => {
      assert(object(entry), "A health entry is invalid.");
      return { date: dateKey(entry.date), waterGlasses: entry.waterGlasses === null ? null : number(entry.waterGlasses, "Water glasses", 0, 100, true), sleepHours: entry.sleepHours === null ? null : number(entry.sleepHours, "Sleep hours", 0, 24), updatedAt: timestamp(entry.updatedAt, "Health entry date") };
    });
    assert(new Set(healthLogs.map(entry => entry.date)).size === healthLogs.length, "Health entries must have unique dates.");
    assert(object(raw.goal), "Goal data is missing.");
    const goal = { saved: number(raw.goal.saved, "Amount set aside", 0, 1e12), target: number(raw.goal.target, "Goal amount", 0, 1e12) };
    assert(object(raw.settings) && ["full", "reduced", "off"].includes(raw.settings.motion) && typeof raw.settings.scene === "boolean", "Display settings are invalid.");
    const settings = { motion: raw.settings.motion, scene: raw.settings.scene };
    assert(object(raw.focus), "Focus state is missing.");
    const f = raw.focus;
    assert(f.taskId === null || taskMap.has(f.taskId), "The focus task no longer exists.");
    assert(typeof f.running === "boolean", "Focus running state is invalid.");
    const preset = number(f.preset, "Focus duration", 1, 240);
    const focus = { taskId: f.taskId, preset, remainingMs: number(f.remainingMs, "Remaining time", 0, preset * 60000), deadline: f.deadline === null ? null : number(f.deadline, "Focus deadline", 0, 9e15), running: f.running, startedAt: timestamp(f.startedAt, "Focus start", true), elapsedMs: number(f.elapsedMs, "Focus elapsed time", 0, 86400000), lastStartedAt: f.lastStartedAt === null ? null : number(f.lastStartedAt, "Focus segment start", 0, 9e15) };
    assert(!focus.running || (focus.taskId !== null && focus.deadline !== null && focus.lastStartedAt !== null && focus.startedAt !== null), "Running focus data is incomplete.");
    assert(focus.running || (focus.deadline === null && focus.lastStartedAt === null), "Paused focus cannot have a running deadline.");
    assert(Math.abs(focus.remainingMs + focus.elapsedMs - preset * 60000) <= 2, "Focus remaining and elapsed time do not match its duration.");
    assert(!focus.running || Math.abs(focus.deadline - focus.lastStartedAt - focus.remainingMs) <= 2, "Focus deadline does not match its remaining time.");
    assert(!focus.running || focus.lastStartedAt >= Date.parse(focus.startedAt), "Focus segment starts before its session.");
    assert(focus.taskId !== null || (!focus.running && focus.startedAt === null && focus.elapsedMs === 0), "An empty focus session has elapsed work.");
    if (focus.taskId !== null) {
      const active = taskMap.get(focus.taskId);
      assert(active.status === "in_progress" && focus.startedAt !== null, "An active focus session needs an in-progress task and a start time.");
      assert(active.dependsOn.every(dep => taskMap.get(dep).status === "done"), "Record or discard the focus session before changing its prerequisites.");
    }
    return { schema: SCHEMA, starter: raw.starter, profile, tasks, projects, ideas, sessions, healthLogs, goal, focus, settings };
  }
  function save() {
    if (DEMO) { storageStatus = { mode: "demo", message: "Sample data · changes are not saved" }; return; }
    if (storageLocked) { hasUnsavedChanges = true; return; }
    try {
      const raw = JSON.stringify(state);
      global.localStorage.setItem(KEY, raw);
      lastStoredRaw = raw; hasUnsavedChanges = false;
      storageStatus = { mode: "saved", message: "Saved in this browser" };
    } catch (_) {
      hasUnsavedChanges = true;
      storageStatus = { mode: "memory", message: "Browser storage is unavailable or full. Export a backup before closing this page." };
    }
  }
  function syncLatestStorage() {
    if (DEMO) return false;
    if (storageLocked) return false;
    let raw;
    try { raw = global.localStorage.getItem(KEY); } catch (_) { return false; }
    if (raw === lastStoredRaw) return false;
    if (lastStoredRaw === undefined && raw === null) { lastStoredRaw = null; return false; }
    if (hasUnsavedChanges) {
      storageLocked = true;
      storageStatus = { mode: "memory", message: "Another tab changed the saved plan while this tab has unsaved changes. Export this tab before reloading, importing a backup or resetting." };
      notify(); return true;
    }
    if (raw === null) {
      lastStoredRaw = null; storageLocked = true;
      storageStatus = { mode: "memory", message: "Saved data was removed in another tab. This tab's plan is held in memory; export it before closing, or explicitly import or reset to save again." };
      notify(); return true;
    }
    try {
      assert(raw.length <= MAX_BYTES, "Saved data is too large.");
      const next = validate(JSON.parse(raw));
      if (next.focus.running && next.focus.deadline <= Date.now()) settleFocus(next);
      state = next; lastStoredRaw = raw;
      storageStatus = { mode: "saved", message: "Updated from another tab in this browser" };
      notify(); return true;
    } catch (_) {
      storageLocked = true;
      storageStatus = { mode: "memory", message: "Data changed in another tab but could not be read. It has been left untouched. Export this tab's plan before importing or resetting; changes here stay in memory." };
      notify(); return true;
    }
  }
  function checkForExternalChanges() {
    const changed = syncLatestStorage();
    if (changed || externalChangePending) {
      externalChangePending = false;
      throw new Error(storageLocked ? storageStatus.message : OTHER_TAB);
    }
  }
  function elapsedNow(focus, now = Date.now()) {
    return focus.elapsedMs + (focus.running && focus.lastStartedAt !== null ? Math.max(0, Math.min(focus.remainingMs, now - focus.lastStartedAt)) : 0);
  }
  function remainingMs(now = Date.now()) {
    const f = state.focus;
    return f.running && f.deadline !== null ? Math.max(0, Math.min(f.remainingMs, f.deadline - now)) : f.remainingMs;
  }
  function settleFocus(target, now = Date.now()) {
    const f = target.focus;
    if (f.running) {
      f.elapsedMs = elapsedNow(f, now);
      f.remainingMs = Math.max(0, Math.min(f.remainingMs, f.deadline - now));
    }
    f.running = false; f.deadline = null; f.lastStartedAt = null;
  }
  function getState() {
    const value = copy(state);
    value.focus.remainingMs = remainingMs(); value.focus.elapsedMs = elapsedNow(state.focus);
    value.focus.running = state.focus.running && value.focus.remainingMs > 0;
    value.storageStatus = copy(storageStatus);
    value.demo = DEMO;
    value.migration = migration ? copy(migration) : null;
    return value;
  }
  function notify() {
    subscribers.forEach(fn => { try { fn(getState()); } catch (error) { if (global.console) global.console.error("Orbit view update failed", error); } });
  }
  function findTask(target, taskId) {
    const task = target.tasks.find(item => item.id === taskId);
    assert(task, "That task is no longer available."); return task;
  }
  function readyIn(target, task) { return task.dependsOn.every(dep => target.tasks.some(candidate => candidate.id === dep && candidate.status === "done")); }
  function isReady(taskOrId) {
    const task = typeof taskOrId === "string" ? state.tasks.find(item => item.id === taskOrId) : taskOrId;
    return Boolean(task && readyIn(state, task));
  }
  function cascadeUndo(target) {
    let changed = true;
    while (changed) {
      changed = false;
      target.tasks.forEach(task => { if (task.status === "done" && !readyIn(target, task)) { task.status = "planned"; task.completedAt = null; changed = true; } });
    }
    if (target.focus.taskId) assert(readyIn(target, findTask(target, target.focus.taskId)), "Record or discard the focus session before undoing its prerequisite.");
  }
  function anchorsFor(date, profile = state.profile) {
    const anchors = [];
    const add = (anchorId, title, time, duration, kind) => { const start = minuteOfDay(time); anchors.push({ id: anchorId, title, time, duration, start, end: start + duration, kind, nextDay: start >= 1440 }); };
    const wake = minuteOfDay(profile.wake), sleep = minuteOfDay(profile.sleep);
    add("anchor-wake", "Wake & breakfast", profile.wake, 45, "wake");
    if (profile.workDays.includes(new Date(date + "T12:00:00Z").getUTCDay())) {
      const start = minuteOfDay(profile.workStart); let end = minuteOfDay(profile.workEnd); while (end <= start) end += 1440;
      add("anchor-work", "Work", profile.workStart, end - start, "work");
    }
    profile.breaks.forEach(item => add("anchor-" + item.id, item.title, item.time, item.duration, "meal"));
    let nextWake = wake; while (nextWake <= sleep) nextWake += 1440;
    add("anchor-sleep", "Wind down & sleep", profile.sleep, nextWake - sleep, "rest");
    return anchors.sort((a, b) => a.start - b.start);
  }
  function overlap(a, b) { return Math.max(0, Math.min(a.end, b.end) - Math.max(a.start, b.start)); }
  function mergedMinutes(intervals) {
    const sorted = intervals.filter(item => item.end > item.start).sort((a, b) => a.start - b.start);
    if (!sorted.length) return 0;
    let start = sorted[0].start, end = sorted[0].end, total = 0;
    for (let i = 1; i < sorted.length; i++) {
      if (sorted[i].start <= end) end = Math.max(end, sorted[i].end);
      else { total += end - start; start = sorted[i].start; end = sorted[i].end; }
    }
    return total + end - start;
  }
  function getPlan(date = today()) {
    dateKey(date);
    const tasks = state.tasks.filter(task => task.date === date).map(task => Object.assign(copy(task), { start: minuteOfDay(task.time), end: minuteOfDay(task.time) + task.duration, nextDay: minuteOfDay(task.time) >= 1440, ready: readyIn(state, task) })).sort((a, b) => a.start - b.start || a.priority - b.priority);
    const anchors = anchorsFor(date);
    // A logical day starts at 06:00. Preserve any reservation continuing from
    // the previous day, including its actual weekday-specific work schedule.
    anchorsFor(addDays(date, -1)).forEach(anchor => {
      const end = anchor.end - 1440;
      if (end > 360) {
        const start = Math.max(360, anchor.start - 1440);
        anchors.push(Object.assign({}, anchor, { id: anchor.id + "-carry", title: (anchor.kind === "rest" ? "Sleep" : anchor.title) + " · continued", time: String(Math.floor(start / 60) % 24).padStart(2, "0") + ":" + String(start % 60).padStart(2, "0"), start, end, duration: end - start, nextDay: false, carryOver: true }));
      }
    });
    anchors.sort((a, b) => a.start - b.start);
    const conflicts = [];
    tasks.filter(task => task.status !== "skipped").forEach((task, index, active) => {
      anchors.forEach(anchor => { const minutes = overlap(task, anchor); if (minutes && task.anchorId !== anchor.id) conflicts.push({ taskId: task.id, otherId: anchor.id, otherTitle: anchor.title, type: "anchor", minutes }); });
      active.slice(index + 1).forEach(other => { const minutes = overlap(task, other); if (minutes) { conflicts.push({ taskId: task.id, otherId: other.id, otherTitle: other.title, type: "task", minutes }); conflicts.push({ taskId: other.id, otherId: task.id, otherTitle: task.title, type: "task", minutes }); } });
    });
    const start = 360, end = 1800;
    const busy = anchors.map(anchor => ({ start: Math.max(start, anchor.start), end: Math.min(end, anchor.end) }));
    const occupied = busy.concat(tasks.filter(task => task.status !== "skipped").map(task => ({ start: Math.max(start, task.start), end: Math.min(end, task.end) })));
    return { date, tasks, anchors, conflicts, availableMinutes: Math.max(0, end - start - mergedMinutes(occupied)), plannedMinutes: tasks.filter(task => task.status !== "skipped").reduce((sum, task) => sum + task.duration, 0), completedCount: tasks.filter(task => task.status === "done").length, starter: state.starter };
  }
  function nextTask(date = today()) {
    dateKey(date);
    const tasks = state.tasks.filter(task => task.date === date && !["done", "skipped"].includes(task.status) && readyIn(state, task)).sort((a, b) => a.priority - b.priority || minuteOfDay(a.time) - minuteOfDay(b.time));
    return tasks.length ? copy(tasks[0]) : null;
  }
  function projectProgress(projectId) {
    const tasks = state.tasks.filter(task => task.projectId === projectId);
    const done = tasks.filter(task => task.status === "done").length;
    const next = tasks.filter(task => !["done", "skipped"].includes(task.status) && readyIn(state, task)).sort((a, b) => a.date.localeCompare(b.date) || a.priority - b.priority || minuteOfDay(a.time) - minuteOfDay(b.time))[0];
    return { done, total: tasks.length, percent: tasks.length ? Math.round(done / tasks.length * 100) : 0, next: next ? copy(next) : null };
  }
  function weeklySummary(startDate = today()) {
    dateKey(startDate); const end = addDays(startDate, 6);
    const days = Array.from({ length: 7 }, (_, n) => ({ date: addDays(startDate, n), completed: 0, focusMinutes: 0 }));
    const sessions = state.sessions.filter(session => session.logicalDate >= startDate && session.logicalDate <= end);
    const completed = state.tasks.filter(task => {
      if (task.status !== "done" || !task.completedAt) return false;
      const date = today(Date.parse(task.completedAt)); return date >= startDate && date <= end;
    });
    completed.forEach(task => { const day = days.find(item => item.date === today(Date.parse(task.completedAt))); if (day) day.completed++; });
    sessions.forEach(session => { const day = days.find(item => item.date === session.logicalDate); if (day) day.focusMinutes += session.durationSeconds / 60; });
    days.forEach(day => { day.focusMinutes = Math.round(day.focusMinutes); });
    const outputs = sessions.filter(session => session.output || session.outputLink || session.note).map(session => ({ taskId: session.taskId, title: session.taskTitle, projectId: session.projectId, date: session.logicalDate, outcome: session.outcome, output: session.output, outputLink: session.outputLink, note: session.note }));
    return { start: startDate, end, completedTasks: completed.length, focusMinutes: Math.round(sessions.reduce((sum, session) => sum + session.durationSeconds, 0) / 60), sessions: copy(sessions), outputs, days };
  }
  function activityCategory(kind) {
    if (kind === "move") return "move";
    if (["learn", "career"].includes(kind)) return "learn";
    if (["create", "business"].includes(kind)) return "create";
    return null;
  }
  function activityDays(startDate) {
    dateKey(startDate); const end = dateKey(addDays(startDate, 6));
    const days = Array.from({ length: 7 }, (_, offset) => ({ date: addDays(startDate, offset), move: 0, learn: 0, create: 0, total: 0, counts: { move: 0, learn: 0, create: 0 } }));
    const byDate = new Map(days.map(day => [day.date, day]));
    state.tasks.forEach(task => {
      const category = activityCategory(task.kind);
      if (task.status !== "done" || !task.completedAt || !category) return;
      const day = byDate.get(today(Date.parse(task.completedAt)));
      if (day) { day[category] += task.duration; day.total += task.duration; day.counts[category]++; }
    });
    return { start: startDate, end, days };
  }
  function getWeeklyActivity(startDate = today()) {
    const result = activityDays(startDate), totals = { move: 0, learn: 0, create: 0, total: 0 };
    const days = result.days.map(day => {
      const entry = { date: day.date, move: day.move, learn: day.learn, create: day.create, total: day.total };
      Object.keys(totals).forEach(key => { totals[key] += entry[key]; });
      return entry;
    });
    return { start: result.start, end: result.end, days, totals, unit: "completed planned minutes", sample: DEMO };
  }
  function getHabits(startDate = today()) {
    const result = activityDays(startDate);
    return { start: result.start, end: result.end, days: result.days.map(day => day.date), rows: [{ id: "move", label: "Move" }, { id: "learn", label: "Learn" }, { id: "create", label: "Create" }].map(row => ({ ...row, days: result.days.map(day => ({ date: day.date, done: day.counts[row.id] > 0, count: day.counts[row.id], minutes: day[row.id] })) })), sample: DEMO };
  }
  function getHealth(date = today()) {
    dateKey(date);
    const entry = state.healthLogs.find(item => item.date === date);
    const movement = state.tasks.filter(task => task.kind === "move" && task.status === "done" && task.completedAt && today(Date.parse(task.completedAt)) === date);
    return { date, waterGlasses: entry ? entry.waterGlasses : null, sleepHours: entry ? entry.sleepHours : null, movementMinutes: movement.reduce((sum, task) => sum + task.duration, 0), movementTaskCount: movement.length };
  }
  function saveHealth(target, payload) {
    const date = dateKey(payload.date === undefined ? today() : payload.date);
    assert(own(payload, "waterGlasses") || own(payload, "sleepHours"), "Enter water or sleep to update this day.");
    const previous = target.healthLogs.find(entry => entry.date === date);
    const entry = previous ? copy(previous) : { date, waterGlasses: null, sleepHours: null, updatedAt: iso() };
    if (own(payload, "waterGlasses")) entry.waterGlasses = payload.waterGlasses === null ? null : number(payload.waterGlasses, "Water glasses", 0, 100, true);
    if (own(payload, "sleepHours")) entry.sleepHours = payload.sleepHours === null ? null : number(payload.sleepHours, "Sleep hours", 0, 24);
    entry.updatedAt = iso();
    target.healthLogs = target.healthLogs.filter(item => item.date !== date);
    if (entry.waterGlasses !== null || entry.sleepHours !== null) target.healthLogs.push(entry);
    target.healthLogs.sort((a, b) => a.date.localeCompare(b.date));
    return date;
  }
  function newTask(payload) {
    return { id: id("task"), title: payload.title, projectId: payload.projectId || "life", date: payload.date, time: payload.time, duration: payload.duration, status: "planned", priority: payload.priority === undefined ? 3 : payload.priority, kind: payload.kind || "personal", dependsOn: payload.dependsOn || [], anchorId: payload.anchorId || null, notes: payload.notes || "", output: payload.output || "", outputLink: payload.outputLink || "", completedAt: null, createdAt: iso() };
  }
  function assignTask(task, payload) {
    ["title", "projectId", "date", "time", "duration", "priority", "kind", "dependsOn", "anchorId", "notes", "output", "outputLink"].forEach(key => { if (own(payload, key)) task[key] = payload[key]; });
  }
  function dispatch(type, payload = {}) {
    try {
      assert(typeof type === "string" && object(payload), "This action is invalid.");
      checkForExternalChanges();
      let next = copy(state); const data = {}; let message = "Updated";
      switch (type) {
        case "task.save": {
          const task = payload.id ? findTask(next, payload.id) : newTask(payload);
          assignTask(task, payload);
          if (!payload.id) next.tasks.push(task);
          data.taskId = task.id; next.starter = false; message = "Task saved"; break;
        }
        case "task.move": {
          const task = findTask(next, payload.id); task.date = payload.date; task.time = payload.time; next.starter = false; data.taskId = task.id; message = "Task moved"; break;
        }
        case "task.status": {
          assert(STATUS.has(payload.status), "Choose a valid task status.");
          const task = findTask(next, payload.id);
          assert(payload.status !== "done" || readyIn(next, task), "Finish this task’s prerequisites first.");
          if (next.focus.taskId === task.id && ["done", "skipped"].includes(payload.status)) throw new Error("Record or discard the active focus session first.");
          task.status = payload.status; task.completedAt = payload.status === "done" ? (task.completedAt || iso()) : null;
          cascadeUndo(next); next.starter = false; message = payload.status === "done" ? "Task completed" : "Task status updated"; break;
        }
        case "task.delete": {
          findTask(next, payload.id);
          assert(next.focus.taskId !== payload.id, "Record or discard this task’s active focus session first.");
          assert(!next.tasks.some(task => task.dependsOn.includes(payload.id)), "This task has later steps depending on it. Edit those prerequisites before deleting it.");
          next.tasks = next.tasks.filter(task => task.id !== payload.id); next.starter = false; message = "Task removed"; break;
        }
        case "idea.add": {
          const idea = { id: id("idea"), title: payload.title, note: payload.note || "", createdAt: iso() }; next.ideas.unshift(idea); data.ideaId = idea.id; message = "Idea captured"; break;
        }
        case "idea.remove": {
          assert(next.ideas.some(idea => idea.id === payload.id), "That idea is no longer available."); next.ideas = next.ideas.filter(idea => idea.id !== payload.id); message = "Idea removed"; break;
        }
        case "idea.schedule": {
          const idea = next.ideas.find(item => item.id === payload.id); assert(idea, "That idea is no longer available.");
          const task = newTask(Object.assign({}, payload, { title: idea.title, notes: idea.note }));
          next.tasks.push(task); next.ideas = next.ideas.filter(item => item.id !== idea.id); next.starter = false; data.taskId = task.id; message = "Idea added to your plan"; break;
        }
        case "profile.save": {
          ["name", "timezone", "wake", "workStart", "workEnd", "sleep", "workDays", "breaks"].forEach(key => { if (own(payload, key)) next.profile[key] = payload[key]; }); message = "Daily anchors updated"; break;
        }
        case "goal.save": {
          next.goal = { saved: payload.saved, target: payload.target }; message = "Goal updated"; break;
        }
        case "health.save": {
          data.date = saveHealth(next, payload); message = "Health entry saved"; break;
        }
        case "health.water": {
          number(payload.delta, "Water adjustment", -1, 1, true);
          assert(payload.delta !== 0, "Choose one glass to add or undo.");
          const date = payload.date === undefined ? today() : dateKey(payload.date);
          const previous = next.healthLogs.find(entry => entry.date === date);
          data.date = saveHealth(next, { date, waterGlasses: (previous && previous.waterGlasses || 0) + payload.delta });
          message = payload.delta > 0 ? "Water logged" : "Water entry adjusted"; break;
        }
        case "settings.save": {
          ["motion", "scene"].forEach(key => { if (own(payload, key)) next.settings[key] = payload[key]; }); message = "Display settings updated"; break;
        }
        case "focus.start": {
          const task = findTask(next, payload.taskId);
          assert(!["done", "skipped"].includes(task.status), "Choose an unfinished task to focus on.");
          assert(readyIn(next, task), "Finish this task’s prerequisites first.");
          assert(next.focus.taskId === null, "Record or discard the current session before starting another.");
          const minutes = payload.minutes === undefined ? Math.min(90, task.duration) : payload.minutes;
          number(minutes, "Focus duration", 1, 240);
          const now = Date.now(); next.focus = { taskId: task.id, preset: minutes, remainingMs: minutes * 60000, deadline: now + minutes * 60000, running: true, startedAt: iso(now), elapsedMs: 0, lastStartedAt: now };
          task.status = "in_progress"; next.starter = false; data.taskId = task.id; message = "Focus started"; break;
        }
        case "focus.pause": {
          assert(next.focus.taskId !== null, "Choose a task before starting focus."); settleFocus(next); message = "Focus paused"; break;
        }
        case "focus.resume": {
          assert(next.focus.taskId !== null, "Choose a task before starting focus.");
          if (next.focus.running && next.focus.deadline > Date.now()) return { ok: true, state: getState(), message: "Focus is already running" };
          if (next.focus.running) settleFocus(next);
          assert(next.focus.remainingMs > 0, "This timer is complete. Record the result or reset it to start another session.");
          next.focus.running = true; next.focus.lastStartedAt = Date.now(); next.focus.deadline = Date.now() + next.focus.remainingMs; message = "Focus resumed"; break;
        }
        case "focus.reset": {
          if (next.focus.taskId) { const task = findTask(next, next.focus.taskId); if (task.status === "in_progress") task.status = "planned"; }
          next.focus = idleFocus(); message = "Focus session discarded"; break;
        }
        case "focus.result": {
          assert(next.focus.taskId !== null, "There is no focus session to record.");
          assert(["done", "partial", "reschedule"].includes(payload.outcome), "Choose how the session went.");
          const task = findTask(next, next.focus.taskId);
          settleFocus(next);
          const endedAt = iso(); const session = { id: id("session"), taskId: task.id, taskTitle: task.title, projectId: task.projectId, logicalDate: today(Date.parse(next.focus.startedAt)), startedAt: next.focus.startedAt, endedAt, durationSeconds: Math.round(next.focus.elapsedMs / 1000), outcome: payload.outcome, note: payload.note || "", output: payload.output || "", outputLink: payload.outputLink || "" };
          next.sessions.unshift(session);
          if (payload.note) task.notes = payload.note;
          if (payload.outputLink) task.outputLink = payload.outputLink;
          task.status = payload.outcome === "done" ? "done" : "partial"; task.completedAt = payload.outcome === "done" ? endedAt : null;
          if (payload.outcome === "reschedule") { task.date = payload.date; task.time = payload.time; task.status = "planned"; }
          next.focus = idleFocus(); data.sessionId = session.id; data.taskId = task.id; next.starter = false; message = payload.outcome === "done" ? "Finished — your next step is ready" : "Progress recorded"; break;
        }
        case "data.reset": {
          next = DEMO ? seedDemo() : seed(); storageLocked = false; migration = null; message = DEMO ? "Sample day restored" : "Starter plan restored"; break;
        }
        default: throw new Error("That action is not available.");
      }
      const validated = validate(next); assert(JSON.stringify(validated).length <= MAX_BYTES, "Your plan is too large. Export a backup before removing older records.");
      state = validated; save(); notify();
      return { ok: true, state: getState(), data, message };
    } catch (error) { return { ok: false, error: error.message || "The update could not be saved." }; }
  }
  function exportJSON() {
    const snapshot = copy(state); settleFocus(snapshot);
    return JSON.stringify({ exportedAt: iso(), application: "Orbit Fusion", sampleData: DEMO, ...snapshot }, null, 2);
  }
  function importJSON(value) {
    try {
      assert(typeof value === "string" && value.length <= MAX_BYTES, "Choose an Orbit JSON backup smaller than 8 MB.");
      let raw; try { raw = JSON.parse(value); } catch (_) { throw new Error("The selected file is not valid JSON."); }
      assert(DEMO || !raw || raw.sampleData !== true, "This backup contains sample data. Open sample mode to load it; your real plan has not been changed.");
      const next = validate(raw); checkForExternalChanges(); settleFocus(next); state = next; storageLocked = false; save(); notify();
      return { ok: true, state: getState(), message: DEMO ? "Backup opened in temporary sample mode" : "Backup restored in this browser" };
    } catch (error) { return { ok: false, error: error.message || "The backup could not be restored." }; }
  }
  function load() {
    if (DEMO) { state = validate(seedDemo()); storageStatus = { mode: "demo", message: "Sample data · changes are not saved" }; return; }
    let raw;
    try { raw = global.localStorage.getItem(KEY); lastStoredRaw = raw; }
    catch (_) { state = seed(); storageStatus = { mode: "memory", message: "Browser storage is unavailable. Export a backup before closing this page." }; return; }
    if (raw) {
      try {
        assert(raw.length <= MAX_BYTES, "Saved data is too large."); state = validate(JSON.parse(raw));
        if (state.focus.running && state.focus.deadline <= Date.now()) { settleFocus(state); save(); }
      } catch (_) {
        state = seed(); storageLocked = true; storageStatus = { mode: "memory", message: "Saved data could not be read and has been left untouched. Import a backup or reset to replace it; current changes stay in memory." };
      }
    } else {
      let legacy;
      try { legacy = global.localStorage.getItem(LEGACY_KEY); } catch (_) { legacy = null; }
      if (legacy) {
        try {
          assert(legacy.length <= MAX_BYTES, "Saved data is too large.");
          const rawLegacy = JSON.parse(legacy);
          assert(rawLegacy.schema === 2 && rawLegacy.sampleData !== true, "Previous data is not a real Orbit v2 plan.");
          state = validate(rawLegacy);
          // Pause a copied session so the two application versions do not run it twice.
          if (state.focus.taskId) settleFocus(state);
          migration = { from: LEGACY_KEY, copiedAt: iso() };
          save();
          if (storageStatus.mode === "saved") storageStatus.message = "Your previous Orbit plan was copied here. The original remains unchanged.";
          return;
        } catch (_) { migration = { from: LEGACY_KEY, copiedAt: null, error: "Previous Orbit data could not be read and was left untouched." }; }
      }
      state = seed(); save();
    }
  }
  load();
  if (!DEMO && typeof global.addEventListener === "function") global.addEventListener("storage", event => {
    if (event.key !== KEY && event.key !== null) return;
    if (syncLatestStorage()) externalChangePending = true;
  });
  global.OrbitModel = Object.freeze({ getState, subscribe(fn) { assert(typeof fn === "function", "A listener must be a function."); subscribers.add(fn); return () => subscribers.delete(fn); }, dispatch, today, getPlan, nextTask, remainingMs, projectProgress, weeklySummary, getHealth, getHabits, getWeeklyActivity, exportJSON, importJSON, addDays, minuteOfDay, isReady, formatDate, storageKey: KEY, legacyStorageKey: LEGACY_KEY, isDemo: DEMO });
})(typeof window !== "undefined" ? window : globalThis);
