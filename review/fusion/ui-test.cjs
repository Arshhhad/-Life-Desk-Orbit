/* Model + actual app.js interaction checks against a small DOM shell.
 * This intentionally does not simulate browser layout, accessibility trees,
 * WebGL, CSS rendering, or animation timing. */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const base = path.resolve(__dirname, '../../preview/fusion');
const html = fs.readFileSync(path.join(base, 'index.html'), 'utf8');
const modelJS = fs.readFileSync(path.join(base, 'assets/model.js'), 'utf8');
const appJS = fs.readFileSync(path.join(base, 'assets/app.js'), 'utf8');
const decode = text => String(text).replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, ' ');
const dataName = name => 'data-' + name.replace(/[A-Z]/g, letter => '-' + letter.toLowerCase());
let serial = 0;

function create(options = {}) {
  let now = options.now ?? Date.parse('2027-01-07T06:00:00Z');
  const saved = options.saved || new Map(), errors = [], animations = [], downloads = [], storageReads = [], storageWrites = [];
  const intervals = new Map(), timeouts = new Map();
  let timerID = 0, sceneAPI = null, documentRoot;
  const reduced = Boolean(options.reduced);
  class Element {
    constructor(tag, attrs = {}) {
      this.tagName = tag; this.attrs = attrs; this.parentElement = null; this.children = []; this.listeners = new Map();
      this.style = { setProperty(name, value) { this[name] = value; } };
      this.classList = {
        contains: name => (this.attrs.class || '').split(/\s+/).includes(name),
        toggle: (name, on) => { const names = new Set((this.attrs.class || '').split(/\s+/).filter(Boolean)); on = on === undefined ? !names.has(name) : Boolean(on); if (on) names.add(name); else names.delete(name); this.attrs.class = [...names].join(' '); return on; },
        add: name => this.classList.toggle(name, true), remove: name => this.classList.toggle(name, false)
      };
      this.dataset = new Proxy({}, { get: (_, key) => this.attrs[dataName(key)], set: (_, key, value) => { this.attrs[dataName(key)] = String(value); return true; } });
    }
    get id() { return this.attrs.id || ''; } set id(value) { this.attrs.id = String(value); }
    get name() { return this.attrs.name || ''; } set name(value) { this.attrs.name = value; }
    get type() { return this.attrs.type || ''; }
    get className() { return this.attrs.class || ''; } set className(value) { this.attrs.class = value; }
    get hidden() { return 'hidden' in this.attrs; } set hidden(value) { if (value) this.attrs.hidden = ''; else delete this.attrs.hidden; }
    get disabled() { return 'disabled' in this.attrs; } set disabled(value) { if (value) this.attrs.disabled = ''; else delete this.attrs.disabled; }
    get checked() { return this._checked ?? ('checked' in this.attrs); } set checked(value) { this._checked = Boolean(value); }
    get open() { return 'open' in this.attrs; }
    get value() {
      if (this._value !== undefined) return this._value;
      if (this.tagName === 'select') { const options = this.querySelectorAll('option'); return (options.find(o => o.hasAttribute('selected')) || options[0])?.getAttribute('value') || ''; }
      if (this.tagName === 'textarea') return this.textContent;
      return this.attrs.value ?? (['radio','checkbox'].includes(this.type) ? 'on' : '');
    }
    set value(value) { this._value = String(value); }
    get isConnected() { for (let node = this; node; node = node.parentElement) if (node === documentRoot) return true; return false; }
    get textContent() { return this.children.map(child => typeof child === 'string' ? child : child.textContent).join(''); }
    set textContent(value) { this.clear(); this.children = [String(value)]; }
    get innerHTML() { return this.children.map(child => typeof child === 'string' ? child : '<' + child.tagName + '>' + child.innerHTML + '</' + child.tagName + '>').join(''); }
    set innerHTML(value) { this.clear(); parse(String(value), this); }
    clear() { this.children.forEach(child => { if (child instanceof Element) child.parentElement = null; }); this.children = []; }
    appendChild(node) { node.remove(); node.parentElement = this; this.children.push(node); return node; }
    remove() { if (this.parentElement) this.parentElement.children = this.parentElement.children.filter(child => child !== this); this.parentElement = null; }
    setAttribute(name, value) { this.attrs[name] = String(value); }
    getAttribute(name) { return name in this.attrs ? this.attrs[name] : null; }
    hasAttribute(name) { return name in this.attrs; }
    removeAttribute(name) { delete this.attrs[name]; }
    addEventListener(type, fn) { if (!this.listeners.has(type)) this.listeners.set(type, []); this.listeners.get(type).push(fn); }
    removeEventListener(type, fn) { this.listeners.set(type, (this.listeners.get(type) || []).filter(listener => listener !== fn)); }
    contains(other) { for (let node = other; node; node = node.parentElement) if (node === this) return true; return false; }
    matches(selector) {
      if (selector.includes(',')) return selector.split(',').some(item => this.matches(item.trim()));
      const negatives = [...selector.matchAll(/:not\(([^)]+)\)/g)];
      if (negatives.some(match => this.matches(match[1]))) return false;
      selector = selector.replace(/:not\([^)]+\)/g, '');
      if (selector.includes(':checked') && !this.checked) return false;
      selector = selector.replace(/:checked/g, '');
      for (const match of selector.matchAll(/\[([^\]=\s]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\]\s]+)))?\]/g)) {
        const value = match[2] ?? match[3] ?? match[4];
        if (!this.hasAttribute(match[1]) || (value !== undefined && this.getAttribute(match[1]) !== value)) return false;
      }
      const rest = selector.replace(/\[[^\]]+\]/g, ''), tag = rest.match(/^[a-zA-Z][a-zA-Z0-9-]*/);
      if (tag && this.tagName !== tag[0].toLowerCase()) return false;
      const id = rest.match(/#([\w-]+)/); if (id && this.id !== id[1]) return false;
      for (const match of rest.matchAll(/\.([\w-]+)/g)) if (!this.classList.contains(match[1])) return false;
      return true;
    }
    querySelectorAll(selector) {
      const list = [], alternatives = selector.split(',').map(item => item.trim());
      const matches = node => alternatives.some(alternative => {
        const parts = alternative.split(/\s+(?=(?:[^"]*"[^"]*")*[^"]*$)/), final = parts.pop();
        if (!node.matches(final)) return false;
        let ancestor = node.parentElement;
        for (let i = parts.length - 1; i >= 0; i--) { while (ancestor && !ancestor.matches(parts[i])) ancestor = ancestor.parentElement; if (!ancestor) return false; ancestor = ancestor.parentElement; }
        return true;
      });
      const walk = parent => parent.children.forEach(child => { if (child instanceof Element) { if (matches(child)) list.push(child); walk(child); } });
      walk(this); return list;
    }
    querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
    closest(selector) { for (let node = this; node; node = node.parentElement) if (node.matches(selector)) return node; return null; }
    focus() { documentRoot.activeElement = this; }
    showModal() { this.attrs.open = ''; }
    close() { delete this.attrs.open; }
    scrollIntoView() {}
    getBoundingClientRect() { return { left: 20, top: 100, right: 440, bottom: 180, width: 420, height: 80 }; }
    animate(frames, opts) { animations.push({ frames, opts }); return { cancel() {}, finished: Promise.resolve() }; }
    click() { if (this.tagName === 'a' && this.download) { downloads.push({ href: this.href, filename: this.download }); return; } emit('click', this); }
  }
  function parse(source, parent) {
    source = source.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '').replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '');
    const stack = [parent], voidTags = new Set(['input','br','hr','img','meta','link','source','area','wbr']);
    for (const match of source.matchAll(/<!--[\s\S]*?-->|<![^>]*>|<\/?[a-zA-Z][^>]*>|[^<]+/g)) {
      const part = match[0]; if (part.startsWith('<!')) continue;
      if (part.startsWith('</')) { const closing = part.match(/^<\/([\w-]+)/)[1].toLowerCase(); while (stack.length > 1) { if (stack.pop().tagName === closing) break; } continue; }
      if (!part.startsWith('<')) { stack[stack.length - 1].children.push(decode(part)); continue; }
      const tag = part.match(/^<([\w-]+)/)[1].toLowerCase(), attrs = {};
      for (const attr of part.slice(tag.length + 1, -1).matchAll(/([:\w-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g)) attrs[attr[1]] = decode(attr[2] ?? attr[3] ?? attr[4] ?? '');
      const node = new Element(tag, attrs); node.parentElement = stack[stack.length - 1]; node.parentElement.children.push(node);
      if (!voidTags.has(tag) && !part.endsWith('/>')) stack.push(node);
    }
  }
  documentRoot = new Element('document'); parse(html, documentRoot);
  documentRoot.createElement = tag => new Element(tag);
  documentRoot.getElementById = id => documentRoot.querySelector('#' + id);
  documentRoot.documentElement = documentRoot.querySelector('html');
  documentRoot.body = documentRoot.querySelector('body');
  documentRoot.activeElement = documentRoot.body;
  documentRoot.hidden = false;
  function emit(type, target, properties = {}) {
    const event = { type, target, preventDefault() { this.defaultPrevented = true; }, stopPropagation() { this.stopped = true; }, ...properties };
    for (let node = target; node; node = node.parentElement) { for (const fn of node.listeners.get(type) || []) fn(event); if (event.stopped) break; }
    return event;
  }
  class FakeDate extends Date { constructor(...args) { super(...(args.length ? args : [now])); } static now() { return now; } }
  class FormDataMock {
    constructor(form) {
      this.entries = form.querySelectorAll('input,select,textarea').filter(el => el.name && !el.disabled && (!['checkbox','radio'].includes(el.type) || el.checked)).flatMap(el => el.tagName === 'select' && el.hasAttribute('multiple') ? el.querySelectorAll('option').filter(option => option.hasAttribute('selected')).map(option => [el.name, option.value]) : [[el.name, el.value]]);
    }
    get(name) { return this.entries.find(entry => entry[0] === name)?.[1] ?? null; }
    getAll(name) { return this.entries.filter(entry => entry[0] === name).map(entry => entry[1]); }
    has(name) { return this.entries.some(entry => entry[0] === name); }
  }
  const windowListeners = new Map();
  class MockURL extends URL { static createObjectURL() { return 'blob:orbit-test'; } static revokeObjectURL() {} }
  const context = vm.createContext({
    document: documentRoot, Date: FakeDate, Intl, URL: MockURL, Blob, FormData: FormDataMock,
    location: { href: 'http://orbit.test/' + (options.demo ? '?demo=1' : ''), search: options.demo ? '?demo=1' : '', assign() {} },
    console: { log: console.log, warn: (...args) => errors.push(args.join(' ')), error: (...args) => errors.push(args.join(' ')) },
    localStorage: { getItem(key) { storageReads.push(key); if (options.blockStorage) throw new Error('Blocked'); return saved.get(key) ?? null; }, setItem(key, value) { storageWrites.push(key); if (options.blockStorage) throw new Error('Blocked'); saved.set(key, value); } },
    crypto: { randomUUID() { return ('00000000000000000000000000000000' + (++serial)).slice(-32); } },
    setInterval(fn) { const id = ++timerID; intervals.set(id, fn); return id; }, clearInterval(id) { intervals.delete(id); },
    setTimeout(fn) { const id = ++timerID; timeouts.set(id, fn); return id; }, clearTimeout(id) { timeouts.delete(id); },
    matchMedia() { return { matches: reduced, addEventListener() {}, removeEventListener() {} }; },
    addEventListener(type, fn) { if (!windowListeners.has(type)) windowListeners.set(type, []); windowListeners.get(type).push(fn); },
    removeEventListener(type, fn) { windowListeners.set(type, (windowListeners.get(type) || []).filter(item => item !== fn)); },
    scrollTo() {},
    createFusionScene(canvas, opts) { sceneAPI = { opts, modes: [], progress: [], activities: [], destroyed: false, setMode(value) { this.modes.push(value); }, setProgress(value) { this.progress.push(value); }, setActivities(value) { this.activities.push(value); }, resize() {}, destroy() { this.destroyed = true; } }; opts.onStatus(false); return sceneAPI; }
  });
  context.window = context;
  vm.runInContext(modelJS, context, { filename: 'model.js' });
  vm.runInContext(appJS, context, { filename: 'app.js' });
  const q = selector => { const found = documentRoot.querySelector(selector); assert(found, 'Missing node: ' + selector); return found; };
  function click(selector) { const button = typeof selector === 'string' ? q(selector) : selector; button.focus(); if (!button.disabled) emit('click', button); }
  function submit(selector) { emit('submit', q(selector)); }
  function fill(selector, values) {
    const form = q(selector);
    for (const [name, value] of Object.entries(values)) {
      const fields = form.querySelectorAll('[name="' + name + '"]'); assert(fields.length, 'Missing field: ' + name);
      if (fields[0].tagName === 'select' && fields[0].hasAttribute('multiple')) fields[0].querySelectorAll('option').forEach(option => { if (value.map(String).includes(option.value)) option.setAttribute('selected', ''); else option.removeAttribute('selected'); });
      else if (fields[0].type === 'radio') fields.forEach(field => { field.checked = field.value === String(value); });
      else if (fields[0].type === 'checkbox') fields.forEach(field => { field.checked = Array.isArray(value) ? value.map(String).includes(field.value) : Boolean(value); });
      else fields[0].value = value;
    }
  }
  return { context, model: context.OrbitModel, saved, errors, animations, downloads, intervals, storageReads, storageWrites, q, click, submit, fill, document: documentRoot, scene: () => sceneAPI,
    advance(ms) { now += ms; [...intervals.values()].forEach(fn => fn()); }, now: () => now,
    change(selector, value) { const field = q(selector); if (value !== undefined) field.value = value; emit('change', field); },
    windowEvent(type, props = {}) { (windowListeners.get(type) || []).forEach(fn => fn({ type, ...props })); },
    async importFile(text) { const field = q('#backup-file'); field.files = [{ size: Buffer.byteLength(text), async text() { return text; } }]; emit('change', field); await Promise.resolve(); await Promise.resolve(); }
  };
}

async function main() {
  const x = create(), m = x.model;
  assert.match(x.q('#current-task-title').textContent, /Write the first Hinglish script/);
  assert.equal(m.getState().sessions.length, 0);
  for (const view of ['week','projects','review','ideas','today']) { x.click('.main-nav [data-view="' + view + '"]'); assert.equal(x.q('#orbit-app').dataset.view, view); }
  assert.equal(x.errors.length, 0, x.errors.join('\n'));
  console.log('PASS actual index/app/model boot and five navigation views');

  x.click('[data-action="add-task"]');
  x.fill('form[data-form="task"]', { title: 'A personally chosen experiment', time: '15:00', duration: '3', projectId: '', priority: '2', kind: 'learn', output: 'A small note', notes: 'Test your own idea.' });
  x.submit('form[data-form="task"]');
  let task = m.getState().tasks.find(t => t.title === 'A personally chosen experiment'); assert(task, 'Default personal task must save');
  assert.equal(task.projectId, 'life'); assert.equal(task.duration, 3); assert.equal(x.q('#app-dialog').open, false);
  x.click('[data-action="edit-task"][data-id="' + task.id + '"]');
  x.fill('form[data-form="task"]', { title: 'A refined experiment', time: '16:45', duration: '20' }); x.submit('form[data-form="task"]');
  task = m.getState().tasks.find(t => t.id === task.id); assert.equal(task.title, 'A refined experiment'); assert.equal(task.time, '16:45');
  assert.match(x.q('[data-task-row="' + task.id + '"]').textContent, /Overlaps Work/);
  console.log('PASS default personal task create/edit and visible work collision');

  x.click('[data-action="task-detail"][data-id="' + task.id + '"]');
  x.click('[data-action="start-focus"][data-id="' + task.id + '"]');
  assert.equal(m.getState().focus.taskId, task.id); assert.equal(x.q('#orbit-app').dataset.view, 'focus');
  x.advance(61000); assert.equal(x.q('#timer-value').textContent, '18:59');
  x.click('[data-action="toggle-focus"]'); x.advance(120000); assert.equal(x.q('#timer-value').textContent, '18:59');
  x.click('[data-action="toggle-focus"]'); x.advance(19000);
  x.click('[data-action="finish-focus"]'); assert.equal(m.getState().focus.running, false);
  x.fill('form[data-form="result"]', { outcome: 'partial', output: 'A real first finding', note: 'Continue from this observation.', outputLink: 'https://example.com/my-output' });
  x.submit('form[data-form="result"]');
  assert.equal(m.getState().sessions[0].durationSeconds, 80); assert.equal(m.getState().sessions[0].taskId, task.id);
  assert.equal(m.getState().tasks.find(t => t.id === task.id).status, 'partial');
  x.click('.main-nav [data-view="review"]'); assert.match(x.q('#main-view').textContent, /A real first finding/);
  console.log('PASS any-task focus, pause/resume, recorded partial result and real review evidence');

  x.click('.main-nav [data-view="ideas"]');
  x.fill('form[data-form="quick-idea"]', { title: '<img src=x onerror=alert(1)> Test idea' }); x.submit('form[data-form="quick-idea"]');
  const idea = m.getState().ideas[0];
  assert.match(x.q('.ideas-list').textContent, /<img src=x onerror=alert\(1\)> Test idea/);
  assert.equal(x.q('.ideas-list').querySelector('img'), null);
  x.click('[data-action="schedule-idea"][data-id="' + idea.id + '"]');
  x.fill('form[data-form="schedule-idea"]', { time: '14:45', duration: '10', projectId: '' }); x.submit('form[data-form="schedule-idea"]');
  assert.equal(m.getState().ideas.some(i => i.id === idea.id), false);
  const scheduled = m.getState().tasks.find(t => t.title === idea.title); assert(scheduled); assert.equal(scheduled.projectId, 'life');
  assert.equal(x.q('#orbit-app').dataset.view, 'today'); assert.equal(x.q('#current-task-title').textContent, idea.title);
  console.log('PASS escaped user text and idea-to-scheduled-task conversion');

  x.click('[data-action="settings"]');
  x.fill('form[data-form="settings"]', { name: 'A local name', wake: '10:00', sleep: '02:00', workStart: '16:00', workEnd: '00:00', workDays: [1,2,3,4,5], motion: 'off', scene: false });
  x.submit('form[data-form="settings"]');
  assert.equal(m.getState().profile.wake, '10:00'); assert.equal(m.getState().settings.motion, 'off'); assert.equal(m.getState().settings.scene, false);
  assert.equal(x.q('#space-layer').hidden, true); assert.equal(x.q('#orbit-app').dataset.motion, 'off'); assert.equal(x.scene().opts.reducedMotion(), true);
  const reloaded = create({ saved: x.saved, now: x.now() });
  assert.equal(reloaded.model.getState().tasks.find(t => t.id === task.id).title, 'A refined experiment');
  assert.equal(reloaded.model.getState().sessions[0].output, 'A real first finding'); assert.equal(reloaded.model.getState().profile.name, 'A local name');
  console.log('PASS settings/motion/scene persistence and actual app reload');

  const beforeReset = m.exportJSON();
  x.click('[data-action="settings"]'); x.click('[data-action="export-data"]');
  assert.equal(x.downloads.length, 1); assert.match(x.downloads[0].filename, /^Orbit-Backup-.*\.json$/);
  x.click('[data-action="reset-data"]'); assert.equal(m.getState().sessions.length, 1); x.click('[data-action="close-dialog"]'); assert.equal(m.getState().sessions.length, 1);
  x.click('[data-action="settings"]'); x.click('[data-action="reset-data"]'); x.click('[data-action="confirm-action"]'); assert.equal(m.getState().sessions.length, 0);
  await x.importFile(beforeReset); assert.equal(m.getState().sessions.length, 0, 'Selecting a backup does not replace data');
  x.click('[data-action="close-dialog"]'); assert.equal(m.getState().sessions.length, 0);
  await x.importFile(beforeReset); x.click('[data-action="confirm-action"]'); assert.equal(m.getState().sessions.length, 1);
  const invalid = JSON.parse(beforeReset); invalid.tasks[0].outputLink = 'javascript:alert(1)';
  await x.importFile(JSON.stringify(invalid)); x.click('[data-action="confirm-action"]');
  assert.equal(m.getState().sessions.length, 1); assert.equal(x.q('#app-dialog').open, true); assert.match(x.q('[data-form-error]').textContent, /http/);
  x.click('[data-action="close-dialog"]');
  console.log('PASS export path, reset/import confirmation, cancellation and invalid-import preservation');

  const still = create({ reduced: true });
  still.click('.main-nav [data-view="week"]'); still.click('.main-nav [data-view="today"]'); still.click('[data-action="start-focus"][data-id="reel-script"]');
  assert.equal(still.animations.length, 0); assert.equal(still.scene().opts.reducedMotion(), true);
  still.advance(1500000); assert.equal(still.q('#timer-value').textContent, '00:00'); assert.equal(still.model.getState().tasks.find(t => t.id === 'reel-script').status, 'in_progress');
  assert.equal(still.model.getState().sessions.length, 0); assert.equal(still.q('#focus-toggle').disabled, true);
  still.click('[data-action="discard-focus"]'); assert.equal(still.model.getState().focus.taskId, 'reel-script'); still.click('[data-action="close-dialog"]');
  assert.equal(still.model.getState().focus.taskId, 'reel-script');
  still.click('[data-action="discard-focus"]'); still.click('[data-action="confirm-action"]'); assert.equal(still.model.getState().focus.taskId, null);
  console.log('PASS reduced motion, explicit zero-timer result and confirmed focus discard');

  const controls = create(), cm = controls.model;
  controls.click('.main-nav [data-view="projects"]');
  controls.click('[data-action="task-detail"][data-id="reel-voice"]');
  controls.click('[data-action="edit-task"][data-id="reel-voice"]');
  controls.fill('form[data-form="task"]', { dependsOn: [] }); controls.submit('form[data-form="task"]');
  assert.equal(cm.isReady('reel-voice'), true, 'Prerequisite selector can clear an earlier step');
  controls.click('.main-nav [data-view="today"]'); controls.change('#planning-date', cm.today());
  controls.click('[data-action="edit-task"][data-id="reel-script"]'); controls.click('[data-action="delete-task"][data-id="reel-script"]');
  assert(cm.getState().tasks.some(t => t.id === 'reel-script')); controls.click('[data-action="confirm-action"]');
  assert.equal(cm.getState().tasks.some(t => t.id === 'reel-script'), false);
  controls.click('[data-action="add-task"]');
  controls.fill('form[data-form="task"]', { title: 'A later blocked step', date: '2030-02-10', time: '12:00', duration: '15', dependsOn: ['reel-audio'] });
  controls.submit('form[data-form="task"]');
  assert.match(controls.q('.mission-meta').textContent, /needs an earlier project step/);
  controls.change('#planning-date', '2030-02-11'); assert.match(controls.q('.mission-meta').textContent, /Choose one thing/);
  controls.change('#planning-date', '2200-01-01'); assert.match(controls.q('#toast').textContent, /2000.*2100/);
  controls.click('[data-action="next-day"]'); assert.equal(controls.q('#planning-date').value, '2030-02-12');
  console.log('PASS prerequisite editing/deletion, blocked/empty-day evidence and guarded dates');

  controls.click('[data-action="settings"]');
  controls.q('[data-break-id="lunch"] [data-break-time]').value = '14:00';
  controls.q('[data-break-id="lunch"] [data-break-duration]').value = '35';
  controls.submit('form[data-form="settings"]');
  assert.equal(cm.getState().profile.breaks.find(b => b.id === 'lunch').time, '14:00');
  assert.equal(cm.getState().profile.breaks.find(b => b.id === 'lunch').duration, 35);
  controls.click('[data-action="add-task"]');
  controls.fill('form[data-form="task"]', { title: 'An afternoon workshop', date: '2030-02-12', time: '12:00', duration: '300' });
  controls.submit('form[data-form="task"]');
  const workshop = cm.getState().tasks.find(t => t.title === 'An afternoon workshop');
  controls.click('[data-action="task-detail"][data-id="' + workshop.id + '"]');
  controls.click('[data-action="start-focus"][data-id="' + workshop.id + '"]');
  assert.equal(cm.getState().focus.preset, 90);
  assert.equal(controls.q('#timer-value').textContent, '90:00');
  const intervalCount = controls.intervals.size;
  controls.windowEvent('pagehide', { persisted: true }); controls.advance(1000); controls.windowEvent('pageshow', { persisted: true });
  assert.equal(controls.intervals.size, intervalCount); assert.equal(controls.q('#timer-value').textContent, '89:59');
  console.log('PASS editable meal anchors, bounded focus duration and retained BFCache timer');

  const blocked = create({ blockStorage: true });
  assert.equal(blocked.q('#storage-label').textContent, 'Changes held in memory');
  blocked.click('[data-action="settings"]'); assert.match(blocked.q('#dialog-content').textContent, /unavailable/);
  assert.equal(x.errors.length + reloaded.errors.length + still.errors.length + controls.errors.length + blocked.errors.length, 0, [...x.errors,...reloaded.errors,...still.errors,...controls.errors,...blocked.errors].join('\n'));
  console.log('PASS unavailable-storage notice and no app/model subscription errors');

  const healthUI = create(), hm = healthUI.model;
  assert.match(healthUI.q('[data-health-water]').textContent, /Not logged/);
  assert.match(healthUI.q('[data-health-sleep]').textContent, /Not logged/);
  healthUI.click('[data-action="edit-health"][data-kind="water"]');
  healthUI.fill('form[data-form="health"]', { value: '5' }); healthUI.submit('form[data-form="health"]');
  assert.equal(hm.getHealth().waterGlasses, 5); assert.equal(healthUI.q('#app-dialog').open, false);
  assert.match(healthUI.q('[data-health-water]').textContent, /5 glasses/);
  healthUI.click('[data-action="edit-health"][data-kind="sleep"]');
  healthUI.fill('form[data-form="health"]', { value: '7.5' }); healthUI.submit('form[data-form="health"]');
  assert.equal(hm.getHealth().sleepHours, 7.5);
  healthUI.click('[data-action="edit-health"][data-kind="water"]');
  healthUI.fill('form[data-form="health"]', { value: '' }); healthUI.submit('form[data-form="health"]');
  assert.equal(hm.getHealth().waterGlasses, null); assert.match(healthUI.q('[data-health-water]').textContent, /Not logged/);
  assert.equal(hm.getHealth().sleepHours, 7.5);
  healthUI.click('[data-action="plan-movement"]');
  assert.equal(healthUI.q('form[data-form="task"] [name="kind"]').value, 'move');
  healthUI.fill('form[data-form="task"]', { title: 'My afternoon walk', time: '15:00', duration: '15' });
  healthUI.submit('form[data-form="task"]');
  const walk = hm.getState().tasks.find(t => t.title === 'My afternoon walk');
  assert(walk); assert.equal(hm.getHealth().movementMinutes, 0);
  healthUI.click('[data-action="toggle-task"][data-id="' + walk.id + '"]');
  assert.equal(hm.getHealth().movementMinutes, 15);
  assert.match(healthUI.q('[data-health-movement]').textContent, /15 min/);
  assert.match(healthUI.q('.activity-panel .panel-footnote').textContent, /planned durations/);
  const healthReload = create({ saved: healthUI.saved });
  assert.equal(healthReload.model.getHealth().sleepHours, 7.5);
  assert.equal(healthReload.model.getHealth().movementMinutes, 15);
  console.log('PASS health dialog save/clear, movement task planning, derived display and reload');

  const demo = create({ demo: true, saved: healthUI.saved }), dm = demo.model;
  assert.match(demo.q('.demo-tag').textContent, /Sample data/);
  assert.match(demo.q('#storage-label').textContent, /changes are not saved/);
  assert.equal(demo.q('[role="progressbar"]').getAttribute('aria-valuenow'), '33');
  assert.equal(demo.scene().activities.at(-1).filter(t => t.status === 'done').length, 2);
  assert.match(demo.q('[data-health-movement]').textContent, /30 min/);
  assert.match(demo.q('[data-health-sleep]').textContent, /Not logged/);
  demo.click('[data-action="toggle-task"][data-id="reel-script"]');
  assert.equal(demo.q('[role="progressbar"]').getAttribute('aria-valuenow'), '50');
  assert.equal(demo.scene().activities.at(-1).filter(t => t.status === 'done').length, 3);
  assert.equal(demo.q('[data-task-row="reel-script"] .task-check').getAttribute('aria-pressed'), 'true');
  assert.equal(dm.getHabits(dm.today()).rows.find(row => row.id === 'create').days[0].done, true);
  demo.click('[data-action="toggle-task"][data-id="reel-script"]');
  assert.equal(demo.q('[role="progressbar"]').getAttribute('aria-valuenow'), '33');
  assert.equal(dm.getHabits(dm.today()).rows.find(row => row.id === 'create').days[0].done, false);
  demo.click('[data-action="edit-health"][data-kind="sleep"]');
  demo.fill('form[data-form="health"]', { value: '8' }); demo.submit('form[data-form="health"]');
  assert.equal(dm.getHealth().sleepHours, 8);
  assert.deepEqual(demo.storageReads, []); assert.deepEqual(demo.storageWrites, []);
  assert.equal(create({ saved: healthUI.saved }).model.getHealth().sleepHours, 7.5);
  assert.equal(healthUI.errors.length + healthReload.errors.length + demo.errors.length, 0);
  console.log('PASS sample badge, real completion/progress/orbit updates and isolated sample health edits');
  console.log('All DOM-shell integration checks passed. No browser layout, animation-smoothness or WebGL claims are established by this harness.');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
