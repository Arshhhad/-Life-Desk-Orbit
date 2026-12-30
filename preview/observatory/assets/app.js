(() => {
  'use strict';
  const root = document.getElementById('orbit-app');
  const main = document.getElementById('main-view');
  const dialog = document.getElementById('app-dialog');
  const modal = document.getElementById('dialog-content');
  const M = globalThis.OrbitModel;
  if (!root || !main) return;
  if (!M) {
    main.innerHTML = '<section class="startup-error"><h1>Your observatory is almost ready.</h1><p>The planning module could not load. Refresh once, or make sure the complete assets folder is beside this page. Your saved browser data has not been changed.</p></section>';
    return;
  }

  const q = (selector, context = root) => context.querySelector(selector);
  const qa = (selector, context = root) => Array.from(context.querySelectorAll(selector));
  const esc = (value) => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon = name => '<i data-lucide="' + name + '" aria-hidden="true"></i>';
  const icons = context => { if (globalThis.lucide) globalThis.lucide.createIcons({icons:globalThis.lucide.icons,attrs:{width:16,height:16},root:context || root}); };
  const safeLink = value => { try { const url = new URL(value); return ['http:','https:'].includes(url.protocol) ? url.href : ''; } catch (_) { return ''; } };
  const formatMinutes = value => { const m=Math.round(Number(value)||0); return m>=60 ? Math.floor(m/60)+'h'+(m%60 ? ' '+m%60+'m':'') : m+' min'; };
  const currency = value => '₹'+Math.round(Number(value)||0).toLocaleString('en-IN');
  const timeDisplay = value => esc(value || '—');
  const dateLabel = (value, options={weekday:'long',day:'numeric',month:'long'}) => M.formatDate(value,options);
  const statusLabel = status => ({planned:'Planned',in_progress:'In progress',partial:'Made progress',done:'Completed',skipped:'Skipped'}[status]||'Planned');
  const kindLabel = kind => ({create:'Create',learn:'Learn',move:'Move',business:'Business',career:'Career',play:'Personal time',rest:'Rest',personal:'Personal'}[kind]||'Personal');
  const focusMinutes = task => Math.min(90,task.duration);
  let view='today', selectedDate=M.today(), selectedProject='reels', selectedTaskId=null;
  let lastView='today', scene=null, graphicsActive=false, toastTimer=null, lastFocusFinished=null;
  let modalMode=null, modalId=null, modalReturn=null, pendingAction=null, pendingImport=null;
  const animationSet=new Set();
  const sharedTitle=document.createElement('h1'); sharedTitle.className='hero-title'; sharedTitle.id='current-task-title';
  let weekStart=weekMonday(selectedDate);

  function weekMonday(date) {
    const day=new Date(date+'T12:00:00Z').getUTCDay();
    const start=M.addDays(date,-((day+6)%7));
    return start<'2000-01-01'?'2000-01-01':start>'2100-12-25'?'2100-12-25':start;
  }
  function state() { return M.getState(); }
  function taskById(id) { return state().tasks.find(t=>t.id===id); }
  function projectById(id) { return state().projects.find(p=>p.id===id); }
  function motionDuration(ms=450) {
    const s=state();
    return s.settings.motion==='off'||s.settings.motion==='reduced'||globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 0 : ms;
  }
  function animate(element,frames,duration=450,delay=0) {
    const d=motionDuration(duration);
    if (!element?.animate || !d) return;
    const a=element.animate(frames,{duration:d,delay,easing:'cubic-bezier(.2,.75,.25,1)',fill:'both'});
    animationSet.add(a);
    a.finished.then(()=>{animationSet.delete(a);a.cancel();},()=>animationSet.delete(a));
    return a;
  }
  function announce(message) { q('#live-status').textContent=message; }
  function notify(message) {
    const toast=q('#toast'); toast.textContent=message;toast.hidden=false;
    clearTimeout(toastTimer);toastTimer=setTimeout(()=>{toast.hidden=true;},3600);
  }
  function showError(message) {
    const field=q('[data-form-error]',modal);
    if (dialog.open && field) {field.textContent=String(message);field.hidden=false;}
    else notify(String(message));
  }
  function command(type,payload={}) {
    const result=M.dispatch(type,payload);
    if (!result.ok) {showError(result.error || 'That change could not be saved.');return null;}
    return result;
  }
  function selectedTask() {
    const s=state();
    if (view==='focus') return s.tasks.find(t=>t.id===s.focus.taskId)||null;
    const chosen=s.tasks.find(t=>t.id===selectedTaskId && t.date===selectedDate && !['done','skipped'].includes(t.status));
    return chosen || M.nextTask(selectedDate);
  }
  function currentTimeMinutes() {
    const parts=new Intl.DateTimeFormat('en-GB',{timeZone:state().profile.timezone,hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date());
    return M.minuteOfDay((parts.find(p=>p.type==='hour')?.value||'00')+':'+(parts.find(p=>p.type==='minute')?.value||'00'));
  }
  function dateControls() {
    return '<div class="date-control"><button type="button" class="icon-button" data-action="previous-day" aria-label="Previous day">'+icon('chevron-left')+'</button><input aria-label="Planning date" type="date" min="2000-01-01" max="2100-12-31" id="planning-date" value="'+selectedDate+'"><button type="button" class="icon-button" data-action="next-day" aria-label="Next day">'+icon('chevron-right')+'</button></div>';
  }
  function chooseDate(date) {
    try {M.getPlan(date);}catch(error){notify(error.message||'Choose a date between 2000 and 2100.');return;}
    selectedDate=date;selectedTaskId=null;render({animate:true});
  }
  function renderTimeline(plan) {
    const s=state(), wake=M.minuteOfDay(s.profile.wake), sleepAnchor=plan.anchors.find(a=>a.kind==='rest'&&!a.carryOver);
    const rest=sleepAnchor?.start??M.minuteOfDay(s.profile.sleep), start=Math.min(wake,...plan.tasks.map(t=>t.start)), end=Math.max(rest>wake?rest:rest+1440,...plan.tasks.map(t=>t.end));
    const range=Math.max(1,end-start), percent=v=>Math.max(0,Math.min(100,(v-start)/range*100));
    const ticks=Array.from({length:5},(_,i)=>Math.round(start+(range*i/4)));
    let html='<div class="timeline-track" aria-label="Planned day. Wake '+esc(s.profile.wake)+', rest '+esc(s.profile.sleep)+(rest>=1440?' the next morning':'')+'">';
    html+=ticks.map((t,i)=>'<span class="timeline-tick" style="left:'+(i*25)+'%">'+String(Math.floor(t/60)%24).padStart(2,'0')+':'+String(t%60).padStart(2,'0')+'</span>').join('');
    for(const anchor of plan.anchors) {
      const a=anchor.start,b=anchor.end;
      if(b<=start||a>=end)continue;
      html+='<span aria-hidden="true" class="timeline-bar is-anchor '+(anchor.kind==='rest'?'is-rest':'')+'" style="left:'+percent(a)+'%;width:'+Math.max(.3,percent(b)-percent(a))+'%"></span>';
    }
    for(const task of plan.tasks) {
      if(task.status==='skipped')continue;
      const a=task.start,b=task.end;
      html+='<button type="button" class="timeline-bar is-task kind-'+esc(task.kind)+' '+(task.status==='done'?'is-done':'')+'" style="left:'+percent(a)+'%;width:'+Math.max(.5,percent(b)-percent(a))+'%" data-action="task-detail" data-id="'+esc(task.id)+'" aria-label="'+esc(task.title+', '+task.time+', '+task.duration+' minutes, '+statusLabel(task.status))+'" title="'+esc(task.title+' · '+task.time)+'"></button>';
    }
    const now=currentTimeMinutes();
    if(selectedDate===M.today()&&now>=start&&now<=end)html+='<span class="timeline-now" aria-hidden="true" style="left:'+percent(now)+'%"></span>';
    return html+'<span class="timeline-label">Wake / '+esc(s.profile.wake)+(wake>=1440?' +1 day':'')+'</span><span class="timeline-label">Rest / '+esc(s.profile.sleep)+(rest>=1440?' +1 day':'')+'</span></div>';
  }
  function taskRows(tasks,conflicts=[],compact=false) {
    if(!tasks.length)return '<div class="empty-state">'+icon('calendar-plus')+'<h3>A little space to begin.</h3><p>Add one thing you would like to move forward. Leave room around it.</p><button class="button button-primary" type="button" data-action="add-task">'+icon('plus')+'Plan one task</button></div>';
    return '<div class="task-list">'+tasks.map(t=>{
      const project=projectById(t.projectId),conflict=conflicts.find(c=>c.taskId===t.id), ready=M.isReady(t);
      return '<div class="task-row '+(t.status==='done'?'is-done':'')+'" data-task-row="'+esc(t.id)+'"><button type="button" class="task-check '+(t.status==='done'?'is-done':'')+'" data-action="toggle-task" data-id="'+esc(t.id)+'" aria-label="'+esc((t.status==='done'?'Undo completion of ':'Mark complete: ')+t.title)+'" aria-pressed="'+(t.status==='done')+'">'+(t.status==='done'?icon('check'):'')+'</button><time class="task-time">'+timeDisplay(t.time)+(M.minuteOfDay(t.time)>=1440?'<small>+1 day</small>':'')+'</time><div><button type="button" class="task-name" data-action="task-detail" data-id="'+esc(t.id)+'"><span>'+esc(t.title)+'</span></button><div class="task-subline"><span>'+esc(project?.name||kindLabel(t.kind))+'</span><span>·</span><span>'+esc(formatMinutes(t.duration))+'</span>'+(t.status==='partial'?'<span>· Made progress</span>':'')+(!ready&&t.status!=='done'?'<span>· Earlier step needed</span>':'')+'</div>'+(conflict?'<div class="conflict-mark">'+icon('triangle-alert')+esc('Overlaps '+conflict.otherTitle)+'</div>':'')+'</div><div class="task-row-actions">'+(t.status!=='done'&&t.status!=='skipped'?'<button type="button" class="icon-button" data-action="start-focus" data-id="'+esc(t.id)+'" aria-label="'+esc('Focus on '+t.title)+'" '+(!ready?'disabled':'')+'>'+icon('arrow-up-right')+'</button>':'')+'<button type="button" class="icon-button edit-shortcut" data-action="edit-task" data-id="'+esc(t.id)+'" aria-label="'+esc('Edit '+t.title)+'">'+icon('ellipsis')+'</button></div></div>';
    }).join('')+'</div>';
  }
  function journey() {
    const s=state(),task=selectedTask(),project=s.projects.find(p=>p.id===(task?.projectId||'reels'))||s.projects[0];
    if(!project)return '';
    const progress=M.projectProgress(project.id),tasks=s.tasks.filter(t=>t.projectId===project.id);
    return '<section class="journey-strip"><div><div class="aside-label" style="margin-bottom:3px">THE LONGER JOURNEY</div><h2 class="journey-title">'+esc(project.name)+'</h2><p class="journey-caption">'+progress.done+' of '+progress.total+' steps complete</p></div><div class="milestones">'+tasks.slice(0,5).map((t,i)=>'<button type="button" class="milestone '+(t.status==='done'?'is-done':progress.next?.id===t.id?'is-next':'')+'" data-action="task-detail" data-id="'+esc(t.id)+'"><span>'+String(i+1).padStart(2,'0')+'</span><br>'+esc(shortStep(t.title))+'</button>').join('')+'</div><button class="button button-quiet" type="button" data-action="open-project" data-id="'+esc(project.id)+'">View project'+icon('arrow-right')+'</button></section>';
  }
  function shortStep(title) {const words=String(title).replace(/[.]$/,'').split(' ');return words.length<=3?words.join(' '):words.slice(0,3).join(' ')+'…';}
  function projectEvidence(task,sessions) {
    const record=sessions.find(item=>item.taskId===task.id&&(item.output||item.note||item.outputLink));
    if(!record)return '';
    return (record.output||record.note?'<p class="output-note">Recorded: '+esc(record.output||record.note)+'</p>':'')+(safeLink(record.outputLink)?'<a class="output-link" href="'+esc(safeLink(record.outputLink))+'" target="_blank" rel="noopener noreferrer">Open recorded output ↗</a>':'');
  }
  function renderToday() {
    const s=state(),plan=M.getPlan(selectedDate),task=selectedTask(),project=projectById(task?.projectId);
    const anchors=[plan.anchors.find(a=>a.kind==='work'&&!a.carryOver),plan.anchors.find(a=>a.kind==='rest'&&!a.carryOver),plan.anchors.find(a=>a.kind==='meal'&&!a.carryOver)].filter(Boolean).sort((a,b)=>a.start-b.start);
    const pending=plan.tasks.some(t=>!['done','skipped'].includes(t.status));
    const emptyCopy=pending?'Your next task is waiting for an earlier project step. Open Projects to choose what comes first.':plan.tasks.some(t=>t.status==='done')?'Your planned work is complete. You can add something new or leave the space open.':'Nothing planned for this date yet. Choose one useful next step, or keep the day open.';
    return '<div class="content"><div class="page-topline"><div class="eyebrow">YOUR OBSERVATORY '+(s.starter?'<span class="tag">Starter plan</span>':'')+'</div>'+dateControls()+'</div><section class="hero"><div class="hero-copy"><div class="hero-kicker">'+(task?esc(kindLabel(task.kind))+'<span>'+esc(project?.name||'Your day')+'</span>':'TODAY / SPACE TO CHOOSE')+'</div><div data-title-slot></div><p class="hero-summary">'+esc(task?(task.output||'One clear next step, with room to make it your own.'):emptyCopy)+'</p><div class="hero-actions">'+(task?'<button class="button button-primary" type="button" data-action="start-focus" data-id="'+esc(task.id)+'">'+icon('play')+'Start focus<span>· '+focusMinutes(task)+' min</span></button>':'<button class="button button-primary" type="button" data-action="add-task">'+icon('plus')+'Add a next step</button>')+'<button class="button button-quiet" type="button" data-action="plan-day">Edit your day'+icon('arrow-right')+'</button></div><div class="hero-meta">'+(task?'<span><span class="ready-dot"></span>Ready when you are</span><span>'+icon('clock-3')+timeDisplay(task.time)+(M.minuteOfDay(task.time)>=1440?' · next morning':'')+'</span>':'<span>Time is yours to choose.</span>')+'</div></div><div class="hero-space"><div class="scene-caption"><span class="scene-coordinate">A LITTLE PERSPECTIVE.</span>Room for what matters.<br>Space for everything else.</div></div></section><section class="day-section" id="day-plan"><div class="section-heading"><h2>Your day <span class="subtle">'+esc(dateLabel(selectedDate,{weekday:'long',day:'numeric',month:'short'}))+'</span></h2><div class="section-actions"><span class="inline-stat"><strong>'+plan.completedCount+'</strong> / '+plan.tasks.filter(t=>t.status!=='skipped').length+' complete</span><button type="button" class="icon-button" data-action="add-task" aria-label="Add task to this day">'+icon('plus')+'</button></div></div>'+renderTimeline(plan)+'<div class="day-columns"><div>'+taskRows(plan.tasks,plan.conflicts)+'</div><aside class="day-side"><div class="aside-label">THE ANCHORS</div>'+anchors.map(a=>'<div class="anchor-row">'+icon(a.kind==='work'?'briefcase-business':a.kind==='rest'?'moon-star':'coffee')+'<div><strong>'+esc(a.title)+'</strong><p>'+esc(a.time)+' · '+formatMinutes(a.duration)+(a.nextDay?' · next morning':'')+'</p></div></div>').join('')+'<div class="room-note"><strong>'+esc(formatMinutes(plan.availableMinutes))+'</strong> remains outside your planned tasks and anchors. A little room is part of the plan.</div></aside></div></section>'+journey()+'</div>';
  }
  function intro(kicker,title,copy) {return '<header class="page-intro"><div class="eyebrow">'+esc(kicker)+'</div><h1>'+esc(title)+'</h1><p>'+esc(copy)+'</p></header>';}
  function renderWeek() {
    const end=M.addDays(weekStart,6);
    return '<div class="content">'+intro('A WIDER VIEW','Give your week a rhythm.','A few meaningful commitments, with room for work, rest and whatever life brings.')+'<section class="page-body"><div class="week-controls"><p>'+esc(dateLabel(weekStart,{day:'numeric',month:'short'}))+' — '+esc(dateLabel(end,{day:'numeric',month:'short',year:'numeric'}))+'</p><div class="section-actions"><button type="button" class="icon-button" data-action="previous-week" aria-label="Previous week">'+icon('chevron-left')+'</button><button type="button" class="button button-quiet button-small" data-action="this-week">This week</button><button type="button" class="icon-button" data-action="next-week" aria-label="Next week">'+icon('chevron-right')+'</button></div></div><div class="week-grid">'+Array.from({length:7},(_,i)=>{
      const date=M.addDays(weekStart,i),plan=M.getPlan(date),work=plan.anchors.find(a=>a.kind==='work'&&!a.carryOver);
      return '<section class="week-day '+(date===M.today()?'is-today':'')+'"><div class="week-day-header"><div><span class="week-day-name">'+esc(dateLabel(date,{weekday:'short'}))+'</span><span class="week-day-number">'+Number(date.slice(-2))+'</span></div><button type="button" class="icon-button" data-action="add-task" data-date="'+date+'" aria-label="Add task on '+esc(dateLabel(date))+'">'+icon('plus')+'</button></div>'+(plan.tasks.length?plan.tasks.map(t=>'<button type="button" class="week-item kind-'+esc(t.kind)+' '+(t.status==='done'?'is-done':'')+'" data-action="task-detail" data-id="'+esc(t.id)+'"><time>'+esc(t.time)+(M.minuteOfDay(t.time)>=1440?' +1 day':'')+' · '+t.duration+'m</time><span>'+esc(t.title)+'</span></button>').join(''):'<p class="week-empty">An open day.</p>')+(work?'<div class="week-anchor">Work<br>'+esc(work.time)+' · '+formatMinutes(work.duration)+'</div>':'<div class="week-anchor">Room to explore.</div>')+'</section>';
    }).join('')+'</div><p class="section-note">Activities after midnight remain with the day you planned them for and show “+1 day”. Open any task to change its date, time or duration.</p></section></div>';
  }
  function renderProjects() {
    const s=state(),project=s.projects.find(p=>p.id===selectedProject)||s.projects[0];
    if(!project)return '<div class="content">'+intro('YOUR PROJECTS','Make one thing real.','Create a task to begin a project.')+'</div>';
    const progress=M.projectProgress(project.id),tasks=s.tasks.filter(t=>t.projectId===project.id);
    return '<div class="content">'+intro('FROM AN IDEA TO AN OUTPUT','Work worth keeping.','A project is a small sequence of useful finishes. Take the next one that is ready.')+'<div class="page-body project-layout"><nav class="project-nav" aria-label="Projects">'+s.projects.map(p=>{const pr=M.projectProgress(p.id);return '<button type="button" data-action="open-project" data-id="'+esc(p.id)+'" aria-pressed="'+(p.id===project.id)+'">'+esc(p.name)+'<span>'+pr.done+' / '+pr.total+' steps</span></button>';}).join('')+'</nav><section><div class="project-hero"><h2>'+esc(project.name)+'</h2><p>'+esc(project.description)+'</p><div class="project-outcome">'+icon('flag')+'<span>'+esc(project.outcome)+'</span></div></div>'+tasks.map((t,i)=>'<article class="project-step '+(t.status==='done'?'is-done':'')+'"><span class="step-number">'+(t.status==='done'?'✓':String(i+1).padStart(2,'0'))+'</span><div><h3>'+esc(t.title)+'</h3><p>'+t.duration+' minutes · '+esc(statusLabel(t.status))+(M.isReady(t)?'':' · Complete the earlier step first')+'</p>'+projectEvidence(t,s.sessions)+'</div><div class="project-step-actions">'+(t.status!=='done'&&M.isReady(t)?'<button class="button button-small '+(progress.next?.id===t.id?'button-primary':'')+'" type="button" data-action="start-focus" data-id="'+esc(t.id)+'">'+icon('play')+'Focus</button>':'')+'<button class="icon-button" type="button" data-action="task-detail" data-id="'+esc(t.id)+'" aria-label="'+esc('Open '+t.title)+'">'+icon('arrow-up-right')+'</button></div></article>').join('')+'<button class="button button-quiet" style="margin-top:20px" type="button" data-action="add-task" data-project="'+esc(project.id)+'">'+icon('plus')+'Add a step</button></section></div></div>';
  }
  function renderReview() {
    const s=state(),summary=M.weeklySummary(weekStart),sessions=s.sessions.filter(item=>item.logicalDate>=summary.start&&item.logicalDate<=summary.end),goal=s.goal,ratio=goal.target>0?Math.min(100,goal.saved/goal.target*100):0;
    return '<div class="content">'+intro('EVIDENCE, OVER EXPECTATIONS','See what moved forward.','The things you finished, the time you gave them, and a few notes to carry into next week.')+'<section class="page-body"><div class="week-controls"><p>'+esc(dateLabel(weekStart,{day:'numeric',month:'short'}))+' — '+esc(dateLabel(M.addDays(weekStart,6),{day:'numeric',month:'short'}))+'</p><div class="section-actions"><button type="button" class="icon-button" data-action="previous-week" aria-label="Previous review week">'+icon('chevron-left')+'</button><button type="button" class="button button-quiet button-small" data-action="this-week">This week</button><button type="button" class="icon-button" data-action="next-week" aria-label="Next review week">'+icon('chevron-right')+'</button></div></div><div class="review-summary"><div class="review-metric"><label>Useful finishes</label><strong>'+Number(summary.completedTasks||0)+'</strong><span>Completed tasks</span></div><div class="review-metric"><label>Time given</label><strong>'+esc(formatMinutes(summary.focusMinutes||0))+'</strong><span>Recorded focus time</span></div><div class="review-metric"><label>Work to revisit</label><strong>'+Number(Array.isArray(summary.outputs)?summary.outputs.length:summary.outputs||0)+'</strong><span>Recorded outputs</span></div></div><div class="review-layout"><section><div class="section-heading"><h2>Your record</h2></div>'+(sessions.length?sessions.map(item=>'<article class="evidence-row">'+icon(item.outcome==='done'?'circle-check':item.outcome==='partial'?'circle-dashed':'calendar-clock')+'<div><h3>'+esc(item.taskTitle)+'</h3>'+(item.output?'<p>'+esc(item.output)+'</p>':'')+(item.note?'<p>'+esc(item.note)+'</p>':'')+'<small>'+esc(dateLabel(item.logicalDate,{weekday:'short',day:'numeric',month:'short'}))+' · '+esc(formatMinutes(item.durationSeconds/60))+' · '+esc(item.outcome==='done'?'Finished':item.outcome==='partial'?'Made progress':'Rescheduled')+'</small>'+(safeLink(item.outputLink)?'<a href="'+esc(safeLink(item.outputLink))+'" target="_blank" rel="noopener noreferrer">Open output'+icon('arrow-up-right')+'</a>':'')+'</div></article>').join(''):'<div class="empty-state">'+icon('notebook-pen')+'<h3>Your first session belongs here.</h3><p>Finish a focus session and leave a line about what you made or learned. Your record will grow from real work.</p><button type="button" class="button button-quiet" data-view="today">Back to your day'+icon('arrow-right')+'</button></div>')+'</section><aside class="goal-section"><div class="aside-label">A GOAL YOU CHOOSE</div><h3>A little more independence.</h3><p>Set an amount you want to put aside. These figures are entered by you; no account is connected.</p>'+(goal.target>0?'<div class="goal-amount">'+currency(goal.saved)+' <span>/ '+currency(goal.target)+'</span></div><div class="goal-track" role="progressbar" aria-label="Savings goal" aria-valuemin="0" aria-valuemax="100" aria-valuenow="'+Math.round(ratio)+'"><div style="width:'+ratio+'%"></div></div><p>'+currency(Math.max(0,goal.target-goal.saved))+' remaining</p>':'<p style="margin-top:22px;color:var(--dim)">No amount entered yet.</p>')+'<button type="button" class="button button-small" data-action="edit-goal">'+(goal.target?'Update your goal':'Set a goal')+'</button><div class="room-note">Business progress can also be a useful demonstration, a conversation or an experiment. Keep those outputs with their project.</div></aside></div></section></div>';
  }
  function renderIdeas() {
    const ideas=state().ideas;
    return '<div class="content">'+intro('A PLACE FOR POSSIBILITY','Keep the thought. Find the time.','Capture something worth exploring. When it feels right, give it a place in your day.')+'<section class="page-body"><form class="idea-capture" data-form="quick-idea"><label class="sr-only" for="idea-title">New idea</label><input id="idea-title" name="title" maxlength="160" required placeholder="Something you would like to try…" autocomplete="off"><button class="button button-primary" type="submit" aria-label="Capture idea">'+icon('plus')+'<span>Capture</span></button></form>'+(ideas.length?'<div class="ideas-list">'+ideas.map(idea=>'<article class="idea-row"><h3>'+esc(idea.title)+'</h3>'+(idea.note?'<p>'+esc(idea.note)+'</p>':'<p>A thought with room to become something.</p>')+'<div class="idea-actions"><button class="button button-quiet" type="button" data-action="schedule-idea" data-id="'+esc(idea.id)+'">Give it a time'+icon('arrow-up-right')+'</button><button class="icon-button" type="button" data-action="remove-idea" data-id="'+esc(idea.id)+'" aria-label="'+esc('Remove idea: '+idea.title)+'">'+icon('x')+'</button></div></article>').join('')+'</div>':'<div class="empty-state">'+icon('sparkles')+'<h3>An open page.</h3><p>A question, a small experiment, a place to explore. Leave the thought here until you are ready to give it time.</p></div>')+'</section></div>';
  }
  function renderFocus() {
    const s=state(),task=s.tasks.find(t=>t.id===s.focus.taskId),project=projectById(task?.projectId);
    if(!task)return '<section class="focus-page">'+intro('ONE THING AT A TIME','Choose where your attention goes.','Pick a task from Today or Projects to begin a focus session.')+'<button type="button" class="button button-primary" data-view="today">Choose a task'+icon('arrow-right')+'</button></section>';
    return '<section class="focus-page"><div class="focus-top"><button type="button" class="button button-quiet" data-action="leave-focus">'+icon('arrow-left')+'Your day</button><span class="eyebrow">ONE THING AT A TIME</span></div><div class="focus-layout"><div class="focus-copy"><div class="hero-kicker">'+esc(project?.name||kindLabel(task.kind))+'</div><div data-title-slot></div><p>The rest of your day is still there.<br>For now, give this one thing your attention.</p><div class="focus-output"><label>A useful finish</label><p>'+esc(task.output||'A small piece of progress you can describe.')+'</p></div></div><div class="focus-clock"><div class="timer-state" id="timer-state"></div><div class="timer-value" id="timer-value" role="timer" aria-label="Focus time remaining"></div><p class="timer-caption" id="timer-caption"></p><div class="timer-actions"><button class="button button-primary" type="button" data-action="toggle-focus" id="focus-toggle">Pause</button><button class="button" type="button" data-action="finish-focus">Finish session</button></div></div></div><div class="focus-end"><p>Your time is recorded when you finish the session. A timer ending does not automatically complete your task.</p><button class="button button-quiet" type="button" data-action="discard-focus">Discard this session'+icon('rotate-ccw')+'</button></div></section>';
  }
  function render(options={}) {
    const s=state(),before=options.before || (sharedTitle.isConnected?sharedTitle.getBoundingClientRect():null),previous=view,focusId=document.activeElement?.id;
    if(options.view)view=options.view;
    root.dataset.view=view;root.dataset.motion=s.settings.motion;
    if(!motionDuration())for(const a of animationSet)a.cancel();
    qa('.main-nav [data-view]').forEach(button=>{const selected=button.dataset.view===(view==='focus'?'today':view);if(selected)button.setAttribute('aria-current','page');else button.removeAttribute('aria-current');});
    const html={today:renderToday,week:renderWeek,projects:renderProjects,review:renderReview,ideas:renderIdeas,focus:renderFocus};
    main.innerHTML=(html[view]||renderToday)();
    const slot=q('[data-title-slot]');
    if(slot){const task=selectedTask();sharedTitle.textContent=task?.title||'A little room for what comes next.';slot.appendChild(sharedTitle);}
    icons();
    const saved=s.storageStatus.mode==='saved';q('#storage-label').textContent=saved?'Saved in this browser':'Changes held in memory';q('.storage-note').classList.toggle('is-memory',!saved);
    const layer=q('#space-layer');layer.hidden=!s.settings.scene;
    if(scene){scene.setMode?.(view);const plan=M.getPlan(selectedDate);scene.setProgress?.(plan.tasks.length?plan.completedCount/plan.tasks.length:0);scene.resize?.();}
    updateClock();
    if(focusId&&view===previous){const restored=document.getElementById(focusId);if(restored&&main.contains(restored))restored.focus({preventScroll:true});}
    if(options.animate&&motionDuration()) {
      if(before&&slot&&before.width){const after=sharedTitle.getBoundingClientRect();if(after.width)animate(sharedTitle,[{transform:'translate('+(before.left-after.left)+'px,'+(before.top-after.top)+'px) scale('+Math.max(.5,Math.min(1.8,before.width/after.width))+')',transformOrigin:'0 0'},{transform:'translate(0,0) scale(1)',transformOrigin:'0 0'}],650);}
      const target=q(view==='focus'?'.focus-clock':'.page-body')||q('.day-section');
      if(target)animate(target,[{transform:'translateY(18px)',opacity:0},{transform:'translateY(0)',opacity:1}],500,view==='focus'?120:40);
      if(!before&&view!=='focus'){const intro=q('.page-intro');if(intro)animate(intro,[{transform:'translateY(9px)',opacity:.3},{transform:'translateY(0)',opacity:1}],400);}
    }
  }
  function changeView(next) {
    if(!['today','week','projects','review','ideas','focus'].includes(next))return;
    closeDialog();
    const before=sharedTitle.isConnected?sharedTitle.getBoundingClientRect():null;
    if(next!=='focus')lastView=next;
    render({view:next,animate:true,before:next==='focus'||view==='focus'?before:null});
    main.focus({preventScroll:true});
    window.scrollTo({top:0,behavior:motionDuration()?'smooth':'instant'});
  }
  function clockText(ms) {const seconds=Math.max(0,Math.ceil(ms/1000));return String(Math.floor(seconds/60)).padStart(2,'0')+':'+String(seconds%60).padStart(2,'0');}
  function updateClock() {
    const s=state(),task=s.tasks.find(t=>t.id===s.focus.taskId),remaining=M.remainingMs(),running=s.focus.running&&remaining>0;
    if(q('#timer-value')){
      q('#timer-value').textContent=clockText(remaining);
      q('#timer-state').textContent=remaining<=0?'TIME COMPLETE':running?'IN FOCUS':'PAUSED';
      q('#timer-caption').textContent=remaining<=0?'Take a breath. Record what moved forward.':running?'A small space for your attention.':'Continue when you are ready.';
      q('#focus-toggle').textContent=running?'Pause':'Continue';q('#focus-toggle').disabled=remaining<=0;
    }
    const dock=q('#session-dock');
    if(task&&view!=='focus') {
      dock.hidden=false;
      const label=remaining<=0?'Time complete':clockText(remaining)+(running?'':' paused');
      if(dock.dataset.taskId!==task.id) {dock.innerHTML='<div><p>'+esc(task.title)+'</p><strong data-dock-time></strong></div><button type="button" class="button button-small" data-view="focus">Return to focus'+icon('arrow-up-right')+'</button>';dock.dataset.taskId=task.id;icons(dock);}
      q('[data-dock-time]',dock).textContent=label;
    }else dock.hidden=true;
    if(task&&remaining<=0&&lastFocusFinished!==s.focus.startedAt){lastFocusFinished=s.focus.startedAt;announce('Focus time complete. Finish the session to record your progress.');}
  }
  function closeDialog() {
    if(dialog.open)dialog.close();
    modalMode=null;modalId=null;pendingImport=null;pendingAction=null;
    if(modalReturn?.isConnected)modalReturn.focus({preventScroll:true});
    modalReturn=null;
  }
  function openDialog(title,subtitle,content,mode,id=null) {
    if(!dialog.open)modalReturn=document.activeElement;
    modalMode=mode;modalId=id;
    modal.innerHTML='<div class="dialog-inner"><div class="dialog-heading"><div><h2 id="dialog-title">'+esc(title)+'</h2>'+(subtitle?'<p>'+esc(subtitle)+'</p>':'')+'</div><button type="button" class="icon-button" data-action="close-dialog" aria-label="Close dialog">'+icon('x')+'</button></div>'+content+'</div>';
    icons(modal);if(!dialog.open)dialog.showModal();
    const first=modal.querySelector('input:not([type=hidden]):not([type=radio]):not([type=checkbox]),textarea,select');
    if(first)first.focus({preventScroll:true});
  }
  function errorBlock(){return '<div class="form-error" data-form-error role="alert" hidden></div>';}
  function projectOptions(value='') {const projects=state().projects;const selected=value||(projects.find(p=>p.id==='life')||projects[0]).id;return projects.map(p=>'<option value="'+esc(p.id)+'" '+(p.id===selected?'selected':'')+'>'+esc(p.name)+'</option>').join('');}
  function kindOptions(value='personal') {return ['create','learn','move','business','career','play','rest','personal'].map(k=>'<option value="'+k+'" '+(k===value?'selected':'')+'>'+kindLabel(k)+'</option>').join('');}
  function prerequisiteField(task) {
    const others=state().tasks.filter(item=>item.id!==task.id);
    if(!others.length)return '';
    return '<div class="field full"><label for="task-dependencies">Earlier steps · optional</label><select id="task-dependencies" name="dependsOn" multiple size="3">'+others.map(item=>'<option value="'+esc(item.id)+'" '+((task.dependsOn||[]).includes(item.id)?'selected':'')+'>'+esc(item.title)+'</option>').join('')+'</select><small>Complete these tasks before this one. Hold ⌘ on Mac or Ctrl on Windows to select or clear more than one.</small></div>';
  }
  function taskForm(task=null,defaults={}) {
    const t=task||{title:'',date:defaults.date||selectedDate,time:'12:00',duration:25,projectId:defaults.projectId||'',kind:'create',priority:2,output:'',notes:'',outputLink:''};
    const form='<form data-form="task"><div class="form-grid"><div class="field full"><label for="task-title">What will you work on?</label><input id="task-title" name="title" value="'+esc(t.title)+'" maxlength="160" required autocomplete="off"></div><div class="field"><label for="task-date">Planning day</label><input id="task-date" name="date" type="date" min="2000-01-01" max="2100-12-31" value="'+esc(t.date)+'" required></div><div class="field"><label for="task-time">Start time</label><input id="task-time" name="time" type="time" value="'+esc(t.time)+'" required><small>00:00–05:59 is the next morning of this planned day.</small></div><div class="field"><label for="task-duration">Minutes</label><input id="task-duration" name="duration" type="number" min="1" max="720" step="1" value="'+t.duration+'" required></div><div class="field"><label for="task-priority">Priority</label><select id="task-priority" name="priority">'+[1,2,3,4,5].map(n=>'<option value="'+n+'" '+(t.priority===n?'selected':'')+'>'+n+(n===1?' · Most important':n===5?' · Flexible':'')+'</option>').join('')+'</select></div><div class="field"><label for="task-project">Project</label><select id="task-project" name="projectId">'+projectOptions(t.projectId)+'</select></div><div class="field"><label for="task-kind">Part of your day</label><select id="task-kind" name="kind">'+kindOptions(t.kind)+'</select></div>'+prerequisiteField(t)+'<div class="field full"><label for="task-output">A useful finish</label><input id="task-output" name="output" value="'+esc(t.output)+'" maxlength="2000" placeholder="One small thing you will have made or learned"></div><div class="field full"><label for="task-notes">Notes</label><textarea id="task-notes" name="notes" maxlength="4000">'+esc(t.notes)+'</textarea></div></div>'+errorBlock()+'<p class="form-info">Any overlap with your tasks, work or rest will be shown in the plan. You choose what to move.</p><div class="dialog-actions">'+(task?'<button type="button" class="button button-danger button-small" data-action="delete-task" data-id="'+esc(t.id)+'">Delete task</button>':'')+'<button type="button" class="button" data-action="close-dialog">Cancel</button><button type="submit" class="button button-primary">'+(task?'Save changes':'Add to your day')+'</button></div></form>';
    openDialog(task?'Shape this task.':'Make a little room.',task?'Adjust its place in your day.':'One clear commitment is a useful start.',form,'task',task?.id||null);
  }
  function taskDetail(id) {
    const t=taskById(id);if(!t)return;const project=projectById(t.projectId),ready=M.isReady(t),conflicts=M.getPlan(t.date).conflicts.filter(c=>c.taskId===id);
    let content='<div class="detail-meta"><span class="tag">'+esc(project?.name||kindLabel(t.kind))+'</span><span class="tag">'+t.duration+' min</span><span class="tag">'+esc(statusLabel(t.status))+'</span></div><p class="form-info">'+esc(dateLabel(t.date))+' · '+esc(t.time)+(M.minuteOfDay(t.time)>=1440?' the next morning':'')+'</p>';
    if(t.output)content+='<div class="detail-block"><h3>A useful finish</h3><p>'+esc(t.output)+'</p></div>';
    if(t.notes)content+='<div class="detail-block"><h3>Your notes</h3><p>'+esc(t.notes)+'</p></div>';
    if(safeLink(t.outputLink))content+='<div class="detail-block"><h3>Recorded output</h3><a href="'+esc(safeLink(t.outputLink))+'" target="_blank" rel="noopener noreferrer">Open your output ↗</a></div>';
    if(!ready)content+='<p class="form-info">First finish: '+esc(t.dependsOn.map(dep=>taskById(dep)?.title).filter(Boolean).join(', '))+'</p>';
    if(conflicts.length)content+='<div class="form-error" role="note">'+conflicts.map(c=>esc('Overlaps '+c.otherTitle+' by '+c.minutes+' minutes.')).join('<br>')+'</div>';
    content+=errorBlock()+'<div class="dialog-actions"><button type="button" class="button" data-action="edit-task" data-id="'+esc(id)+'">Edit</button><button type="button" class="button" data-action="toggle-task" data-id="'+esc(id)+'">'+(t.status==='done'?'Undo completion':'Mark done')+'</button>'+(t.status!=='done'?'<button type="button" class="button button-primary" data-action="start-focus" data-id="'+esc(id)+'" '+(!ready?'disabled':'')+'>'+icon('play')+'Start focus</button>':'')+'</div>';
    openDialog(t.title,'',content,'detail',id);
  }
  function startFocus(id,opener=null) {
    const s=state(),task=s.tasks.find(t=>t.id===id);if(!task)return;
    if(s.focus.taskId) {
      if(s.focus.taskId===id){closeDialog();changeView('focus');return;}
      pendingAction=()=>{const r=command('focus.reset');if(r)startFocus(id,opener);};
      confirmDialog('Finish your current session?','Another task already has a focus session. You can return to it and record the result, or discard it before starting this one.','Discard & switch','switch-focus',true);
      return;
    }
    const source=opener?.closest('[data-task-row]')?.querySelector('.task-name')||sharedTitle;
    const before=source?.isConnected?source.getBoundingClientRect():null;
    const result=command('focus.start',{taskId:id,minutes:focusMinutes(task)});
    if(!result)return;
    closeDialog();lastView=view==='focus'?'today':view;view='focus';lastFocusFinished=null;
    render({animate:true,before});main.focus({preventScroll:true});window.scrollTo({top:0,behavior:motionDuration()?'smooth':'instant'});
  }
  function finishForm() {
    const s=state(),task=s.tasks.find(t=>t.id===s.focus.taskId);if(!task)return;
    if(s.focus.running)command('focus.pause');
    const content='<form data-form="result"><div class="result-choices"><label class="choice"><input type="radio" name="outcome" value="done" checked><span>Finished</span></label><label class="choice"><input type="radio" name="outcome" value="partial"><span>Made progress</span></label><label class="choice"><input type="radio" name="outcome" value="reschedule"><span>Need more time</span></label></div><div class="form-grid"><div class="field full"><label for="result-output">What did you make or learn?</label><input id="result-output" name="output" maxlength="2000" placeholder="A short description of the useful result"></div><div class="field full"><label for="result-note">A note for next time</label><textarea id="result-note" name="note" maxlength="4000" placeholder="Where you got to, or what you want to try next"></textarea></div><div class="field full"><label for="result-link">Output link, if useful</label><input id="result-link" name="outputLink" type="url" maxlength="2048" placeholder="https://…"></div><div class="field" data-reschedule-field hidden><label for="result-date">Continue on</label><input id="result-date" name="date" type="date" min="2000-01-01" max="2100-12-31" value="'+(task.date==='2100-12-31'?task.date:M.addDays(task.date,1))+'"></div><div class="field" data-reschedule-field hidden><label for="result-time">At</label><input id="result-time" name="time" type="time" value="'+esc(task.time)+'"></div></div>'+errorBlock()+'<div class="dialog-actions"><button type="button" class="button" data-action="close-dialog">Keep paused</button><button type="submit" class="button button-primary">Record & return'+icon('arrow-right')+'</button></div></form>';
    openDialog('What moved forward?',task.title,content,'result',task.id);
  }
  function confirmDialog(title,copy,action,mode,extraReturn=false) {
    openDialog(title,copy,errorBlock()+'<div class="dialog-actions"><button type="button" class="button" data-action="'+(extraReturn?'return-focus':'close-dialog')+'">'+(extraReturn?'Return to session':'Cancel')+'</button><button type="button" class="button button-danger" data-action="confirm-action">'+esc(action)+'</button></div>',mode);
  }
  function scheduleIdea(id) {
    const idea=state().ideas.find(i=>i.id===id);if(!idea)return;
    const content='<form data-form="schedule-idea"><div class="form-grid"><div class="field"><label for="idea-date">Planning day</label><input id="idea-date" name="date" type="date" min="2000-01-01" max="2100-12-31" value="'+selectedDate+'" required></div><div class="field"><label for="idea-time">Start time</label><input id="idea-time" name="time" type="time" value="12:00" required></div><div class="field"><label for="idea-duration">Minutes</label><input id="idea-duration" name="duration" type="number" min="1" max="720" step="1" value="25" required></div><div class="field"><label for="idea-project">Project</label><select id="idea-project" name="projectId">'+projectOptions()+'</select></div></div>'+errorBlock()+'<p class="form-info">This moves the idea into your plan as a task. Its title and note stay with it.</p><div class="dialog-actions"><button type="button" class="button" data-action="close-dialog">Cancel</button><button type="submit" class="button button-primary">Make it a plan'+icon('arrow-right')+'</button></div></form>';
    openDialog('Give the thought some time.',idea.title,content,'schedule-idea',id);
  }
  function breakRow(item) {
    const id=esc(item.id);
    return '<fieldset class="break-row" data-break-id="'+id+'"><legend class="sr-only">Daily break</legend><div class="field break-title"><label for="break-'+id+'-title">Meal or break</label><input id="break-'+id+'-title" data-break-title value="'+esc(item.title)+'" maxlength="80" required></div><div class="field"><label for="break-'+id+'-time">Time</label><input id="break-'+id+'-time" data-break-time type="time" value="'+esc(item.time)+'" required></div><div class="field"><label for="break-'+id+'-duration">Minutes</label><input id="break-'+id+'-duration" data-break-duration type="number" min="5" max="240" step="1" value="'+item.duration+'" required></div></fieldset>';
  }
  function breakSettings(profile) {
    if(!profile.breaks.length)return '';
    return '<section class="settings-section"><h3>Meals and breathing room</h3><div data-break-list>'+profile.breaks.map(breakRow).join('')+'</div><p class="settings-note">These anchors reserve time every day. Adjust their times as your routine changes.</p></section>';
  }
  function settingsForm() {
    const s=state(),p=s.profile;
    const content='<form data-form="settings"><div class="form-grid"><div class="field full"><label for="profile-name">What should Orbit call you? Optional.</label><input id="profile-name" name="name" maxlength="60" value="'+esc(p.name)+'" autocomplete="given-name"><small>This stays in this browser and in backups you export.</small></div><div class="field"><label for="profile-wake">Wake</label><input id="profile-wake" name="wake" type="time" value="'+esc(p.wake)+'" required></div><div class="field"><label for="profile-sleep">Rest</label><input id="profile-sleep" name="sleep" type="time" value="'+esc(p.sleep)+'" required></div><div class="field"><label for="profile-work-start">Work begins</label><input id="profile-work-start" name="workStart" type="time" value="'+esc(p.workStart)+'" required></div><div class="field"><label for="profile-work-end">Work ends</label><input id="profile-work-end" name="workEnd" type="time" value="'+esc(p.workEnd)+'" required></div><div class="field full"><span class="field-label">Working days</span><div class="weekday-picks">'+['S','M','T','W','T','F','S'].map((label,i)=>'<label><input type="checkbox" name="workDays" value="'+i+'" '+(p.workDays.includes(i)?'checked':'')+' aria-label="'+['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'][i]+'"><span>'+label+'</span></label>').join('')+'</div></div></div><p class="settings-note">Timezone: '+esc(p.timezone)+'. Your planning day continues through the early morning; before 06:00, Orbit keeps you on the previous planned day.</p>'+breakSettings(p)+'<section class="settings-section"><h3>How the space feels</h3><div class="form-grid"><div class="field"><label for="motion-setting">Motion</label><select name="motion" id="motion-setting"><option value="full" '+(s.settings.motion==='full'?'selected':'')+'>Gentle motion</option><option value="reduced" '+(s.settings.motion==='reduced'?'selected':'')+'>Reduced motion</option><option value="off" '+(s.settings.motion==='off'?'selected':'')+'>Still</option></select></div><label class="checkbox-field"><input type="checkbox" name="scene" '+(s.settings.scene?'checked':'')+'>Show the observatory scene</label></div><p class="settings-note">Your system’s reduced-motion preference takes priority. '+(graphicsActive?'Interactive 3D is active.':'The static scene is active in this browser.')+'</p></section>'+errorBlock()+'<div class="dialog-actions"><button type="button" class="button" data-action="close-dialog">Cancel</button><button type="submit" class="button button-primary">Save your rhythm</button></div></form><section class="settings-section"><h3>Your plan stays with you</h3><div class="backup-actions"><button type="button" class="button button-small" data-action="export-data">'+icon('download')+'Export backup</button><button type="button" class="button button-small" data-action="import-data">'+icon('upload')+'Import backup</button></div><p class="settings-note">'+esc(s.storageStatus.message||'Saved in this browser. Other browsers and devices keep separate plans.')+' Other browsers and devices keep separate plans. Export a backup before clearing browser data or moving devices.</p></section><section class="settings-section"><h3>Begin again</h3><button type="button" class="button button-danger button-small" data-action="reset-data">Reset this browser’s plan</button><p class="settings-note">This affects Orbit’s data in this browser only. It does not change a backup you have downloaded.</p></section>';
    openDialog('Set your own rhythm.','A plan should fit the hours you actually live.',content,'settings');
  }
  function goalForm() {
    const g=state().goal;
    openDialog('A goal with a shape.','Choose an amount that matters to you.','<form data-form="goal"><div class="form-grid"><div class="field"><label for="goal-saved">Amount set aside · ₹</label><input type="number" min="0" step="1" required name="saved" id="goal-saved" value="'+g.saved+'"></div><div class="field"><label for="goal-target">Your goal · ₹</label><input type="number" min="1" step="1" required name="target" id="goal-target" value="'+(g.target||'')+'"></div></div>'+errorBlock()+'<div class="dialog-actions"><button class="button" type="button" data-action="close-dialog">Cancel</button><button class="button button-primary" type="submit">Save goal</button></div></form>','goal');
  }
  function exportBackup() {
    const blob=new Blob([M.exportJSON()],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');
    a.href=url;a.download='Orbit-Backup-'+M.today()+'.json';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);notify('Your backup is ready to keep somewhere safe.');
  }
  function captureImport(file) {
    if(!file)return;
    if(file.size>8*1024*1024){showError('Choose an Orbit JSON backup smaller than 8 MB.');return;}
    file.text().then(text=>{
      pendingImport=text;
      pendingAction=()=>{const r=M.importJSON(pendingImport);if(!r.ok){showError(r.error||'This backup could not be imported.');return;}pendingImport=null;closeDialog();selectedDate=M.today();weekStart=weekMonday(selectedDate);selectedTaskId=null;view='today';render();notify('Your backup is now the plan in this browser.');};
      confirmDialog('Replace this browser’s plan?','Importing replaces the tasks, ideas, sessions and settings currently saved here. Export your current plan first if you want to keep it.','Import & replace','import-confirm');
    }).catch(()=>showError('The selected file could not be read.'));
  }
  document.addEventListener('click',event=>{
    const button=event.target.closest('button');
    if(!button||(!root.contains(button)&&!dialog.contains(button))||button.disabled)return;
    if(button.dataset.view){changeView(button.dataset.view);return;}
    const action=button.dataset.action,id=button.dataset.id;
    if(!action)return;
    if(action==='add-task')taskForm(null,{date:button.dataset.date,projectId:button.dataset.project});
    else if(action==='edit-task'){const t=taskById(id);if(t)taskForm(t);}
    else if(action==='task-detail')taskDetail(id);
    else if(action==='start-focus')startFocus(id,button);
    else if(action==='toggle-task'){
      const t=taskById(id);if(!t)return;const done=t.status==='done';
      const r=command('task.status',{id,status:done?'planned':'done'});
      if(r){if(dialog.open)closeDialog();notify(done?'Completion undone.':'A useful finish. Your next step is ready.');}
    }
    else if(action==='plan-day'){q('#day-plan')?.scrollIntoView({behavior:motionDuration()?'smooth':'instant',block:'start'});}
    else if(action==='previous-day'||action==='next-day')chooseDate(M.addDays(selectedDate,action==='previous-day'?-1:1));
    else if(action==='previous-week'||action==='next-week'){const next=M.addDays(weekStart,action==='previous-week'?-7:7);if(next<'2000-01-01'||next>'2100-12-25'){notify('Choose a week between 2000 and 2100.');return;}weekStart=next;render({animate:true});}
    else if(action==='this-week'){weekStart=weekMonday(M.today());render({animate:true});}
    else if(action==='open-project'){selectedProject=id;changeView('projects');}
    else if(action==='leave-focus')changeView(lastView==='focus'?'today':lastView);
    else if(action==='toggle-focus')command(state().focus.running?'focus.pause':'focus.resume');
    else if(action==='finish-focus')finishForm();
    else if(action==='return-focus'){closeDialog();changeView('focus');}
    else if(action==='discard-focus'){
      pendingAction=()=>{const r=command('focus.reset');if(r){closeDialog();changeView('today');notify('Session discarded. Your task is still in the plan.');}};
      confirmDialog('Leave this session behind?','No focus time or result will be recorded. The task stays in your plan.','Discard session','discard-focus');
    }
    else if(action==='delete-task'){
      pendingAction=()=>{const r=command('task.delete',{id});if(r){closeDialog();notify('Task removed from your plan.');}};
      confirmDialog('Remove this task?','This removes the task from your plan. Existing session records will be kept.','Remove task','delete-task');
    }
    else if(action==='schedule-idea')scheduleIdea(id);
    else if(action==='remove-idea'){
      pendingAction=()=>{const r=command('idea.remove',{id});if(r){closeDialog();notify('Idea removed.');}};
      confirmDialog('Let this idea go?','It will be removed from your unscheduled ideas.','Remove idea','remove-idea');
    }
    else if(action==='settings')settingsForm();
    else if(action==='edit-goal')goalForm();
    else if(action==='close-dialog')closeDialog();
    else if(action==='confirm-action'){const fn=pendingAction;pendingAction=null;fn?.();}
    else if(action==='export-data')exportBackup();
    else if(action==='import-data'){const input=document.getElementById('backup-file');input.value='';input.click();}
    else if(action==='reset-data'){
      pendingAction=()=>{const r=command('data.reset');if(r){closeDialog();selectedDate=M.today();weekStart=weekMonday(selectedDate);selectedTaskId=null;view='today';render();notify('A fresh starter plan is ready.');}};
      confirmDialog('Start with a clean plan?','This clears Orbit’s tasks, sessions, ideas and settings from this browser and restores the starter plan. Export a backup first if you want to keep them.','Reset this plan','reset-data');
    }
  });
  document.addEventListener('submit',event=>{
    const form=event.target;if(!form.matches('form[data-form]'))return;event.preventDefault();
    const data=new FormData(form),get=name=>String(data.get(name)||'').trim(),mode=form.dataset.form;
    const error=q('[data-form-error]',form);if(error)error.hidden=true;
    if(mode==='quick-idea'){
      const r=command('idea.add',{title:get('title')});if(r)notify('Thought captured. Give it time when you are ready.');
    }else if(mode==='task'){
      const payload={title:get('title'),date:get('date'),time:get('time'),duration:Number(get('duration')),priority:Number(get('priority')),projectId:get('projectId')||(state().projects.find(p=>p.id==='life')||state().projects[0]).id,kind:get('kind'),dependsOn:data.getAll('dependsOn').map(String),output:get('output'),notes:get('notes')};
      if(modalId)payload.id=modalId;
      const r=command('task.save',payload);if(r){closeDialog();selectedDate=payload.date;selectedTaskId=null;render();const conflict=M.getPlan(payload.date).conflicts.find(c=>c.taskId===(payload.id||r.data?.taskId));notify(conflict?'Task saved. Check the overlap shown in your plan.':'Your plan has a little more shape.');}
    }else if(mode==='schedule-idea'){
      const date=get('date'),r=command('idea.schedule',{id:modalId,date,time:get('time'),duration:Number(get('duration')),projectId:get('projectId')||(state().projects.find(p=>p.id==='life')||state().projects[0]).id,priority:2,kind:'create'});
      if(r){closeDialog();selectedDate=date;selectedTaskId=r.data?.taskId||null;changeView('today');notify('The idea now has a place in your day.');}
    }else if(mode==='result'){
      const r=command('focus.result',{outcome:get('outcome'),note:get('note'),output:get('output'),outputLink:get('outputLink'),...(get('outcome')==='reschedule'?{date:get('date'),time:get('time')}:{})});
      if(r){closeDialog();selectedTaskId=null;changeView('today');notify('Progress recorded. A little further.');}
    }else if(mode==='settings'){
      const breaks=qa('[data-break-id]',form).map(row=>({id:row.dataset.breakId,title:q('[data-break-title]',row).value.trim(),time:q('[data-break-time]',row).value,duration:Number(q('[data-break-duration]',row).value)}));
      const r=command('profile.save',{name:get('name'),wake:get('wake'),sleep:get('sleep'),workStart:get('workStart'),workEnd:get('workEnd'),workDays:data.getAll('workDays').map(Number),breaks});
      if(r){const settings=command('settings.save',{motion:get('motion'),scene:data.has('scene')});if(settings){closeDialog();render();notify('Your rhythm is saved.');}}
    }else if(mode==='goal'){
      const r=command('goal.save',{saved:Number(get('saved')),target:Number(get('target'))});if(r){closeDialog();notify('Your goal is saved.');}
    }
  });
  document.addEventListener('change',event=>{
    if(event.target.id==='planning-date'&&event.target.value)chooseDate(event.target.value);
    else if(event.target.name==='outcome')qa('[data-reschedule-field]',modal).forEach(field=>{field.hidden=event.target.value!=='reschedule';});
    else if(event.target.id==='backup-file')captureImport(event.target.files?.[0]);
  });
  dialog.addEventListener('cancel',event=>{event.preventDefault();closeDialog();});
  dialog.addEventListener('click',event=>{if(event.target===dialog){const rect=dialog.getBoundingClientRect();if(event.clientX<rect.left||event.clientX>rect.right||event.clientY<rect.top||event.clientY>rect.bottom)closeDialog();}});
  M.subscribe(()=>render());
  render();
  animate(q('.hero-copy'),[{opacity:0,transform:'translateY(12px)'},{opacity:1,transform:'translateY(0)'}],620,40);
  const sceneLayer=q('#space-layer'),sceneOpacity=typeof getComputedStyle==='function'?parseFloat(getComputedStyle(sceneLayer).opacity):.95;
  animate(sceneLayer,[{opacity:0},{opacity:Number.isFinite(sceneOpacity)?sceneOpacity:.95}],800,80);
  if(typeof globalThis.createObservatoryScene==='function') {
    try {
      scene=globalThis.createObservatoryScene(q('#observatory-canvas'),{
        onStatus:supported=>{graphicsActive=Boolean(supported);q('#observatory-canvas').style.opacity=supported?'1':'0';q('#scene-fallback').hidden=Boolean(supported);},
        reducedMotion:()=>!motionDuration(),
        onError:()=>{graphicsActive=false;q('#scene-fallback').hidden=false;q('#observatory-canvas').style.opacity='0';}
      });
      scene.setMode?.(view);
    }catch(_){q('#scene-fallback').hidden=false;}
  }
  const tick=setInterval(()=>{if(!root.isConnected){clearInterval(tick);scene?.destroy?.();return;}updateClock();},500);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)updateClock();});
  window.addEventListener('pagehide',event=>{if(!event.persisted){clearInterval(tick);scene?.destroy?.();}});
  window.addEventListener('pageshow',event=>{if(event.persisted){updateClock();scene?.resize?.();}});
})();
