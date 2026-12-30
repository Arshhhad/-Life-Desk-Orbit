(() => {
    const root = document.getElementById("life-desk-orbit");
    if (!root) return;
    const q = (selector) => root.querySelector(selector);
    const qa = (selector) => Array.from(root.querySelectorAll(selector));
    const escape = (value) => String(value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
    const icon = (name) => '<i data-lucide="' + name + '" aria-hidden="true"></i>';
    const icons = () => { if (globalThis.lucide) globalThis.lucide.createIcons({ icons: globalThis.lucide.icons, attrs: { width: 16, height: 16 }, root }); };
    const settings = { motion: "Soft", stars: 60 };
    const osReduced = () => Boolean(globalThis.matchMedia && globalThis.matchMedia("(prefers-reduced-motion: reduce)").matches);
    const motionTime = (normal = 430) => osReduced() || settings.motion === "Still" ? 0 : settings.motion === "Snappy" ? Math.round(normal * .58) : normal;
    const announce = (message) => { q("[data-orbit-status]").textContent = message; };
    const animations = new Set();
    const animationTargets = new WeakMap();
    const done = new Set();
    let view = "today", projectId = "reels", selectedDay = 3, detailId = null, detailOpener = null, planet = null, graphicsActive = false;
    let navAnimation = null, preset = 25, remaining = 25 * 60000, deadline = null, timerInterval = null, timerRunning = false;
    let sampleFrame = null, sampling = false;
    const tasks = {
      walk: { title: "A walk outside", category: "MOVEMENT", minutes: 30, note: "An easy-paced walk before your workday. Choose a familiar route and a pace that feels comfortable.", output: "Thirty planned minutes to move and spend some time outside.", deps: [] },
      script: { title: "Write a Hinglish test script", category: "HINGLISH REEL LAB", minutes: 25, note: "Choose one everyday idea. Write a short original script that moves naturally between Hindi and English, then read it aloud.", output: "One short script you can use to compare voices.", deps: [] },
      learn: { title: "Learn how narration is exported", category: "LEARN & APPLY", minutes: 20, note: "Look through the export options in a narration tool. Note the audio format, naming convention and one setting you want to try.", output: "A small export checklist in your own words.", deps: [] },
      voice: { title: "Compare two narration voices", category: "HINGLISH REEL LAB", minutes: 30, note: "Use the same completed script for both versions. Compare clarity, Hinglish pronunciation and the feel of the delivery.", output: "One preferred voice and a brief reason.", deps: ["script"] },
      audio: { title: "Export a usable voice track", category: "HINGLISH REEL LAB", minutes: 20, note: "Export the chosen narration, give it a clear name and check its start and ending.", output: "A voice track ready for your edit.", deps: ["voice"] },
      edit: { title: "Assemble the first reel draft", category: "HINGLISH REEL LAB", minutes: 45, note: "Combine your own visuals, captions and narration into a simple first version.", output: "A complete draft, ready to review.", deps: ["audio"] },
      review: { title: "Review and refine the draft", category: "HINGLISH REEL LAB", minutes: 20, note: "Watch the draft once without stopping. Choose one useful improvement, then make that change.", output: "One reviewed reel draft.", deps: ["edit"] },
      problem: { title: "Choose one repetitive business task", category: "AUTOMATION STUDIO", minutes: 25, note: "Pick a small, concrete workflow: a routine report, a lead handoff, or an approval follow-up. Use fictional data for the demonstration.", output: "A one-sentence problem statement.", deps: [] },
      map: { title: "Map the inputs and handoffs", category: "AUTOMATION STUDIO", minutes: 30, note: "Sketch where the information comes from, who uses it and where errors need attention.", output: "A simple workflow map.", deps: ["problem"] },
      prototype: { title: "Build one useful part", category: "AUTOMATION STUDIO", minutes: 45, note: "Make the smallest demonstration that shows the idea working, with a clear way to inspect the result.", output: "One working demonstration.", deps: ["map"] },
      ask: { title: "Prepare questions for a possible user", category: "AUTOMATION STUDIO", minutes: 20, note: "Ask how the task happens today, which part takes effort, and what would make a change useful.", output: "Five questions for a future conversation.", deps: ["prototype"] },
      layout: { title: "Choose your workspace essentials", category: "PERSONAL WORKSPACE", minutes: 20, note: "Choose the few areas that deserve daily visibility. Keep the rest one click away.", output: "A short list of essential views.", deps: [] },
      rhythm: { title: "Try the plan against an ordinary day", category: "PERSONAL WORKSPACE", minutes: 20, note: "Check the plan against your work hours, meals and downtime. Reduce it if it feels crowded.", output: "A rhythm that leaves breathing room.", deps: ["layout"] },
      career: { title: "Explain one system you know", category: "CAREER & CAPABILITY", minutes: 30, note: "Choose a system you have worked with. Outline its purpose, main components and two decisions you can explain clearly. Keep confidential details out of the exercise.", output: "A one-page explanation of a system and its tradeoffs.", deps: [] },
      gaming: { title: "A little time just for you", category: "PERSONAL TIME", minutes: 60, note: "00:50–01:50, after work. A game, a familiar world, and time that does not need to produce anything.", output: "An hour of personal time before winding down.", deps: [], informational: true },
      sleep: { title: "Leave space to wind down", category: "REST & RESET", minutes: 480, note: "This example routine reserves 02:30–10:30 for sleep, after your workday and personal time. These are planned hours, not measured sleep.", output: "An eight-hour planned sleep window.", deps: [], informational: true }
    };
    const projects = {
      reels: { name: "Hinglish Reel Lab", tag: "CREATE SOMETHING", description: "Take one idea from your own words to a narrated reel you can watch and improve.", output: "Your first narrated reel", ids: ["script", "voice", "audio", "edit", "review"] },
      automation: { name: "Automation Studio", tag: "EXPLORE AN OPPORTUNITY", description: "Turn a small repetitive task into a demonstration of something useful.", output: "One small workflow demonstration", ids: ["problem", "map", "prototype", "ask"] },
      workspace: { name: "Personal Workspace", tag: "MAKE SPACE", description: "Shape a useful planning space around your real working hours and interests.", output: "A day you can actually follow", ids: ["layout", "rhythm"] }
    };
    const week = [
      { name: "Monday", short: "MON", focus: "Map one automation", project: "automation", time: "12:00", minutes: 25 },
      { name: "Tuesday", short: "TUE", focus: "Learn by making", project: "workspace", time: "12:00", minutes: 20 },
      { name: "Wednesday", short: "WED", focus: "A small workflow", project: "automation", time: "12:00", minutes: 30 },
      { name: "Thursday", short: "THU", focus: "Write a Hinglish script", project: "reels", time: "12:00", minutes: 25 },
      { name: "Friday", short: "FRI", focus: "Review & explore", project: "reels", time: "12:00", minutes: 30 },
      { name: "Saturday", short: "SAT", focus: "Make something longer", project: "automation", time: "13:00", minutes: 45 },
      { name: "Sunday", short: "SUN", focus: "An unhurried reset", project: "workspace", time: "14:00", minutes: 20 }
    ];
    const ideas = [
      { title: "One script, two voices", note: "Explore how the same Hinglish idea changes with a different delivery.", icon: "audio-lines", task: "voice" },
      { title: "Make one small thing easier", note: "Turn a repetitive task into a workflow you can explain and demonstrate.", icon: "workflow", project: "automation" },
      { title: "Learn, then use it", note: "Keep a small output beside a learning session. Something you can try today.", icon: "book-open", task: "learn" },
      { title: "Explain your decisions", note: "Practise describing the tradeoffs behind a system you know well.", icon: "network", task: "career" }
    ];
    function animate(element, frames, duration) {
      if (!element || !element.animate || !duration) return null;
      const animation = element.animate(frames, { duration, easing: "cubic-bezier(.22,1,.36,1)" });
      animations.add(animation);
      animationTargets.set(animation, element);
      if (animation.finished) animation.finished.then(() => animations.delete(animation), () => animations.delete(animation));
      return animation;
    }
    function settle(element, distance = 10, milliseconds = 380) {
      return animate(element, [{ transform: "translateY(" + distance + "px)", opacity: .5 }, { transform: "translateY(0)", opacity: 1 }], motionTime(milliseconds));
    }
    function alignNav(shouldAnimate) {
      const nav = q(".od-nav"), pill = q("[data-orbit-nav-pill]");
      const button = nav.querySelector('[data-orbit-nav="' + (view === "focus" ? "today" : view) + '"]');
      if (!button) return;
      const origin = nav.getBoundingClientRect(), box = button.getBoundingClientRect(), previous = pill.getBoundingClientRect();
      const target = { x: box.left - origin.left, y: box.top - origin.top, w: box.width, h: box.height };
      const before = { x: previous.left - origin.left, y: previous.top - origin.top, w: previous.width, h: previous.height };
      if (navAnimation) navAnimation.cancel();
      pill.style.left = target.x + "px"; pill.style.top = target.y + "px"; pill.style.width = target.w + "px"; pill.style.height = target.h + "px";
      if (!shouldAnimate || !before.w || !motionTime()) return;
      const union = { x: Math.min(before.x, target.x), y: Math.min(before.y, target.y), w: Math.max(before.x + before.w, target.x + target.w) - Math.min(before.x, target.x), h: Math.max(before.y + before.h, target.y + target.h) - Math.min(before.y, target.y) };
      const frame = (rect, offset) => ({ left: rect.x + "px", top: rect.y + "px", width: rect.w + "px", height: rect.h + "px", offset });
      navAnimation = animate(pill, [frame(before, 0), frame(union, .35), frame(target, 1)], motionTime(490));
    }
    function flip(element, before, milliseconds = 560) {
      const after = element.getBoundingClientRect();
      if (!before.width || !after.width) return;
      const scale = Math.max(.55, Math.min(1.8, before.width / after.width));
      animate(element, [{ transform: "translate(" + (before.left - after.left) + "px," + (before.top - after.top) + "px) scale(" + scale + ")", transformOrigin: "0 0" }, { transform: "translate(0,0) scale(1)", transformOrigin: "0 0" }], motionTime(milliseconds));
    }
    function showView(next, shouldAnimate = true) {
      if (!q('[data-orbit-view="' + next + '"]')) return;
      const oldView = view, sharedTitle = q("[data-orbit-shared-title]"), scene = q("[data-orbit-scene]");
      const moveShared = next === "focus" || oldView === "focus";
      const titleBefore = sharedTitle.getBoundingClientRect(), sceneBefore = scene.getBoundingClientRect();
      if (moveShared) {
        for (const animation of animations) if (animationTargets.get(animation) === sharedTitle || animationTargets.get(animation) === scene) { animation.cancel(); animations.delete(animation); }
        q(next === "focus" ? "[data-orbit-title-slot]" : "[data-orbit-title-home]").append(sharedTitle);
        q(next === "focus" ? "[data-orbit-focus-scene-slot]" : "[data-orbit-scene-home]").append(scene);
      }
      view = next; closeDetail(false);
      qa("[data-orbit-view]").forEach((section) => { section.hidden = section.getAttribute("data-orbit-view") !== next; });
      qa(".od-nav [data-orbit-nav]").forEach((button) => button.setAttribute("aria-pressed", String(button.getAttribute("data-orbit-nav") === (next === "focus" ? "today" : next))));
      const labels = {
        today: ["Your day, with a little space.", "Space for your ideas. Time for your life."],
        week: ["Give the week a little shape.", "A possible rhythm for making, learning, moving and living."],
        projects: ["From a thought to a thing.", "Choose a project. Find the next step you can actually take."],
        growth: ["Build your own possibilities.", "Capability, small experiments and a goal you choose."],
        ideas: ["Keep a little curiosity.", "A place for the things you want to try next."],
        focus: ["Focus room", ""]
      };
      q("[data-orbit-path]").textContent = "/ " + (next === "focus" ? "Focus" : next.charAt(0).toUpperCase() + next.slice(1));
      q("[data-orbit-heading-wrap]").hidden = next === "focus";
      q("[data-orbit-heading]").textContent = labels[next][0]; q("[data-orbit-subheading]").textContent = labels[next][1];
      alignNav(shouldAnimate);
      if (next === "today" || next === "focus") {
        if (planet) { planet.resize(); planet.setFocus(next === "focus"); }
        if (shouldAnimate && moveShared && (oldView === "today" || oldView === "focus")) { flip(sharedTitle, titleBefore); flip(scene, sceneBefore, 600); }
      }
      if (shouldAnimate && !moveShared) settle(q('[data-orbit-view="' + next + '"]'), 12, 400);
      else if (shouldAnimate && next === "focus") settle(q(".od-focus-clock"), 15, 560);
      if (next === "focus" && shouldAnimate) q("[data-orbit-run]").focus({ preventScroll: true });
      else if (oldView === "focus" && next === "today" && shouldAnimate) q("[data-orbit-start-focus]").focus({ preventScroll: true });
      announce("");
    }
    function ready(id) { return tasks[id].deps.every((dependency) => done.has(dependency)); }
    function updateProgress(shouldAnimate = true) {
      const count = ["walk", "script", "learn"].filter((id) => done.has(id)).length;
      q("[data-orbit-done]").textContent = count;
      q("[data-orbit-progress-meter]").setAttribute("stroke-dashoffset", String(144.513 * (1 - count / 3)));
      q("[data-orbit-progress-label]").setAttribute("aria-label", count + " of three selected actions complete");
      qa("[data-orbit-toggle]").forEach((button) => {
        const id = button.getAttribute("data-orbit-toggle"), complete = done.has(id);
        button.setAttribute("aria-pressed", String(complete));
        if (button.classList.contains("od-check")) {
          button.innerHTML = complete ? icon("check") : "";
          button.setAttribute("aria-label", (complete ? "Undo completion: " : "Mark done: ") + tasks[id].title);
          const row = button.closest("[data-orbit-row]"); if (row) row.classList.toggle("od-done", complete);
        } else button.innerHTML = (complete ? "Undo completion" : "Mark task done") + icon(complete ? "undo-2" : "check");
      });
      q("[data-orbit-project-count]").textContent = projects.reels.ids.filter((id) => done.has(id)).length;
      qa(".od-project-steps [data-orbit-open]").forEach((button) => { const id = button.getAttribute("data-orbit-open"); button.classList.toggle("od-step-complete", done.has(id)); button.classList.toggle("od-step-current", !done.has(id) && ready(id)); });
      icons(); if (shouldAnimate) settle(q("[data-orbit-done]"), 4, 270);
    }
    function toggleTask(id) {
      if (!tasks[id] || tasks[id].informational) return;
      if (!done.has(id) && !ready(id)) { openDetail(id); announce("Finish the prerequisite first: " + tasks[tasks[id].deps.find((dependency) => !done.has(dependency))].title + "."); return; }
      if (done.has(id)) {
        done.delete(id); let changed = true;
        while (changed) { changed = false; for (const candidate of Object.keys(tasks)) if (done.has(candidate) && !ready(candidate)) { done.delete(candidate); changed = true; } }
        announce("Completion undone. Dependent later steps are ready again after their prerequisites.");
      } else { done.add(id); announce(tasks[id].title + " marked done."); }
      updateProgress(); renderProject(false);
      if (detailId === id) openDetail(id, detailOpener, false);
    }
    function closeDetail(restore = true) {
      q("[data-orbit-detail]").hidden = true; detailId = null;
      if (restore && detailOpener && detailOpener.isConnected && detailOpener.focus) detailOpener.focus({ preventScroll: true });
    }
    function openDetail(id, opener, shouldAnimate = true) {
      if (!tasks[id]) return;
      detailId = id; if (opener) detailOpener = opener;
      const task = tasks[id], dependencies = task.deps.filter((dependency) => !done.has(dependency));
      const action = task.informational ? "" : '<button class="od-button od-primary" type="button" data-orbit-toggle="' + id + '" aria-pressed="' + done.has(id) + '">' + (done.has(id) ? "Undo completion" : "Mark task done") + '</button>';
      const focus = id === "script" ? '<button class="od-button" type="button" data-orbit-start-focus>' + icon("play") + 'Start focus</button>' : "";
      const meta = dependencies.length ? "First: " + dependencies.map((dependency) => tasks[dependency].title).join(", ") : task.minutes + (task.informational ? " min planned" : " min · ready when you are");
      const panel = q("[data-orbit-detail]");
      panel.innerHTML = '<div class="od-detail-head"><div><span class="od-label">' + escape(task.category) + '</span><h2 class="od-serif">' + escape(task.title) + '</h2></div><button class="od-close" type="button" data-orbit-close aria-label="Close activity details">' + icon("x") + '</button></div><p>' + escape(task.note) + '</p><p><strong style="font-weight:500">A useful finish:</strong> ' + escape(task.output) + '</p><div class="od-detail-actions">' + action + focus + '<span>' + escape(meta) + '</span></div>';
      panel.hidden = false; icons();
      if (shouldAnimate) { settle(panel, 9, 340); panel.querySelector("[data-orbit-close]").focus({ preventScroll: true }); }
    }
    function renderProject(shouldAnimate = true) {
      const project = projects[projectId], complete = project.ids.filter((id) => done.has(id)).length;
      q("[data-orbit-project-tabs]").innerHTML = Object.entries(projects).map(([id, item]) => '<button class="cursor-interaction" type="button" data-orbit-project="' + id + '" aria-pressed="' + (id === projectId) + '">' + escape(item.name) + '</button>').join("");
      q("[data-orbit-project-view]").innerHTML = '<div class="od-project-feature"><section class="od-project-description"><span class="od-label">' + escape(project.tag) + '</span><h2 class="od-serif">' + escape(project.name) + '</h2><p>' + escape(project.description) + '</p></section><section class="od-project-output"><span class="od-label">THE THING YOU WILL MAKE</span><h3 class="od-serif">' + escape(project.output) + '</h3><p>' + complete + ' of ' + project.ids.length + ' steps complete</p></section></div><div class="od-step-list">' + project.ids.map((id, index) => { const task = tasks[id], complete = done.has(id), available = ready(id); return '<div class="od-step-row ' + (!complete && available ? "od-ready" : "") + '"><span>' + String(index + 1).padStart(2, "0") + '</span><div><h3>' + escape(task.title) + '</h3><p>' + task.minutes + ' min · ' + (complete ? "Completed" : available ? "Ready to begin" : "After " + escape(tasks[task.deps[0]].title.toLowerCase())) + '</p></div><button class="od-button ' + (available && !complete ? "od-primary" : "") + '" type="button" ' + (complete ? 'data-orbit-toggle="' + id + '">Undo' : 'data-orbit-open="' + id + '">' + (available ? "Open step" : "See prerequisite")) + '</button></div>'; }).join("") + '</div>';
      icons(); if (shouldAnimate) settle(q("[data-orbit-project-view]"), 10, 430);
    }
    function selectDay(index, shouldAnimate = true) {
      selectedDay = index; const day = week[index];
      qa("[data-orbit-day-column]").forEach((column) => column.classList.toggle("od-chosen", Number(column.getAttribute("data-orbit-day-column")) === index));
      qa("[data-orbit-day]").forEach((button) => button.setAttribute("aria-pressed", String(Number(button.getAttribute("data-orbit-day")) === index)));
      q("[data-orbit-week-note]").innerHTML = '<div><span class="od-label">' + day.name.toUpperCase() + ' / FOCUS</span><h2 class="od-serif">' + escape(day.focus) + '</h2><p>' + day.minutes + ' minutes set aside. Later project steps depend on earlier work being ready.</p></div><button class="od-button" type="button" data-orbit-project="' + day.project + '">See the project' + icon("arrow-right") + '</button>';
      icons();
      if (shouldAnimate) { settle(q("[data-orbit-week-note]"), 7, 350); settle(q('[data-orbit-day-column="' + index + '"]'), -3, 280); }
    }
    function renderWeek() {
      q("[data-orbit-week]").innerHTML = week.map((day, index) => '<div class="od-week-day" data-orbit-day-column="' + index + '"><button class="cursor-interaction" type="button" data-orbit-day="' + index + '" aria-pressed="' + (index === selectedDay) + '"><span>' + day.short + '</span><strong>' + (index < 5 ? "Workday" : "Your time") + '</strong></button><div class="od-week-block od-walk-block"><time>11:15 · 30 min</time><p>A walk outside</p></div><div class="od-week-block"><time>' + day.time + ' · ' + day.minutes + ' min</time><p>' + escape(day.focus) + '</p></div>' + (index < 5 ? '<div class="od-week-block od-work-block"><time>16:30–00:30</time><p>Work<br>+ meal breaks</p></div>' : '<div class="od-week-block od-work-block"><time>Afternoon</time><p>Room to explore<br>or take it easy</p></div>') + '<div class="od-week-block od-play-block"><time>' + (index < 5 ? "00:50 · after work" : "Evening") + '</time><p>Personal time</p></div></div>').join("");
      selectDay(selectedDay, false);
    }
    function renderIdeas(shouldAnimate = false) {
      q("[data-orbit-ideas]").innerHTML = ideas.map((idea, index) => '<section class="od-idea">' + icon(idea.icon) + '<h2 class="od-serif">' + escape(idea.title) + '</h2><p>' + escape(idea.note) + '</p>' + (idea.task ? '<button class="od-button od-quiet" type="button" data-orbit-open="' + idea.task + '">Explore this' + icon("arrow-up-right") + '</button>' : idea.project ? '<button class="od-button od-quiet" type="button" data-orbit-project="' + idea.project + '">Open the project' + icon("arrow-up-right") + '</button>' : '<button class="od-button od-quiet" type="button" data-orbit-remove-idea="' + index + '">Remove idea' + icon("x") + '</button>') + '</section>').join("");
      icons(); if (shouldAnimate) settle(q("[data-orbit-ideas]"), 8, 360);
    }
    function renderTimer() {
      const seconds = Math.ceil(remaining / 1000), text = String(Math.floor(seconds / 60)).padStart(2, "0") + ":" + String(seconds % 60).padStart(2, "0");
      q("[data-orbit-timer]").textContent = text;
      q("[data-orbit-run]").textContent = timerRunning ? "Pause" : remaining <= 0 ? "Start again" : "Start";
      q("[data-orbit-side-time]").textContent = timerRunning ? text + " remaining" : remaining < preset * 60000 && remaining > 0 ? text + " paused" : "One thing at a time";
      qa("[data-orbit-preset]").forEach((button) => button.setAttribute("aria-pressed", String(Number(button.getAttribute("data-orbit-preset")) === preset)));
    }
    function pauseTimer() {
      if (timerRunning) remaining = Math.max(0, deadline - Date.now());
      timerRunning = false; deadline = null;
      if (timerInterval) { globalThis.clearInterval(timerInterval); timerInterval = null; }
      renderTimer();
    }
    function startTimer() {
      if (timerRunning) return;
      if (remaining <= 0) remaining = preset * 60000;
      deadline = Date.now() + remaining; timerRunning = true;
      q("[data-orbit-focus-note]").textContent = "Just this one task. Everything else can wait a moment.";
      renderTimer();
      timerInterval = globalThis.setInterval(() => {
        if (!root.isConnected) { pauseTimer(); if (planet) planet.destroy(); return; }
        remaining = Math.max(0, deadline - Date.now());
        if (remaining <= 0) { pauseTimer(); q("[data-orbit-focus-note]").textContent = "Your focus time is complete. Take a breath, then decide what comes next."; announce("Focus time complete. Mark the task done when it is finished."); }
        else renderTimer();
      }, 250);
    }
    function refreshChecks() {
      q("[data-orbit-render-status]").textContent = graphicsActive ? "Interactive 3D active" : "Static illustrated fallback";
      q("[data-orbit-motion-status]").textContent = osReduced() ? "On · system preference" : settings.motion === "Still" ? "On · Still selected" : "Off · " + settings.motion.toLowerCase() + " transitions";
      q("[data-orbit-width-status]").textContent = Math.round(root.getBoundingClientRect().width) + " px";
    }
    function graphicsStatus(supported) {
      graphicsActive = Boolean(supported);
      q("[data-orbit-canvas]").style.opacity = supported ? "1" : "0";
      q("[data-orbit-fallback]").hidden = supported;
      qa("[data-orbit-rotate]").forEach((button) => { button.disabled = !supported; });
      q("[data-orbit-angle-label]").textContent = supported ? "View angle" : "Still view";
      refreshChecks();
    }
    function sampleMotion() {
      if (sampling) return;
      const output = q("[data-orbit-motion-result]"), button = q("[data-orbit-motion-test]");
      if (!globalThis.requestAnimationFrame) { output.textContent = "Frame sampling is unavailable in this browser."; return; }
      if (document.hidden) { output.textContent = "Keep this preview visible, then try the sample again."; return; }
      if (view !== "today" && view !== "focus") { output.textContent = "Open Today or Focus to include the planet area in the sample."; return; }
      sampling = true; button.disabled = true; button.textContent = "Sampling…";
      output.textContent = "Sampling 90 frames in this browser.";
      const intervals = []; let previous = null, count = 0, rotated = false, reversed = false;
      if (planet && graphicsActive && !osReduced() && settings.motion !== "Still") { planet.rotate(.16); rotated = true; }
      const finish = (message) => {
        if (rotated && !reversed && planet && graphicsActive && root.isConnected && !document.hidden) planet.rotate(-.16);
        sampling = false; sampleFrame = null; button.disabled = false; button.textContent = "Test motion here"; output.textContent = message;
      };
      const step = (timestamp) => {
        sampleFrame = null;
        if (!root.isConnected || document.hidden || q("[data-orbit-checks]").hidden || (view !== "today" && view !== "focus")) { finish("Sample stopped because the preview changed or was no longer visible. Try again while it stays open."); return; }
        if (previous !== null && timestamp > previous) intervals.push(timestamp - previous);
        previous = timestamp; count += 1;
        if (count === 45 && rotated && planet && graphicsActive) { planet.rotate(-.16); reversed = true; }
        if (count >= 90) {
          if (!intervals.length) { finish("The browser did not provide a usable frame sample."); return; }
          const ordered = intervals.slice().sort((a, b) => a - b), median = ordered[Math.floor(ordered.length / 2)], baseline = ordered[Math.floor((ordered.length - 1) * .25)];
          const slow = intervals.filter((value) => value > baseline * 2).length;
          finish("Median frame interval: " + median.toFixed(1) + " ms. " + slow + " of " + intervals.length + " intervals exceeded 2× the sample baseline." + (!graphicsActive ? " The static fallback was active." : osReduced() || settings.motion === "Still" ? " Reduced motion was respected." : ""));
        } else sampleFrame = globalThis.requestAnimationFrame(step);
      };
      sampleFrame = globalThis.requestAnimationFrame(step);
    }
    root.addEventListener("click", (event) => {
      const button = event.target.closest("button");
      if (!button || !root.contains(button) || button.disabled) return;
      if (button.hasAttribute("data-orbit-nav")) showView(button.getAttribute("data-orbit-nav"));
      else if (button.hasAttribute("data-orbit-start-focus")) { showView("focus"); startTimer(); }
      else if (button.hasAttribute("data-orbit-project")) { projectId = button.getAttribute("data-orbit-project"); renderProject(); showView("projects"); }
      else if (button.hasAttribute("data-orbit-toggle")) toggleTask(button.getAttribute("data-orbit-toggle"));
      else if (button.hasAttribute("data-orbit-open")) openDetail(button.getAttribute("data-orbit-open"), button);
      else if (button.hasAttribute("data-orbit-close")) closeDetail();
      else if (button.hasAttribute("data-orbit-day")) selectDay(Number(button.getAttribute("data-orbit-day")));
      else if (button.hasAttribute("data-orbit-preset")) { pauseTimer(); preset = Number(button.getAttribute("data-orbit-preset")); remaining = preset * 60000; renderTimer(); q("[data-orbit-focus-note]").textContent = preset + " minutes, ready when you are."; settle(q("[data-orbit-timer]"), 5, 280); }
      else if (button.hasAttribute("data-orbit-run")) { if (timerRunning) { pauseTimer(); q("[data-orbit-focus-note]").textContent = "Paused. Pick up where you left off."; } else startTimer(); }
      else if (button.hasAttribute("data-orbit-reset")) { pauseTimer(); remaining = preset * 60000; renderTimer(); q("[data-orbit-focus-note]").textContent = "A fresh start, whenever you are ready."; }
      else if (button.hasAttribute("data-orbit-remove-idea")) { ideas.splice(Number(button.getAttribute("data-orbit-remove-idea")), 1); renderIdeas(true); announce("Idea removed."); }
      else if (button.hasAttribute("data-orbit-rotate")) { if (planet && graphicsActive) planet.rotate(Number(button.getAttribute("data-orbit-rotate"))); }
      else if (button.hasAttribute("data-orbit-open-checks")) { q("[data-orbit-checks]").hidden = false; refreshChecks(); settle(q("[data-orbit-checks]"), 8, 340); q("[data-orbit-close-checks]").focus({ preventScroll: true }); }
      else if (button.hasAttribute("data-orbit-close-checks")) { q("[data-orbit-checks]").hidden = true; q("[data-orbit-open-checks]").focus({ preventScroll: true }); }
      else if (button.hasAttribute("data-orbit-motion-test")) sampleMotion();
    });
    root.addEventListener("keydown", (event) => {
      if (event.key !== "Escape") return;
      if (!q("[data-orbit-detail]").hidden) { event.preventDefault(); closeDetail(); }
      else if (!q("[data-orbit-checks]").hidden) { event.preventDefault(); q("[data-orbit-checks]").hidden = true; q("[data-orbit-open-checks]").focus({ preventScroll: true }); }
    });
    root.addEventListener("submit", (event) => {
      const form = event.target;
      if (form.hasAttribute("data-orbit-capture")) {
        event.preventDefault(); const field = form.querySelector('[name="idea"]'), title = field.value.trim();
        if (!title) return;
        ideas.unshift({ title, note: "A thought to come back to when you have the time and curiosity.", icon: "sparkles" });
        field.value = ""; renderIdeas(true); announce("Idea captured.");
      } else if (form.hasAttribute("data-orbit-goal-form")) {
        event.preventDefault(); const amount = Number(form.querySelector('[name="saved"]').value), target = Number(form.querySelector('[name="target"]').value);
        if (!Number.isFinite(amount) || !Number.isFinite(target) || amount < 0 || target <= 0) { announce("Enter a non-negative amount and a goal greater than zero."); return; }
        const currency = (value) => "₹" + Math.round(value).toLocaleString("en-IN");
        q("[data-orbit-goal-amount]").textContent = currency(amount) + " / " + currency(target);
        q("[data-orbit-goal-fill]").setAttribute("width", String(Math.min(1, amount / target) * 400));
        q("[data-orbit-goal-chart]").setAttribute("aria-label", currency(amount) + " set aside towards " + currency(target));
        q("[data-orbit-goal-note]").textContent = amount >= target ? "Your entered amount has reached this goal." : currency(target - amount) + " remaining towards this goal.";
        settle(q("[data-orbit-goal-amount]"), 5, 330); announce("Goal updated with the values you entered.");
      }
    });
    function applySettings() {
      root.setAttribute("data-orbit-motion", settings.motion);
      root.style.setProperty("--od-stars", String(settings.stars / 100));
      if (!motionTime()) { for (const animation of animations) animation.cancel(); animations.clear(); if (navAnimation) navAnimation.cancel(); if (planet && graphicsActive) planet.rotate(0); }
      refreshChecks();
    }
    renderWeek(); renderProject(false); renderIdeas(); updateProgress(false); renderTimer(); alignNav(false);
    q("[data-orbit-fallback]").classList.toggle("od-image-fallback", q("[data-orbit-fallback-image]").hasAttribute("src"));
    graphicsStatus(false);
    if (typeof globalThis.createLifeDeskPlanet === "function") {
      try { planet = globalThis.createLifeDeskPlanet(q("[data-orbit-canvas]"), { onStatus: graphicsStatus, reducedMotion: () => settings.motion === "Still" }); }
      catch (_) { graphicsStatus(false); }
    }
    if (globalThis.ResizeObserver) {
      const observer = new ResizeObserver(() => { if (!root.isConnected) { observer.disconnect(); if (planet) planet.destroy(); return; } alignNav(false); if (!q("[data-orbit-checks]").hidden) refreshChecks(); });
      observer.observe(q(".od-nav"));
    }

  })();
