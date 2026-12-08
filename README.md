# FlowState — The Unified Productivity Operating System

FlowState is a mobile-first, fully responsive productivity web application that unifies **task management, intelligent time-blocking, Life Energy metering, calendar views, Pomodoro/Deep-Work focus, connected habit tracking, guided meditation, live deadline countdowns, non-punitive gamification, and actionable analytics** into one cohesive cozy-tech experience.

---

## Signature Differentiator: Life Energy Meter + Time Cost Preview

- **Task Weighting (`Light` / `Medium` / `Heavy`):** Auto-suggested from estimated duration and priority, or manually adjusted.
- **Animated Liquid-Fill Energy Gauge:** Visualizes how much of your daily mental/time capacity is consumed. At **80%+**, FlowState offers a gentle, guilt-free prompt (*"Whoa, that's a full day 🌊 — want to spread this out?"*) with a one-click **Spread Out** action.
- **Time Cost Preview:** As you type into Quick Add or adjust duration, an animated hourglass badge immediately previews the real cost (`"This will cost ~1.5 hours of your day (19% Energy)"`).
- **Momentum Meter:** An animated growing plant & streak indicator that thrives with completions and gently rests (never punishes) on quiet days.
- **Meditation Energy Restore:** Completing a 2, 5, or 10-minute breathing session restores **+5% to +15%** back into your Energy Meter.

---

## How to Run

No build step or backend required:

1. **Single-File Windows Installer (`FlowState_Setup.exe`):** Run `FlowState/FlowState_Setup.exe` and choose any destination drive or folder via **Browse...** (default `%LOCALAPPDATA%\Programs\FlowState`), optionally enabling portable mode so `FlowStateData\` (data + browser cache) stays completely inside your chosen folder off `C:`. Includes Desktop + Start Menu shortcuts, embedded app icon, and Add/Remove Programs uninstaller (`FlowState_Uninstaller.exe`). Supports silent Store deployment via `FlowState_Setup.exe /S /D=D:\Apps\FlowState` (or `--silent --dir=...`) and `--uninstall --silent`.
2. **Standalone Windows Desktop App (`FlowState.exe` — 100% Offline):** Double-click `FlowState/FlowState.exe` (or rebuild via `python FlowState/desktop/build_exe.py`). It embeds the full UI, `Outfit` + `DM Sans` fonts, icon resources, and trained Mini-AI weights offline, serving on `127.0.0.1:47821` and auto-saving atomically to `%LOCALAPPDATA%\FlowState\flowstate_disk.json`.
3. **Direct Browser Open / Static Server:** Open `FlowState/index.html` or run `python -m http.server 8080` inside `FlowState/`.
4. **Microsoft Store Packaging & Submission Docs:** See [`store/MICROSOFT_STORE_GUIDE.md`](store/MICROSOFT_STORE_GUIDE.md) for name availability findings, privacy disclosures, Store PNG/ICO visual assets (`store/Assets/`), `store/AppxManifest.xml`, and Partner Center instructions.

Data persists automatically in `localStorage` and can be exported/imported as JSON via **Settings (`⚙️`)**.

---

## Modular File Structure

```text
FlowState/
├── index.html          # Semantic SPA shell, Color Themes + UI Worlds tabs, views, modals & privacy box
├── styles.css          # Cozy-tech design system, 6 Color Themes, 4 UI Worlds, custom color pickers
├── app.js              # Router, onboarding, theme/mode prefs, keyboard shortcuts, settings & Tour
├── FlowState.exe       # Standalone offline Win32 launcher binary
├── FlowState_Setup.exe # Single-file Win32 GUI + /S silent installer (embeds FlowState.exe & README)
├── js/
│   ├── state.js            # Schema v2 persistence, sanitizeState(), getDatabaseHealth(), blueprints
│   ├── nlp-energy.js       # Natural-language parser, Energy Meter & Time Cost Preview math
│   ├── scheduler.js        # Workload-aware Draft My Day, Undo, Backlog Review, Duration Learning, .ics
│   ├── ai-model-weights.js # Compact trained on-device intent & duration model weights
│   ├── flow-ai.js          # Offline-first FlowAI natural-language assistant & online weight learner
│   ├── audio-fx.js         # Web Audio ambient soundscapes, confetti burst, Quiet Hours, escapeHtml
│   ├── views-core.js       # Home dashboard, Task cards, Deadlines countdowns, Calendar & Drag-Drop
│   └── views-modules.js    # Focus/Pomodoro, Meditation, Habits, Goals/Projects, Analytics & Recap
├── desktop/
│   ├── flowstate_launcher.cpp   # Win32 loopback server (127.0.0.1:47821) & atomic disk JSON store
│   ├── flowstate_installer.cpp  # Win32 GUI + /S silent installer/uninstaller + ARP registry
│   ├── app.rc / installer.rc    # Embedded FlowState.ico + VS_VERSION_INFO (1.0.0.0)
│   └── build_exe.py / build_installer.py # Single-HTML bundler & MinGW g++/windres build scripts
└── store/
    ├── MICROSOFT_STORE_GUIDE.md # Full Microsoft Store compliance, DB audit & submission guide
    ├── AppxManifest.xml         # MSIX Desktop Bridge manifest (Windows.FullTrustApplication)
    ├── generate_assets.py       # Generates FlowState.ico & 20+ Store PNG tile/splash sizes
    └── Assets/                  # Logo, FlowState.ico, SplashScreen & Store scale PNG assets
