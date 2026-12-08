/**
 * FlowState — Main App Bootstrapper, Router, Onboarding & Settings
 */
(function (global) {
  'use strict';

  const S = () => global.FS.State;
  const Core = () => global.FS.CoreViews;
  const Mod = () => global.FS.ModuleViews;
  const FX = () => global.FS.FX;

  const UI_STATE_KEY = 'flowstate_ui_v1';
  const AI_CHAT_KEY = 'flowstate_ai_chat_v1';
  let onboardStep = 0;
  let selectedTemplate = 'professional';

  function loadUIPrefs() {
    try {
      return JSON.parse(localStorage.getItem(UI_STATE_KEY) || '{}');
    } catch (_) {
      return {};
    }
  }

  function saveUIPrefs(patch) {
    try {
      const prev = loadUIPrefs();
      localStorage.setItem(UI_STATE_KEY, JSON.stringify({ ...prev, ...patch }));
    } catch (_) {}
  }

  function navigate(viewName, opts = {}) {
    document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
    const target = document.getElementById(`view-${viewName}`);
    if (target) target.classList.add('active');
    saveUIPrefs({ activeView: viewName });

    // Sync nav highlights (sub-views keep home/context clear)
    const primaryViews = ['home', 'calendar', 'focus', 'meditate', 'stats'];
    const navMatch = primaryViews.includes(viewName) ? viewName : '';
    document.querySelectorAll('.nav-item, .bottom-item, .retro-menu-item').forEach(btn => {
      const isMatch = btn.dataset.view === navMatch;
      btn.classList.toggle('active', isMatch);
      btn.setAttribute('aria-selected', String(isMatch));
    });

    if (viewName === 'home') Core().renderHome();
    else if (viewName === 'calendar') Core().renderCalendar();
    else if (viewName === 'focus') Mod().renderFocus();
    else if (viewName === 'meditate') Mod().renderMeditate();
    else if (viewName === 'stats') Mod().renderStats();
    else if (viewName === 'deadlines') Core().renderDeadlines();
    else if (viewName === 'habits') Mod().renderHabitsFull();
    else if (viewName === 'goals') Mod().renderGoalsAndProjects();

    if (!opts.skipScroll) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  function applyThemeAndPrefs() {
    const state = S().getState();
    const s = state.settings || {};
    const root = document.documentElement;
    const theme = s.theme || 'light';
    root.setAttribute('data-theme', theme);
    root.setAttribute('data-layout', s.homeLayout || 'split');
    root.setAttribute('data-density', s.density || 'cozy');
    root.setAttribute('data-radius', s.radius || 'rounded');
    root.setAttribute('data-boxstyle', s.boxStyle || 'matte');
    root.classList.toggle('reduced-motion', !!s.reducedMotion);

    // Custom Color Overrides
    if (s.customBoxColor) {
      root.setAttribute('data-custom-box', 'true');
      root.style.setProperty('--custom-box', s.customBoxColor);
    } else {
      root.removeAttribute('data-custom-box');
      root.style.removeProperty('--custom-box');
    }
    if (s.customAccentColor) {
      root.setAttribute('data-custom-accent', 'true');
      root.style.setProperty('--custom-accent', s.customAccentColor);
    } else {
      root.removeAttribute('data-custom-accent');
      root.style.removeProperty('--custom-accent');
    }
    if (s.customBgColor) {
      root.setAttribute('data-custom-bg', 'true');
      root.style.setProperty('--custom-bg', s.customBgColor);
    } else {
      root.removeAttribute('data-custom-bg');
      root.style.removeProperty('--custom-bg');
    }

    document.querySelectorAll('[data-theme-choice]').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.themeChoice === theme);
    });

    const icon = (theme === 'dark' || theme === 'velvet') ? '☀️' : '🌙';
    const b1 = document.getElementById('btnThemeToggle');
    const b2 = document.getElementById('btnMobileTheme');
    if (b1) b1.textContent = icon;
    if (b2) b2.textContent = icon;

    const isGuided = s.planningMode === 'guided';
    document.getElementById('modeBadgeIcon').textContent = isGuided ? '🧭' : '✨';
    document.getElementById('modeBadgeText').textContent = isGuided ? 'Guided Mode' : 'Quick Mode';
    document.getElementById('btnMobileMode').textContent = isGuided ? '🧭 Guided' : '✨ Quick';
  }

  function toggleTheme() {
    const state = S().getState();
    state.settings.theme = state.settings.theme === 'dark' ? 'light' : 'dark';
    S().saveState();
    applyThemeAndPrefs();
  }

  function togglePlanningMode() {
    const state = S().getState();
    state.settings.planningMode = state.settings.planningMode === 'guided' ? 'quick' : 'guided';
    S().saveState();
    applyThemeAndPrefs();
    FX().notify(
      state.settings.planningMode === 'guided' ? 'Guided Mode active 🧭' : 'Quick Mode active ✨',
      state.settings.planningMode === 'guided'
        ? 'Tap Daily Plan Ritual anytime for step-by-step guidance.'
        : 'Zero-friction capture and instant scheduling enabled.'
    );
  }

  // ONBOARDING WELCOME + LIVE 12-STEP SPOTLIGHT WALKTHROUGH
  const TOUR_STEPS = [
    {
      view: 'home',
      selector: '#energyCard',
      title: '🌊 Life Energy Meter',
      body: 'Every task consumes daily energy based on duration & weight (Light, Medium, Heavy). Above 80%, FlowState gently warns you and offers to Spread Out your day.'
    },
    {
      view: 'home',
      selector: '.momentum-card',
      title: '🌱 Momentum Meter & Streak',
      body: 'Completing tasks, habits, or focus blocks grows your plant and streak. Quiet days gently rest it — zero punishing HP loss.'
    },
    {
      view: 'home',
      selector: '.quick-add-card',
      title: '⏳ Quick Add + Time Cost Preview',
      body: 'Type natural language like "Write essay tomorrow 3pm 1h !high" (shortcut /) and watch the live Time Cost Preview calculate its exact energy cost before you commit.'
    },
    {
      view: 'home',
      selector: '.smart-bar',
      title: '🧠 Intelligent Scheduler ("Draft My Day")',
      body: 'Auto-places unscheduled tasks into open slots around meetings & habits, shows clear explanations for every change, and supports Lock 🔒 + Undo ↩️.'
    },
    {
      view: 'deadlines',
      selector: '#deadlinesGrid',
      title: '⏳ Live Deadline Countdowns',
      body: 'Deadlines are kept separate from work sessions! Timers tick live and shift Green → Amber → pulsing Red as due dates approach.'
    },
    {
      view: 'calendar',
      selector: '.calendar-workspace',
      title: '📅 Calendar & Drag-to-Block',
      body: 'Switch between Timeline, Day, Week & Month views. Drag any unscheduled task onto an hour slot to time-block it, or import .ics calendars.'
    },
    {
      view: 'focus',
      selector: '.focus-main-card',
      title: '🎯 Focus Timer & Duration Learning',
      body: 'Pomodoro (25/5), Deep Work (50/10), Custom & Stopwatch linked to your task — plus ambient rain/brown noise. FlowState learns actual durations to improve future estimates!'
    },
    {
      view: 'meditate',
      selector: '.meditate-card',
      title: '🪷 Mindful Breathing (+Energy Restore)',
      body: 'Guided 2, 5, or 10-minute breathing resets restore +5% to +15% Life Energy back into your Home gauge.'
    },
    {
      view: 'habits',
      selector: '#habitsFullGrid',
      title: '🌱 Connected Habit Tracker',
      body: 'Track daily/weekly routines with 7-day consistency dots. Habits reserve calendar slots and link directly to your long-term goals.'
    },
    {
      view: 'goals',
      selector: '.goals-projects-grid',
      title: '🏔️ Goals, Milestones & Projects',
      body: 'Connect daily tasks to multi-milestone long-term goals, Areas, dependencies, and optional collaborators.'
    },
    {
      view: 'stats',
      selector: '.stats-kpi-grid',
      title: '📊 Analytics & Actionable Insights',
      body: 'Tracks Completion Quality (not vanity counts), Deep Focus hours, stacked capsule charts, Weekly Recap, and plain-English insights explaining why patterns happen.'
    },
    {
      view: 'home',
      selector: '#btnFlowAiFab',
      title: '✨ FlowAI (Ctrl+K) & ⚙️ Preferences',
      body: 'Write anything in FlowAI ("add physics to study mon, tue, thu", "draft my day", "delete it") or open Settings ⚙️ → Preferences for 6 themes (Orca, Honey Bee, Retro) & custom layouts!'
    },
    {
      view: 'home',
      selector: '.quick-add-card',
      isFinal: true,
      title: '🚀 Ready to Create Your Own?',
      body: 'You saw where every feature lives! Want to remove the preset sample tasks now and start adding your own, or keep them to explore?'
    }
  ];

  let tourIndex = 0;

  function showOnboarding() {
    const state = S().getState();
    selectedTemplate = state.settings.activeTemplate || 'professional';
    document.querySelectorAll('.template-card').forEach(c => {
      c.classList.toggle('active', c.dataset.template === selectedTemplate);
    });
    document.getElementById('onboardingOverlay').classList.remove('hidden');
  }

  function startSpotlightTour(stepIdx = 0) {
    document.getElementById('onboardingOverlay').classList.add('hidden');
    tourIndex = Math.max(0, Math.min(TOUR_STEPS.length - 1, stepIdx));
    document.getElementById('tourSpotlightLayer').classList.remove('hidden');
    renderSpotlightStep();
  }

  function renderSpotlightStep() {
    const step = TOUR_STEPS[tourIndex];
    const activeViewEl = document.getElementById(`view-${step.view}`);
    if (!activeViewEl || !activeViewEl.classList.contains('active')) {
      navigate(step.view, { skipScroll: true });
    }

    const target = document.querySelector(step.selector) || document.body;
    if (target && target.scrollIntoView) {
      target.scrollIntoView({ behavior: 'auto', block: 'center' });
    }
    requestAnimationFrame(() => positionSpotlight(target, step));
  }

  function positionSpotlight(target, step) {
    const layer = document.getElementById('tourSpotlightLayer');
    if (layer.classList.contains('hidden')) return;

    const rect = target.getBoundingClientRect();
    const pad = 8;
    const hl = document.getElementById('tourHighlightBox');
    const pop = document.getElementById('tourPopover');
    const arrow = document.getElementById('tourArrow');

    const top = Math.max(6, rect.top - pad);
    const left = Math.max(6, rect.left - pad);
    const width = Math.min(window.innerWidth - 12, rect.width + pad * 2);
    const height = Math.min(window.innerHeight - 12, rect.height + pad * 2);

    hl.style.top = `${top}px`;
    hl.style.left = `${left}px`;
    hl.style.width = `${width}px`;
    hl.style.height = `${height}px`;

    document.getElementById('tourStepCounter').textContent = `Step ${tourIndex + 1} / ${TOUR_STEPS.length}`;
    document.getElementById('tourPopTitle').textContent = step.title;
    const bodyText = step.isFinal
      ? `You currently have ${S().getState().tasks.length} preset task(s) loaded. Remove them cleanly and create your own, or keep exploring!`
      : step.body;
    document.getElementById('tourPopBody').textContent = bodyText;

    document.getElementById('tourFinalBtns').classList.toggle('hidden', !step.isFinal);
    document.getElementById('tourNavRow').classList.toggle('hidden', !!step.isFinal);
    document.getElementById('btnTourPrev').classList.toggle('hidden', tourIndex === 0);

    // Smart popover placement (below target if space, else above, clamped in viewport)
    const popRect = pop.getBoundingClientRect();
    const spaceBelow = window.innerHeight - (rect.bottom + pad);
    const placeBelow = spaceBelow >= popRect.height + 22 || rect.top < popRect.height + 24;

    const popLeft = Math.max(12, Math.min(window.innerWidth - popRect.width - 12, rect.left + rect.width / 2 - popRect.width / 2));
    let popTop = placeBelow
      ? Math.min(window.innerHeight - popRect.height - 12, rect.bottom + pad + 14)
      : Math.max(12, rect.top - pad - popRect.height - 14);

    pop.style.left = `${popLeft}px`;
    pop.style.top = `${popTop}px`;

    arrow.className = `tour-arrow ${placeBelow ? 'top' : 'bottom'}`;
    const arrowX = Math.max(20, Math.min(popRect.width - 30, rect.left + rect.width / 2 - popLeft - 7));
    arrow.style.left = `${arrowX}px`;
  }

  function finishOnboarding(clearPresets = false) {
    document.getElementById('onboardingOverlay').classList.add('hidden');
    document.getElementById('tourSpotlightLayer').classList.add('hidden');
    if (clearPresets) {
      S().clearPresetTasks();
      applyThemeAndPrefs();
      navigate('home');
      setTimeout(() => document.getElementById('quickTaskInput')?.focus(), 140);
      FX().notify('Clean slate ready ✨', 'Preset tasks removed — add your first real task!');
    } else {
      const state = S().getState();
      state.settings.onboardingSeen = true;
      S().saveState();
      applyThemeAndPrefs();
      navigate('home');
      FX().notify('Welcome to FlowState 🌊', 'Explore freely — everything auto-saves locally.');
    }
  }

  // SETTINGS MODAL
  function openSettings(defaultTab = 'general') {
    const state = S().getState();
    const s = state.settings;
    document.getElementById('settingDailyHours').value = String((s.dailyCapacityMins || 480) / 60);
    document.getElementById('settingPlanMode').value = s.planningMode || 'quick';
    document.getElementById('settingReducedMotion').checked = !!s.reducedMotion;
    document.getElementById('settingGamification').checked = s.gamificationEnabled !== false;
    document.getElementById('settingQuietStart').value = s.quietStart || '22:00';
    document.getElementById('settingQuietEnd').value = s.quietEnd || '07:30';
    document.getElementById('settingBrowserNotifs').checked = !!s.browserNotifs;

    // Preferences tab inputs
    document.getElementById('prefCustomBoxColor').value = s.customBoxColor || '#ffffff';
    document.getElementById('prefCustomAccentColor').value = s.customAccentColor || '#ee5d76';
    document.getElementById('prefCustomBgColor').value = s.customBgColor || '#faf6ec';
    document.getElementById('prefHomeLayout').value = s.homeLayout || 'split';
    document.getElementById('prefDensity').value = s.density || 'cozy';
    document.getElementById('prefRadius').value = s.radius || 'rounded';
    document.getElementById('prefBoxStyle').value = s.boxStyle || 'matte';

    switchSettingsTab(defaultTab);
    renderStorageInfo();
    applyThemeAndPrefs();
    document.getElementById('settingsModalOverlay').classList.remove('hidden');
  }

  function renderStorageInfo() {
    const box = document.getElementById('storageInfoBox');
    if (!box || !S().getStorageSummary) return;
    const info = S().getStorageSummary();
    const health = S().getDatabaseHealth ? S().getDatabaseHealth() : null;
    const savedTime = new Date(info.lastSavedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    const healthLine = health
      ? `<div class="storage-key-row" style="margin-bottom:6px;padding-bottom:6px;border-bottom:1px dashed var(--border);">
          <span>Schema v${health.schemaVersion} · <strong>${health.integrityOk ? 'Integrity Verified' : 'Check Warnings'}</strong> · ${health.counts.tasks} tasks, ${health.counts.projects} projects, ${health.counts.habits} habits</span>
          <span>${health.quotaPct}% of 5 MB</span>
        </div>`
      : '';
    box.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;font-weight:700;">
        <span>Local Store &amp; Disk Sync (100% offline &amp; auto-saved)</span>
        <span>${info.totalKB} KB · Last saved ${savedTime}</span>
      </div>
      ${healthLine}
      ${info.details.map(d => `
        <div class="storage-key-row">
          <span><code>${d.key}</code> — ${d.desc}</span>
          <span>${(d.bytes / 1024).toFixed(1)} KB</span>
        </div>`).join('')}
    `;
  }

  function switchSettingsTab(tabName) {
    document.getElementById('settingsTabGeneral').classList.toggle('hidden', tabName !== 'general');
    document.getElementById('settingsTabPreferences').classList.toggle('hidden', tabName !== 'preferences');
    document.getElementById('settingsTabUIWorlds').classList.toggle('hidden', tabName !== 'uiworlds');
    document.getElementById('sharedAppearanceCustomizer')?.classList.toggle('hidden', tabName === 'general');
    document.querySelectorAll('[data-settingstab]').forEach(btn => {
      const active = btn.dataset.settingstab === tabName;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', String(active));
    });
  }

  function bindGlobalEvents() {
    // Primary Nav + Mobile Nav + Subjumps
    document.querySelectorAll('[data-view]').forEach(btn => {
      btn.addEventListener('click', () => navigate(btn.dataset.view));
    });
    document.querySelectorAll('[data-subjump]').forEach(btn => {
      btn.addEventListener('click', () => navigate(btn.dataset.subjump));
    });
    document.querySelectorAll('[data-goto]').forEach(btn => {
      btn.addEventListener('click', () => navigate(btn.dataset.goto));
    });

    // Theme & Mode toggles
    document.getElementById('btnThemeToggle').addEventListener('click', toggleTheme);
    document.getElementById('btnMobileTheme').addEventListener('click', toggleTheme);
    document.getElementById('btnModeToggle').addEventListener('click', togglePlanningMode);
    document.getElementById('btnMobileMode').addEventListener('click', togglePlanningMode);

    // Settings & Notifications Buttons
    document.getElementById('btnSettings').addEventListener('click', () => openSettings('general'));
    document.getElementById('btnMobileSettings').addEventListener('click', () => openSettings('general'));
    document.getElementById('btnNotifications').addEventListener('click', () => openSettings('general'));
    document.getElementById('btnMobileNotif').addEventListener('click', () => openSettings('general'));
    document.getElementById('btnCloseSettings').addEventListener('click', () => document.getElementById('settingsModalOverlay').classList.add('hidden'));

    // Retro Computer OS Menu & Desktop Icon Actions
    document.getElementById('btnRetroPrefs')?.addEventListener('click', () => openSettings('preferences'));
    document.getElementById('btnRetroDisk')?.addEventListener('click', () => openSettings('general'));
    document.getElementById('btnRetroConsole')?.addEventListener('click', () => {
      const drw = document.getElementById('flowAiDrawer');
      drw.classList.remove('hidden');
      saveUIPrefs({ aiDrawerOpen: true });
      document.getElementById('flowAiInput')?.focus();
    });
    document.getElementById('btnRetroTrash')?.addEventListener('click', () => {
      const state = S().getState();
      const before = state.tasks.length;
      state.tasks = state.tasks.filter(t => !t.completed);
      S().saveState();
      Core().renderHome();
      FX().notify('Garbage Emptied 🗑️', `Removed ${before - state.tasks.length} completed task(s).`);
    });

    // Settings Tab Switcher + Preferences Live Controls
    document.querySelectorAll('[data-settingstab]').forEach(btn => {
      btn.addEventListener('click', () => switchSettingsTab(btn.dataset.settingstab));
    });

    document.querySelectorAll('[data-theme-choice]').forEach(btn => {
      btn.addEventListener('click', () => {
        const s = S().getState().settings;
        s.theme = btn.dataset.themeChoice;
        s.customBoxColor = '';
        s.customAccentColor = '';
        s.customBgColor = '';
        S().saveState();
        applyThemeAndPrefs();
        FX().notify('Theme updated 🎨', `Switched to ${btn.querySelector('strong').textContent}`);
      });
    });

    document.getElementById('prefCustomBoxColor').addEventListener('input', e => {
      S().getState().settings.customBoxColor = e.target.value;
      S().saveState();
      applyThemeAndPrefs();
    });
    document.getElementById('prefCustomAccentColor').addEventListener('input', e => {
      S().getState().settings.customAccentColor = e.target.value;
      S().saveState();
      applyThemeAndPrefs();
    });
    document.getElementById('prefCustomBgColor').addEventListener('input', e => {
      S().getState().settings.customBgColor = e.target.value;
      S().saveState();
      applyThemeAndPrefs();
    });

    document.querySelectorAll('[data-clear-color]').forEach(btn => {
      btn.addEventListener('click', () => {
        S().getState().settings[btn.dataset.clearColor] = '';
        S().saveState();
        applyThemeAndPrefs();
      });
    });

    ['prefHomeLayout', 'prefDensity', 'prefRadius', 'prefBoxStyle'].forEach(id => {
      const map = { prefHomeLayout: 'homeLayout', prefDensity: 'density', prefRadius: 'radius', prefBoxStyle: 'boxStyle' };
      document.getElementById(id).addEventListener('change', e => {
        S().getState().settings[map[id]] = e.target.value;
        S().saveState();
        applyThemeAndPrefs();
      });
    });

    document.getElementById('btnReturnStandardUI')?.addEventListener('click', () => {
      const s = S().getState().settings;
      s.theme = 'light';
      S().saveState();
      applyThemeAndPrefs();
      FX().notify('Standard UI restored ✨', 'Switched back to Editorial Cream.');
    });

    document.getElementById('btnResetPreferences').addEventListener('click', () => {
      const s = S().getState().settings;
      s.theme = 'light';
      s.customBoxColor = '';
      s.customAccentColor = '';
      s.customBgColor = '';
      s.homeLayout = 'split';
      s.density = 'cozy';
      s.radius = 'rounded';
      s.boxStyle = 'matte';
      S().saveState();
      openSettings('preferences');
      FX().notify('Appearance reset ✨', 'Restored default Editorial Cream & layout.');
    });

    // Settings Live Bindings
    document.getElementById('settingDailyHours').addEventListener('change', e => {
      const hrs = Math.max(2, Math.min(14, parseFloat(e.target.value) || 8));
      S().getState().settings.dailyCapacityMins = Math.round(hrs * 60);
      S().saveState();
      Core().renderHome();
    });

    document.getElementById('settingPlanMode').addEventListener('change', e => {
      S().getState().settings.planningMode = e.target.value;
      S().saveState();
      applyThemeAndPrefs();
    });

    document.getElementById('settingReducedMotion').addEventListener('change', e => {
      S().getState().settings.reducedMotion = e.target.checked;
      S().saveState();
      applyThemeAndPrefs();
    });

    document.getElementById('settingGamification').addEventListener('change', e => {
      S().getState().settings.gamificationEnabled = e.target.checked;
      S().saveState();
      Core().renderHome();
    });

    document.getElementById('settingQuietStart').addEventListener('change', e => {
      S().getState().settings.quietStart = e.target.value;
      S().saveState();
    });

    document.getElementById('settingQuietEnd').addEventListener('change', e => {
      S().getState().settings.quietEnd = e.target.value;
      S().saveState();
    });

    document.getElementById('settingBrowserNotifs').addEventListener('change', e => {
      const state = S().getState();
      if (e.target.checked && 'Notification' in window) {
        Notification.requestPermission().then(perm => {
          state.settings.browserNotifs = perm === 'granted';
          e.target.checked = state.settings.browserNotifs;
          S().saveState();
        });
      } else {
        state.settings.browserNotifs = false;
        S().saveState();
      }
    });

    // Blueprint Switchers
    document.querySelectorAll('[data-load-template]').forEach(btn => {
      btn.addEventListener('click', () => {
        S().applyBlueprint(btn.dataset.loadTemplate, true);
        document.getElementById('settingsModalOverlay').classList.add('hidden');
        applyThemeAndPrefs();
        navigate('home');
        FX().notify('Blueprint loaded ✨', `Switched to ${btn.dataset.loadTemplate} workspace.`);
      });
    });

    document.getElementById('btnReplayOnboarding').addEventListener('click', () => {
      document.getElementById('settingsModalOverlay').classList.add('hidden');
      showOnboarding();
    });

    // Export / Import JSON / Reset
    document.getElementById('btnExportJson').addEventListener('click', () => {
      const dataStr = JSON.stringify(S().getState(), null, 2);
      const blob = new Blob([dataStr], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `flowstate-backup-${S().todayISO(0)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      FX().notify('Backup exported 📤', 'Saved FlowState JSON file.');
    });

    document.getElementById('importJsonInput').addEventListener('change', e => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = ev => {
        try {
          const parsed = JSON.parse(String(ev.target.result));
          if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.tasks)) throw new Error('Invalid format');
          const cleanState = S().sanitizeState ? S().sanitizeState(parsed) : parsed;
          S().replaceState(cleanState);
          applyThemeAndPrefs();
          document.getElementById('settingsModalOverlay').classList.add('hidden');
          navigate('home');
          FX().notify('Backup restored 📥', 'Your FlowState workspace has been imported.');
        } catch (err) {
          FX().notify('Import failed', 'Please choose a valid FlowState JSON backup.');
        }
      };
      reader.readAsText(file);
    });

    document.getElementById('btnQuickTour').addEventListener('click', () => startSpotlightTour(0));

    document.getElementById('btnClearPresetTasks').addEventListener('click', () => {
      S().clearPresetTasks();
      document.getElementById('settingsModalOverlay').classList.add('hidden');
      navigate('home');
      setTimeout(() => document.getElementById('quickTaskInput')?.focus(), 120);
      FX().notify('Preset tasks removed 🧹', 'Your themes & preferences were kept.');
    });

    document.getElementById('btnResetAllData').addEventListener('click', () => {
      S().applyBlueprint('clean', true);
      document.getElementById('settingsModalOverlay').classList.add('hidden');
      navigate('home');
      FX().notify('Fresh canvas ready 🎨', 'Workspace reset cleanly.');
    });

    // Onboarding Blueprint Picker -> Live Spotlight Tour
    document.querySelectorAll('.template-card').forEach(card => {
      card.addEventListener('click', () => {
        document.querySelectorAll('.template-card').forEach(c => c.classList.remove('active'));
        card.classList.add('active');
        selectedTemplate = card.dataset.template;
        S().applyBlueprint(selectedTemplate, false);
        Core().renderHome();
      });
    });

    document.getElementById('btnOnboardNext').addEventListener('click', () => startSpotlightTour(0));
    document.getElementById('btnOnboardSkip').addEventListener('click', () => finishOnboarding(false));

    // Spotlight Walkthrough Controls
    document.getElementById('btnTourNext').addEventListener('click', () => {
      if (tourIndex < TOUR_STEPS.length - 1) {
        tourIndex++;
        renderSpotlightStep();
      }
    });
    document.getElementById('btnTourPrev').addEventListener('click', () => {
      if (tourIndex > 0) {
        tourIndex--;
        renderSpotlightStep();
      }
    });
    document.getElementById('btnTourClose').addEventListener('click', () => finishOnboarding(false));
    document.getElementById('btnSpotClearPresets').addEventListener('click', () => finishOnboarding(true));
    document.getElementById('btnSpotKeepPresets').addEventListener('click', () => finishOnboarding(false));

    window.addEventListener('resize', () => {
      if (!document.getElementById('tourSpotlightLayer').classList.contains('hidden')) {
        const step = TOUR_STEPS[tourIndex];
        const target = document.querySelector(step.selector);
        if (target) positionSpotlight(target, step);
      }
    });

    // Keyboard Shortcuts ("/" or "n" -> Quick Add; "Ctrl+K" -> FlowAI; "Escape" -> close modals)
    document.addEventListener('keydown', e => {
      const tag = (e.target && e.target.tagName) || '';
      const inInput = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        const drw = document.getElementById('flowAiDrawer');
        drw.classList.toggle('hidden');
        const isOpen = !drw.classList.contains('hidden');
        saveUIPrefs({ aiDrawerOpen: isOpen });
        if (isOpen) document.getElementById('flowAiInput').focus();
      } else if (e.key === 'Escape') {
        document.getElementById('flowAiDrawer').classList.add('hidden');
        saveUIPrefs({ aiDrawerOpen: false });
        document.querySelectorAll('.modal-overlay').forEach(m => {
          if (m.id !== 'onboardingOverlay') m.classList.add('hidden');
        });
      } else if (!inInput && (e.key === '/' || e.key.toLowerCase() === 'n')) {
        e.preventDefault();
        navigate('home');
        document.getElementById('quickTaskInput').focus();
      }
    });
  }

  function bindFlowAI(api) {
    const fab = document.getElementById('btnFlowAiFab');
    const drawer = document.getElementById('flowAiDrawer');
    const closeBtn = document.getElementById('btnCloseAiDrawer');
    const clearBtn = document.getElementById('btnClearAiChat');
    const form = document.getElementById('flowAiForm');
    const input = document.getElementById('flowAiInput');
    const msgs = document.getElementById('aiMessagesList');
    const metaEl = document.getElementById('aiModelMeta');

    const loadChatHistory = () => {
      try {
        return JSON.parse(localStorage.getItem(AI_CHAT_KEY) || '[]');
      } catch (_) {
        return [];
      }
    };

    const saveChatHistory = items => {
      try {
        localStorage.setItem(AI_CHAT_KEY, JSON.stringify(items.slice(-40)));
      } catch (_) {}
    };

    const appendBubble = (role, text, meta = null, actionChip = null) => {
      const div = document.createElement('div');
      div.className = `ai-msg ${role}`;
      if (role === 'user') {
        div.textContent = text;
      } else {
        const formatted = FX().escapeHtml(text).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/\n/g, '<br>');
        div.innerHTML = `
          <div>${formatted}</div>
          ${meta ? `<div class="ai-intent-pill">Intent: ${meta.intent} · ${Math.round(meta.confidence * 100)}% · ${meta.latencyMs}ms</div>` : ''}
        `;
        if (actionChip) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'pill-btn xs primary-soft';
          btn.style.marginTop = '8px';
          btn.textContent = actionChip.label;
          btn.onclick = actionChip.fn;
          div.appendChild(document.createElement('br'));
          div.appendChild(btn);
        }
      }
      msgs.appendChild(div);
      msgs.scrollTop = msgs.scrollHeight;
    };

    // Restore persisted FlowAI chat history on load
    const savedChat = loadChatHistory();
    if (savedChat.length) {
      msgs.innerHTML = '';
      savedChat.forEach(item => appendBubble(item.role, item.text, item.meta || null, null));
    }

    // Restore drawer open/closed state
    if (loadUIPrefs().aiDrawerOpen) {
      drawer.classList.remove('hidden');
    }

    const refreshMeta = () => {
      if (!global.FS.AI || !metaEl) return;
      const st = global.FS.AI.getModelStats();
      metaEl.textContent = `${st.name} · ${st.params.toLocaleString()} params · ${st.valAccuracy}% val · ${st.onlineUpdates} tuned`;
    };
    refreshMeta();

    const runPrompt = text => {
      if (!text || !global.FS.AI) return;
      appendBubble('user', text);

      const res = global.FS.AI.executeCommand(text, api);
      applyThemeAndPrefs();

      const meta = {
        intent: res.inference.intent,
        confidence: res.inference.confidence,
        latencyMs: res.inference.latencyMs
      };
      appendBubble('bot', res.reply, meta, res.actionChip);

      const hist = loadChatHistory();
      hist.push({ role: 'user', text });
      hist.push({ role: 'bot', text: res.reply, meta });
      saveChatHistory(hist);
      refreshMeta();
    };

    fab.addEventListener('click', () => {
      drawer.classList.toggle('hidden');
      const isOpen = !drawer.classList.contains('hidden');
      saveUIPrefs({ aiDrawerOpen: isOpen });
      if (isOpen) input.focus();
    });
    closeBtn.addEventListener('click', () => {
      drawer.classList.add('hidden');
      saveUIPrefs({ aiDrawerOpen: false });
    });
    if (clearBtn) {
      clearBtn.addEventListener('click', () => {
        localStorage.removeItem(AI_CHAT_KEY);
        msgs.innerHTML = `<div class="ai-msg bot">Chat cleared! Ask me to <strong>create tasks, plan your day, start focus or meditation, log habits, or manage goals</strong>.</div>`;
      });
    }

    form.addEventListener('submit', e => {
      e.preventDefault();
      const val = input.value.trim();
      if (!val) return;
      input.value = '';
      runPrompt(val);
    });

    document.querySelectorAll('[data-ai-prompt]').forEach(chip => {
      chip.addEventListener('click', () => runPrompt(chip.dataset.aiPrompt));
    });
  }

  async function init() {
    const api = {
      navigate,
      focusOnTask: taskId => {
        navigate('focus');
        const sel = document.getElementById('focusTaskSelect');
        if (sel) sel.value = taskId;
        FX().notify('Task linked to Focus 🎯', 'Press Start Focus when ready.');
      },
      toggleHabitToday: id => Mod().toggleHabitToday(id)
    };

    if (S().hydrateFromDisk) {
      await S().hydrateFromDisk();
    }

    applyThemeAndPrefs();
    Core().bindCoreEvents(api);
    Mod().bindModuleEvents(api);
    bindGlobalEvents();
    bindFlowAI(api);
    const uiPrefs = loadUIPrefs();
    navigate(uiPrefs.activeView || 'home');

    const state = S().getState();
    if (!state.settings.onboardingSeen) {
      showOnboarding();
    }

    window.addEventListener('beforeunload', () => {
      if (S().syncToDisk) S().syncToDisk();
    });
  }

  document.addEventListener('DOMContentLoaded', init);
})(window);
