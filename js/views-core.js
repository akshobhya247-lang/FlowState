/**
 * FlowState — Core Views: Home Dashboard, Energy Meter, Tasks, Deadlines & Calendar
 */
(function (global) {
  'use strict';

  const S = () => global.FS.State;
  const NLP = () => global.FS.NLP;
  const Sched = () => global.FS.Scheduler;
  const FX = () => global.FS.FX;

  let currentTaskFilter = 'today';
  let currentProjectFilter = 'all';
  let quickDuration = 30;
  let quickWeightMode = 'auto';
  let pendingProposals = [];
  let calMode = 'timeline'; // 'timeline' | 'day' | 'week' | 'month'
  let calAnchorDate = new Date();
  let draggedTaskId = null;

  function renderHome() {
    const state = S().getState();
    const today = S().todayISO(0);

    // 1. Greeting & Date
    const hr = new Date().getHours();
    const greet = hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening';
    document.getElementById('energyGreeting').textContent = greet;
    const mobDate = document.getElementById('mobileDateLabel');
    if (mobDate) mobDate.textContent = new Date().toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });

    // 2. Life Energy Meter
    const energy = NLP().computeDailyEnergy(state, today);
    const fill = document.getElementById('energyLiquidFill');
    const role = document.getElementById('energyProgressRole');
    const pill = document.getElementById('energyStatusPill');
    const warnBanner = document.getElementById('energyWarningBanner');

    fill.style.width = `${Math.min(100, energy.pct)}%`;
    fill.classList.toggle('overloaded', energy.overloaded);
    role.setAttribute('aria-valuenow', String(energy.pct));

    document.getElementById('energyUsedLabel').textContent = `${energy.pct}%`;
    const usedHrs = (energy.rawMins / 60).toFixed(1).replace(/\.0$/, '');
    const capHrs = (energy.capacityMins / 60).toFixed(1).replace(/\.0$/, '');
    document.getElementById('energyHoursLabel').textContent = `${usedHrs}h / ${capHrs}h`;

    if (energy.pct >= 80) {
      pill.textContent = 'Full Capacity';
      pill.className = 'energy-status-pill high';
      warnBanner.classList.remove('hidden');
    } else if (energy.pct >= 55) {
      pill.textContent = 'Focused Flow';
      pill.className = 'energy-status-pill warn';
      warnBanner.classList.add('hidden');
    } else {
      pill.textContent = 'Balanced Flow';
      pill.className = 'energy-status-pill';
      warnBanner.classList.add('hidden');
    }

    document.getElementById('countLight').textContent = energy.counts.light;
    document.getElementById('countMedium').textContent = energy.counts.medium;
    document.getElementById('countHeavy').textContent = energy.counts.heavy;
    document.getElementById('energyRestoredLabel').textContent = `+${energy.restoredPct}%`;

    // 3. Momentum Meter
    const mom = NLP().computeMomentum(state);
    const momCard = document.querySelector('.momentum-card');
    if (momCard) momCard.classList.toggle('hidden', state.settings.gamificationEnabled === false);
    document.getElementById('momentumScoreLabel').textContent = `${mom.score}%`;
    document.getElementById('streakChip').textContent = `🔥 ${state.streakDays || 1}d`;
    document.getElementById('momentumCaption').textContent = mom.caption;

    const retroTel = document.getElementById('retroTelemetry');
    if (retroTel) retroTel.textContent = `NRG: ${energy.pct}% · STK: ${state.streakDays || 1}d`;

    const plantGroup = document.getElementById('plantGroup');
    if (plantGroup) {
      plantGroup.classList.toggle('wilted', mom.wilted);
      const scale = 0.72 + (mom.score / 100) * 0.34;
      document.getElementById('plantBloom').setAttribute('r', String(4 + (mom.score / 100) * 6));
      document.getElementById('plantStem').setAttribute('stroke-width', String(3 + (mom.score / 100) * 2));
      plantGroup.style.transform = `scale(${scale.toFixed(2)})`;
    }

    // 4. Context Strip Counts (Deadlines, Habits, Goals, Backlog)
    const activeDeadlines = state.tasks.filter(t => !t.completed && t.dueDate).length;
    document.getElementById('chipDeadlinesCount').textContent = activeDeadlines;

    const habitsDoneToday = state.habits.filter(h => (h.completions || []).includes(today)).length;
    document.getElementById('chipHabitsCount').textContent = `${habitsDoneToday}/${state.habits.length}`;
    document.getElementById('chipGoalsCount').textContent = state.goals.length;

    const backlog = Sched().getBacklogTasks(state);
    const backlogBtn = document.getElementById('btnBacklogReview');
    document.getElementById('chipBacklogCount').textContent = backlog.length;
    backlogBtn.classList.toggle('hidden', backlog.length === 0);

    // Undo button visibility
    document.getElementById('btnUndoSchedule').classList.toggle('hidden', !(state.scheduleUndoStack && state.scheduleUndoStack.length));

    // 5. Populate Quick-Add Selects & Project Filter
    populateSelects(state);
    updateTimeCostPreview();
    renderTaskList(state);
    renderHomeTimeline(state);
    renderHomeHabits(state);
  }

  function populateSelects(state) {
    const projOpts = state.projects.map(p => `<option value="${p.id}">${FX().escapeHtml(p.area)} · ${FX().escapeHtml(p.name)}</option>`).join('');
    const qp = document.getElementById('quickProjectSelect');
    if (qp) qp.innerHTML = projOpts;

    const pf = document.getElementById('projectFilterSelect');
    if (pf) {
      const prev = pf.value || 'all';
      pf.innerHTML = `<option value="all">All Projects</option>` + state.projects.map(p => `<option value="${p.id}">${FX().escapeHtml(p.name)}</option>`).join('');
      pf.value = prev;
    }

    const goalOpts = `<option value="">No Goal</option>` + state.goals.map(g => `<option value="${g.id}">${FX().escapeHtml(g.title)}</option>`).join('');
    const qg = document.getElementById('quickGoalSelect');
    if (qg) qg.innerHTML = goalOpts;
  }

  function updateTimeCostPreview() {
    const state = S().getState();
    const raw = document.getElementById('quickTaskInput')?.value || '';
    const parsed = NLP().parseTaskInput(raw);
    const dur = parsed.duration || quickDuration;
    const prio = parsed.priority || document.getElementById('quickPrioritySelect')?.value || 'medium';
    const weight = quickWeightMode === 'auto' ? NLP().suggestWeight(dur, prio) : quickWeightMode;

    const previewEl = document.getElementById('timeCostText');
    if (previewEl) {
      previewEl.innerHTML = NLP().formatTimeCost(dur, weight, state.settings.dailyCapacityMins);
    }

    const chipsEl = document.getElementById('nlpParsedChips');
    if (chipsEl) {
      chipsEl.innerHTML = parsed.parsedChips.map(c => `<span class="nlp-chip">${FX().escapeHtml(c)}</span>`).join('');
    }
  }

  function renderTaskList(state) {
    const container = document.getElementById('homeTaskList');
    const today = S().todayISO(0);

    let tasks = [...state.tasks].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    if (currentProjectFilter !== 'all') {
      tasks = tasks.filter(t => t.projectId === currentProjectFilter);
    }

    if (currentTaskFilter === 'today') {
      tasks = tasks.filter(t => !t.completed && (
        (t.scheduledAt && t.scheduledAt.slice(0, 10) === today) ||
        (t.dueDate && t.dueDate.slice(0, 10) <= today) ||
        (!t.scheduledAt && !t.dueDate)
      ));
    } else if (currentTaskFilter === 'scheduled') {
      tasks = tasks.filter(t => !t.completed && !!t.scheduledAt);
    } else if (currentTaskFilter === 'all') {
      tasks = tasks.filter(t => !t.completed);
    } else if (currentTaskFilter === 'completed') {
      tasks = tasks.filter(t => t.completed);
    }

    if (!tasks.length) {
      container.innerHTML = `
        <div class="empty-state">
          <div class="empty-emoji">✨</div>
          <strong>Your space is calm & clear</strong>
          <p class="muted-text">${currentTaskFilter === 'completed' ? 'Completed tasks will gather here.' : 'Your day is a blank canvas — add a task above or click Draft My Day.'}</p>
        </div>`;
      return;
    }

    container.innerHTML = tasks.map(t => {
      const proj = state.projects.find(p => p.id === t.projectId);
      const blocker = t.blockedBy ? state.tasks.find(x => x.id === t.blockedBy && !x.completed) : null;
      const weight = t.weight || NLP().suggestWeight(t.duration, t.priority);
      const dueUrgent = t.dueDate && (new Date(t.dueDate).getTime() - Date.now()) < 12 * 3600 * 1000 && !t.completed;

      const subtasksHtml = (t.subtasks && t.subtasks.length)
        ? `<div class="subtask-inline-list">${t.subtasks.map(st => `
            <label class="subtask-inline-item ${st.done ? 'done' : ''}" data-sub-toggle="${t.id}:${st.id}">
              <input type="checkbox" ${st.done ? 'checked' : ''} />
              <span>${FX().escapeHtml(st.title)}</span>
            </label>`).join('')}</div>`
        : '';

      return `
        <article class="task-card ${t.completed ? 'completed' : ''}" draggable="true" data-task-id="${t.id}" role="listitem">
          <div class="task-main-row">
            <button class="task-check ${t.completed ? 'checked' : ''}" data-toggle-task="${t.id}" aria-label="Mark ${FX().escapeHtml(t.title)} complete">
              ${t.completed ? '✓' : ''}
            </button>
            <div class="task-body">
              <div class="task-title-row">
                <span class="task-title" data-edit-task="${t.id}">${FX().escapeHtml(t.title)}</span>
                ${t.locked ? '<span title="Locked from auto-rescheduling">🔒</span>' : ''}
              </div>
              <div class="task-badges">
                <span class="badge weight-${weight}">${weight} · ${t.duration || 30}m</span>
                ${t.priority === 'urgent' || t.priority === 'high' ? `<span class="badge prio-${t.priority}">${t.priority}</span>` : ''}
                ${t.scheduledAt ? `<span class="badge session">🕒 ${t.scheduledAt.slice(0, 10) === today ? 'Today' : t.scheduledAt.slice(5, 10)} ${Sched().formatTimeLabel(t.scheduledAt)}</span>` : ''}
                ${t.dueDate ? `<span class="badge ${dueUrgent ? 'deadline-red' : ''}">⏳ Due ${t.dueDate.slice(5, 10)}</span>` : ''}
                ${proj ? `<span class="badge" style="border-left:3px solid ${S().sanitizeHexColor ? S().sanitizeHexColor(proj.color) : '#2f6f62'}">${FX().escapeHtml(proj.name)}</span>` : ''}
                ${t.recurrence && t.recurrence !== 'none' ? `<span class="badge">🔁 ${t.recurrence}</span>` : ''}
                ${blocker ? `<span class="badge blocked">⛓️ Blocked by ${FX().escapeHtml(blocker.title.slice(0, 18))}</span>` : ''}
                ${(t.tags || []).map(tag => `<span class="badge">#${FX().escapeHtml(tag)}</span>`).join('')}
                ${t.assignee && t.assignee !== 'Me' ? `<span class="badge">👥 ${FX().escapeHtml(t.assignee)}</span>` : ''}
              </div>
            </div>
            <div class="task-actions-mini">
              <button class="icon-btn sm" data-focus-task="${t.id}" title="Start Focus session on this task" aria-label="Focus">🎯</button>
              <button class="icon-btn sm" data-edit-task="${t.id}" title="Edit task details" aria-label="Edit">✏️</button>
            </div>
          </div>
          ${subtasksHtml}
        </article>`;
    }).join('');
  }

  function renderHomeTimeline(state) {
    const today = S().todayISO(0);
    const el = document.getElementById('homeTimelineList');
    const items = [];

    state.tasks.forEach(t => {
      if (!t.completed && t.scheduledAt && t.scheduledAt.slice(0, 10) === today) {
        items.push({ time: t.scheduledAt.slice(11, 16), label: t.title, dur: t.duration || 30, kind: 'task', id: t.id });
      }
    });
    state.habits.forEach(h => {
      if (h.timeSlot) items.push({ time: h.timeSlot, label: `🌱 ${h.title}`, dur: h.duration || 15, kind: 'habit' });
    });
    (state.externalEvents || []).forEach(ev => {
      if (ev.start && ev.start.slice(0, 10) === today) {
        items.push({ time: ev.start.slice(11, 16), label: `📥 ${ev.title}`, dur: ev.duration || 45, kind: 'external' });
      }
    });

    items.sort((a, b) => a.time.localeCompare(b.time));
    if (!items.length) {
      el.innerHTML = `<div class="muted-text" style="padding:10px 0;">No time blocks yet today. Click <strong>Draft My Day</strong> or drag tasks in Calendar.</div>`;
      return;
    }
    el.innerHTML = items.map(it => `
      <div class="timeline-slot-card ${it.kind}">
        <span class="timeline-time">${it.time}</span>
        <span style="flex:1;font-weight:600;">${FX().escapeHtml(it.label)}</span>
        <span class="muted-text">${it.dur}m</span>
      </div>`).join('');
  }

  function renderHomeHabits(state) {
    const today = S().todayISO(0);
    const el = document.getElementById('homeHabitsList');
    if (!state.habits.length) {
      el.innerHTML = `<div class="muted-text">No habits yet. Tap Manage & Insights to create one!</div>`;
      return;
    }
    el.innerHTML = state.habits.map(h => {
      const done = (h.completions || []).includes(today);
      return `
        <div class="habit-mini-row">
          <div>
            <div style="font-weight:600;font-size:0.86rem;">${FX().escapeHtml(h.title)}</div>
            <div class="muted-text" style="font-size:0.74rem;">${h.routine} · ${h.timeSlot || 'Flexible'} · ${h.completions?.length || 0} total</div>
          </div>
          <button class="habit-check-btn ${done ? 'done' : ''}" data-toggle-habit="${h.id}">
            ${done ? '✓ Done' : 'Check in'}
          </button>
        </div>`;
    }).join('');
  }

  // DEADLINES VIEW + LIVE COUNTDOWNS
  function formatCountdown(dueISO) {
    const diff = new Date(dueISO).getTime() - Date.now();
    if (isNaN(diff)) return { text: 'No date', tone: 'green' };
    if (diff <= 0) return { text: 'Past due — reschedule?', tone: 'red' };
    const hrs = Math.floor(diff / 3600000);
    const mins = Math.floor((diff % 3600000) / 60000);
    const secs = Math.floor((diff % 60000) / 1000);
    const days = Math.floor(hrs / 24);
    const remHrs = hrs % 24;
    const text = days > 0 ? `${days}d ${remHrs}h ${mins}m left` : `${hrs}h ${mins}m ${secs}s left`;
    const tone = hrs < 12 ? 'red' : hrs < 48 ? 'amber' : 'green';
    return { text, tone };
  }

  function renderDeadlines() {
    const state = S().getState();
    const grid = document.getElementById('deadlinesGrid');
    if (!grid) return;

    const list = state.tasks
      .filter(t => !t.completed && t.dueDate)
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate));

    if (!list.length) {
      grid.innerHTML = `<div class="glass-card empty-state"><div class="empty-emoji">🎉</div><strong>No upcoming deadlines!</strong><p class="muted-text">Add a due date to any task or assignment to track live countdowns.</p></div>`;
      return;
    }

    grid.innerHTML = list.map(t => {
      const cd = formatCountdown(t.dueDate);
      const subDone = (t.subtasks || []).filter(s => s.done).length;
      const subTot = (t.subtasks || []).length;
      return `
        <article class="glass-card deadline-card ${cd.tone}">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
            <span class="badge">${t.category === 'assignment' ? '🎓 Assignment' : '📌 Deadline'}</span>
            <span class="muted-text" style="font-size:0.76rem;">Due ${new Date(t.dueDate).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</span>
          </div>
          <h3 style="font-size:1rem;">${FX().escapeHtml(t.title)}</h3>
          <div class="countdown-pill ${cd.tone}" data-countdown-due="${t.dueDate}">${cd.text}</div>
          ${subTot ? `<div class="muted-text" style="font-size:0.78rem;">Checklist: ${subDone}/${subTot} complete</div>` : ''}
          <div style="display:flex;gap:8px;margin-top:auto;padding-top:6px;">
            <button class="pill-btn xs primary-soft" data-focus-task="${t.id}">🎯 Focus Now</button>
            <button class="pill-btn xs subtle" data-edit-task="${t.id}">Reschedule</button>
            <button class="pill-btn xs subtle" data-toggle-task="${t.id}">✓ Done</button>
          </div>
        </article>`;
    }).join('');
  }

  function tickDeadlineTimers() {
    const view = document.getElementById('view-deadlines');
    if (!view || !view.classList.contains('active')) return;
    view.querySelectorAll('[data-countdown-due]').forEach(el => {
      const cd = formatCountdown(el.getAttribute('data-countdown-due'));
      el.textContent = cd.text;
      el.className = `countdown-pill ${cd.tone}`;
    });
  }

  // CALENDAR VIEW (Timeline / Day / Week / Month + Drag-to-Block)
  function renderCalendar() {
    const state = S().getState();
    const tray = document.getElementById('calUnscheduledList');
    const canvas = document.getElementById('calendarCanvas');
    const titleEl = document.getElementById('calPeriodTitle');
    if (!tray || !canvas) return;

    const anchorISO = formatDateISO(calAnchorDate);
    if (calMode === 'month') {
      titleEl.textContent = calAnchorDate.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
    } else if (calMode === 'week') {
      titleEl.textContent = `Week of ${calAnchorDate.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`;
    } else {
      titleEl.textContent = calAnchorDate.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
    }

    // Unscheduled Tray
    const unsched = state.tasks.filter(t => !t.completed && !t.scheduledAt);
    tray.innerHTML = unsched.length
      ? unsched.map(t => `
          <div class="tray-task-chip" draggable="true" data-cal-drag-id="${t.id}">
            <div>
              <div style="font-weight:600;">${FX().escapeHtml(t.title)}</div>
              <div class="muted-text" style="font-size:0.72rem;">${t.duration || 30}m · ${t.weight || 'medium'}</div>
            </div>
            <button class="pill-btn xs primary-soft" data-quick-block="${t.id}" title="Quick-place on ${anchorISO}">+ Slot</button>
          </div>`).join('')
      : `<div class="muted-text">All active tasks are time-blocked! 🎉</div>`;

    if (calMode === 'timeline' || calMode === 'day') {
      renderDayTimeline(state, canvas, anchorISO);
    } else if (calMode === 'week') {
      renderWeekView(state, canvas);
    } else {
      renderMonthView(state, canvas);
    }
  }

  function renderDayTimeline(state, canvas, dateISO) {
    const hours = Array.from({ length: 15 }, (_, i) => i + 7); // 07:00 to 21:00
    canvas.innerHTML = `<div class="timeline-grid">${hours.map(hr => {
      const hh = String(hr).padStart(2, '0');
      const blocks = [];
      state.tasks.forEach(t => {
        if (!t.completed && t.scheduledAt && t.scheduledAt.slice(0, 10) === dateISO && parseInt(t.scheduledAt.slice(11, 13), 10) === hr) {
          blocks.push(`<div class="cal-block ${t.weight || 'medium'}" data-edit-task="${t.id}">
            <span>${t.locked ? '🔒 ' : ''}${FX().escapeHtml(t.title)} (${t.duration || 30}m)</span>
            <span class="muted-text">${t.scheduledAt.slice(11, 16)}</span>
          </div>`);
        }
      });
      state.habits.forEach(h => {
        if (h.timeSlot && parseInt(h.timeSlot.slice(0, 2), 10) === hr) {
          blocks.push(`<div class="cal-block habit"><span>🌱 ${FX().escapeHtml(h.title)}</span><span>${h.timeSlot}</span></div>`);
        }
      });
      (state.externalEvents || []).forEach(ev => {
        if (ev.start && ev.start.slice(0, 10) === dateISO && parseInt(ev.start.slice(11, 13), 10) === hr) {
          blocks.push(`<div class="cal-block external"><span>📥 ${FX().escapeHtml(ev.title)}</span><span>${ev.duration || 45}m</span></div>`);
        }
      });

      const label12 = `${hr % 12 || 12} ${hr >= 12 ? 'PM' : 'AM'}`;
      return `
        <div class="hour-row" data-drop-date="${dateISO}" data-drop-hour="${hh}">
          <div class="hour-label">${label12}</div>
          <div class="hour-slots">${blocks.join('')}</div>
        </div>`;
    }).join('')}</div>`;
  }

  function renderWeekView(state, canvas) {
    const start = new Date(calAnchorDate);
    start.setDate(start.getDate() - start.getDay());
    const today = S().todayISO(0);

    const cols = Array.from({ length: 7 }, (_, i) => {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      const iso = formatDateISO(d);
      const dayTasks = state.tasks.filter(t => !t.completed && ((t.scheduledAt && t.scheduledAt.slice(0, 10) === iso) || (!t.scheduledAt && t.dueDate && t.dueDate.slice(0, 10) === iso)));
      return `
        <div class="week-col ${iso === today ? 'today' : ''}" data-drop-date="${iso}" data-drop-hour="09">
          <strong style="font-size:0.82rem;">${d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric' })}</strong>
          ${dayTasks.map(t => `<div class="cal-block ${t.weight || 'medium'}" data-edit-task="${t.id}" style="font-size:0.75rem;padding:5px 7px;">${FX().escapeHtml(t.title)}</div>`).join('')}
        </div>`;
    });
    canvas.innerHTML = `<div class="week-grid">${cols.join('')}</div>`;
  }

  function renderMonthView(state, canvas) {
    const year = calAnchorDate.getFullYear();
    const month = calAnchorDate.getMonth();
    const first = new Date(year, month, 1);
    const startOffset = first.getDay();
    const today = S().todayISO(0);

    const cells = [];
    for (let i = 0; i < 35; i++) {
      const d = new Date(year, month, 1 - startOffset + i);
      const iso = formatDateISO(d);
      const count = state.tasks.filter(t => !t.completed && ((t.scheduledAt && t.scheduledAt.slice(0, 10) === iso) || (t.dueDate && t.dueDate.slice(0, 10) === iso))).length;
      cells.push(`
        <div class="month-cell ${iso === today ? 'today' : ''} ${d.getMonth() !== month ? 'other-month' : ''}" data-jump-day="${iso}">
          <strong>${d.getDate()}</strong>
          ${count ? `<span class="badge session" style="font-size:0.68rem;">${count} item${count > 1 ? 's' : ''}</span>` : ''}
        </div>`);
    }
    canvas.innerHTML = `<div class="month-grid">${cells.join('')}</div>`;
  }

  function formatDateISO(d) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  // ACTIONS & EVENT BINDINGS
  function toggleTaskComplete(taskId) {
    const state = S().getState();
    const task = state.tasks.find(t => t.id === taskId);
    if (!task) return;
    task.completed = !task.completed;
    task.completedAt = task.completed ? new Date().toISOString() : null;

    if (task.completed) {
      S().recordActiveToday();
      S().unlockBadge('first_flow');
      if (task.dueDate && new Date(task.dueDate).getTime() > Date.now()) {
        S().unlockBadge('deadline_tamer');
      }
      const energy = NLP().computeDailyEnergy(state, S().todayISO(0));
      if (energy.pct <= 85) S().unlockBadge('energy_balancer');

      // Generate next recurrence automatically
      if (task.recurrence && task.recurrence !== 'none') {
        const offset = task.recurrence === 'weekly' ? 7 : 1;
        const clone = {
          ...JSON.parse(JSON.stringify(task)),
          id: S().uid('tsk'),
          completed: false,
          completedAt: null,
          dueDate: task.dueDate ? shiftISODays(task.dueDate, offset) : '',
          scheduledAt: task.scheduledAt ? shiftISODays(task.scheduledAt, offset) : ''
        };
        state.tasks.push(clone);
      }

      FX().playChime();
      FX().launchConfetti();
      FX().notify('Nice flow! ✓', `Completed "${task.title}"`);
    }
    S().saveState();
    renderHome();
    if (document.getElementById('view-deadlines').classList.contains('active')) renderDeadlines();
  }

  function shiftISODays(isoStr, days) {
    const d = new Date(isoStr);
    if (isNaN(d.getTime())) return isoStr;
    d.setDate(d.getDate() + days);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return `${y}-${m}-${day}T${hh}:${mm}`;
  }

  function openTaskModal(taskId) {
    const state = S().getState();
    const task = state.tasks.find(t => t.id === taskId);
    if (!task) return;

    document.getElementById('editTaskId').value = task.id;
    document.getElementById('editTaskTitle').value = task.title;
    document.getElementById('editTaskNotes').value = task.notes || '';
    document.getElementById('editTaskDuration').value = task.duration || 30;
    document.getElementById('editTaskWeight').value = task.weight || 'medium';
    document.getElementById('editTaskPriority').value = task.priority || 'medium';
    document.getElementById('editTaskCategory').value = task.category || 'task';
    document.getElementById('editTaskDue').value = task.dueDate || '';
    document.getElementById('editTaskScheduled').value = task.scheduledAt || '';
    document.getElementById('editTaskAssignee').value = task.assignee || 'Me';
    document.getElementById('editTaskLocked').checked = !!task.locked;

    document.getElementById('editTaskProject').innerHTML = state.projects.map(p => `<option value="${p.id}">${FX().escapeHtml(p.name)}</option>`).join('');
    document.getElementById('editTaskProject').value = task.projectId || (state.projects[0] && state.projects[0].id) || '';

    document.getElementById('editTaskGoal').innerHTML = `<option value="">None</option>` + state.goals.map(g => `<option value="${g.id}">${FX().escapeHtml(g.title)}</option>`).join('');
    document.getElementById('editTaskGoal').value = task.goalId || '';

    document.getElementById('editTaskDep').innerHTML = `<option value="">None</option>` + state.tasks.filter(x => x.id !== task.id && !x.completed).map(x => `<option value="${x.id}">${FX().escapeHtml(x.title)}</option>`).join('');
    document.getElementById('editTaskDep').value = task.blockedBy || '';

    renderEditSubtasks(task);
    document.getElementById('taskModalOverlay').classList.remove('hidden');
  }

  function renderEditSubtasks(task) {
    const el = document.getElementById('editSubtasksList');
    el.innerHTML = (task.subtasks || []).map(st => `
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:4px 8px;background:var(--surface-muted);border-radius:8px;">
        <label style="display:flex;align-items:center;gap:6px;font-size:0.84rem;">
          <input type="checkbox" ${st.done ? 'checked' : ''} data-modal-sub="${st.id}" />
          <span>${FX().escapeHtml(st.title)}</span>
        </label>
        <button type="button" class="text-btn" data-remove-sub="${st.id}">✕</button>
      </div>`).join('');
  }

  function showProposals(proposals, subtitle) {
    pendingProposals = proposals;
    const card = document.getElementById('scheduleProposalCard');
    const list = document.getElementById('scheduleProposalList');
    if (!proposals.length) {
      FX().notify('Schedule looks clean ✨', subtitle || 'All open tasks are already scheduled or locked.');
      card.classList.add('hidden');
      return;
    }
    list.innerHTML = proposals.map(p => `
      <div class="proposal-item">
        <div>
          <strong>${FX().escapeHtml(p.taskTitle)}</strong>
          <div class="proposal-why">${FX().escapeHtml(p.reason)}</div>
        </div>
        <span class="badge session">${p.dayLabel} · ${p.timeLabel}</span>
      </div>`).join('');
    card.classList.remove('hidden');
  }

  function openBacklogModal() {
    const state = S().getState();
    const list = Sched().getBacklogTasks(state);
    const el = document.getElementById('backlogList');
    el.innerHTML = list.length ? list.map(t => `
      <div class="proposal-item" style="margin-bottom:8px;">
        <div>
          <strong>${FX().escapeHtml(t.title)}</strong>
          <div class="proposal-why">${t.dueDate ? `Due ${t.dueDate.slice(0, 10)}` : 'Unscheduled'} · ${t.duration || 30}m</div>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          <button class="pill-btn xs primary-soft" data-backlog-today="${t.id}">Today</button>
          <button class="pill-btn xs subtle" data-backlog-tmr="${t.id}">Tomorrow</button>
          <button class="pill-btn xs danger-soft" data-backlog-drop="${t.id}">Archive</button>
        </div>
      </div>`).join('') : '<p class="muted-text">Backlog is completely clear! ✨</p>';
    document.getElementById('backlogModalOverlay').classList.remove('hidden');
  }

  function openGuidedRitual() {
    const state = S().getState();
    const el = document.getElementById('ritualTopTasks');
    document.getElementById('ritualCapacitySelect').value = String(state.settings.dailyCapacityMins || 480);
    document.getElementById('ritualSkipPref').checked = state.settings.planningMode === 'quick';
    const open = state.tasks.filter(t => !t.completed).slice(0, 8);
    el.innerHTML = open.map(t => `
      <label class="toggle-inline" style="padding:6px 10px;background:var(--surface-muted);border-radius:10px;display:flex;margin-bottom:6px;">
        <input type="checkbox" value="${t.id}" ${t.priority === 'urgent' || t.priority === 'high' ? 'checked' : ''} />
        <span>${FX().escapeHtml(t.title)} (${t.duration || 30}m)</span>
      </label>`).join('');
    document.getElementById('ritualModalOverlay').classList.remove('hidden');
  }

  function bindCoreEvents(appAPI) {
    // Quick Add Input live preview
    const quickInput = document.getElementById('quickTaskInput');
    quickInput.addEventListener('input', updateTimeCostPreview);

    document.querySelectorAll('.dur-chip').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.dur-chip').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        quickDuration = parseInt(btn.dataset.dur, 10);
        document.getElementById('quickCustomDur').value = quickDuration;
        updateTimeCostPreview();
      });
    });

    document.getElementById('quickCustomDur').addEventListener('input', e => {
      quickDuration = Math.max(5, parseInt(e.target.value, 10) || 30);
      document.querySelectorAll('.dur-chip').forEach(b => b.classList.remove('active'));
      updateTimeCostPreview();
    });

    document.querySelectorAll('.weight-chip').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.weight-chip').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        quickWeightMode = btn.dataset.weight;
        updateTimeCostPreview();
      });
    });

    document.getElementById('btnExpandTaskOptions').addEventListener('click', () => {
      document.getElementById('quickExtraFields').classList.toggle('hidden');
    });

    // Optional Voice Input (Web Speech API)
    document.getElementById('btnVoiceInput').addEventListener('click', () => {
      const Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (!Rec) {
        FX().notify('Voice input unavailable', 'Your browser does not support SpeechRecognition — try typing with natural language!');
        return;
      }
      const rec = new Rec();
      rec.lang = 'en-US';
      rec.onresult = ev => {
        quickInput.value = ev.results[0][0].transcript;
        updateTimeCostPreview();
      };
      rec.start();
      FX().notify('Listening...', 'Speak your task, e.g. "Prepare slides tomorrow 2pm 45m"');
    });

    // Quick Add Submit
    document.getElementById('quickAddForm').addEventListener('submit', e => {
      e.preventDefault();
      const raw = quickInput.value.trim();
      if (!raw) return;
      const state = S().getState();
      const parsed = NLP().parseTaskInput(raw);
      const dur = parsed.duration || quickDuration;
      const prio = parsed.priority || document.getElementById('quickPrioritySelect').value || 'medium';
      const weight = quickWeightMode === 'auto' ? NLP().suggestWeight(dur, prio) : quickWeightMode;

      const extraTags = (document.getElementById('quickTagsInput').value || '')
        .split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
      const tags = Array.from(new Set([...(parsed.tags || []), ...extraTags]));

      let dueDate = document.getElementById('quickDueInput').value;
      let scheduledAt = document.getElementById('quickScheduleInput').value;
      if (parsed.dateOffset !== null || parsed.hour !== null) {
        const off = parsed.dateOffset !== null ? parsed.dateOffset : 0;
        const hr = parsed.hour !== null ? parsed.hour : 9;
        const min = parsed.minute || 0;
        const iso = S().isoAtHour(off, hr, min);
        if (!scheduledAt) scheduledAt = iso;
        if (!dueDate) dueDate = S().isoAtHour(off, Math.max(hr + 2, 18), 0);
      }

      const newTask = {
        id: S().uid('tsk'),
        title: parsed.title || raw,
        notes: '',
        duration: dur,
        actualMinutes: 0,
        weight,
        priority: prio,
        category: document.getElementById('quickCategorySelect').value || 'task',
        tags,
        projectId: document.getElementById('quickProjectSelect').value || (state.projects[0]?.id || ''),
        goalId: document.getElementById('quickGoalSelect').value || '',
        dueDate,
        scheduledAt,
        locked: false,
        recurrence: document.getElementById('quickRecurSelect').value || 'none',
        blockedBy: '',
        assignee: 'Me',
        subtasks: [],
        completed: false,
        completedAt: null,
        order: state.tasks.length
      };

      state.tasks.unshift(newTask);
      S().saveState();

      quickInput.value = '';
      document.getElementById('quickTagsInput').value = '';
      document.getElementById('quickDueInput').value = '';
      document.getElementById('quickScheduleInput').value = '';
      renderHome();
      FX().notify('Task added', `"${newTask.title}" (${dur}m · ${weight})`);
    });

    // Task Filters
    document.querySelectorAll('[data-taskfilter]').forEach(tab => {
      tab.addEventListener('click', () => {
        document.querySelectorAll('[data-taskfilter]').forEach(t => t.classList.remove('active'));
        tab.classList.add('active');
        currentTaskFilter = tab.dataset.taskfilter;
        renderTaskList(S().getState());
      });
    });

    document.getElementById('projectFilterSelect').addEventListener('change', e => {
      currentProjectFilter = e.target.value;
      renderTaskList(S().getState());
    });

    // Intelligent Scheduler Actions
    document.getElementById('btnAutoDraftPlan').addEventListener('click', () => {
      const proposals = Sched().generateDraftPlan(S().getState());
      showProposals(proposals, 'Every unscheduled task is already placed or locked.');
    });

    document.getElementById('btnSpreadDay').addEventListener('click', () => {
      const proposals = Sched().spreadOverloadedDay(S().getState());
      showProposals(proposals, 'Locked or urgent tasks fill today — adjust manually if needed.');
    });

    document.getElementById('btnApproveSchedule').addEventListener('click', () => {
      Sched().applyProposals(S().getState(), pendingProposals);
      pendingProposals = [];
      document.getElementById('scheduleProposalCard').classList.add('hidden');
      renderHome();
      FX().notify('Schedule updated ✨', 'Your Energy Meter & Timeline are now synced.');
    });

    document.getElementById('btnDismissSchedule').addEventListener('click', () => {
      pendingProposals = [];
      document.getElementById('scheduleProposalCard').classList.add('hidden');
    });

    document.getElementById('btnUndoSchedule').addEventListener('click', () => {
      if (Sched().undoLastSchedule(S().getState())) {
        renderHome();
        FX().notify('Schedule restored', 'Reverted your last auto-schedule change.');
      }
    });

    // Delegated Task List & Drag-and-Drop Reordering
    const homeTaskList = document.getElementById('homeTaskList');
    homeTaskList.addEventListener('dragstart', e => {
      const card = e.target.closest('.task-card');
      if (!card) return;
      draggedTaskId = card.dataset.taskId;
      card.classList.add('dragging');
    });
    homeTaskList.addEventListener('dragend', e => {
      const card = e.target.closest('.task-card');
      if (card) card.classList.remove('dragging');
      draggedTaskId = null;
    });
    homeTaskList.addEventListener('dragover', e => e.preventDefault());
    homeTaskList.addEventListener('drop', e => {
      e.preventDefault();
      const targetCard = e.target.closest('.task-card');
      if (!targetCard || !draggedTaskId || targetCard.dataset.taskId === draggedTaskId) return;
      const state = S().getState();
      const fromIdx = state.tasks.findIndex(t => t.id === draggedTaskId);
      const toIdx = state.tasks.findIndex(t => t.id === targetCard.dataset.taskId);
      if (fromIdx !== -1 && toIdx !== -1) {
        const [moved] = state.tasks.splice(fromIdx, 1);
        state.tasks.splice(toIdx, 0, moved);
        state.tasks.forEach((t, i) => { t.order = i; });
        S().saveState();
        renderTaskList(state);
      }
    });

    // Global delegated clicks for tasks, habits, focus jump
    document.body.addEventListener('click', e => {
      const toggleBtn = e.target.closest('[data-toggle-task]');
      if (toggleBtn) return toggleTaskComplete(toggleBtn.dataset.toggleTask);

      const editBtn = e.target.closest('[data-edit-task]');
      if (editBtn) return openTaskModal(editBtn.dataset.editTask);

      const focusBtn = e.target.closest('[data-focus-task]');
      if (focusBtn) {
        appAPI.focusOnTask(focusBtn.dataset.focusTask);
        return;
      }

      const subToggle = e.target.closest('[data-sub-toggle]');
      if (subToggle) {
        const [tid, sid] = subToggle.dataset.subToggle.split(':');
        const state = S().getState();
        const t = state.tasks.find(x => x.id === tid);
        const st = t?.subtasks?.find(s => s.id === sid);
        if (st) {
          st.done = !st.done;
          S().saveState();
          renderHome();
        }
        return;
      }

      const habBtn = e.target.closest('[data-toggle-habit]');
      if (habBtn) {
        appAPI.toggleHabitToday(habBtn.dataset.toggleHabit);
        return;
      }

      const jumpDay = e.target.closest('[data-jump-day]');
      if (jumpDay) {
        calAnchorDate = new Date(jumpDay.dataset.jumpDay + 'T12:00:00');
        calMode = 'day';
        document.querySelectorAll('[data-calmode]').forEach(b => b.classList.toggle('active', b.dataset.calmode === 'day'));
        renderCalendar();
      }

      const quickBlock = e.target.closest('[data-quick-block]');
      if (quickBlock) {
        const state = S().getState();
        const t = state.tasks.find(x => x.id === quickBlock.dataset.quickBlock);
        if (t) {
          const isoDate = formatDateISO(calAnchorDate);
          const busy = Sched().getBusyIntervals(state, isoDate);
          let hr = 9;
          while (hr < 20 && busy.some(b => hr * 60 >= b.start && hr * 60 < b.end)) hr++;
          t.scheduledAt = `${isoDate}T${String(hr).padStart(2, '0')}:00`;
          S().saveState();
          renderCalendar();
          renderHome();
          FX().notify('Time-blocked!', `"${t.title}" placed at ${hr}:00`);
        }
      }
    });

    // Task Edit Modal
    document.getElementById('btnCloseTaskModal').addEventListener('click', () => document.getElementById('taskModalOverlay').classList.add('hidden'));

    document.getElementById('btnAddSubtask').addEventListener('click', () => {
      const inp = document.getElementById('newSubtaskInput');
      const val = inp.value.trim();
      if (!val) return;
      const state = S().getState();
      const task = state.tasks.find(t => t.id === document.getElementById('editTaskId').value);
      if (task) {
        task.subtasks = task.subtasks || [];
        task.subtasks.push({ id: S().uid('sub'), title: val, done: false });
        S().saveState();
        inp.value = '';
        renderEditSubtasks(task);
      }
    });

    document.getElementById('editSubtasksList').addEventListener('click', e => {
      const task = S().getState().tasks.find(t => t.id === document.getElementById('editTaskId').value);
      if (!task) return;
      const chk = e.target.closest('[data-modal-sub]');
      if (chk) {
        const st = task.subtasks.find(s => s.id === chk.dataset.modalSub);
        if (st) st.done = chk.checked;
        S().saveState();
      }
      const rem = e.target.closest('[data-remove-sub]');
      if (rem) {
        task.subtasks = task.subtasks.filter(s => s.id !== rem.dataset.removeSub);
        S().saveState();
        renderEditSubtasks(task);
      }
    });

    document.getElementById('taskEditForm').addEventListener('submit', e => {
      e.preventDefault();
      const state = S().getState();
      const task = state.tasks.find(t => t.id === document.getElementById('editTaskId').value);
      if (!task) return;
      task.title = document.getElementById('editTaskTitle').value.trim();
      task.notes = document.getElementById('editTaskNotes').value.trim();
      task.duration = Math.max(5, parseInt(document.getElementById('editTaskDuration').value, 10) || 30);
      task.weight = document.getElementById('editTaskWeight').value;
      task.priority = document.getElementById('editTaskPriority').value;
      task.category = document.getElementById('editTaskCategory').value;
      task.dueDate = document.getElementById('editTaskDue').value;
      task.scheduledAt = document.getElementById('editTaskScheduled').value;
      task.projectId = document.getElementById('editTaskProject').value;
      task.goalId = document.getElementById('editTaskGoal').value;
      task.blockedBy = document.getElementById('editTaskDep').value;
      task.assignee = document.getElementById('editTaskAssignee').value.trim() || 'Me';
      task.locked = document.getElementById('editTaskLocked').checked;
      S().saveState();
      document.getElementById('taskModalOverlay').classList.add('hidden');
      renderHome();
      renderCalendar();
      if (document.getElementById('view-deadlines').classList.contains('active')) renderDeadlines();
    });

    document.getElementById('btnDeleteTask').addEventListener('click', () => {
      const state = S().getState();
      const id = document.getElementById('editTaskId').value;
      state.tasks = state.tasks.filter(t => t.id !== id);
      S().saveState();
      document.getElementById('taskModalOverlay').classList.add('hidden');
      renderHome();
      renderCalendar();
    });

    // Backlog Review Modal
    document.getElementById('btnBacklogReview').addEventListener('click', openBacklogModal);
    document.getElementById('btnCloseBacklog').addEventListener('click', () => document.getElementById('backlogModalOverlay').classList.add('hidden'));
    document.getElementById('backlogList').addEventListener('click', e => {
      const state = S().getState();
      const tToday = e.target.closest('[data-backlog-today]');
      const tTmr = e.target.closest('[data-backlog-tmr]');
      const tDrop = e.target.closest('[data-backlog-drop]');
      if (tToday) {
        const t = state.tasks.find(x => x.id === tToday.dataset.backlogToday);
        if (t) { t.scheduledAt = S().isoAtHour(0, 15, 0); t.dueDate = S().isoAtHour(0, 20, 0); }
      } else if (tTmr) {
        const t = state.tasks.find(x => x.id === tTmr.dataset.backlogTmr);
        if (t) { t.scheduledAt = S().isoAtHour(1, 10, 0); t.dueDate = S().isoAtHour(1, 18, 0); }
      } else if (tDrop) {
        state.tasks = state.tasks.filter(x => x.id !== tDrop.dataset.backlogDrop);
      } else return;
      S().saveState();
      openBacklogModal();
      renderHome();
    });

    // Guided Ritual Modal
    document.getElementById('btnGuidedRitual').addEventListener('click', openGuidedRitual);
    document.getElementById('btnCloseRitual').addEventListener('click', () => document.getElementById('ritualModalOverlay').classList.add('hidden'));
    document.getElementById('btnSkipRitual').addEventListener('click', () => document.getElementById('ritualModalOverlay').classList.add('hidden'));
    document.getElementById('btnApplyRitual').addEventListener('click', () => {
      const state = S().getState();
      state.settings.dailyCapacityMins = parseInt(document.getElementById('ritualCapacitySelect').value, 10) || 480;
      if (document.getElementById('ritualSkipPref').checked) state.settings.planningMode = 'quick';
      const checkedIds = Array.from(document.querySelectorAll('#ritualTopTasks input:checked')).map(i => i.value);
      state.tasks.forEach(t => {
        if (checkedIds.includes(t.id) && t.priority === 'low') t.priority = 'high';
      });
      S().saveState();
      document.getElementById('ritualModalOverlay').classList.add('hidden');
      const proposals = Sched().generateDraftPlan(state);
      showProposals(proposals, 'Your top priorities are ready.');
      renderHome();
    });

    // Deadlines Quick Add
    document.getElementById('btnAddDeadlineQuick').addEventListener('click', () => {
      appAPI.navigate('home');
      document.getElementById('quickExtraFields').classList.remove('hidden');
      document.getElementById('quickCategorySelect').value = 'assignment';
      document.getElementById('quickTaskInput').focus();
    });

    // Calendar Controls & Drag-to-Block
    document.querySelectorAll('[data-calmode]').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('[data-calmode]').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        calMode = btn.dataset.calmode;
        renderCalendar();
      });
    });

    document.getElementById('calPrevBtn').addEventListener('click', () => {
      calAnchorDate.setDate(calAnchorDate.getDate() - (calMode === 'month' ? 30 : calMode === 'week' ? 7 : 1));
      renderCalendar();
    });
    document.getElementById('calNextBtn').addEventListener('click', () => {
      calAnchorDate.setDate(calAnchorDate.getDate() + (calMode === 'month' ? 30 : calMode === 'week' ? 7 : 1));
      renderCalendar();
    });
    document.getElementById('calTodayBtn').addEventListener('click', () => {
      calAnchorDate = new Date();
      renderCalendar();
    });

    // Drag from tray onto calendar hour slots
    const calView = document.getElementById('view-calendar');
    calView.addEventListener('dragstart', e => {
      const chip = e.target.closest('[data-cal-drag-id]');
      if (chip) draggedTaskId = chip.dataset.calDragId;
    });
    calView.addEventListener('dragover', e => {
      const row = e.target.closest('[data-drop-date]');
      if (row) {
        e.preventDefault();
        row.classList.add('drop-over');
      }
    });
    calView.addEventListener('dragleave', e => {
      const row = e.target.closest('[data-drop-date]');
      if (row) row.classList.remove('drop-over');
    });
    calView.addEventListener('drop', e => {
      const row = e.target.closest('[data-drop-date]');
      if (!row || !draggedTaskId) return;
      e.preventDefault();
      row.classList.remove('drop-over');
      const state = S().getState();
      const t = state.tasks.find(x => x.id === draggedTaskId);
      if (t) {
        t.scheduledAt = `${row.dataset.dropDate}T${row.dataset.dropHour}:00`;
        S().saveState();
        renderCalendar();
        renderHome();
        FX().notify('Time-blocked!', `"${t.title}" scheduled at ${row.dataset.dropHour}:00`);
      }
      draggedTaskId = null;
    });

    // ICS Import
    document.getElementById('icsImportInput').addEventListener('change', e => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = ev => {
        const events = Sched().parseICS(String(ev.target.result || ''));
        const state = S().getState();
        state.externalEvents = [...(state.externalEvents || []), ...events];
        S().saveState();
        renderCalendar();
        renderHome();
        FX().notify('Calendar Imported', `Added ${events.length} external event(s) — scheduler will avoid conflicts.`);
      };
      reader.readAsText(file);
    });

    // Live deadline countdown ticker
    setInterval(tickDeadlineTimers, 1000);
  }

  global.FS.CoreViews = {
    renderHome,
    renderDeadlines,
    renderCalendar,
    bindCoreEvents
  };
})(window);