```

---

## Competitive Fixes: How FlowState Solves All 12 Apps

| Competitor | Core Limitation | How FlowState Fixes It |
| :--- | :--- | :--- |
| **Todoist** | No complete time-management system; backlog buildup; Karma vanity metric; complex nested structure; paywalled reminders/calendar | Separates **Due Date** from **Scheduled Work Session**; includes **Backlog Review**; replaces Karma with **Completion Quality + Focus Hours + Goal Progress**; simpler **Areas & Projects**; generous free local-first feature set |
| **TickTick** | Limited duration intelligence; disconnected habits; dense feature UI; rigid Pomodoro | **Duration Learning** adapts estimates from Pomodoro actuals; **Habits block calendar time & link to goals**; contextual progressive disclosure; **Pomodoro + Deep Work + Custom + Stopwatch + Adaptive Breaks** |
| **Notion** | Steep learning curve; blank-page problem; no native time blocking/focus/habits | **3-screen soft intro + ready-made Student, Professional, Personal, and Clean blueprints**; zero-setup forms with automatic Task → Project → Goal → Calendar links |
| **Things 3** | Apple-only; no auto-scheduling, Pomodoro, habit engine, dependencies, or collaboration | Cross-platform responsive web app; **Intelligent Scheduler**; built-in **Focus & Habit** engines; **Task Dependencies (`blockedBy`)**; optional **Collaborators**; subtle **Momentum & Badges**; Light/Dark themes |
| **Motion** | Schedule instability; opaque AI changes; poor duration estimates; expensive subscription | **Lock (`🔒`)** protects key sessions; **Draft Proposal Drawer** explains *why* each slot was chosen with **Approve / Dismiss / Undo**; **Duration Learning** from real focus logs; manual + smart planning free |
| **Sunsama** | Repetitive/slow daily planning rituals; rigid workflow for casual users; high price | **Quick Mode & Guided Mode** toggle; skippable/configurable **Daily Plan Ritual**; one-click **Draft My Day**; native **Habits & Gamification** |
| **Microsoft To Do** | Basic calendar, no Pomodoro, no habit tracker, manual daily planning, shallow analytics | Full **Timeline/Day/Week/Month Calendar** with drag-to-block; built-in **Pomodoro**; **Habits**; **Priority & Weight**; **Draft My Day**; **Actionable Analytics** |
| **Google Tasks** | Flat task lists; limited calendar planning; no habits, focus, or insights | **Projects, Subtasks, Priorities, Dependencies**; drag-and-drop **Time-Blocking** + `.ics` import; native **Habits, Focus & Insights** |
| **Any.do** | Disruptive reminders; shallow analytics & habit insights; weak long-term goal links | **Smart Notifications with Quiet Hours** & Deep-Work Shield; **Goal Milestones** linked to tasks & habits; **Actionable Insights** explaining *why* patterns happen |
| **Habitica** | Punishing HP loss & gamification-as-vanity | **Zero-guilt design**: missed days gently rest the Momentum plant without penalties, celebrating quality and consistency over busywork |
| **ClickUp** | Overwhelming UI bloat for personal/small-team planning | Progressive disclosure keeps daily capture effortless while tucking dependencies, custom metadata, and analytics cleanly behind 1–2 taps |
| **Structured** | Timeline visualization isolated from intelligent scheduling, habits, goals, and analytics | **Timeline is unified** directly into Home and Calendar, feeding the Energy Meter, Pomodoro logger, and Analytics engine |
