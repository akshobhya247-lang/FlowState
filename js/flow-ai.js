/**
 * FlowState Mini-AI — Multi-Head Neural Inference, Token-Safe Semantic Extractor
 * & Complete Feature Dispatcher (controls every feature in FlowState by text).
 */
(function (global) {
  'use strict';

  const ONLINE_KEY = 'flowstate_ai_online_v1';
  const MEMORY_KEY = 'flowstate_ai_memory_v1';
  const S = () => global.FS.State;
  const NLP = () => global.FS.NLP;
  const Sched = () => global.FS.Scheduler;
  const Core = () => global.FS.CoreViews;
  const FX = () => global.FS.FX;

  let onlineDeltaW = null;
  let onlineUpdatesCount = 0;
  let aiMemory = { lastTaskId: null, lastProjectId: null, lastHabitId: null, lastGoalId: null };

  function loadMemory() {
    try {
      const raw = localStorage.getItem(MEMORY_KEY);
      if (raw) aiMemory = { ...aiMemory, ...JSON.parse(raw) };
    } catch (_) {}
  }

  function remember(patch) {
    loadMemory();
    aiMemory = { ...aiMemory, ...patch };
    try { localStorage.setItem(MEMORY_KEY, JSON.stringify(aiMemory)); } catch (_) {}
  }

  const TYPO_MAP = {
    phyiscs: 'physics', phisics: 'physics', physcs: 'physics',
    chemisty: 'chemistry', mathmatics: 'mathematics', biolog: 'biology',
    toada: 'today', toady: 'today', tday: 'today', tod: 'today',
    tmrw: 'tomorrow', tomorow: 'tomorrow', tommorow: 'tomorrow',
    wend: 'wednesday', weds: 'wednesday', wednes: 'wednesday', wed: 'wednesday',
    tue: 'tuesday', tues: 'tuesday',
    mon: 'monday', thur: 'thursday', thurs: 'thursday', thu: 'thursday',
    fri: 'friday', sat: 'saturday', sun: 'sunday',
    subjcet: 'subject', subj: 'subject',
    calender: 'calendar', calandar: 'calendar',
    assigment: 'assignment', hrs: 'hr', mins: 'min'
  };

  const FUZZY_TARGETS = [
    'today', 'tomorrow', 'monday', 'tuesday', 'wednesday', 'thursday',
    'friday', 'saturday', 'sunday', 'physics', 'chemistry', 'biology',
    'mathematics', 'subject', 'calendar', 'schedule', 'meditate', 'deadline'
  ];

  const DAY_NAMES = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
  const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const ACTION_VERBS = new Set(['study', 'practice', 'review', 'read', 'write', 'prepare', 'finish', 'complete', 'clean', 'email', 'call', 'build', 'design', 'fix', 'pay', 'buy', 'learn', 'revise']);
  const STOP_TOKENS = new Set([
    'add', 'create', 'make', 'put', 'set', 'new', 'remind', 'me', 'remember', 'please', 'can', 'you', 'could',
    'an', 'a', 'the', 'my', 'it', 'is', 'to', 'for', 'of', 'in', 'on', 'at', 'by', 'due', 'from', 'with', 'as', 'and', 'or',
    'task', 'todo', 'subject', 'course', 'class', 'plan', 'schedule', 'calendar', 'list', 'block', 'slot',
    'every', 'each', 'per', 'starting', 'daily', 'weekly', 'weekday', 'weekdays', 'weekend', 'weekends',
    'today', 'tomorrow', 'tonight', 'day', 'days', 'hr', 'hrs', 'hour', 'hours', 'min', 'mins', 'minute', 'minutes',
    'sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'urgent', 'high', 'medium', 'low'
  ]);

  function levenshtein(a, b) {
    if (Math.abs(a.length - b.length) > 2) return 9;
    const dp = Array.from({ length: a.length + 1 }, (_, i) => [i]);
    for (let j = 1; j <= b.length; j++) dp[0][j] = j;
    for (let i = 1; i <= a.length; i++) {
      for (let j = 1; j <= b.length; j++) {
        dp[i][j] = a[i - 1] === b[j - 1]
          ? dp[i - 1][j - 1]
          : 1 + Math.min(dp[i - 1][j], dp[i][j - 1], dp[i - 1][j - 1]);
      }
    }
    return dp[a.length][b.length];
  }

  function normalizePrompt(raw) {
    // Merge split weekday/day words first ("tues day" -> "tuesday", "to day" -> "today")
    let pre = String(raw || '')
      .replace(/[,;]+/g, ' , ')
      .replace(/\b(mon|tue|tues|wed|wednes|thu|thur|thurs|fri|sat|sun)\s+day\b/gi, '$1day')
      .replace(/\bto\s+day\b/gi, 'today')
      .replace(/\bto\s+morrow\b/gi, 'tomorrow');

    return pre.split(/\s+/).map(tok => {
      const low = tok.toLowerCase();
      if (TYPO_MAP[low]) return TYPO_MAP[low];
      if (low.length >= 4 && /^[a-z]+$/.test(low)) {
        for (const target of FUZZY_TARGETS) {
          if (levenshtein(low, target) <= 1) return target;
        }
      }
      return tok;
    }).join(' ').replace(/\s+/g, ' ').trim();
  }

  function loadOnlineTuning() {
    try {
      const raw = localStorage.getItem(ONLINE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        onlineDeltaW = parsed.deltaW || null;
        onlineUpdatesCount = parsed.count || 0;
      }
    } catch (_) {}
  }

  function saveOnlineTuning() {
    try {
      localStorage.setItem(ONLINE_KEY, JSON.stringify({ deltaW: onlineDeltaW, count: onlineUpdatesCount }));
    } catch (_) {}
  }

  function tokenizeFeatures(text) {
    const clean = String(text || '').toLowerCase().replace(/[^a-z0-9\s!#]/g, ' ').trim();
    const words = clean.split(/\s+/).filter(Boolean);
    const feats = [];
    for (let i = 0; i < words.length; i++) {
      const w = words[i];
      feats.push(`w:${w}`);
      if (w.length >= 3) {
        const padded = `<${w}>`;
        for (let j = 0; j <= padded.length - 3; j++) feats.push(`c:${padded.slice(j, j + 3)}`);
      }
      if (i < words.length - 1) feats.push(`b:${w}_${words[i + 1]}`);
    }
    return feats;
  }

  function softmaxPick(logits, labels) {
    let maxL = -Infinity;
    for (let i = 0; i < logits.length; i++) if (logits[i] > maxL) maxL = logits[i];
    let sum = 0;
    const probs = new Float32Array(logits.length);
    for (let i = 0; i < logits.length; i++) {
      probs[i] = Math.exp(logits[i] - maxL);
      sum += probs[i];
    }
    let best = 0;
    for (let i = 1; i < probs.length; i++) if (probs[i] > probs[best]) best = i;
    return { label: labels[best], confidence: +(probs[best] / sum).toFixed(3) };
  }

  function inferIntent(prompt) {
    const t0 = performance.now();
    const normPrompt = normalizePrompt(prompt);
    const model = global.FS.AIWeights?.intentModel;
    if (!model) {
      return { intent: 'create_task', route: 'single_task', confidence: 0.5, routeConfidence: 0.5, latencyMs: 0, normalized: normPrompt };
    }

    const vocabMap = inferIntent._vocabMap || (inferIntent._vocabMap = Object.fromEntries(model.vocab.map((v, i) => [v, i])));
    const x = new Float32Array(model.inDim);
    for (const f of tokenizeFeatures(normPrompt)) {
      const idx = vocabMap[f];
      if (idx !== undefined) x[idx] += 1;
    }
    let sq = 0;
    for (let i = 0; i < x.length; i++) sq += x[i] * x[i];
    const norm = Math.sqrt(sq);
    if (norm > 0) for (let i = 0; i < x.length; i++) x[i] /= norm;

    const h = new Float32Array(model.hiddenDim);
    for (let j = 0; j < model.hiddenDim; j++) {
      let sum = model.b1[j];
      for (let i = 0; i < model.inDim; i++) if (x[i] !== 0) sum += x[i] * model.W1[i][j];
      h[j] = sum > 0 ? sum : 0;
    }

    const intLogits = new Float32Array(model.outDim);
    for (let k = 0; k < model.outDim; k++) {
      let sum = model.b2[k];
      for (let j = 0; j < model.hiddenDim; j++) if (h[j] !== 0) sum += h[j] * model.W2[j][k];
      intLogits[k] = sum;
    }
    const intPick = softmaxPick(intLogits, model.intents);

    let routePick = { label: 'single_task', confidence: 0.6 };
    if (model.W_route && model.routes) {
      const rteLogits = new Float32Array(model.routeDim);
      for (let k = 0; k < model.routeDim; k++) {
        let sum = model.b_route[k];
        for (let j = 0; j < model.hiddenDim; j++) if (h[j] !== 0) sum += h[j] * model.W_route[j][k];
        rteLogits[k] = sum;
      }
      routePick = softmaxPick(rteLogits, model.routes);
    }

    const latencyMs = Math.max(0.1, +(performance.now() - t0).toFixed(2));
    return {
      intent: intPick.label,
      confidence: intPick.confidence,
      route: routePick.label,
      routeConfidence: routePick.confidence,
      latencyMs,
      normalized: normPrompt
    };
  }

  function predictDuration(title, priority = 'medium') {
    const dm = global.FS.AIWeights?.durationModel;
    if (!dm) return 30;
    loadOnlineTuning();
    const low = String(title || '').toLowerCase();
    const prioMap = { low: 0.0, medium: 0.5, high: 1.0, urgent: 1.25 };
    const x = dm.keywords.map(kw => (low.includes(kw) ? 1.0 : 0.0));
    x.push(prioMap[priority] ?? 0.5);
    x.push(1.0);

    let pred = 0;
    for (let i = 0; i < dm.weights.length; i++) {
      const delta = onlineDeltaW ? (onlineDeltaW[i] || 0) : 0;
      pred += x[i] * (dm.weights[i] + delta);
    }
    return Math.round(Math.max(10, Math.min(240, pred)) / 5) * 5;
  }

  function onlineLearnDuration(title, priority, actualMins) {
    const dm = global.FS.AIWeights?.durationModel;
    if (!dm || !actualMins) return;
    loadOnlineTuning();
    if (!onlineDeltaW) onlineDeltaW = new Array(dm.weights.length).fill(0);
    const low = String(title || '').toLowerCase();
    const prioMap = { low: 0.0, medium: 0.5, high: 1.0, urgent: 1.25 };
    const x = dm.keywords.map(kw => (low.includes(kw) ? 1.0 : 0.0));
    x.push(prioMap[priority] ?? 0.5);
    x.push(1.0);

    let pred = 0;
    for (let i = 0; i < dm.weights.length; i++) pred += x[i] * (dm.weights[i] + onlineDeltaW[i]);
    const err = actualMins - pred;
    for (let i = 0; i < dm.weights.length; i++) {
      if (x[i] !== 0) onlineDeltaW[i] = Math.max(-25, Math.min(25, onlineDeltaW[i] + 0.08 * err * x[i]));
    }
    onlineUpdatesCount++;
    saveOnlineTuning();
  }

  // Token-safe Semantic Extractor: strips time/day/connector tokens so messy sentences become crisp titles
  function extractStructuredPlan(normPrompt) {
    const low = normPrompt.toLowerCase();
    const parsedNLP = NLP().parseTaskInput(normPrompt);

    const daysFound = [];
    DAY_NAMES.forEach((name, idx) => {
      if (new RegExp(`\\b${name}\\b`, 'i').test(low)) daysFound.push(idx);
    });
    if (/\bweekdays?\b/i.test(low)) [1, 2, 3, 4, 5].forEach(d => { if (!daysFound.includes(d)) daysFound.push(d); });
    if (/\bweekends?\b/i.test(low)) [0, 6].forEach(d => { if (!daysFound.includes(d)) daysFound.push(d); });
    if (/\bevery\s+day\b|\bdaily\b/i.test(low)) [0, 1, 2, 3, 4, 5, 6].forEach(d => { if (!daysFound.includes(d)) daysFound.push(d); });

    const includeToday = /\b(from\s+today|starting\s+today|today)\b/i.test(low);
    const isRecurring = /\bevery\b|\bdaily\b|\bweekly\b|\bweekdays?\b/i.test(low) || daysFound.length > 1;
    const isSubject = /\b(subject|course|class|in my plan|study plan)\b/i.test(low) || (daysFound.length >= 2 && /\bstudy\b/i.test(low));
    const isCalendar = /\b(calendar|schedule|block|slot|at\s+\d)\b/i.test(low) || daysFound.length > 0;
    const isDeadline = /\b(due|deadline|exam|test|submit|assignment|essay|report)\b/i.test(low);

    // Token-based clean extraction (immune to commas & weird grammar)
    const stripped = normPrompt
      .replace(/#[a-z0-9_-]+/gi, ' ')
      .replace(/\b!(?:urgent|high|medium|med|low)\b|\bp[1-3]\b/gi, ' ')
      .replace(/\b\d+(?:\.\d+)?\s*(?:h|hr|hrs|hour|hours|m|min|mins|minutes)\b/gi, ' ')
      .replace(/\b(?:1[0-2]|0?[1-9])(?::[0-5]\d)?\s*(?:am|pm)\b/gi, ' ')
      .replace(/\b([01]?\d|2[0-3]):([0-5]\d)\b/g, ' ')
      .replace(/[,.;:!?]+/g, ' ');

    const meaningful = [];
    let verbFound = '';
    for (const rawTok of stripped.split(/\s+/)) {
      const tok = rawTok.trim();
      if (!tok) continue;
      const tLow = tok.toLowerCase();
      if (STOP_TOKENS.has(tLow)) continue;
      if (/^\d+$/.test(tLow)) continue;
      if (ACTION_VERBS.has(tLow) && !verbFound) {
        verbFound = tLow;
      } else {
        meaningful.push(tok);
      }
    }

    const toTitleCase = s => s.replace(/\b([a-z])/g, (_, ch) => ch.toUpperCase());
    const cleanSubject = toTitleCase(meaningful.join(' ') || verbFound || 'Focus Block');
    const cleanTitle = verbFound
      ? (meaningful.length ? `${toTitleCase(verbFound)} ${cleanSubject}` : toTitleCase(verbFound))
      : cleanSubject;

    return {
      cleanTitle,
      cleanSubject,
      daysFound,
      includeToday,
      isRecurring,
      isSubject,
      isCalendar,
      isDeadline,
      parsedNLP
    };
  }

  function ensureProject(state, name, area = 'Study') {
    const existing = state.projects.find(p => p.name.toLowerCase() === name.toLowerCase());
    if (existing) return existing;
    const palette = ['#398974', '#8c90f6', '#ee5d76', '#f6a15c', '#f3b340'];
    const proj = {
      id: S().uid('proj'),
      name,
      area,
      color: palette[state.projects.length % palette.length],
      collaborators: []
    };
    state.projects.push(proj);
    return proj;
  }

  function nextOffsetForWeekday(targetDow) {
    const todayDow = new Date().getDay();
    return (targetDow - todayDow + 7) % 7;
  }

  function fuzzyMatchItem(items, query, key = 'title') {
    const ignore = new Set([
      'mark', 'done', 'complete', 'finish', 'task', 'tasks', 'habit', 'focus',
      'start', 'check', 'off', 'delete', 'remove', 'clear', 'reschedule', 'move',
      'lock', 'unlock', 'make', 'urgent', 'high', 'subtask', 'all', 'the', 'my'
    ]);
    const qWords = String(query || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/)
      .filter(w => w.length > 2 && !ignore.has(w));
    if (!qWords.length) return items[0] || null;
    let best = null;
    let bestScore = 0;
    for (const item of items) {
      const target = String(item[key] || '').toLowerCase();
      let score = 0;
      for (const w of qWords) if (target.includes(w)) score++;
      if (score > bestScore) { bestScore = score; best = item; }
    }
    return bestScore > 0 ? best : null;
  }

  function stripCommandVerbs(raw, prefixes) {
    let out = raw.trim();
    for (const p of prefixes) out = out.replace(new RegExp(`^${p}\\s+`, 'i'), '');
    return out.trim();
  }

  function refreshAllViews() {
    Core().renderHome();
    if (document.getElementById('view-calendar')?.classList.contains('active')) Core().renderCalendar();
    if (document.getElementById('view-deadlines')?.classList.contains('active')) Core().renderDeadlines();
  }

  function resolveTaskTarget(items, query) {
    loadMemory();
    if (/\b(it|that|this|last\s+task|last\s+one)\b/i.test(query) && aiMemory.lastTaskId) {
      const mem = items.find(t => t.id === aiMemory.lastTaskId);
      if (mem) return mem;
    }
    return fuzzyMatchItem(items, query, 'title');
  }

  function splitCompoundCommands(rawPrompt) {
    const ACTION_START = /^(add|create|make|put|set|new|start|begin|launch|open|show|view|meditate|focus|play|lock|unlock|move|reschedule|draft|spread|mark|complete|finish|delete|remove|clear|switch|enable|check|export)\b/i;
    const parts = rawPrompt.split(/\s+(?:and\s+then|then|and)\s+/i);
    if (parts.length <= 1) return [rawPrompt];
    // Merge back any segment whose right side isn't an independent action (e.g. "monday and thursday")
    const result = [parts[0]];
    for (let i = 1; i < parts.length; i++) {
      if (ACTION_START.test(parts[i].trim())) {
        result.push(parts[i].trim());
      } else {
        result[result.length - 1] += ' and ' + parts[i];
      }
    }
    return result;
  }

  function executeCommand(rawPrompt, appAPI) {
    const prompt = String(rawPrompt || '').trim();
    if (!prompt) return null;

    const segments = splitCompoundCommands(prompt);
    if (segments.length > 1) {
      const replies = [];
      let lastRes = null;
      for (const seg of segments) {
        const r = executeSingleCommand(seg, appAPI);
        if (r) {
          replies.push(r.reply);
          lastRes = r;
        }
      }
      return {
        inference: lastRes ? lastRes.inference : { intent: 'manage_items', confidence: 0.95, latencyMs: 0.5 },
        reply: replies.join('\n• '),
        actionChip: lastRes ? lastRes.actionChip : null
      };
    }
    return executeSingleCommand(prompt, appAPI);
  }

  function executeSingleCommand(rawPrompt, appAPI) {
    const prompt = String(rawPrompt || '').trim();
    if (!prompt) return null;
    loadMemory();

    // Quick Help command
    if (/^(help|commands|what can you do)\??$/i.test(prompt)) {
      return {
        inference: { intent: 'recommend_next', confidence: 1, latencyMs: 0.1 },
        reply: 'Try any feature by typing: **"add physics to study 4h on mon, tue, thu"**, **"delete physics tasks"**, **"move demo deck to tomorrow 3pm"**, **"lock architecture spec"**, **"add subtask slides to demo deck"**, **"start deep work 50m"**, **"play rain sound"**, **"meditate 5m"**, **"create habit read 20m"**, **"create goal ace finals"**, **"show deadlines"**, **"export backup"**, or **"dark mode"**.'
      };
    }

    const inference = inferIntent(prompt);
    const normPrompt = inference.normalized;
    const state = S().getState();
    const low = normPrompt.toLowerCase();
    let reply = '';
    let actionChip = null;

    const plan = extractStructuredPlan(normPrompt);
    let effectiveIntent = inference.intent;

    // Smart deterministic overrides for unambiguous management verbs & multi-day plans
    if (/\b(orca|velvet|honeybee|honey bee|greyviolet|meadow|retroos|retro computer|retro os|poot os|pastelpaint|pastel paint|untitled paint|pixelconcept|pixel concept|sky pixel|olivelcd|olive lcd|retro ui|retro)\b/.test(low) || (low.includes('theme') && /\b(brown|yellow|purple|green|grey|gray|black|white|computer|pixel|pastel|olive|lcd)\b/.test(low))) {
      effectiveIntent = 'adjust_energy';
    } else if (/\b(delete|remove|clear|purge)\b/.test(low) || /\b(reschedule|move|postpone|lock|unlock|subtask|export|reset|quiet hours|pause|stop|finish|ambient|rain|brown|warm|duration)\b/.test(low) || /\bmake\s+(?:it|that)\b/.test(low)) {
      effectiveIntent = 'manage_items';
    } else if (plan.isSubject || plan.daysFound.length >= 2) {
      effectiveIntent = 'create_task';
    }

    switch (effectiveIntent) {
      case 'manage_items': {
        // 1. Delete / Clear Tasks or Habits
        if (/\b(delete|remove|clear|purge)\b/.test(low)) {
          if (low.includes('completed') || low.includes('done')) {
            const before = state.tasks.length;
            state.tasks = state.tasks.filter(t => !t.completed);
            S().saveState();
            refreshAllViews();
            reply = `Cleared **${before - state.tasks.length}** completed task(s) 🧹.`;
          } else if (low.includes('backlog')) {
            const ids = new Set(Sched().getBacklogTasks(state).map(t => t.id));
            state.tasks = state.tasks.filter(t => !ids.has(t.id));
            S().saveState();
            refreshAllViews();
            reply = `Cleared **${ids.size}** backlog task(s) 📦.`;
          } else if (low.includes('habit')) {
            const hMatch = fuzzyMatchItem(state.habits, normPrompt, 'title');
            if (hMatch) {
              state.habits = state.habits.filter(h => h.id !== hMatch.id);
              S().saveState();
              refreshAllViews();
              reply = `Deleted habit **"${hMatch.title}"** 🗑️.`;
            } else {
              reply = 'Could not find a matching habit to delete.';
            }
          } else {
            // Delete matching tasks (supports "delete it" or "delete all physics tasks")
            const memMatch = /\b(it|that|this)\b/i.test(low) ? resolveTaskTarget(state.tasks, normPrompt) : null;
            const qWords = low.replace(/[^a-z0-9\s]/g, ' ').split(/\s+/)
              .filter(w => w.length > 2 && !['delete', 'remove', 'clear', 'purge', 'all', 'task', 'tasks', 'the', 'my', 'from', 'calendar', 'plan'].includes(w));
            const matched = memMatch ? [memMatch] : state.tasks.filter(t => qWords.length && qWords.some(w => t.title.toLowerCase().includes(w)));
            if (matched.length) {
              const ids = new Set(matched.map(t => t.id));
              state.tasks = state.tasks.filter(t => !ids.has(t.id));
              S().saveState();
              refreshAllViews();
              reply = `Deleted **${matched.length}** matching task(s) (e.g., "${matched[0].title}") 🗑️.`;
            } else {
              reply = 'Tell me which task or keyword to remove (e.g., `"delete physics tasks"` or `"clear completed"`).';
            }
          }
          break;
        }

        // 2. Focus / Meditation / Ambient Sound Live Controls
        if (/\b(pause|stop|complete|finish)\b/.test(low) && /\b(focus|pomodoro|timer|deep)\b/.test(low)) {
          if (low.includes('pause')) { document.getElementById('btnFocusPause')?.click(); reply = 'Paused Focus timer ⏸️.'; }
          else { document.getElementById('btnFocusComplete')?.click(); reply = 'Completed & logged Focus session 🎯.'; }
          break;
        }
        if (/\b(stop|finish|claim)\b/.test(low) && /\b(meditat|breath)\b/.test(low)) {
          if (low.includes('finish') || low.includes('claim')) { document.getElementById('btnMeditateFinishEarly')?.click(); reply = 'Finished meditation & claimed Energy boost 🪷.'; }
          else { document.getElementById('btnMeditateStop')?.click(); reply = 'Stopped meditation session.'; }
          break;
        }
        if (/\b(rain|brown|warm|ambient|sound)\b/.test(low)) {
          const mode = low.includes('rain') ? 'rain' : low.includes('brown') ? 'brown' : low.includes('warm') ? 'warm' : 'off';
          document.querySelector(`[data-sound="${mode}"]`)?.click();
          reply = mode === 'off' ? 'Turned off ambient sound 🔇.' : `Playing **${mode}** ambient soundscape 🎧.`;
          break;
        }

        // 3. Add Subtask ("add subtask X to Y")
        if (low.includes('subtask')) {
          const m = normPrompt.match(/subtask\s+(.+?)\s+(?:to|in|on)\s+(.+)/i);
          if (m) {
            const subTitle = m[1].trim();
            const taskMatch = fuzzyMatchItem(state.tasks, m[2], 'title');
            if (taskMatch) {
              taskMatch.subtasks = taskMatch.subtasks || [];
              taskMatch.subtasks.push({ id: S().uid('sub'), title: subTitle, done: false });
              S().saveState();
              refreshAllViews();
              reply = `Added subtask **"${subTitle}"** inside **"${taskMatch.title}"** ✓.`;
              break;
            }
          }
        }

        // 4. Lock / Unlock / Reprioritize / Duration / Reschedule Task (supports "it" / "that")
        if (/\b(lock|unlock|reschedule|move|postpone|urgent|high|priority|duration)\b/.test(low) || /\bmake\s+(?:it|that)\b/.test(low)) {
          const tMatch = resolveTaskTarget(state.tasks.filter(t => !t.completed), normPrompt);
          if (tMatch) {
            remember({ lastTaskId: tMatch.id });
            const durParsed = NLP().parseTaskInput(normPrompt);
            if (low.includes('unlock')) { tMatch.locked = false; reply = `Unlocked **"${tMatch.title}"** 🔓.`; }
            else if (low.includes('lock')) { tMatch.locked = true; reply = `Locked **"${tMatch.title}"** from auto-rescheduling 🔒.`; }
            else if (low.includes('urgent') || low.includes('high')) {
              tMatch.priority = low.includes('urgent') ? 'urgent' : 'high';
              reply = `Updated **"${tMatch.title}"** priority to **${tMatch.priority}** ⚡.`;
            } else if (durParsed.duration && (low.includes('make it') || low.includes('duration') || low.includes('change'))) {
              tMatch.duration = durParsed.duration;
              tMatch.weight = NLP().suggestWeight(tMatch.duration, tMatch.priority);
              reply = `Updated **"${tMatch.title}"** duration to **${tMatch.duration}m** (${tMatch.weight} weight) ⏱️.`;
            } else {
              const p = durParsed;
              const off = p.dateOffset ?? 1;
              const hr = p.hour ?? 10;
              tMatch.scheduledAt = S().isoAtHour(off, hr, p.minute || 0);
              if (tMatch.dueDate) tMatch.dueDate = S().isoAtHour(off, Math.max(hr + 2, 18), 0);
              reply = `Rescheduled **"${tMatch.title}"** to **${tMatch.scheduledAt.slice(0, 10)} ${Sched().formatTimeLabel(tMatch.scheduledAt)}** 📅.`;
            }
            S().saveState();
            refreshAllViews();
            break;
          }
        }

        // 5. Export JSON / Reset Fresh / Quiet Hours
        if (low.includes('export') || low.includes('backup')) {
          document.getElementById('btnExportJson')?.click();
          reply = 'Exported your FlowState JSON backup 📤.';
          break;
        }
        if (low.includes('reset')) {
          S().applyBlueprint('clean', true);
          appAPI.navigate('home');
          reply = 'Workspace reset to a clean canvas 🎨.';
          break;
        }
        if (low.includes('quiet')) {
          document.getElementById('btnSettings')?.click();
          reply = 'Opened Quiet Hours & Notifications settings 🔔.';
          break;
        }

        reply = 'Try e.g. `"delete physics tasks"`, `"move demo deck to tomorrow 3pm"`, `"lock architecture spec"`, or `"export backup"`.';
        break;
      }

      case 'create_task': {
        const prio = plan.parsedNLP.priority || (low.includes('urgent') ? 'urgent' : low.includes('important') ? 'high' : 'medium');
        const dur = plan.parsedNLP.duration || predictDuration(plan.cleanTitle, prio);
        const weight = NLP().suggestWeight(dur, prio);

        if (plan.isSubject || plan.daysFound.length >= 2 || (inference.route === 'study_plan' && plan.isRecurring)) {
          const area = /\b(gym|workout|run|yoga|health)\b/i.test(low) ? 'Wellness' : 'Study';
          const proj = ensureProject(state, plan.cleanSubject, area);

          const offsetsSet = new Set();
          if (plan.includeToday) offsetsSet.add(0);
          plan.daysFound.forEach(dow => offsetsSet.add(nextOffsetForWeekday(dow)));
          if (offsetsSet.size === 0) offsetsSet.add(0);
          const offsets = Array.from(offsetsSet).sort((a, b) => a - b);

          const startHour = plan.parsedNLP.hour !== null ? plan.parsedNLP.hour : 9;
          const startMin = plan.parsedNLP.minute || 0;
          const createdIds = [];

          offsets.forEach(off => {
            if (dur >= 240) {
              const half = Math.round(dur / 2);
              const t1 = {
                id: S().uid('tsk'),
                title: `${plan.cleanTitle} (Morning Block)`,
                notes: `Balanced Morning block under ${proj.name}.`,
                duration: half,
                actualMinutes: 0,
                weight: NLP().suggestWeight(half, prio),
                priority: prio,
                category: 'task',
                tags: [plan.cleanSubject.toLowerCase().replace(/\s+/g, '-')],
                projectId: proj.id,
                goalId: '',
                dueDate: '',
                scheduledAt: S().isoAtHour(off, startHour, startMin),
                locked: false,
                recurrence: plan.isRecurring ? 'weekly' : 'none',
                blockedBy: '',
                assignee: 'Me',
                subtasks: [],
                completed: false,
                completedAt: null,
                order: state.tasks.length
              };
              const t2 = {
                id: S().uid('tsk'),
                title: `${plan.cleanTitle} (Afternoon Block)`,
                notes: `Balanced Afternoon block under ${proj.name}.`,
                duration: dur - half,
                actualMinutes: 0,
                weight: NLP().suggestWeight(dur - half, prio),
                priority: prio,
                category: 'task',
                tags: [plan.cleanSubject.toLowerCase().replace(/\s+/g, '-')],
                projectId: proj.id,
                goalId: '',
                dueDate: '',
                scheduledAt: S().isoAtHour(off, Math.max(startHour + 5, 14), 0),
                locked: false,
                recurrence: plan.isRecurring ? 'weekly' : 'none',
                blockedBy: '',
                assignee: 'Me',
                subtasks: [],
                completed: false,
                completedAt: null,
                order: state.tasks.length + 1
              };
              state.tasks.unshift(t2, t1);
              createdIds.push(t1.id, t2.id);
            } else {
              const t = {
                id: S().uid('tsk'),
                title: plan.cleanTitle,
                notes: `Scheduled in ${proj.name} study plan.`,
                duration: dur,
                actualMinutes: 0,
                weight,
                priority: prio,
                category: 'task',
                tags: [plan.cleanSubject.toLowerCase().replace(/\s+/g, '-')],
                projectId: proj.id,
                goalId: '',
                dueDate: '',
                scheduledAt: S().isoAtHour(off, startHour, startMin),
                locked: false,
                recurrence: plan.isRecurring ? 'weekly' : 'none',
                blockedBy: '',
                assignee: 'Me',
                subtasks: [],
                completed: false,
                completedAt: null,
                order: state.tasks.length
              };
              state.tasks.unshift(t);
              createdIds.push(t.id);
            }
          });

          S().saveState();
          remember({ lastTaskId: createdIds[0] || null, lastProjectId: proj.id });
          refreshAllViews();

          const dayLabels = offsets.map(off => {
            if (off === 0) return 'Today';
            const d = new Date();
            d.setDate(d.getDate() + off);
            return DAY_SHORT[d.getDay()];
          });
          const energyToday = NLP().computeDailyEnergy(state, S().todayISO(0));
          const overloadNote = dur >= 360
            ? ` Split into Morning + Afternoon Calendar blocks (Today's Energy: ${energyToday.pct}%).`
            : '';

          reply = `Added **${plan.cleanTitle}** to Project **${proj.name}** (${area}) & scheduled on **Calendar** for **${dayLabels.join(', ')}** (${Math.round(dur / 60 * 10) / 10}h/day).${overloadNote}`;
          actionChip = dur >= 360
            ? {
                label: '⚖️ Rebalance to 4h/day',
                fn: () => {
                  const st = S().getState();
                  st.tasks.forEach(t => { if (createdIds.includes(t.id)) { t.duration = 120; t.weight = 'heavy'; } });
                  S().saveState();
                  refreshAllViews();
                  FX().notify('Rebalanced! 🌊', `${plan.cleanTitle} trimmed to 2×2h (4h/day).`);
                }
              }
            : { label: '📅 Open Calendar', fn: () => appAPI.navigate('calendar') };
          break;
        }

        const off = plan.parsedNLP.dateOffset ?? 0;
        const hr = plan.parsedNLP.hour ?? (plan.isDeadline ? 18 : 10);
        const hasExplicitTime = plan.parsedNLP.dateOffset !== null || plan.parsedNLP.hour !== null;
        const scheduledAt = (hasExplicitTime && !plan.isDeadline) ? S().isoAtHour(off, hr, plan.parsedNLP.minute || 0) : '';
        const dueDate = plan.isDeadline ? S().isoAtHour(off || 1, hr, plan.parsedNLP.minute || 0) : (hasExplicitTime ? S().isoAtHour(off, Math.max(hr + 2, 18), 0) : '');

        const task = {
          id: S().uid('tsk'),
          title: plan.cleanTitle,
          notes: 'Created by FlowState Mini-AI',
          duration: dur,
          actualMinutes: 0,
          weight,
          priority: prio,
          category: plan.isDeadline ? 'assignment' : 'task',
          tags: plan.parsedNLP.tags || [],
          projectId: state.projects[0]?.id || '',
          goalId: '',
          dueDate,
          scheduledAt,
          locked: false,
          recurrence: plan.isRecurring ? 'weekly' : 'none',
          blockedBy: '',
          assignee: 'Me',
          subtasks: [],
          completed: false,
          completedAt: null,
          order: state.tasks.length
        };
        state.tasks.unshift(task);
        S().saveState();
        remember({ lastTaskId: task.id });
        refreshAllViews();

        const energy = NLP().computeDailyEnergy(state, S().todayISO(0));
        const whereText = plan.isDeadline
          ? `added to **Deadlines** (due ${dueDate.slice(0, 10)})`
          : scheduledAt
            ? `time-blocked on **Calendar** (${scheduledAt.slice(0, 10)} ${Sched().formatTimeLabel(scheduledAt)})`
            : 'added to **Today Tasks**';
        reply = `Added **"${task.title}"** (${dur}m · ${weight}) — ${whereText}. Life Energy: **${energy.pct}%**.`;
        actionChip = plan.isDeadline
          ? { label: '⏳ View Deadlines', fn: () => appAPI.navigate('deadlines') }
          : scheduledAt
            ? { label: '📅 Open Calendar', fn: () => appAPI.navigate('calendar') }
            : { label: '✨ Draft My Day', fn: () => document.getElementById('btnAutoDraftPlan')?.click() };
        break;
      }

      case 'complete_task': {
        const open = state.tasks.filter(t => !t.completed);
        const match = resolveTaskTarget(open, normPrompt) || open[0];
        if (!match) {
          reply = 'All your tasks are already completed! Enjoy the calm ✨';
        } else {
          match.completed = true;
          match.completedAt = new Date().toISOString();
          S().recordActiveToday();
          S().unlockBadge('first_flow');
          S().saveState();
          FX().playChime();
          FX().launchConfetti();
          refreshAllViews();
          reply = `Marked **"${match.title}"** complete ✓ — Momentum nourished!`;
        }
        break;
      }

      case 'schedule_plan': {
        if (low.includes('undo') || low.includes('revert')) {
          const ok = Sched().undoLastSchedule(state);
          refreshAllViews();
          reply = ok ? 'Reverted your last schedule change ↩️.' : 'Nothing to undo yet — schedule looks untouched.';
        } else if (low.includes('spread') || low.includes('overload') || low.includes('lighten') || low.includes('tomorrow')) {
          const proposals = Sched().spreadOverloadedDay(state);
          if (proposals.length) {
            Sched().applyProposals(state, proposals);
            refreshAllViews();
            reply = `Spread **${proposals.length}** lower-urgency task(s) to tomorrow morning to protect your energy balance 🌊.`;
          } else {
            reply = 'Your day already looks balanced or remaining tasks are locked 🔒.';
          }
        } else {
          const proposals = Sched().generateDraftPlan(state);
          if (proposals.length) {
            Sched().applyProposals(state, proposals);
            refreshAllViews();
            reply = `Auto-scheduled **${proposals.length}** task(s) into your best open Calendar slots 🧠.`;
            actionChip = { label: '📅 View Timeline', fn: () => appAPI.navigate('calendar') };
          } else {
            reply = 'All open tasks are already scheduled or locked!';
          }
        }
        break;
      }

      case 'start_focus': {
        const open = state.tasks.filter(t => !t.completed);
        const match = resolveTaskTarget(open, normPrompt);
        if (match) remember({ lastTaskId: match.id });
        appAPI.navigate('focus');
        if (low.includes('deep')) document.querySelector('[data-focusmode="deep"]')?.click();
        else if (low.includes('stopwatch')) document.querySelector('[data-focusmode="stopwatch"]')?.click();
        else document.querySelector('[data-focusmode="pomodoro"]')?.click();
        if (match) {
          const sel = document.getElementById('focusTaskSelect');
          if (sel) sel.value = match.id;
        }
        if (low.includes('rain')) document.querySelector('[data-sound="rain"]')?.click();
        document.getElementById('btnFocusStart')?.click();
        reply = `Started Focus timer${match ? ` linked to **"${match.title}"**` : ''} 🎯.`;
        break;
      }

      case 'start_meditate': {
        const mins = low.includes('10') ? 10 : low.includes('5') ? 5 : 2;
        appAPI.navigate('meditate');
        document.querySelector(`[data-medmins="${mins}"]`)?.click();
        document.getElementById('btnMeditateStart')?.click();
        const boost = mins >= 10 ? 15 : mins >= 5 ? 10 : 5;
        reply = `Started a **${mins}-minute** guided breathing session 🪷 (restores **+${boost}%** Life Energy).`;
        break;
      }

      case 'habit_manage': {
        const isCreate = /\b(create|add|new|track)\b/.test(low);
        if (isCreate) {
          const rawHab = stripCommandVerbs(normPrompt, ['create a new habit', 'create habit', 'add daily habit', 'add habit', 'new habit', 'track new habit', 'track habit']);
          const parsed = NLP().parseTaskInput(rawHab);
          const routine = low.includes('evening') || low.includes('bed') || low.includes('night') ? 'evening' : low.includes('afternoon') ? 'afternoon' : 'morning';
          state.habits.push({
            id: S().uid('hab'),
            title: parsed.title || rawHab || 'Daily Mindful Habit',
            routine,
            frequency: 'daily',
            timeSlot: parsed.hour !== null ? `${String(parsed.hour).padStart(2, '0')}:00` : (routine === 'morning' ? '08:00' : '20:00'),
            duration: parsed.duration || 15,
            goalId: '',
            completions: []
          });
          S().saveState();
          remember({ lastTaskId: createdIds[0] || null, lastProjectId: proj.id });
          refreshAllViews();
          appAPI.navigate('habits');
          reply = `Created habit **"${parsed.title || rawHab}"** in your ${routine} routine 🌱.`;
        } else {
          const match = fuzzyMatchItem(state.habits, normPrompt, 'title') || state.habits[0];
          if (match) {
            appAPI.toggleHabitToday(match.id);
            reply = `Checked in habit **"${match.title}"** for today 🌱.`;
          } else {
            appAPI.navigate('habits');
            reply = 'Opened your Habit Tracker!';
          }
        }
        break;
      }

      case 'goal_manage': {
        if (low.includes('project')) {
          const collabSplit = normPrompt.split(/\bwith\b/i);
          const name = stripCommandVerbs(collabSplit[0], ['create shared project', 'create project', 'add project', 'new project']);
          const collabs = collabSplit[1] ? collabSplit[1].split(',').map(s => s.trim()).filter(Boolean) : [];
          if (name && !/^(view|open|check)/.test(low)) {
            const p = ensureProject(state, name, 'Work');
            if (collabs.length) p.collaborators = collabs;
            S().saveState();
            reply = `Created project **"${p.name}"**${collabs.length ? ` shared with **${collabs.join(', ')}**` : ''} 🗂️.`;
          } else {
            reply = 'Opened your Projects & Areas.';
          }
        } else {
          const msSplit = normPrompt.split(/\bwith\s+milestones?\b/i);
          const name = stripCommandVerbs(msSplit[0], ['set long term goal', 'create goal', 'add new goal', 'add goal', 'new goal', 'make a goal', 'start new goal']);
          const milestones = msSplit[1]
            ? msSplit[1].split(',').map(s => s.trim()).filter(Boolean).map(title => ({ title, done: false }))
            : [{ title: 'First milestone', done: false }];
          if (name && !/^(view|open|check)/.test(low)) {
            state.goals.push({ id: S().uid('goal'), title: name, area: 'Personal', milestones });
            S().saveState();
            reply = `Created long-term goal **"${name}"** with ${milestones.length} milestone(s) 🏔️.`;
          } else {
            reply = 'Opened your Goals & Milestones.';
          }
        }
        appAPI.navigate('goals');
        refreshAllViews();
        break;
      }

      case 'navigate_view': {
        if (low.includes('deadline') || low.includes('countdown')) { appAPI.navigate('deadlines'); reply = 'Opened live Deadlines countdowns ⏳.'; }
        else if (low.includes('calendar') || low.includes('week') || low.includes('month') || low.includes('timeline')) {
          appAPI.navigate('calendar');
          if (low.includes('week')) document.querySelector('[data-calmode="week"]')?.click();
          else if (low.includes('month')) document.querySelector('[data-calmode="month"]')?.click();
          else if (low.includes('timeline')) document.querySelector('[data-calmode="timeline"]')?.click();
          reply = 'Opened Calendar view 📅.';
        } else if (low.includes('recap')) { document.getElementById('btnWeeklyRecap')?.click(); reply = 'Opened your Weekly Recap 🎉.'; }
        else if (low.includes('backlog')) { document.getElementById('btnBacklogReview')?.click(); reply = 'Opened Backlog Review 📦.'; }
        else if (low.includes('ritual')) { document.getElementById('btnGuidedRitual')?.click(); reply = 'Opened Guided Daily Ritual 🧭.'; }
        else if (low.includes('ui world') || low.includes('worlds')) {
          document.getElementById('btnSettings')?.click();
          document.querySelector('[data-settingstab="uiworlds"]')?.click();
          reply = 'Opened UI Worlds tab 🕹️.';
        }
        else if (low.includes('preference') || low.includes('theme')) {
          document.getElementById('btnSettings')?.click();
          document.querySelector('[data-settingstab="preferences"]')?.click();
          reply = 'Opened Preferences & Themes 🎨.';
        }
        else if (low.includes('setting')) { document.getElementById('btnSettings')?.click(); reply = 'Opened Settings & Blueprints ⚙️.'; }
        else if (low.includes('stat') || low.includes('analytic') || low.includes('insight') || low.includes('badge')) { appAPI.navigate('stats'); reply = 'Opened Productivity Analytics & Insights 📊.'; }
        else if (low.includes('habit')) { appAPI.navigate('habits'); reply = 'Opened Habit Tracker 🌱.'; }
        else if (low.includes('goal')) { appAPI.navigate('goals'); reply = 'Opened Goals & Projects 🏔️.'; }
        else { appAPI.navigate('home'); reply = 'Back on your Home dashboard ⚡.'; }
        break;
      }

      case 'adjust_energy': {
        const hrsMatch = low.match(/(\d+(?:\.\d+)?)\s*(?:h|hr|hrs|hour|hours)/);
        if (hrsMatch) {
          const hrs = Math.max(2, Math.min(14, parseFloat(hrsMatch[1])));
          state.settings.dailyCapacityMins = Math.round(hrs * 60);
          S().saveState();
          refreshAllViews();
          reply = `Updated your daily Life Energy capacity to **${hrs} hours** 🌊.`;
        } else if (low.includes('orca') || (low.includes('black') && low.includes('white'))) {
          state.settings.theme = 'orca'; S().saveState();
          reply = 'Switched to **Classic B&W Orca** theme 🐋!';
        } else if (low.includes('velvet') || (low.includes('purple') && low.includes('black'))) {
          state.settings.theme = 'velvet'; S().saveState();
          reply = 'Switched to **Purple & Black** theme 🔮!';
        } else if (low.includes('honey') || low.includes('bee') || (low.includes('brown') && low.includes('yellow'))) {
          state.settings.theme = 'honeybee'; S().saveState();
          reply = 'Switched to **Honey Bee (Brown & Yellow)** theme 🐝!';
        } else if (low.includes('grey') || low.includes('gray')) {
          state.settings.theme = 'greyviolet'; S().saveState();
          reply = 'Switched to **Grey & Purple** aesthetic 🌫️!';
        } else if (low.includes('meadow') || (low.includes('green') && low.includes('yellow'))) {
          state.settings.theme = 'meadow'; S().saveState();
          reply = 'Switched to **Green & Yellow Meadow** theme 🌿!';
        } else if (low.includes('pastel') || low.includes('untitled paint')) {
          state.settings.theme = 'pastelpaint'; S().saveState();
          reply = 'Switched to **Pastel Pixel Paint** UI World 🌸!';
        } else if (low.includes('pixel concept') || low.includes('sky pixel') || low.includes('pixelconcept')) {
          state.settings.theme = 'pixelconcept'; S().saveState();
          reply = 'Switched to **Sky Pixel Arcade** UI World ☁️!';
        } else if (low.includes('olive') || low.includes('lcd') || low.includes('retro ui')) {
          state.settings.theme = 'olivelcd'; S().saveState();
          reply = 'Switched to **Olive LCD Retro** UI World 📟!';
        } else if (low.includes('retro computer') || low.includes('retro os') || low.includes('poot os') || low.includes('retroos') || low.includes('pixel')) {
          state.settings.theme = 'retroos'; S().saveState();
          reply = 'Switched to **Retro Computer OS** desktop mode 🖥️!';
        } else if (low.includes('retro')) {
          state.settings.theme = 'retro'; S().saveState();
          reply = 'Switched to **Retro Groove** theme 📼!';
        } else if (low.includes('dark')) {
          state.settings.theme = 'dark'; S().saveState();
          reply = 'Switched to Dark Mode 🌙.';
        } else if (low.includes('light') || low.includes('cream')) {
          state.settings.theme = 'light'; S().saveState();
          reply = 'Switched to Editorial Cream ☀️.';
        } else if (low.includes('guided')) {
          state.settings.planningMode = 'guided'; S().saveState();
          reply = 'Switched to Guided Mode 🧭.';
        } else if (low.includes('quick')) {
          state.settings.planningMode = 'quick'; S().saveState();
          reply = 'Switched to Quick Mode ✨.';
        } else if (low.includes('student') || low.includes('professional') || low.includes('personal')) {
          const tpl = low.includes('student') ? 'student' : low.includes('personal') ? 'personal' : 'professional';
          S().applyBlueprint(tpl, true);
          appAPI.navigate('home');
          reply = `Loaded the **${tpl}** blueprint ✨.`;
        } else {
          document.getElementById('btnThemeToggle')?.click();
          reply = 'Toggled theme appearance!';
        }
        break;
      }

      case 'recommend_next':
      default: {
        const today = S().todayISO(0);
        const energy = NLP().computeDailyEnergy(state, today);
        const open = state.tasks.filter(t => !t.completed);
        const topTask = [...open].sort((a, b) => {
          const sc = { urgent: 4, high: 3, medium: 2, low: 1 };
          return (sc[b.priority] || 2) - (sc[a.priority] || 2);
        })[0];

        if (energy.overloaded) {
          reply = `Your Life Energy is at **${energy.pct}%** 🌊 — want me to spread lighter tasks to tomorrow or start a 2m breathing reset?`;
          actionChip = { label: '🌊 Spread Out Day', fn: () => document.getElementById('btnSpreadDay')?.click() };
        } else if (topTask) {
          reply = `You're at **${energy.pct}%** Energy. Best next move: **"${topTask.title}"** (${topTask.duration || 30}m · ${topTask.priority} priority).`;
          actionChip = { label: '🎯 Focus Now', fn: () => appAPI.focusOnTask(topTask.id) };
        } else {
          reply = 'Your plate is clear! Great moment for a 5m meditation or setting a new weekly goal 🪷.';
        }
        break;
      }
    }

    return { inference, reply, actionChip };
  }

  function getModelStats() {
    loadOnlineTuning();
    const im = global.FS.AIWeights?.intentModel;
    const dm = global.FS.AIWeights?.durationModel;
    return {
      name: global.FS.AIWeights?.modelName || 'FlowState-MiniNet-v2',
      params: im ? im.paramCount : 0,
      valAccuracy: im ? Math.round(im.valAccuracy * 100) : 0,
      durMae: dm ? dm.maeMins : 0,
      onlineUpdates: onlineUpdatesCount
    };
  }

  global.FS.AI = {
    normalizePrompt,
    extractStructuredPlan,
    inferIntent,
    predictDuration,
    onlineLearnDuration,
    executeCommand,
    getModelStats
  };
})(window);
