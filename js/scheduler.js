/**
 * FlowState — Intelligent Scheduling Engine, Duration Learning & ICS Import
 * Fixes Motion's instability/opacity & Sunsama's manual overhead.
 */
(function (global) {
  'use strict';

  function parseISOLocalMinutes(isoStr) {
    if (!isoStr || isoStr.length < 16) return null;
    const hh = parseInt(isoStr.slice(11, 13), 10);
    const mm = parseInt(isoStr.slice(14, 16), 10);
    return hh * 60 + mm;
  }

  function minutesToISO(dateISO, totalMins) {
    const clamped = Math.max(0, Math.min(23 * 60 + 45, totalMins));
    const hh = String(Math.floor(clamped / 60)).padStart(2, '0');
    const mm = String(clamped % 60).padStart(2, '0');
    return `${dateISO}T${hh}:${mm}`;
  }

  function formatTimeLabel(isoStr) {
    if (!isoStr || isoStr.length < 16) return 'Unscheduled';
    const hh = parseInt(isoStr.slice(11, 13), 10);
    const mm = isoStr.slice(14, 16);
    const ampm = hh >= 12 ? 'PM' : 'AM';
    const h12 = hh % 12 || 12;
    return `${h12}:${mm} ${ampm}`;
  }

  function getBusyIntervals(state, dateISO) {
    const { isSameDay } = global.FS.State;
    const intervals = [];

    // 1. Existing scheduled tasks (locked or already kept)
    state.tasks.forEach(t => {
      if (!t.completed && t.scheduledAt && isSameDay(t.scheduledAt, dateISO)) {
        const start = parseISOLocalMinutes(t.scheduledAt);
        if (start !== null) {
          intervals.push({ start, end: start + (Number(t.duration) || 30), locked: !!t.locked, id: t.id });
        }
      }
    });

    // 2. External calendar events (.ics)
    (state.externalEvents || []).forEach(ev => {
      if (ev.start && isSameDay(ev.start, dateISO)) {
        const start = parseISOLocalMinutes(ev.start);
        if (start !== null) {
          intervals.push({ start, end: start + (Number(ev.duration) || 45), locked: true, id: ev.id });
        }
      }
    });

    // 3. Connected Habit time slots
    (state.habits || []).forEach(h => {
      if (h.timeSlot) {
        const [hh, mm] = h.timeSlot.split(':').map(Number);
        if (!isNaN(hh)) {
          const start = hh * 60 + (mm || 0);
          intervals.push({ start, end: start + (Number(h.duration) || 15), locked: true, id: h.id });
        }
      }
    });

    intervals.sort((a, b) => a.start - b.start);
    return intervals;
  }

  function findNextFreeSlot(busyList, durationMins, preferMorning = true) {
    const dayStart = preferMorning ? 8 * 60 + 30 : 13 * 60;
    const dayEnd = 21 * 60;
    let cursor = dayStart;

    for (const block of busyList) {
      if (cursor + durationMins <= block.start) {
        return cursor;
      }
      if (block.end + 5 > cursor) {
        cursor = block.end + 5; // 5m breathing buffer
      }
    }

    if (cursor + durationMins <= dayEnd) return cursor;
    // Fallback: try earlier morning if afternoon was full
    if (!preferMorning) return findNextFreeSlot(busyList, durationMins, true);
    return null;
  }

  function generateDraftPlan(state) {
    const { todayISO, isSameDay } = global.FS.State;
    const today = todayISO(0);
    const tomorrow = todayISO(1);
    const capacityMins = Number(state.settings.dailyCapacityMins) || 480;

    // Gather unscheduled incomplete tasks, prioritizing urgent/high/heavy & due soon
    const prioScore = { urgent: 4, high: 3, medium: 2, low: 1 };
    const candidates = state.tasks
      .filter(t => !t.completed && !t.locked && !t.scheduledAt)
      .sort((a, b) => {
        const pDiff = (prioScore[b.priority] || 2) - (prioScore[a.priority] || 2);
        if (pDiff !== 0) return pDiff;
        return (a.dueDate || '9999').localeCompare(b.dueDate || '9999');
      });

    if (candidates.length === 0) {
      return [];
    }

    // Current scheduled load today
    let todayMins = state.tasks
      .filter(t => !t.completed && t.scheduledAt && isSameDay(t.scheduledAt, today))
      .reduce((sum, t) => sum + (Number(t.duration) || 30), 0);

    const busyToday = getBusyIntervals(state, today);
    const busyTomorrow = getBusyIntervals(state, tomorrow);
    const proposals = [];

    for (const task of candidates) {
      const dur = Number(task.duration) || 30;
      const isHeavyOrHigh = task.weight === 'heavy' || task.priority === 'urgent' || task.priority === 'high';
      const fitsEnergyToday = (todayMins + dur) <= capacityMins * 0.85;

      let chosenDay = today;
      let slot = null;
      let reason = '';

      if (fitsEnergyToday) {
        slot = findNextFreeSlot(busyToday, dur, isHeavyOrHigh);
        if (slot !== null) {
          busyToday.push({ start: slot, end: slot + dur, locked: false, id: task.id });
          busyToday.sort((a, b) => a.start - b.start);
          todayMins += dur;
          reason = isHeavyOrHigh
            ? `Placed in peak open ${slot < 720 ? 'morning' : 'day'} focus slot (${dur}m) — fits Energy Budget under 85%.`
            : `Slotted into open ${slot < 720 ? 'morning' : 'afternoon'} window (${dur}m) with buffer around meetings & habits.`;
        }
      }

      if (slot === null) {
        chosenDay = tomorrow;
        slot = findNextFreeSlot(busyTomorrow, dur, true);
        if (slot !== null) {
          busyTomorrow.push({ start: slot, end: slot + dur, locked: false, id: task.id });
          busyTomorrow.sort((a, b) => a.start - b.start);
          reason = fitsEnergyToday
            ? `Today's timeline is full — scheduled cleanly for tomorrow ${formatTimeLabel(minutesToISO(tomorrow, slot))}.`
            : `Protects today's 80% Energy limit — deferred smoothly to tomorrow morning.`;
        }
      }

      if (slot !== null) {
        const toScheduled = minutesToISO(chosenDay, slot);
        proposals.push({
          taskId: task.id,
          taskTitle: task.title,
          fromScheduled: task.scheduledAt || '',
          toScheduled,
          dayLabel: chosenDay === today ? 'Today' : 'Tomorrow',
          timeLabel: formatTimeLabel(toScheduled),
          reason
        });
      }
    }

    return proposals;
  }

  function spreadOverloadedDay(state) {
    const { todayISO, isSameDay } = global.FS.State;
    const today = todayISO(0);
    const tomorrow = todayISO(1);
    const capacityMins = Number(state.settings.dailyCapacityMins) || 480;

    const prioScore = { urgent: 4, high: 3, medium: 2, low: 1 };
    const todayTasks = state.tasks
      .filter(t => !t.completed && ((t.scheduledAt && isSameDay(t.scheduledAt, today)) || (!t.scheduledAt && t.dueDate && isSameDay(t.dueDate, today))));
    const movable = todayTasks
      .filter(t => !t.locked)
      .sort((a, b) => (prioScore[a.priority] || 2) - (prioScore[b.priority] || 2));

    let currentMins = todayTasks.reduce((s, t) => s + (Number(t.duration) || 30), 0);
    const targetMax = capacityMins * 0.78;
    const busyTomorrow = getBusyIntervals(state, tomorrow);
    const proposals = [];

    for (const task of movable) {
      if (currentMins <= targetMax) break;
      if (task.priority === 'urgent') continue;
      const dur = Number(task.duration) || 30;
      const slot = findNextFreeSlot(busyTomorrow, dur, true);
      if (slot !== null) {
        busyTomorrow.push({ start: slot, end: slot + dur, locked: false, id: task.id });
        busyTomorrow.sort((a, b) => a.start - b.start);
        const toScheduled = minutesToISO(tomorrow, slot);
        proposals.push({
          taskId: task.id,
          taskTitle: task.title,
          fromScheduled: task.scheduledAt || '',
          toScheduled,
          dayLabel: 'Tomorrow',
          timeLabel: formatTimeLabel(toScheduled),
          reason: `Reduces today's energy load below 80% by moving lower-urgency task to tomorrow.`
        });
        currentMins -= dur;
      }
    }
    return proposals;
  }

  function applyProposals(state, proposals) {
    if (!proposals || !proposals.length) return;
    const snapshot = proposals.map(p => {
      const t = state.tasks.find(x => x.id === p.taskId);
      return { taskId: p.taskId, prevScheduled: t ? t.scheduledAt : '' };
    });
    state.scheduleUndoStack = state.scheduleUndoStack || [];
    state.scheduleUndoStack.push(snapshot);
    if (state.scheduleUndoStack.length > 10) state.scheduleUndoStack.shift();

    proposals.forEach(p => {
      const t = state.tasks.find(x => x.id === p.taskId);
      if (t) t.scheduledAt = p.toScheduled;
    });

    global.FS.State.unlockBadge('planner_pro');
    global.FS.State.saveState();
  }

  function undoLastSchedule(state) {
    const stack = state.scheduleUndoStack || [];
    if (!stack.length) return false;
    const snapshot = stack.pop();
    snapshot.forEach(item => {
      const t = state.tasks.find(x => x.id === item.taskId);
      if (t) t.scheduledAt = item.prevScheduled;
    });
    global.FS.State.saveState();
    return true;
  }

  function getBacklogTasks(state) {
    const { todayISO } = global.FS.State;
    const today = todayISO(0);
    return state.tasks.filter(t => {
      if (t.completed) return false;
      const dueDay = t.dueDate ? t.dueDate.slice(0, 10) : '';
      const schedDay = t.scheduledAt ? t.scheduledAt.slice(0, 10) : '';
      const overdue = (dueDay && dueDay < today) || (schedDay && schedDay < today);
      const unscheduled = !t.scheduledAt;
      return overdue || unscheduled;
    });
  }

  function recordDurationLearning(state, task, plannedMins, actualMins) {
    if (!task) return;
    const key = (task.tags && task.tags[0]) || task.category || 'general';
    state.durationHistory = state.durationHistory || {};
    const entry = state.durationHistory[key] || { plannedTotal: 0, actualTotal: 0, count: 0 };
    entry.plannedTotal += plannedMins;
    entry.actualTotal += actualMins;
    entry.count += 1;
    state.durationHistory[key] = entry;
  }

  function getDurationInsights(state) {
    const hist = state.durationHistory || {};
    const insights = [];
    Object.keys(hist).forEach(key => {
      const e = hist[key];
      if (e.count >= 1 && e.plannedTotal > 0) {
        const ratio = e.actualTotal / e.plannedTotal;
        const avgActual = Math.round(e.actualTotal / e.count);
        const avgPlanned = Math.round(e.plannedTotal / e.count);
        if (ratio >= 1.15) {
          insights.push({
            tag: key,
            message: `Tasks tagged <strong>#${key}</strong> usually take <strong>${avgActual}m</strong> (vs ${avgPlanned}m estimated). FlowState suggests buffering +${avgActual - avgPlanned}m.`
          });
        } else if (ratio <= 0.85) {
          insights.push({
            tag: key,
            message: `You finish <strong>#${key}</strong> faster than expected (~${avgActual}m vs ${avgPlanned}m). You can safely plan shorter blocks!`
          });
        } else {
          insights.push({
            tag: key,
            message: `Your <strong>#${key}</strong> duration estimates are spot-on (~${avgActual}m actual).`
          });
        }
      }
    });
    return insights;
  }

  function parseICS(icsText) {
    const events = [];
    const blocks = icsText.split('BEGIN:VEVENT').slice(1);
    blocks.forEach(block => {
      const summaryMatch = block.match(/SUMMARY:(.*)/);
      const startMatch = block.match(/DTSTART(?:;[^:]*)?:(\d{8}T\d{4,6})/);
      const endMatch = block.match(/DTEND(?:;[^:]*)?:(\d{8}T\d{4,6})/);
      if (summaryMatch && startMatch) {
        const rawStart = startMatch[1];
        const y = rawStart.slice(0, 4);
        const m = rawStart.slice(4, 6);
        const d = rawStart.slice(6, 8);
        const hh = rawStart.slice(9, 11);
        const mm = rawStart.slice(11, 13);
        let duration = 60;
        if (endMatch) {
          const rawEnd = endMatch[1];
          const eh = parseInt(rawEnd.slice(9, 11), 10);
          const em = parseInt(rawEnd.slice(11, 13), 10);
          const sh = parseInt(hh, 10);
          const sm = parseInt(mm, 10);
          const diff = (eh * 60 + em) - (sh * 60 + sm);
          if (diff > 0 && diff <= 480) duration = diff;
        }
        events.push({
          id: global.FS.State.uid('ext'),
          title: summaryMatch[1].trim() + ' (Calendar)',
          start: `${y}-${m}-${d}T${hh}:${mm}`,
          duration
        });
      }
    });
    return events;
  }

  global.FS.Scheduler = {
    formatTimeLabel,
    parseISOLocalMinutes,
    minutesToISO,
    getBusyIntervals,
    generateDraftPlan,
    spreadOverloadedDay,
    applyProposals,
    undoLastSchedule,
    getBacklogTasks,
    recordDurationLearning,
    getDurationInsights,
    parseICS
  };
})(window);
