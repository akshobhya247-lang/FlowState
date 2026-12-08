/**
 * FlowState — State Store, Persistence & Ready-Made Blueprints
 * LocalStorage-backed single source of truth with JSON export/import.
 */
(function (global) {
  'use strict';

  const STORAGE_KEY = 'flowstate_os_v1';
  const SCHEMA_VERSION = 2;

  const sanitizeHexColor = (val, fallback = '#2f6f62') =>
    (typeof val === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(val.trim())) ? val.trim() : fallback;

  const clampNum = (val, min, max, fallback) => {
    const n = Number(val);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
  };

  const uid = (prefix = 'id') => `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;

  const todayISO = (offsetDays = 0) => {
    const d = new Date();
    d.setDate(d.getDate() + offsetDays);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  };

  const isoAtHour = (offsetDays, hour, minute = 0) => {
    const d = new Date();
    d.setDate(d.getDate() + offsetDays);
    d.setHours(hour, minute, 0, 0);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    const hh = String(hour).padStart(2, '0');
    const mm = String(minute).padStart(2, '0');
    return `${y}-${m}-${day}T${hh}:${mm}`;
  };

  const BADGE_CATALOG = [
    { id: 'first_flow', icon: '🌱', title: 'First Flow', desc: 'Complete your first task in FlowState' },
    { id: 'energy_balancer', icon: '🌊', title: 'Energy Balancer', desc: 'Keep a planned day under 85% energy capacity' },
    { id: 'deep_diver', icon: '🎯', title: 'Deep Diver', desc: 'Log at least 1 Pomodoro / Focus session' },
    { id: 'mindful_recharge', icon: '🪷', title: 'Mindful Recharge', desc: 'Restore energy with a meditation session' },
    { id: 'habit_spark', icon: '✨', title: 'Habit Spark', desc: 'Complete 3 habits in a single day' },
    { id: 'deadline_tamer', icon: '⏳', title: 'Deadline Tamer', desc: 'Finish an assignment/deadline ahead of time' },
    { id: 'planner_pro', icon: '🧠', title: 'Smart Planner', desc: 'Approve an Intelligent Scheduler draft plan' },
    { id: 'streak_3', icon: '🔥', title: '3-Day Momentum', desc: 'Reach a 3-day active momentum streak' }
  ];

  function createBlueprintData(templateName = 'professional') {
    const t0 = todayISO(0);
    const tMinus1 = todayISO(-1);
    const tMinus2 = todayISO(-2);

    const baseSettings = {
      schemaVersion: SCHEMA_VERSION,
      theme: 'light',
      customBoxColor: '',
      customAccentColor: '',
      customBgColor: '',
      homeLayout: 'split',
      density: 'cozy',
      radius: 'rounded',
      boxStyle: 'matte',
      dailyCapacityMins: 480,
      planningMode: 'quick', // 'quick' | 'guided'
      reducedMotion: false,
      gamificationEnabled: true,
      quietStart: '22:00',
      quietEnd: '07:30',
      browserNotifs: false,
      onboardingSeen: false,
      activeTemplate: templateName
    };

    if (templateName === 'clean') {
      return {
        settings: baseSettings,
        areas: ['Personal', 'Work'],
        projects: [
          { id: 'proj_inbox', name: 'General Flow', area: 'Personal', color: '#0ea5e9', collaborators: [] }
        ],
        goals: [
          { id: 'goal_1', title: 'Build Calm Daily Momentum', area: 'Personal', milestones: [{ title: 'Plan 3 balanced days', done: false }] }
        ],
        tasks: [
          {
            id: uid('tsk'),
            title: 'Explore FlowState Energy Meter & add your first real task',
            notes: 'Try typing "Read chapter 3 tomorrow 4pm 45m !high #focus" in the Quick Add bar!',
            duration: 30,
            actualMinutes: 0,
            weight: 'light',
            priority: 'medium',
            category: 'task',
            tags: ['welcome'],
            projectId: 'proj_inbox',
            goalId: 'goal_1',
            dueDate: isoAtHour(1, 18, 0),
            scheduledAt: isoAtHour(0, 10, 0),
            locked: false,
            recurrence: 'none',
            blockedBy: '',
            assignee: 'Me',
            subtasks: [
              { id: uid('sub'), title: 'Check the Time Cost Preview while typing', done: false },
              { id: uid('sub'), title: 'Try Draft My Day in the Intelligent Scheduler', done: false }
            ],
            completed: false,
            completedAt: null,
            order: 0
          }
        ],
        habits: [
          {
            id: uid('hab'),
            title: 'Morning Glass of Water',
            routine: 'morning',
            frequency: 'daily',
            timeSlot: '08:00',
            duration: 10,
            goalId: 'goal_1',
            completions: [tMinus1]
          }
        ],
        focusSessions: [],
        meditations: [],
        externalEvents: [],
        durationHistory: {},
        energyRestoredByDate: {},
        unlockedBadges: [],
        scheduleUndoStack: [],
        streakDays: 1,
        lastActiveDate: t0
      };
    }

    if (templateName === 'student') {
      return {
        settings: baseSettings,
        areas: ['Study', 'Personal', 'Wellness'],
        projects: [
          { id: 'proj_cs', name: 'Algorithms & Systems', area: 'Study', color: '#6366f1', collaborators: ['Maya'] },
          { id: 'proj_lit', name: 'Research Writing', area: 'Study', color: '#0ea5e9', collaborators: [] },
          { id: 'proj_life', name: 'Campus & Life', area: 'Personal', color: '#10b981', collaborators: [] }
        ],
        goals: [
          {
            id: 'goal_sem',
            title: 'Ace Midterms Without All-Nighters',
            area: 'Study',
            milestones: [
              { title: 'Finish Systems Lab', done: true },
              { title: 'Submit Ethics Essay Draft', done: false },
              { title: 'Complete 4 spaced-repetition reviews', done: false }
            ]
          },
          {
            id: 'goal_well',
            title: 'Sleep 7.5h & Stay Grounded',
            area: 'Wellness',
            milestones: [
              { title: '5 mindful resets this week', done: false }
            ]
          }
        ],
        tasks: [
          {
            id: 'tsk_essay',
            title: 'Draft Ethics Essay Introduction & Thesis',
            notes: 'Cite 3 peer-reviewed sources from seminar notes.',
            duration: 90,
            actualMinutes: 0,
            weight: 'heavy',
            priority: 'urgent',
            category: 'assignment',
            tags: ['writing', 'midterm'],
            projectId: 'proj_lit',
            goalId: 'goal_sem',
            dueDate: isoAtHour(0, 21, 0),
            scheduledAt: isoAtHour(0, 9, 30),
            locked: true,
            recurrence: 'none',
            blockedBy: '',
            assignee: 'Me',
            subtasks: [
              { id: uid('sub'), title: 'Outline 3 key arguments', done: true },
              { id: uid('sub'), title: 'Write 600-word opening draft', done: false }
            ],
            completed: false,
            completedAt: null,
            order: 0
          },
          {
            id: 'tsk_algo',
            title: 'Practice Dynamic Programming Problem Set #4',
            notes: 'Focus on memoization transitions.',
            duration: 60,
            actualMinutes: 0,
            weight: 'medium',
            priority: 'high',
            category: 'assignment',
            tags: ['cs', 'study'],
            projectId: 'proj_cs',
            goalId: 'goal_sem',
            dueDate: isoAtHour(2, 17, 0),
            scheduledAt: isoAtHour(0, 14, 0),
            locked: false,
            recurrence: 'none',
            blockedBy: '',
            assignee: 'Me, Maya',
            subtasks: [],
            completed: false,
            completedAt: null,
            order: 1
          },
          {
            id: 'tsk_flash',
            title: 'Anki Spaced Repetition Review',
            notes: 'Quick review between lectures.',
            duration: 25,
            actualMinutes: 0,
            weight: 'light',
            priority: 'medium',
            category: 'task',
            tags: ['memory'],
            projectId: 'proj_cs',
            goalId: 'goal_sem',
            dueDate: isoAtHour(0, 23, 0),
            scheduledAt: '',
            locked: false,
            recurrence: 'daily',
            blockedBy: '',
            assignee: 'Me',
            subtasks: [],
            completed: false,
            completedAt: null,
            order: 2
          },
          {
            id: 'tsk_backlog',
            title: 'Organize lab notes folder (from yesterday)',
            notes: 'Gentle backlog item ready for review.',
            duration: 20,
            actualMinutes: 0,
            weight: 'light',
            priority: 'low',
            category: 'task',
            tags: ['admin'],
            projectId: 'proj_life',
            goalId: '',
            dueDate: isoAtHour(-1, 18, 0),
            scheduledAt: '',
            locked: false,
            recurrence: 'none',
            blockedBy: '',
            assignee: 'Me',
            subtasks: [],
            completed: false,
            completedAt: null,
            order: 3
          }
        ],
        habits: [
          { id: uid('hab'), title: '25m Focused Study Warmup', routine: 'morning', frequency: 'daily', timeSlot: '08:30', duration: 25, goalId: 'goal_sem', completions: [tMinus2, tMinus1] },
          { id: uid('hab'), title: 'Screen-Free Wind-Down', routine: 'evening', frequency: 'daily', timeSlot: '21:30', duration: 20, goalId: 'goal_well', completions: [tMinus1] }
        ],
        focusSessions: [
          { id: uid('foc'), taskId: 'tsk_essay', taskTitle: 'Draft Ethics Essay Introduction & Thesis', tag: 'writing', plannedMins: 25, actualMins: 32, date: tMinus1, hour: 10 },
          { id: uid('foc'), taskId: 'tsk_algo', taskTitle: 'Practice Dynamic Programming Problem Set #4', tag: 'study', plannedMins: 50, actualMins: 55, date: tMinus2, hour: 11 }
        ],
        meditations: [
          { id: uid('med'), mins: 5, restoredPct: 10, date: tMinus1 }
        ],
        externalEvents: [
          { id: 'ext_1', title: 'CS Lecture: Graph Algorithms', start: isoAtHour(0, 11, 0), duration: 60 }
        ],
        durationHistory: {
          writing: { plannedTotal: 25, actualTotal: 32, count: 1 },
          study: { plannedTotal: 50, actualTotal: 55, count: 1 }
        },
        energyRestoredByDate: {},
        unlockedBadges: ['deep_diver'],
        scheduleUndoStack: [],
        streakDays: 2,
        lastActiveDate: t0
      };
    }

    if (templateName === 'personal') {
      return {
        settings: baseSettings,
        areas: ['Personal', 'Wellness', 'Home'],
        projects: [
          { id: 'proj_home', name: 'Home & Sanctuary', area: 'Home', color: '#14b8a6', collaborators: [] },
          { id: 'proj_growth', name: 'Creative & Reading', area: 'Personal', color: '#a78bfa', collaborators: [] }
        ],
        goals: [
          {
            id: 'goal_calm',
            title: 'Create a Calm, Clutter-Free Week',
            area: 'Home',
            milestones: [
              { title: 'Reset workspace', done: true },
              { title: 'Meal prep for 3 days', done: false }
            ]
          }
        ],
        tasks: [
          {
            id: uid('tsk'),
            title: 'Weekly grocery plan & fresh produce run',
            notes: 'Keep it simple: 3 dinners + smoothie greens.',
            duration: 45,
            actualMinutes: 0,
            weight: 'medium',
            priority: 'medium',
            category: 'personal',
            tags: ['errands'],
            projectId: 'proj_home',
            goalId: 'goal_calm',
            dueDate: isoAtHour(0, 19, 0),
            scheduledAt: isoAtHour(0, 17, 0),
            locked: false,
            recurrence: 'weekly',
            blockedBy: '',
            assignee: 'Me',
            subtasks: [{ id: uid('sub'), title: 'Check pantry staples', done: false }],
            completed: false,
            completedAt: null,
            order: 0
          },
          {
            id: uid('tsk'),
            title: 'Read 25 pages of current book',
            notes: 'No phone nearby.',
            duration: 30,
            actualMinutes: 0,
            weight: 'light',
            priority: 'low',
            category: 'personal',
            tags: ['reading'],
            projectId: 'proj_growth',
            goalId: 'goal_calm',
            dueDate: isoAtHour(1, 21, 0),
            scheduledAt: '',
            locked: false,
            recurrence: 'daily',
            blockedBy: '',
            assignee: 'Me',
            subtasks: [],
            completed: false,
            completedAt: null,
            order: 1
          }
        ],
        habits: [
          { id: uid('hab'), title: '20m Mindful Walk', routine: 'morning', frequency: 'daily', timeSlot: '08:00', duration: 20, goalId: 'goal_calm', completions: [tMinus2, tMinus1] },
          { id: uid('hab'), title: 'Evening Gratitude Journal', routine: 'evening', frequency: 'daily', timeSlot: '21:00', duration: 10, goalId: 'goal_calm', completions: [tMinus1] }
        ],
        focusSessions: [],
        meditations: [{ id: uid('med'), mins: 5, restoredPct: 10, date: tMinus1 }],
        externalEvents: [],
        durationHistory: {},
        energyRestoredByDate: {},
        unlockedBadges: ['mindful_recharge'],
        scheduleUndoStack: [],
        streakDays: 2,
        lastActiveDate: t0
      };
    }

    // Default: 'professional' blueprint
    return {
      settings: baseSettings,
      areas: ['Work', 'Strategy', 'Wellness'],
      projects: [
        { id: 'proj_q4', name: 'Product Launch v2', area: 'Work', color: '#0ea5e9', collaborators: ['Alex', 'Priya'] },
        { id: 'proj_ops', name: 'Weekly Operations', area: 'Strategy', color: '#6366f1', collaborators: [] },
        { id: 'proj_well', name: 'Sustainable Energy', area: 'Wellness', color: '#10b981', collaborators: [] }
      ],
      goals: [
        {
          id: 'goal_launch',
          title: 'Ship FlowState Release Smoothly',
          area: 'Work',
          milestones: [
            { title: 'Architecture spec approved', done: true },
            { title: 'Finalize UX polish & QA', done: false },
            { title: 'Stakeholder demo ready', done: false }
          ]
        },
        {
          id: 'goal_health',
          title: 'Protect Peak Morning Focus Hours',
          area: 'Wellness',
          milestones: [
            { title: 'Keep daily energy under 85% 4x/week', done: false }
          ]
        }
      ],
      tasks: [
        {
          id: 'tsk_spec',
          title: 'Finalize Q4 Architecture Spec & Tradeoffs',
          notes: 'Lock morning deep work block — avoid meetings before 11 AM.',
          duration: 90,
          actualMinutes: 45,
          weight: 'heavy',
          priority: 'high',
          category: 'task',
          tags: ['deep-work', 'architecture'],
          projectId: 'proj_q4',
          goalId: 'goal_launch',
          dueDate: isoAtHour(1, 17, 0),
          scheduledAt: isoAtHour(0, 9, 30),
          locked: true,
          recurrence: 'none',
          blockedBy: '',
          assignee: 'Me, Alex',
          subtasks: [
            { id: uid('sub'), title: 'Review latency benchmarks', done: true },
            { id: uid('sub'), title: 'Write rollout checklist', done: false }
          ],
          completed: false,
          completedAt: null,
          order: 0
        },
        {
          id: 'tsk_deck',
          title: 'Prepare Stakeholder Demo Deck',
          notes: 'Blocked until Architecture Spec is finalized.',
          duration: 60,
          actualMinutes: 0,
          weight: 'medium',
          priority: 'urgent',
          category: 'assignment',
          tags: ['presentation'],
          projectId: 'proj_q4',
          goalId: 'goal_launch',
          dueDate: isoAtHour(0, 18, 0),
          scheduledAt: isoAtHour(0, 14, 0),
          locked: false,
          recurrence: 'none',
          blockedBy: '',
          assignee: 'Me',
          subtasks: [],
          completed: false,
          completedAt: null,
          order: 1
        },
        {
          id: 'tsk_inbox',
          title: 'Triage async team messages & PR reviews',
          notes: 'Batch communications into one calm 30m window.',
          duration: 30,
          actualMinutes: 0,
          weight: 'light',
          priority: 'medium',
          category: 'task',
          tags: ['comms'],
          projectId: 'proj_ops',
          goalId: 'goal_launch',
          dueDate: isoAtHour(0, 16, 30),
          scheduledAt: '',
          locked: false,
          recurrence: 'weekdays',
          blockedBy: '',
          assignee: 'Me, Priya',
          subtasks: [],
          completed: false,
          completedAt: null,
          order: 2
        },
        {
          id: 'tsk_retro',
          title: 'Clean up old sprint backlog tickets',
          notes: 'Carried over from yesterday — review or defer gently.',
          duration: 25,
          actualMinutes: 0,
          weight: 'light',
          priority: 'low',
          category: 'task',
          tags: ['ops'],
          projectId: 'proj_ops',
          goalId: '',
          dueDate: isoAtHour(-1, 17, 0),
          scheduledAt: '',
          locked: false,
          recurrence: 'none',
          blockedBy: '',
          assignee: 'Me',
          subtasks: [],
          completed: false,
          completedAt: null,
          order: 3
        }
      ],
      habits: [
        { id: uid('hab'), title: 'Morning Top-3 Intention', routine: 'morning', frequency: 'weekdays', timeSlot: '08:30', duration: 10, goalId: 'goal_health', completions: [tMinus2, tMinus1] },
        { id: uid('hab'), title: 'Midday Posture & Hydration Reset', routine: 'afternoon', frequency: 'daily', timeSlot: '13:00', duration: 10, goalId: 'goal_health', completions: [tMinus1] },
        { id: uid('hab'), title: 'Shutdown Ritual & Desk Clear', routine: 'evening', frequency: 'weekdays', timeSlot: '17:45', duration: 15, goalId: 'goal_health', completions: [tMinus2] }
      ],
      focusSessions: [
        { id: uid('foc'), taskId: 'tsk_spec', taskTitle: 'Finalize Q4 Architecture Spec & Tradeoffs', tag: 'deep-work', plannedMins: 30, actualMins: 42, date: tMinus1, hour: 10 },
        { id: uid('foc'), taskId: 'tsk_inbox', taskTitle: 'Triage async team messages', tag: 'comms', plannedMins: 25, actualMins: 24, date: tMinus2, hour: 15 }
      ],
      meditations: [
        { id: uid('med'), mins: 5, restoredPct: 10, date: tMinus1 }
      ],
      externalEvents: [
        { id: 'ext_sync', title: 'Team Design Sync (Imported)', start: isoAtHour(0, 11, 30), duration: 45 }
      ],
      durationHistory: {
        'deep-work': { plannedTotal: 30, actualTotal: 42, count: 1 },
        comms: { plannedTotal: 25, actualTotal: 24, count: 1 }
      },
      energyRestoredByDate: {},
      unlockedBadges: ['deep_diver', 'mindful_recharge'],
      scheduleUndoStack: [],
      streakDays: 2,
      lastActiveDate: t0
    };
  }

  function sanitizeState(raw) {
    const fallback = createBlueprintData('clean');
    const src = (raw && typeof raw === 'object') ? raw : {};
    const validArr = v => Array.isArray(v) ? v.filter(x => x && typeof x === 'object') : [];

    const projects = Array.isArray(src.projects)
      ? validArr(src.projects).map(p => ({
          ...p,
          id: typeof p.id === 'string' && p.id ? p.id : uid('prj'),
          name: String(p.name || 'Project').slice(0, 120),
          color: sanitizeHexColor(p.color, '#2f6f62')
        }))
      : fallback.projects;

    const tasks = Array.isArray(src.tasks)
      ? validArr(src.tasks).map((t, idx) => ({
          ...t,
          id: typeof t.id === 'string' && t.id ? t.id : uid('tsk'),
          title: String(t.title || 'Untitled Task').slice(0, 300),
          duration: clampNum(t.duration, 5, 480, 30),
          weight: ['light', 'medium', 'heavy'].includes(t.weight) ? t.weight : 'medium',
          priority: ['low', 'medium', 'high'].includes(t.priority) ? t.priority : 'medium',
          completed: !!t.completed,
          order: Number.isFinite(Number(t.order)) ? Number(t.order) : idx
        }))
      : fallback.tasks;

    const settingsSrc = (src.settings && typeof src.settings === 'object') ? src.settings : {};
    const settings = {
      ...fallback.settings,
      ...settingsSrc,
      schemaVersion: SCHEMA_VERSION,
      dailyCapacityMins: clampNum(settingsSrc.dailyCapacityMins, 120, 840, fallback.settings.dailyCapacityMins),
      customBoxColor: settingsSrc.customBoxColor ? sanitizeHexColor(settingsSrc.customBoxColor, '') : '',
      customAccentColor: settingsSrc.customAccentColor ? sanitizeHexColor(settingsSrc.customAccentColor, '') : '',
      customBgColor: settingsSrc.customBgColor ? sanitizeHexColor(settingsSrc.customBgColor, '') : ''
    };

    return {
      ...fallback,
      ...src,
      schemaVersion: SCHEMA_VERSION,
      settings,
      projects,
      tasks,
      goals: Array.isArray(src.goals) ? validArr(src.goals) : fallback.goals,
      habits: Array.isArray(src.habits) ? validArr(src.habits) : fallback.habits,
      focusSessions: Array.isArray(src.focusSessions) ? validArr(src.focusSessions) : fallback.focusSessions,
      meditations: Array.isArray(src.meditations) ? validArr(src.meditations) : fallback.meditations,
      externalEvents: Array.isArray(src.externalEvents) ? validArr(src.externalEvents) : [],
      durationHistory: (src.durationHistory && typeof src.durationHistory === 'object') ? src.durationHistory : {},
      energyRestoredByDate: (src.energyRestoredByDate && typeof src.energyRestoredByDate === 'object') ? src.energyRestoredByDate : {},
      unlockedBadges: Array.isArray(src.unlockedBadges) ? src.unlockedBadges.filter(x => typeof x === 'string') : [],
      scheduleUndoStack: Array.isArray(src.scheduleUndoStack) ? src.scheduleUndoStack.slice(-15) : [],
      streakDays: clampNum(src.streakDays, 0, 99999, 1)
    };
  }

  let state = loadState();

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          return sanitizeState(parsed);
        }
      }
    } catch (err) {
      console.warn('FlowState: Could not read localStorage, using fresh blueprint.', err);
    }
    return sanitizeState(createBlueprintData('professional'));
  }

  let diskSyncTimer = null;
  const ALL_KEYS = [
    'flowstate_os_v1',
    'flowstate_ui_v1',
    'flowstate_ai_chat_v1',
    'flowstate_ai_memory_v1',
    'flowstate_ai_online_v1'
  ];

  function syncToDisk() {
    if (typeof fetch !== 'function' || typeof location === 'undefined') return;
    if (!location.protocol.startsWith('http')) return;
    clearTimeout(diskSyncTimer);
    diskSyncTimer = setTimeout(() => {
      try {
        const bundle = {};
        ALL_KEYS.forEach(k => {
          const v = localStorage.getItem(k);
          if (v !== null) bundle[k] = v;
        });
        fetch('/api/state', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(bundle),
          keepalive: true
        }).catch(() => {});
      } catch (_) {}
    }, 200);
  }

  async function hydrateFromDisk() {
    if (typeof fetch !== 'function' || typeof location === 'undefined') return false;
    if (!location.protocol.startsWith('http')) return false;
    try {
      const res = await fetch('/api/state', { cache: 'no-store' });
      if (!res.ok) return false;
      const bundle = await res.json();
      if (!bundle || !bundle[STORAGE_KEY]) return false;

      const diskOS = JSON.parse(bundle[STORAGE_KEY]);
      const localRaw = localStorage.getItem(STORAGE_KEY);
      const localTime = localRaw ? Date.parse(JSON.parse(localRaw).lastSavedAt || 0) : 0;
      const diskTime = Date.parse(diskOS.lastSavedAt || 0);

      if (!localRaw || diskTime > localTime) {
        ALL_KEYS.forEach(k => {
          if (bundle[k]) localStorage.setItem(k, bundle[k]);
        });
        state = loadState();
        return true;
      }
    } catch (_) {}
    return false;
  }

  function saveState() {
    try {
      state.lastSavedAt = new Date().toISOString();
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      syncToDisk();
    } catch (err) {
      console.warn('FlowState: Could not persist to localStorage.', err);
    }
  }

  function clearPresetTasks() {
    state.tasks = [];
    state.externalEvents = [];
    state.scheduleUndoStack = [];
    state.settings.onboardingSeen = true;
    saveState();
    return state;
  }

  function getStorageSummary() {
    const keys = [
      { key: 'flowstate_os_v1', desc: 'Tasks, Projects, Habits, Goals, Focus & Themes' },
      { key: 'flowstate_ui_v1', desc: 'Active Screen & FlowAI Drawer State' },
      { key: 'flowstate_ai_chat_v1', desc: 'FlowAI Conversation History' },
      { key: 'flowstate_ai_memory_v1', desc: 'FlowAI Context Memory ("it" / "that")' },
      { key: 'flowstate_ai_online_v1', desc: 'Online-Tuned Duration Predictor Weights' }
    ];
    let totalBytes = 0;
    const details = keys.map(k => {
      let bytes = 0;
      try {
        const val = localStorage.getItem(k.key);
        bytes = val ? val.length * 2 : 0;
      } catch (_) {}
      totalBytes += bytes;
      return { ...k, bytes, active: bytes > 0 };
    });
    return {
      totalKB: +(totalBytes / 1024).toFixed(1),
      lastSavedAt: state.lastSavedAt || new Date().toISOString(),
      details
    };
  }

  function getState() {
    return state;
  }

  function getDatabaseHealth() {
    const summary = getStorageSummary();
    const warnings = [];
    const quotaPct = +Math.min(100, (summary.totalKB / 5120) * 100).toFixed(1);
    if (quotaPct > 75) warnings.push('LocalStorage usage exceeds 75% of 5 MB quota; consider exporting JSON.');
    if (!Array.isArray(state.tasks) || !Array.isArray(state.projects)) warnings.push('Core collection mismatch detected.');
    return {
      schemaVersion: state.schemaVersion || SCHEMA_VERSION,
      integrityOk: warnings.length === 0,
      warnings,
      sizeKB: summary.totalKB,
      quotaPct,
      lastSavedAt: summary.lastSavedAt,
      counts: {
        tasks: (state.tasks || []).length,
        projects: (state.projects || []).length,
        goals: (state.goals || []).length,
        habits: (state.habits || []).length,
        focusSessions: (state.focusSessions || []).length,
        meditations: (state.meditations || []).length
      }
    };
  }

  function replaceState(newState) {
    state = sanitizeState(newState);
    saveState();
  }

  function applyBlueprint(templateName, keepOnboardingSeen = true) {
    const prev = state.settings || {};
    const fresh = sanitizeState(createBlueprintData(templateName));
    fresh.settings.theme = prev.theme || 'light';
    fresh.settings.customBoxColor = prev.customBoxColor || '';
    fresh.settings.customAccentColor = prev.customAccentColor || '';
    fresh.settings.customBgColor = prev.customBgColor || '';
    fresh.settings.homeLayout = prev.homeLayout || 'split';
    fresh.settings.density = prev.density || 'cozy';
    fresh.settings.radius = prev.radius || 'rounded';
    fresh.settings.boxStyle = prev.boxStyle || 'matte';
    fresh.settings.reducedMotion = !!prev.reducedMotion;
    fresh.settings.onboardingSeen = keepOnboardingSeen;
    state = fresh;
    saveState();
    return state;
  }

  function unlockBadge(badgeId) {
    if (!state.unlockedBadges.includes(badgeId)) {
      state.unlockedBadges.push(badgeId);
      saveState();
      const meta = BADGE_CATALOG.find(b => b.id === badgeId);
      if (meta && global.FS && global.FS.notify) {
        global.FS.notify(`${meta.icon} Badge Unlocked: ${meta.title}`, meta.desc);
      }
    }
  }

  function recordActiveToday() {
    const today = todayISO(0);
    if (state.lastActiveDate !== today) {
      const yesterday = todayISO(-1);
      if (state.lastActiveDate === yesterday) {
        state.streakDays = (state.streakDays || 0) + 1;
      } else {
        // Gentle reset — never punishing
        state.streakDays = Math.max(1, state.streakDays ? 1 : 1);
      }
      state.lastActiveDate = today;
      if (state.streakDays >= 3) unlockBadge('streak_3');
      saveState();
    }
  }

  function isSameDay(isoStr, targetISO) {
    if (!isoStr) return false;
    return isoStr.slice(0, 10) === targetISO;
  }

  global.FS = global.FS || {};
  global.FS.State = {
    SCHEMA_VERSION,
    uid,
    todayISO,
    isoAtHour,
    isSameDay,
    sanitizeHexColor,
    sanitizeState,
    BADGE_CATALOG,
    getState,
    saveState,
    replaceState,
    syncToDisk,
    hydrateFromDisk,
    applyBlueprint,
    clearPresetTasks,
    getStorageSummary,
    getDatabaseHealth,
    unlockBadge,
    recordActiveToday
  };
})(window);
