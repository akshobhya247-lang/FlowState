/**
 * FlowState — Natural Language Parser, Life Energy Meter & Time Cost Preview
 */
(function (global) {
  'use strict';

  const DAY_NAMES = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
  const SHORT_DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

  function suggestWeight(durationMins, priority = 'medium') {
    const mins = Number(durationMins) || 30;
    if (mins >= 90 || (priority === 'urgent' && mins >= 60) || (priority === 'high' && mins >= 75)) {
      return 'heavy';
    }
    if (mins <= 30 && (priority === 'low' || priority === 'medium')) {
      return 'light';
    }
    return 'medium';
  }

  function parseTaskInput(rawText) {
    let text = (rawText || '').trim();
    const result = {
      title: text,
      duration: null,
      priority: null,
      tags: [],
      dateOffset: null,
      hour: null,
      minute: 0,
      parsedChips: []
    };
    if (!text) return result;

    // 1. Extract tags (#tag)
    const tags = [];
    text = text.replace(/#([a-zA-Z0-9_-]+)/g, (_, tag) => {
      tags.push(tag.toLowerCase());
      return '';
    });
    if (tags.length) {
      result.tags = tags;
      result.parsedChips.push(...tags.map(t => `#${t}`));
    }

    // 2. Extract priority (!urgent, !high, !medium, !low, p1..p3)
    text = text.replace(/(?:^|\s)(?:!(urgent|high|medium|med|low)|p([1-3]))\b/gi, (_, bang, pnum) => {
      const map = { urgent: 'urgent', high: 'high', med: 'medium', medium: 'medium', low: 'low', '1': 'urgent', '2': 'high', '3': 'medium' };
      const p = map[(bang || pnum || '').toLowerCase()];
      if (p) {
        result.priority = p;
        result.parsedChips.push(`Priority: ${p}`);
      }
      return ' ';
    });

    // 3. Extract duration (e.g. 1.5h, 2hr, 45m, 30min)
    text = text.replace(/\b(\d+(?:\.\d+)?)\s*(h|hr|hrs|hour|hours|m|min|mins|minute|minutes)\b/i, (_, num, unit) => {
      const val = parseFloat(num);
      const mins = unit.toLowerCase().startsWith('h') ? Math.round(val * 60) : Math.round(val);
      if (mins >= 5 && mins <= 480) {
        result.duration = mins;
        result.parsedChips.push(`⏱ ${mins}m`);
      }
      return '';
    });

    // 4. Extract relative date ("today", "tomorrow", "in 3 days", "next friday")
    const todayDow = new Date().getDay();
    text = text.replace(/\b(today|tonight|tomorrow|tmr)\b/i, (_, kw) => {
      const lower = kw.toLowerCase();
      if (lower === 'today' || lower === 'tonight') {
        result.dateOffset = 0;
        if (lower === 'tonight' && result.hour === null) result.hour = 19;
        result.parsedChips.push('📅 Today');
      } else {
        result.dateOffset = 1;
        result.parsedChips.push('📅 Tomorrow');
      }
      return '';
    });

    text = text.replace(/\bin\s+(\d+)\s+days?\b/i, (_, n) => {
      result.dateOffset = parseInt(n, 10);
      result.parsedChips.push(`📅 In ${n}d`);
      return '';
    });

    text = text.replace(/\b(next\s+)?(sunday|monday|tuesday|wednesday|thursday|friday|saturday|sun|mon|tue|wed|thu|fri|sat)\b/i, (_, hasNext, dayStr) => {
      const lower = dayStr.toLowerCase();
      let targetDow = DAY_NAMES.indexOf(lower);
      if (targetDow === -1) targetDow = SHORT_DAYS.indexOf(lower);
      if (targetDow !== -1) {
        let diff = (targetDow - todayDow + 7) % 7;
        if (diff === 0 || hasNext) diff += 7;
        result.dateOffset = diff;
        result.parsedChips.push(`📅 ${dayStr}`);
      }
      return '';
    });

    // 5. Extract time (e.g. "3pm", "10:30am", "15:00", "noon")
    text = text.replace(/\bnoon\b/i, () => {
      result.hour = 12;
      result.minute = 0;
      result.parsedChips.push('🕒 12:00');
      return '';
    });

    text = text.replace(/\b(1[0-2]|0?[1-9])(?::([0-5]\d))?\s*(am|pm)\b/i, (_, hStr, mStr, ampm) => {
      let h = parseInt(hStr, 10);
      const m = mStr ? parseInt(mStr, 10) : 0;
      const isPm = ampm.toLowerCase() === 'pm';
      if (isPm && h !== 12) h += 12;
      if (!isPm && h === 12) h = 0;
      result.hour = h;
      result.minute = m;
      result.parsedChips.push(`🕒 ${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`);
      return '';
    });

    text = text.replace(/\b([01]?\d|2[0-3]):([0-5]\d)\b/, (_, hStr, mStr) => {
      result.hour = parseInt(hStr, 10);
      result.minute = parseInt(mStr, 10);
      result.parsedChips.push(`🕒 ${hStr.padStart(2, '0')}:${mStr}`);
      return '';
    });

    result.title = text.replace(/\s{2,}/g, ' ').trim();
    return result;
  }

  function computeDailyEnergy(state, targetDateISO) {
    const { isSameDay, todayISO } = global.FS.State;
    const dateISO = targetDateISO || todayISO(0);
    const capacityMins = Math.max(120, Number(state.settings.dailyCapacityMins) || 480);

    // Tasks counting toward today's energy: incomplete tasks scheduled today OR due today (if unscheduled)
    const relevantTasks = state.tasks.filter(t => {
      if (t.completed) return false;
      if (t.scheduledAt) return isSameDay(t.scheduledAt, dateISO);
      if (t.dueDate) return isSameDay(t.dueDate, dateISO);
      return false;
    });

    const weightFactor = { light: 0.85, medium: 1.0, heavy: 1.2 };
    const counts = { light: 0, medium: 0, heavy: 0 };
    let rawMins = 0;
    let weightedMins = 0;

    relevantTasks.forEach(t => {
      const dur = Number(t.duration) || 30;
      const w = t.weight || suggestWeight(dur, t.priority);
      counts[w] = (counts[w] || 0) + 1;
      rawMins += dur;
      weightedMins += dur * (weightFactor[w] || 1);
    });

    const restoredPct = Math.min(35, Number((state.energyRestoredByDate || {})[dateISO] || 0));
    const basePct = Math.round((weightedMins / capacityMins) * 100);
    const pct = Math.max(0, Math.min(130, basePct - restoredPct));

    return {
      rawMins,
      weightedMins,
      capacityMins,
      basePct,
      restoredPct,
      pct,
      overloaded: pct >= 80,
      counts,
      tasks: relevantTasks
    };
  }

  function formatTimeCost(durationMins, weight, capacityMins = 480) {
    const mins = Math.max(5, Number(durationMins) || 30);
    const hours = (mins / 60);
    const hoursLabel = hours >= 1 ? `${hours % 1 === 0 ? hours.toFixed(0) : hours.toFixed(1)} hour${hours === 1 ? '' : 's'}` : `${mins} mins`;
    const mult = weight === 'heavy' ? 1.2 : weight === 'light' ? 0.85 : 1.0;
    const energyCostPct = Math.max(1, Math.round(((mins * mult) / capacityMins) * 100));
    const capWeight = weight.charAt(0).toUpperCase() + weight.slice(1);
    return `This will cost <strong>~${hoursLabel}</strong> of your day (${energyCostPct}% Energy · ${capWeight} weight)`;
  }

  function computeMomentum(state) {
    const { todayISO } = global.FS.State;
    const today = todayISO(0);
    const completedToday = state.tasks.filter(t => t.completed && t.completedAt && t.completedAt.slice(0, 10) === today).length;
    const habitsToday = state.habits.filter(h => (h.completions || []).includes(today)).length;
    const focusToday = state.focusSessions.filter(f => f.date === today).length;

    const score = Math.min(100, completedToday * 22 + habitsToday * 16 + focusToday * 20);
    const yesterday = todayISO(-1);
    const didAnythingYesterday =
      state.tasks.some(t => t.completed && t.completedAt && t.completedAt.slice(0, 10) === yesterday) ||
      state.habits.some(h => (h.completions || []).includes(yesterday)) ||
      state.focusSessions.some(f => f.date === yesterday);

    const wilted = !didAnythingYesterday && score === 0;

    let caption = 'Complete a task or habit to nourish your flow.';
    if (wilted) caption = 'Rested gently yesterday — one small step perks it right back up.';
    else if (score >= 80) caption = 'Thriving flow! Your consistency is glowing today.';
    else if (score >= 40) caption = 'Steady momentum — your plant is growing nicely.';
    else if (score > 0) caption = 'Nice start! Every mindful step counts.';

    return { score, wilted, caption, completedToday, habitsToday, focusToday };
  }

  global.FS.NLP = {
    suggestWeight,
    parseTaskInput,
    computeDailyEnergy,
    formatTimeCost,
    computeMomentum
  };
})(window);
