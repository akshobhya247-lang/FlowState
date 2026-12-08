/**
 * FlowState — Focus/Pomodoro, Meditation, Habits, Goals/Projects & Analytics Views
 */
(function (global) {
  'use strict';

  const S = () => global.FS.State;
  const Sched = () => global.FS.Scheduler;
  const FX = () => global.FS.FX;

  // FOCUS STATE
  let focusMode = 'pomodoro'; // 'pomodoro' | 'deep' | 'custom' | 'stopwatch'
  let focusPhase = 'focus'; // 'focus' | 'break'
  let focusRunning = false;
  let focusTotalSecs = 25 * 60;
  let focusRemainingSecs = 25 * 60;
  let stopwatchSecs = 0;
  let focusInterval = null;
  let focusSessionsTodayCount = 0;

  // MEDITATION STATE
  let medPresetMins = 2;
  let medRemainingSecs = 120;
  let medRunning = false;
  let medInterval = null;
  let breathTimeout = null;

  // STATS RANGE
  let statsRange = 'week';

  // ---------------- FOCUS VIEW ----------------
  function renderFocus() {
    const state = S().getState();
    const sel = document.getElementById('focusTaskSelect');
    if (sel) {
      const prev = sel.value;
      const open = state.tasks.filter(t => !t.completed);
      sel.innerHTML = `<option value="">Open Focus (No specific task)</option>` +
        open.map(t => `<option value="${t.id}">${FX().escapeHtml(t.title)} (${t.duration || 30}m)</option>`).join('');
      if (prev && open.some(t => t.id === prev)) sel.value = prev;
    }

    updateFocusRingUI();

    const today = S().todayISO(0);
    const todayMins = state.focusSessions.filter(f => f.date === today).reduce((s, f) => s + (f.actualMins || 0), 0);
    document.getElementById('focusTodayMins').textContent = `${todayMins}m`;
    document.getElementById('focusTotalSessions').textContent = String(state.focusSessions.length);

    // Estimate Accuracy
    const pairs = state.focusSessions.filter(f => f.plannedMins > 0 && f.actualMins > 0);
    if (pairs.length) {
      const avgAcc = Math.round(pairs.reduce((s, f) => s + Math.max(0, 100 - Math.abs(f.actualMins - f.plannedMins) / f.plannedMins * 100), 0) / pairs.length);
      document.getElementById('focusAccuracyScore').textContent = `${avgAcc}%`;
    } else {
      document.getElementById('focusAccuracyScore').textContent = '—';
    }

    // Duration Learning Insights
    const learnBox = document.getElementById('durationLearningBox');
    const insights = Sched().getDurationInsights(state);
    learnBox.innerHTML = insights.length
      ? insights.map(i => `<div class="insight-pill">${i.message}</div>`).join('')
      : `<div class="muted-text">Complete focus sessions linked to tasks to unlock adaptive duration learning.</div>`;

    // Recent Sessions
    const recBox = document.getElementById('recentFocusList');
    const recent = [...state.focusSessions].slice(-5).reverse();
    recBox.innerHTML = recent.length
      ? recent.map(f => `
          <div class="habit-mini-row">
            <span style="font-weight:600;font-size:0.82rem;">${FX().escapeHtml(f.taskTitle || 'Open Focus')}</span>
            <span class="badge session">${f.actualMins}m logged</span>
          </div>`).join('')
      : `<div class="muted-text">No sessions logged yet today.</div>`;
  }

  function setFocusMode(mode) {
    stopFocusTimer();
    focusMode = mode;
    focusPhase = 'focus';
    document.getElementById('customFocusControls').classList.toggle('hidden', mode !== 'custom');

    if (mode === 'pomodoro') focusTotalSecs = 25 * 60;
    else if (mode === 'deep') focusTotalSecs = 50 * 60;
    else if (mode === 'custom') focusTotalSecs = (parseInt(document.getElementById('customFocusMins').value, 10) || 35) * 60;
    else focusTotalSecs = 0;

    focusRemainingSecs = focusTotalSecs;
    stopwatchSecs = 0;
    updateFocusRingUI();
  }

  function updateFocusRingUI() {
    const digits = document.getElementById('timerDisplay');
    const phaseEl = document.getElementById('timerPhaseLabel');
    const circle = document.getElementById('timerProgressCircle');
    const wrap = document.getElementById('timerRingWrap');
    const sub = document.getElementById('timerSessionBadge');

    if (wrap) wrap.classList.toggle('running', focusRunning);
    if (sub) sub.textContent = `Session #${focusSessionsTodayCount + 1} · Streak ${S().getState().streakDays || 1}d`;

    const secsToShow = focusMode === 'stopwatch' ? stopwatchSecs : focusRemainingSecs;
    const mm = String(Math.floor(secsToShow / 60)).padStart(2, '0');
    const ss = String(secsToShow % 60).padStart(2, '0');
    if (digits) digits.textContent = `${mm}:${ss}`;

    if (phaseEl) {
      phaseEl.textContent = focusMode === 'stopwatch'
        ? 'FLOWMODORO STOPWATCH'
        : focusPhase === 'break' ? 'ADAPTIVE BREAK' : (focusMode === 'deep' ? 'DEEP WORK BLOCK' : 'FOCUS SESSION');
    }

    const circumference = 653.45;
    if (circle) {
      if (focusMode === 'stopwatch') {
        const loop = (stopwatchSecs % 3600) / 3600;
        circle.style.strokeDashoffset = String(circumference * (1 - loop));
      } else {
        const pct = focusTotalSecs > 0 ? focusRemainingSecs / focusTotalSecs : 1;
        circle.style.strokeDashoffset = String(circumference * (1 - pct));
      }
    }
  }

  function startFocusTimer() {
    if (focusInterval) return;
    focusRunning = true;
    document.getElementById('btnFocusStart').classList.add('hidden');
    document.getElementById('btnFocusPause').classList.remove('hidden');

    focusInterval = setInterval(() => {
      if (focusMode === 'stopwatch') {
        stopwatchSecs++;
      } else {
        focusRemainingSecs--;
        if (focusRemainingSecs <= 0) {
          completeFocusCycle(true);
          return;
        }
      }
      updateFocusRingUI();
    }, 1000);
    updateFocusRingUI();
  }

  function stopFocusTimer() {
    focusRunning = false;
    if (focusInterval) {
      clearInterval(focusInterval);
      focusInterval = null;
    }
    const startBtn = document.getElementById('btnFocusStart');
    const pauseBtn = document.getElementById('btnFocusPause');
    if (startBtn) startBtn.classList.remove('hidden');
    if (pauseBtn) pauseBtn.classList.add('hidden');
    updateFocusRingUI();
  }

  function completeFocusCycle(autoTransition = false) {
    stopFocusTimer();
    const state = S().getState();
    if (focusPhase === 'focus') {
      const elapsedMins = focusMode === 'stopwatch'
        ? Math.max(1, Math.round(stopwatchSecs / 60))
        : Math.max(1, Math.round((focusTotalSecs - focusRemainingSecs) / 60) || Math.round(focusTotalSecs / 60));

      const taskId = document.getElementById('focusTaskSelect').value;
      const task = state.tasks.find(t => t.id === taskId);
      const plannedMins = task ? (task.duration || 25) : Math.max(15, Math.round(focusTotalSecs / 60));

      if (task) task.actualMinutes = (task.actualMinutes || 0) + elapsedMins;

      state.focusSessions.push({
        id: S().uid('foc'),
        taskId: task ? task.id : '',
        taskTitle: task ? task.title : 'Open Focus Session',
        tag: (task && task.tags && task.tags[0]) || (task ? task.category : 'focus'),
        plannedMins,
        actualMins: elapsedMins,
        date: S().todayISO(0),
        hour: new Date().getHours()
      });

      Sched().recordDurationLearning(state, task, plannedMins, elapsedMins);
      if (global.FS.AI && task) {
        global.FS.AI.onlineLearnDuration(task.title, task.priority, elapsedMins);
      }
      S().recordActiveToday();
      S().unlockBadge('deep_diver');
      S().saveState();

      focusSessionsTodayCount++;
      FX().playChime();
      FX().launchConfetti();
      FX().notify('Focus Complete! 🎯', `Logged ${elapsedMins}m${task ? ` on "${task.title}"` : ''}.`);

      if (autoTransition && focusMode !== 'stopwatch') {
        focusPhase = 'break';
        const adaptive = document.getElementById('adaptiveBreakToggle')?.checked;
        let breakMins = focusMode === 'deep' ? 10 : focusMode === 'custom' ? (parseInt(document.getElementById('customBreakMins').value, 10) || 5) : 5;
        if (adaptive && elapsedMins >= 45) breakMins += 3;
        focusTotalSecs = breakMins * 60;
        focusRemainingSecs = focusTotalSecs;
      } else {
        setFocusMode(focusMode);
      }
    } else {
      FX().playChime();
      FX().notify('Break finished', 'Ready for your next gentle focus block.');
      setFocusMode(focusMode);
    }
    renderFocus();
    global.FS.CoreViews.renderHome();
  }

  // ---------------- MEDITATION VIEW ----------------
  function renderMeditate() {
    const state = S().getState();
    const today = S().todayISO(0);
    const total = (state.meditations || []).reduce((s, m) => s + (m.mins || 0), 0);
    const restoredToday = (state.energyRestoredByDate || {})[today] || 0;
    document.getElementById('totalMeditateMins').textContent = String(total);
    document.getElementById('meditateEnergyToday').textContent = `+${restoredToday}%`;
    if (!medRunning) {
      medRemainingSecs = medPresetMins * 60;
      updateMeditateDisplay();
    }
  }

  function updateMeditateDisplay() {
    const mm = String(Math.floor(medRemainingSecs / 60)).padStart(2, '0');
    const ss = String(medRemainingSecs % 60).padStart(2, '0');
    document.getElementById('meditateTimerDisplay').textContent = `${mm}:${ss}`;
  }

  function runBreathCycle() {
    if (!medRunning) return;
    const pattern = document.getElementById('breathPatternSelect').value;
    const steps = pattern === 'box'
      ? [{ cue: 'Inhale...', cls: 'inhale', ms: 4000 }, { cue: 'Hold', cls: 'hold', ms: 4000 }, { cue: 'Exhale...', cls: 'exhale', ms: 4000 }, { cue: 'Rest', cls: 'exhale', ms: 4000 }]
      : pattern === 'energize'
        ? [{ cue: 'Inhale...', cls: 'inhale', ms: 4000 }, { cue: 'Hold', cls: 'hold', ms: 2000 }, { cue: 'Exhale...', cls: 'exhale', ms: 4000 }]
        : [{ cue: 'Inhale...', cls: 'inhale', ms: 4000 }, { cue: 'Hold', cls: 'hold', ms: 4000 }, { cue: 'Exhale...', cls: 'exhale', ms: 6000 }];

    let idx = 0;
    const nextStep = () => {
      if (!medRunning) return;
      const st = steps[idx % steps.length];
      const circle = document.getElementById('breathCircle');
      const cue = document.getElementById('breathCue');
      circle.className = `breath-circle ${st.cls}`;
      circle.style.transitionDuration = `${st.ms / 1000}s`;
      cue.textContent = st.cue;
      idx++;
      breathTimeout = setTimeout(nextStep, st.ms);
    };
    nextStep();
  }

  function startMeditation() {
    if (medRunning) return;
    medRunning = true;
    medRemainingSecs = medPresetMins * 60;
    document.getElementById('btnMeditateStart').classList.add('hidden');
    document.getElementById('btnMeditateStop').classList.remove('hidden');
    document.getElementById('btnMeditateFinishEarly').classList.remove('hidden');

    if (document.getElementById('meditateAudioToggle').checked) {
      FX().playChime();
      FX().startAmbient('warm');
    }

    runBreathCycle();
    medInterval = setInterval(() => {
      medRemainingSecs--;
      updateMeditateDisplay();
      if (medRemainingSecs <= 0) finishMeditation(true);
    }, 1000);
  }

  function stopMeditation() {
    medRunning = false;
    clearInterval(medInterval);
    clearTimeout(breathTimeout);
    medInterval = null;
    if (FX().getCurrentSound() === 'warm') FX().stopAmbient();
    document.getElementById('breathCircle').className = 'breath-circle';
    document.getElementById('breathCue').textContent = 'Ready';
    document.getElementById('btnMeditateStart').classList.remove('hidden');
    document.getElementById('btnMeditateStop').classList.add('hidden');
    document.getElementById('btnMeditateFinishEarly').classList.add('hidden');
  }

  function finishMeditation(full) {
    stopMeditation();
    const state = S().getState();
    const today = S().todayISO(0);
    const boost = medPresetMins >= 10 ? 15 : medPresetMins >= 5 ? 10 : 5;

    state.meditations = state.meditations || [];
    state.meditations.push({ id: S().uid('med'), mins: medPresetMins, restoredPct: boost, date: today });
    state.energyRestoredByDate = state.energyRestoredByDate || {};
    state.energyRestoredByDate[today] = Math.min(35, (state.energyRestoredByDate[today] || 0) + boost);

    S().recordActiveToday();
    S().unlockBadge('mindful_recharge');
    S().saveState();

    FX().playChime();
    FX().notify('Energy Restored 🪷', `+${boost}% Life Energy added back to your day.`);
    renderMeditate();
    global.FS.CoreViews.renderHome();
  }

  // ---------------- HABITS VIEW ----------------
  function toggleHabitToday(habitId) {
    const state = S().getState();
    const today = S().todayISO(0);
    const h = state.habits.find(x => x.id === habitId);
    if (!h) return;
    h.completions = h.completions || [];
    const idx = h.completions.indexOf(today);
    if (idx === -1) {
      h.completions.push(today);
      S().recordActiveToday();
      const todayHabits = state.habits.filter(x => x.completions?.includes(today)).length;
      if (todayHabits >= 3) S().unlockBadge('habit_spark');
      FX().playChime();
    } else {
      h.completions.splice(idx, 1);
    }
    S().saveState();
    global.FS.CoreViews.renderHome();
    if (document.getElementById('view-habits').classList.contains('active')) renderHabitsFull();
  }

  function renderHabitsFull() {
    const state = S().getState();
    const goalSel = document.getElementById('habitGoalSelect');
    if (goalSel) {
      goalSel.innerHTML = `<option value="">No linked goal</option>` + state.goals.map(g => `<option value="${g.id}">${FX().escapeHtml(g.title)}</option>`).join('');
    }

    const grid = document.getElementById('habitsFullGrid');
    const last7 = Array.from({ length: 7 }, (_, i) => S().todayISO(i - 6));
    const today = S().todayISO(0);

    grid.innerHTML = state.habits.map(h => {
      const comps = h.completions || [];
      const doneToday = comps.includes(today);
      const goal = state.goals.find(g => g.id === h.goalId);
      const consistency = Math.round((last7.filter(d => comps.includes(d)).length / 7) * 100);
      return `
        <article class="glass-card habit-card">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;">
            <div>
              <span class="badge">${h.routine} · ${h.frequency}</span>
              <h3 style="font-size:1rem;margin-top:6px;">${FX().escapeHtml(h.title)}</h3>
              <div class="muted-text" style="font-size:0.78rem;">🕒 ${h.timeSlot || 'Flexible'} (${h.duration || 15}m) ${goal ? `· 🎯 ${FX().escapeHtml(goal.title)}` : ''}</div>
            </div>
            <button class="habit-check-btn ${doneToday ? 'done' : ''}" data-toggle-habit="${h.id}">
              ${doneToday ? '✓ Done' : 'Check in'}
            </button>
          </div>
          <div class="habit-dots-row" title="Last 7 days consistency">
            ${last7.map(d => `<div class="habit-day-dot ${comps.includes(d) ? 'done' : ''}">${d.slice(8)}</div>`).join('')}
          </div>
          <div style="display:flex;justify-content:space-between;align-items:center;font-size:0.78rem;">
            <span>7-day consistency: <strong>${consistency}%</strong></span>
            <button class="text-btn" data-delete-habit="${h.id}" style="color:var(--accent-coral);">Remove</button>
          </div>
        </article>`;
    }).join('');
  }

  // ---------------- GOALS & PROJECTS VIEW ----------------
  function renderGoalsAndProjects() {
    const state = S().getState();
    const gList = document.getElementById('goalsList');
    const pList = document.getElementById('projectsList');

    gList.innerHTML = state.goals.length ? state.goals.map(g => {
      const linkedTasks = state.tasks.filter(t => t.goalId === g.id);
      const doneTasks = linkedTasks.filter(t => t.completed).length;
      const ms = g.milestones || [];
      const doneMs = ms.filter(m => m.done).length;
      const totalItems = linkedTasks.length + ms.length;
      const pct = totalItems ? Math.round(((doneTasks + doneMs) / totalItems) * 100) : 0;

      return `
        <div class="goal-card">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <strong>${FX().escapeHtml(g.title)}</strong>
            <span class="badge">${FX().escapeHtml(g.area)} · ${pct}%</span>
          </div>
          <div class="progress-bar-sm"><div class="progress-fill-sm" style="width:${pct}%"></div></div>
          <div style="display:flex;flex-direction:column;gap:4px;margin-top:6px;">
            ${ms.map((m, idx) => `
              <label style="display:flex;align-items:center;gap:6px;font-size:0.82rem;cursor:pointer;">
                <input type="checkbox" ${m.done ? 'checked' : ''} data-toggle-milestone="${g.id}:${idx}" />
                <span style="${m.done ? 'text-decoration:line-through;opacity:0.6;' : ''}">${FX().escapeHtml(m.title)}</span>
              </label>`).join('')}
          </div>
          <div class="muted-text" style="font-size:0.74rem;margin-top:6px;">${linkedTasks.length} linked task(s)</div>
        </div>`;
    }).join('') : `<p class="muted-text">No long-term goals yet — add one to connect daily actions to milestones.</p>`;

    pList.innerHTML = state.projects.map(p => {
      const count = state.tasks.filter(t => !t.completed && t.projectId === p.id).length;
      return `
        <div class="project-card" style="border-left:4px solid ${S().sanitizeHexColor ? S().sanitizeHexColor(p.color, '#0ea5e9') : '#0ea5e9'}">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <strong>${FX().escapeHtml(p.name)}</strong>
            <span class="badge">${FX().escapeHtml(p.area)}</span>
          </div>
          <div class="muted-text" style="font-size:0.78rem;margin-top:4px;">
            ${count} open task(s) ${p.collaborators && p.collaborators.length ? `· 👥 Shared with ${FX().escapeHtml(p.collaborators.join(', '))}` : ''}
          </div>
        </div>`;
    }).join('');
  }

  // ---------------- STATS, INSIGHTS & WEEKLY RECAP ----------------
  function computeAnalyticsData(state, daysCount) {
    const days = Array.from({ length: daysCount }, (_, i) => S().todayISO(i - (daysCount - 1)));
    const focusMins = state.focusSessions.filter(f => days.includes(f.date)).reduce((s, f) => s + (f.actualMins || 0), 0);
    const completed = state.tasks.filter(t => t.completed && t.completedAt && days.includes(t.completedAt.slice(0, 10)));

    // Completion Quality (weighted by priority & on-time status, not vanity count)
    let qualitySum = 0;
    completed.forEach(t => {
      let pts = t.priority === 'urgent' ? 100 : t.priority === 'high' ? 92 : 82;
      if (t.dueDate && t.completedAt && new Date(t.completedAt) <= new Date(t.dueDate)) pts += 8;
      qualitySum += Math.min(100, pts);
    });
    const qualityScore = completed.length ? Math.round(qualitySum / completed.length) : (focusMins > 0 ? 84 : 0);

    // Goal progress avg
    const goalScores = state.goals.map(g => {
      const ms = g.milestones || [];
      const lt = state.tasks.filter(t => t.goalId === g.id);
      const tot = ms.length + lt.length;
      if (!tot) return 0;
      const done = ms.filter(m => m.done).length + lt.filter(t => t.completed).length;
      return (done / tot) * 100;
    });
    const goalAvg = goalScores.length ? Math.round(goalScores.reduce((a, b) => a + b, 0) / goalScores.length) : 0;

    // Habit consistency
    let habPossible = state.habits.length * days.length;
    let habDone = 0;
    state.habits.forEach(h => {
      days.forEach(d => { if ((h.completions || []).includes(d)) habDone++; });
    });
    const habitRate = habPossible ? Math.round((habDone / habPossible) * 100) : 0;

    return { days, focusMins, completed, qualityScore, goalAvg, habitRate };
  }

  function generateActionableInsights(state, data) {
    const insights = [];
    // 1. Peak focus hour analysis
    if (state.focusSessions.length) {
      const morning = state.focusSessions.filter(f => (f.hour ?? 10) < 12).reduce((s, f) => s + f.actualMins, 0);
      const afternoon = state.focusSessions.filter(f => (f.hour ?? 10) >= 12).reduce((s, f) => s + f.actualMins, 0);
      if (morning >= afternoon) {
        insights.push({ icon: '🌅', text: `<strong>Morning peak detected:</strong> ${Math.round((morning / Math.max(1, morning + afternoon)) * 100)}% of your deep focus happens before noon. Keep locking Heavy tasks in the 9–11 AM window.` });
      } else {
        insights.push({ icon: '☀️', text: `<strong>Afternoon rhythm:</strong> You log more deep focus after 12 PM. Consider shifting creative Heavy blocks to early afternoon.` });
      }
    }

    // 2. Duration estimation bias
    const durInsights = Sched().getDurationInsights(state);
    if (durInsights.length) {
      insights.push({ icon: '⏱️', text: durInsights[0].message });
    }

    // 3. Energy balance & meditation correlation
    const medCount = (state.meditations || []).length;
    if (medCount > 0) {
      insights.push({ icon: '🪷', text: `<strong>Mindful boost:</strong> You've completed ${medCount} recharge session(s), helping buffer daily capacity and prevent overload burnout.` });
    } else {
      insights.push({ icon: '🌊', text: `<strong>Try a 2-minute recharge:</strong> Short breathing resets restore +5% Life Energy on busy days without breaking flow.` });
    }

    // 4. Backlog health
    const backlog = Sched().getBacklogTasks(state);
    if (backlog.length >= 2) {
      insights.push({ icon: '📦', text: `<strong>Backlog alert:</strong> ${backlog.length} task(s) are overdue or unscheduled. Run <em>Backlog Review</em> on Home to clear mental drag.` });
    }

    return insights;
  }

  function renderStats() {
    const state = S().getState();
    const daysCount = statsRange === 'month' ? 30 : 7;
    const data = computeAnalyticsData(state, daysCount);

    document.getElementById('statQualityScore').textContent = `${data.qualityScore}%`;
    document.getElementById('statFocusHours').textContent = `${(data.focusMins / 60).toFixed(1)}h`;
    document.getElementById('statGoalProgress').textContent = `${data.goalAvg}%`;
    document.getElementById('statHabitRate').textContent = `${data.habitRate}%`;

    // Actionable Insights
    const insights = generateActionableInsights(state, data);
    document.getElementById('actionableInsightsList').innerHTML = insights.map(i => `
      <div class="insight-row"><span>${i.icon}</span><div>${i.text}</div></div>`).join('');

    // Stacked Capsule Bar Chart (matching reference Progress bars)
    const last7 = S().todayISO ? Array.from({ length: 7 }, (_, i) => S().todayISO(i - 6)) : [];
    const vals = last7.map(d => state.focusSessions.filter(f => f.date === d).reduce((s, f) => s + f.actualMins, 0));
    const maxVal = Math.max(60, ...vals);
    const barW = 28;
    const gap = 18;
    const chartW = last7.length * (barW + gap) + 8;
    const paletteTop = ['#c86d3b', '#e08e55', '#ee5d76', '#398974', '#8c90f6', '#f3b340', '#ee5d76'];
    document.getElementById('trendChartContainer').innerHTML = `
      <svg viewBox="0 0 ${chartW} 165" width="100%" height="175" role="img" aria-label="Focus minutes over last 7 days">
        ${vals.map((v, i) => {
          const h = Math.max(22, Math.round((v / maxVal) * 104));
          const x = i * (barW + gap) + 10;
          const y = 132 - h;
          const midH = Math.max(10, Math.round(h * 0.45));
          return `
            <rect x="${x}" y="22" width="${barW}" height="110" rx="14" fill="var(--surface-cream)" />
            <rect x="${x}" y="${y}" width="${barW}" height="${h}" rx="14" fill="${paletteTop[i % paletteTop.length]}" opacity="0.32"></rect>
            <rect x="${x}" y="${132 - midH}" width="${barW}" height="${midH}" rx="14" fill="${paletteTop[i % paletteTop.length]}"></rect>
            <rect x="${x + 2}" y="${y - 16}" width="${barW - 4}" height="15" rx="7.5" fill="#1d1c22"></rect>
            <text x="${x + barW / 2}" y="${y - 6}" text-anchor="middle" font-size="8.5" font-weight="700" fill="#faf6ec">${v}m</text>
            <text x="${x + barW / 2}" y="150" text-anchor="middle" font-size="10" font-weight="700" fill="var(--text-muted)">${last7[i].slice(8)}</text>`;
        }).join('')}
      </svg>`;

    // Smooth Curve Sparkline + Area Allocation (matching top-center Learning Plan curve)
    const areaMap = {};
    state.tasks.forEach(t => {
      const proj = state.projects.find(p => p.id === t.projectId);
      const area = proj ? proj.area : 'General';
      areaMap[area] = (areaMap[area] || 0) + (t.duration || 30);
    });
    const totalAreaMins = Math.max(1, Object.values(areaMap).reduce((a, b) => a + b, 0));
    const curvePts = vals.map((v, i) => {
      const px = 14 + i * 44;
      const py = 58 - Math.round((v / maxVal) * 40);
      return [px, py];
    });
    let curvePath = `M ${curvePts[0][0]} ${curvePts[0][1]}`;
    for (let i = 0; i < curvePts.length - 1; i++) {
      const [x1, y1] = curvePts[i];
      const [x2, y2] = curvePts[i + 1];
      const cx = (x1 + x2) / 2;
      curvePath += ` C ${cx} ${y1}, ${cx} ${y2}, ${x2} ${y2}`;
    }
    const peakIdx = vals.indexOf(Math.max(...vals));
    const [pkX, pkY] = curvePts[peakIdx] || [14, 40];

    document.getElementById('areaChartContainer').innerHTML = `
      <svg viewBox="0 0 300 76" width="100%" height="82" style="margin-bottom:8px;">
        <defs>
          <linearGradient id="curveAreaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#ee5d76" stop-opacity="0.28"/>
            <stop offset="100%" stop-color="#ee5d76" stop-opacity="0"/>
          </linearGradient>
        </defs>
        <path d="${curvePath} L 278 72 L 14 72 Z" fill="url(#curveAreaGrad)"></path>
        <path d="${curvePath}" fill="none" stroke="#ee5d76" stroke-width="3" stroke-linecap="round"></path>
        <circle cx="${pkX}" cy="${pkY}" r="5" fill="#1d1c22" stroke="#ffffff" stroke-width="2"></circle>
        <rect x="${Math.min(250, Math.max(4, pkX - 18))}" y="${Math.max(2, pkY - 21)}" width="36" height="15" rx="7.5" fill="#1d1c22"></rect>
        <text x="${Math.min(268, Math.max(22, pkX))}" y="${Math.max(12, pkY - 11)}" text-anchor="middle" font-size="8.5" font-weight="700" fill="#faf6ec">${vals[peakIdx]}m</text>
      </svg>
      ${Object.entries(areaMap).map(([area, mins]) => {
        const pct = Math.round((mins / totalAreaMins) * 100);
        return `
          <div style="margin-bottom:9px;">
            <div style="display:flex;justify-content:space-between;font-size:0.82rem;font-weight:700;">
              <span>${FX().escapeHtml(area)}</span><span>${pct}% (${(mins / 60).toFixed(1)}h)</span>
            </div>
            <div class="progress-bar-sm"><div class="progress-fill-sm" style="width:${pct}%"></div></div>
          </div>`;
      }).join('')}`;

    // Badges
    const unlocked = state.unlockedBadges || [];
    document.getElementById('badgesCountLabel').textContent = `${unlocked.length} / ${S().BADGE_CATALOG.length} unlocked`;
    document.getElementById('badgesGrid').innerHTML = S().BADGE_CATALOG.map(b => {
      const isU = unlocked.includes(b.id);
      return `
        <div class="badge-card ${isU ? 'unlocked' : ''}">
          <div class="badge-icon">${b.icon}</div>
          <strong style="font-size:0.86rem;">${b.title}</strong>
          <div class="muted-text" style="font-size:0.74rem;margin-top:3px;">${b.desc}</div>
        </div>`;
    }).join('');
  }

  function openWeeklyRecap() {
    const state = S().getState();
    const data = computeAnalyticsData(state, 7);
    document.getElementById('recapContent').innerHTML = `
      <div class="focus-kpi-grid" style="margin-bottom:14px;">
        <div class="kpi-box"><span class="kpi-val">${data.completed.length}</span><span class="kpi-lbl">Tasks Done</span></div>
        <div class="kpi-box"><span class="kpi-val">${(data.focusMins / 60).toFixed(1)}h</span><span class="kpi-lbl">Deep Focus</span></div>
        <div class="kpi-box"><span class="kpi-val">${data.habitRate}%</span><span class="kpi-lbl">Habit Rate</span></div>
      </div>
      <div class="insight-pill">🌟 <strong>Completion Quality Score:</strong> ${data.qualityScore}% — you stayed focused on meaningful priorities without relying on vanity metrics.</div>
      <p class="muted-text" style="margin-top:10px;">Active streak: <strong>${state.streakDays || 1} day(s)</strong> · Badges earned: <strong>${(state.unlockedBadges || []).length}</strong>.</p>`;
    document.getElementById('recapModalOverlay').classList.remove('hidden');
  }

  function bindModuleEvents(appAPI) {
    // Focus mode tabs
    document.querySelectorAll('[data-focusmode]').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('[data-focusmode]').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        setFocusMode(btn.dataset.focusmode);
      });
    });

    document.getElementById('btnFocusStart').addEventListener('click', startFocusTimer);
    document.getElementById('btnFocusPause').addEventListener('click', stopFocusTimer);
    document.getElementById('btnFocusComplete').addEventListener('click', () => completeFocusCycle(false));
    document.getElementById('btnFocusReset').addEventListener('click', () => setFocusMode(focusMode));

    document.querySelectorAll('.ambient-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.ambient-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        const mode = btn.dataset.sound;
        if (mode === 'off') FX().stopAmbient();
        else FX().startAmbient(mode);
      });
    });

    // Meditation
    document.querySelectorAll('[data-medmins]').forEach(btn => {
      btn.addEventListener('click', () => {
        if (medRunning) return;
        document.querySelectorAll('[data-medmins]').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        medPresetMins = parseInt(btn.dataset.medmins, 10) || 2;
        renderMeditate();
      });
    });
    document.getElementById('btnMeditateStart').addEventListener('click', startMeditation);
    document.getElementById('btnMeditateStop').addEventListener('click', stopMeditation);
    document.getElementById('btnMeditateFinishEarly').addEventListener('click', () => finishMeditation(false));

    // Habits Full
    document.getElementById('btnOpenNewHabit').addEventListener('click', () => document.getElementById('newHabitForm').classList.toggle('hidden'));
    document.getElementById('btnCancelHabit').addEventListener('click', () => document.getElementById('newHabitForm').classList.add('hidden'));
    document.getElementById('newHabitForm').addEventListener('submit', e => {
      e.preventDefault();
      const title = document.getElementById('habitTitleInput').value.trim();
      if (!title) return;
      const state = S().getState();
      state.habits.push({
        id: S().uid('hab'),
        title,
        routine: document.getElementById('habitRoutineSelect').value,
        frequency: document.getElementById('habitFreqSelect').value,
        timeSlot: document.getElementById('habitTimeInput').value,
        duration: parseInt(document.getElementById('habitDurInput').value, 10) || 15,
        goalId: document.getElementById('habitGoalSelect').value,
        completions: []
      });
      S().saveState();
      e.target.reset();
      document.getElementById('newHabitForm').classList.add('hidden');
      renderHabitsFull();
      global.FS.CoreViews.renderHome();
    });

    document.getElementById('habitsFullGrid').addEventListener('click', e => {
      const del = e.target.closest('[data-delete-habit]');
      if (del) {
        const state = S().getState();
        state.habits = state.habits.filter(h => h.id !== del.dataset.deleteHabit);
        S().saveState();
        renderHabitsFull();
        global.FS.CoreViews.renderHome();
      }
    });

    // Goals & Projects
    document.getElementById('goalsList').addEventListener('change', e => {
      const chk = e.target.closest('[data-toggle-milestone]');
      if (!chk) return;
      const [gid, idx] = chk.dataset.toggleMilestone.split(':');
      const g = S().getState().goals.find(x => x.id === gid);
      if (g && g.milestones[idx]) {
        g.milestones[idx].done = chk.checked;
        S().saveState();
        renderGoalsAndProjects();
      }
    });

    document.getElementById('btnNewGoalModal').addEventListener('click', () => {
      document.getElementById('entityType').value = 'goal';
      document.getElementById('entityModalTitle').textContent = 'New Long-Term Goal';
      document.getElementById('entityCollabWrap').classList.add('hidden');
      document.getElementById('entityMilestoneWrap').classList.remove('hidden');
      document.getElementById('entityModalOverlay').classList.remove('hidden');
    });

    document.getElementById('btnNewProjectModal').addEventListener('click', () => {
      document.getElementById('entityType').value = 'project';
      document.getElementById('entityModalTitle').textContent = 'New Project';
      document.getElementById('entityCollabWrap').classList.remove('hidden');
      document.getElementById('entityMilestoneWrap').classList.add('hidden');
      document.getElementById('entityModalOverlay').classList.remove('hidden');
    });

    document.getElementById('btnCloseEntityModal').addEventListener('click', () => document.getElementById('entityModalOverlay').classList.add('hidden'));
    document.getElementById('entityForm').addEventListener('submit', e => {
      e.preventDefault();
      const state = S().getState();
      const type = document.getElementById('entityType').value;
      const name = document.getElementById('entityNameInput').value.trim();
      const area = document.getElementById('entityAreaSelect').value;
      if (!name) return;

      if (type === 'goal') {
        const ms = (document.getElementById('entityMilestonesInput').value || '')
          .split(',').map(s => s.trim()).filter(Boolean).map(title => ({ title, done: false }));
        state.goals.push({ id: S().uid('goal'), title: name, area, milestones: ms });
      } else {
        const collabs = (document.getElementById('entityCollabInput').value || '')
          .split(',').map(s => s.trim()).filter(Boolean);
        const palette = ['#0ea5e9', '#6366f1', '#10b981', '#f59e0b', '#a78bfa'];
        state.projects.push({
          id: S().uid('proj'),
          name,
          area,
          color: palette[state.projects.length % palette.length],
          collaborators: collabs
        });
      }
      S().saveState();
      e.target.reset();
      document.getElementById('entityModalOverlay').classList.add('hidden');
      renderGoalsAndProjects();
      global.FS.CoreViews.renderHome();
    });

    // Stats Range & Weekly Recap
    document.querySelectorAll('[data-statsrange]').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('[data-statsrange]').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        statsRange = btn.dataset.statsrange;
        renderStats();
      });
    });

    document.getElementById('btnWeeklyRecap').addEventListener('click', openWeeklyRecap);
    document.getElementById('btnOpenRecapFromStats').addEventListener('click', openWeeklyRecap);
    document.getElementById('btnCloseRecap').addEventListener('click', () => document.getElementById('recapModalOverlay').classList.add('hidden'));
    document.getElementById('btnDoneRecap').addEventListener('click', () => document.getElementById('recapModalOverlay').classList.add('hidden'));
  }

  global.FS.ModuleViews = {
    renderFocus,
    renderMeditate,
    renderHabitsFull,
    renderGoalsAndProjects,
    renderStats,
    toggleHabitToday,
    bindModuleEvents
  };
})(window);
