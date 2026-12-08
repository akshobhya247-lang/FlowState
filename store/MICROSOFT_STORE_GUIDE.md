# FlowState — Microsoft Store Submission, Architecture & Packaging Guide

> **Package / Target Product Name:** `FlowState: Daily Energy Planner`
> **Version:** `1.0.0.0` (`x64` Windows Desktop)
> **Packaging Paths:** Win32 Silent Installer (`FlowState_Setup.exe`) & MSIX Manifest (`store/AppxManifest.xml`)

---

## 1. Name Availability & Branding Check

During pre-submission web discovery on Microsoft Store listings:
- **"Flow-State"** already exists on the Microsoft Store as a local-first spatial note-taking and mind-mapping application (*Mujeeb Ur Rehman*).
- **"Flowstate Case Management Software"** also exists in Microsoft Store business listings (*Flowstate Softwares*).

Because exact namespace ownership in Microsoft Partner Center requires reserving the display name inside your developer account (**Apps and games -> New product -> MSIX or PWA / EXE**), reserve a differentiated display name rather than bare `FlowState`:

1. **`FlowState: Daily Energy Planner`** *(Configured in `store/AppxManifest.xml` & `desktop/app.rc`)*
2. **`FlowState Productivity OS`** *(Alternative)*
3. **`FlowState Flow & Energy Planner`** *(Alternative)*

> **Action Required in Partner Center:** Check live reservation availability inside Microsoft Partner Center, then replace `Identity@Name` and `Identity@Publisher` (`CN=...`) in [`store/AppxManifest.xml`](AppxManifest.xml) with the exact values assigned under **Product management -> Product Identity**.

---

## 2. Visual Identity & Logo Assets

Generated offline from original vector/squircle emblem artwork (`store/Assets/AppIcon_Raw.png`) by [`store/generate_assets.py`](generate_assets.py):
- **Motif:** Deep charcoal (`#1D1C22`) rounded squircle enclosing an ascending liquid wave + four-point focus spark in mint teal (`#398974`), golden amber (`#F3B340`), and coral (`#EE5D76`) with zero embedded small text (compliant with Windows Start tile legibility guidelines).
- **Multi-Resolution Windows Icon:** `store/Assets/FlowState.ico` containing `16x16`, `24x24`, `32x32`, `48x48`, `64x64`, `128x128`, and `256x256` RGBA frames, compiled into both `FlowState.exe` (`desktop/app.rc`) and `FlowState_Setup.exe` (`desktop/installer.rc`).

| Asset Filename | Dimensions (px) | Store / Manifest Usage |
| :--- | :--- | :--- |
| `AppIcon_1024.png` | `1024 x 1024` | Partner Center 1:1 Store Listing Icon & Hi-Res Artwork |
| `StoreLogo.png` / `.scale-200.png` | `50 x 50` / `100 x 100` | Microsoft Store Logo |
| `Square44x44Logo.png` / `.scale-200.png` / `.targetsize-256.png` | `44`, `88`, `256` | Taskbar, Alt+Tab, Start App List (`altform-unplated_targetsize-256` included) |
| `Square71x71Logo.png` / `.scale-200.png` | `71 x 71` / `142 x 142` | Small Start Tile |
| `Square150x150Logo.png` / `.scale-200.png` | `150 x 150` / `300 x 300` | Medium Start Tile |
| `Square310x310Logo.png` / `.scale-200.png` | `310 x 310` / `620 x 620` | Large Start Tile |
| `Wide310x150Logo.png` / `.scale-200.png` | `310 x 150` / `620 x 300` | Wide Tile (`#1D1C22` slate background + wordmark) |
| `SplashScreen.png` / `.scale-200.png` | `620 x 300` / `1240 x 600` | App Splash Screen |

---

## 3. Microsoft Store Policy & Technical Compliance Checklist

| Requirement (Microsoft Store Policies) | Implementation Status in FlowState | Verification Location |
| :--- | :--- | :--- |
| **Offline-First Operation** (Policy 10.3.1) | Single-file HTML bundle strips external font CDNs, embeds `desktop/offline_fonts.css` + base64 favicon PNG, runs purely on `127.0.0.1:47821`. | `desktop/build_exe.py`, `desktop/flowstate_launcher.cpp` |
| **Silent Install & Uninstall** (Win32 App Policy) | `FlowState_Setup.exe /S` (or `--silent`) installs headlessly with exit code `0`; `FlowState_Uninstaller.exe --uninstall --silent` removes binaries/shortcuts/ARP registry cleanly without blocking dialogs. | `desktop/flowstate_installer.cpp` (`WinMain`, `perform_install`, `run_uninstall`) |
| **Add/Remove Programs (ARP) Metadata** | Registers `DisplayName`, `DisplayVersion`, `Publisher`, `DisplayIcon`, `InstallLocation`, `UninstallString`, `QuietUninstallString`, `EstimatedSize`, `NoModify=1`, `NoRepair=1` in `HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall\FlowState`. | `desktop/flowstate_installer.cpp` (`register_uninstall`) |
| **PE `VERSIONINFO` & Application Icon** | Both `FlowState.exe` and `FlowState_Setup.exe` compile Win32 resource tables (`1 VERSIONINFO`, `1 ICON`). | `desktop/app.rc`, `desktop/installer.rc` |
| **Standard User Privilege (`asInvoker`)** | Installs into `%LOCALAPPDATA%\Programs\FlowState` and stores data in `%LOCALAPPDATA%\FlowState`; zero UAC admin elevation required. | `desktop/flowstate_installer.cpp`, `desktop/flowstate_launcher.cpp` |
| **Privacy Policy & Zero Telemetry** (Policy 10.5) | Collects zero analytics, zero crash telemetry, zero cloud requests. In-app disclosure panel rendered under **Settings -> General (`#privacyComplianceBox`)**. | `index.html`, `store/MICROSOFT_STORE_GUIDE.md` (§7) |
| **Accessibility** (Policy 10.6) | Supports keyboard navigation, semantic ARIA tabs (`role="tab"`, `aria-selected`), **Reduce Motion** toggle, and high-contrast Color Themes. | `index.html`, `styles.css`, `app.js` |

---

## 4. Database, Schema & Security Audit

### Storage Architecture
FlowState uses dual-layer local persistence requiring **no external database server**:
1. **Immediate UI Store (`localStorage`):**
   - `flowstate_os_v1` — Core relational JSON store (tasks, projects, goals, habits, focus sessions, meditation logs, external calendar events, energy history, badges, undo stack, appearance & energy settings).
   - `flowstate_ui_v1` — Active view, drawer visibility.
   - `flowstate_ai_chat_v1` — Local FlowAI transcript.
   - `flowstate_ai_memory_v1` — Short-term entity reference memory.
   - `flowstate_ai_online_v1` — On-device online-adapted duration estimation weights.
2. **Atomic Disk Mirror (`%LOCALAPPDATA%\FlowState\flowstate_disk.json`):**
   - `State.syncToDisk()` debounces (`200ms`) HTTP `POST /api/state` to `flowstate_launcher.cpp`, which validates that the payload is a well-formed JSON object (`{...}`, `<= 10 MB`) and performs an atomic write (`Write -> Flush/Close -> MoveFileExA(..., MOVEFILE_REPLACE_EXISTING)` to `.tmp` then target).
   - On launch, `State.hydrateFromDisk()` reconciles timestamps (`lastSavedAt`) so desktop profile resets never lose data.

### Hardening Applied (`Schema v2`)
- **Schema Migration & Sanitization (`js/state.js` -> `SCHEMA_VERSION = 2`, `sanitizeState()`):**
  - Validates arrays (`tasks`, `projects`, `goals`, `habits`, `focusSessions`, `meditations`, `externalEvents`), clamps numeric bounds (`duration: 5..480`, `dailyCapacityMins: 120..840`, `streakDays >= 0`), restricts `weight`/`priority` enums, and enforces strict hex validation (`sanitizeHexColor()`, `/^#[0-9a-fA-F]{3,8}$/`) on project colors and custom palette pickers.
  - Both `loadState()`, `applyBlueprint()`, `replaceState()`, and `importJsonInput` pass data through `sanitizeState()` to block malformed backups or CSS style injection.
- **Database Health Diagnostics (`State.getDatabaseHealth()`):**
  - Computes active `schemaVersion`, object counts, byte footprint, percentage of the `5 MB` browser quota, and integrity warnings, surfaced live inside **Settings -> General -> 💾 Where Your Data Is Saved**.
- **UI Loop Optimization (`js/views-core.js` -> `tickDeadlineTimers()`):**
  - Skips periodic `1s` countdown DOM queries completely unless `#view-deadlines.active` is currently visible.
- **XSS Prevention:**
  - User-entered titles, project names, collaborator names, and AI replies render via `FX().escapeHtml()`, and inline `border-left` project colors pass through `sanitizeHexColor()`.

---

## 5. Software Modules Map

| File | Responsibility |
| :--- | :--- |
| `index.html` | App shell, retro/pixel OS topbars/sidebars, modal editors, Settings tabs (General, Color Themes, UI Worlds), Privacy Policy section. |
| `styles.css` | Design system tokens, responsive layouts, 6 Color Themes (`light`, `dark`, `orca`, `velvet`, `honeybee`, `greyviolet`, `meadow`, `retro`), 4 complete **UI Worlds** (`retroos`, `pastelpaint`, `pixelconcept`, `olivelcd`), custom palette override system. |
| `app.js` | Application boot, navigation, Settings controller, theme/font/box style application, JSON backup export/import, guided Spotlight Tour. |
| `js/state.js` | `Schema v2` state container, `sanitizeState`, `getDatabaseHealth`, blueprints (`professional`, `student`, `personal`, `clean`), disk sync bridge. |
| `js/energy.js` | Life Energy Meter calculations, Sweet Spot (`80%`) telemetry, meditation restoration accounting. |
| `js/scheduler.js` | Heuristic time-block auto-scheduler with conflict avoidance and undo stack. |
| `js/flow-ai.js` | Offline-first natural-language parser & conversational planner with trainable online duration weights. |
| `js/audio-fx.js` | Web Audio API synthesized meditation chimes, brown/rain/lo-fi ambient generator, confetti FX, HTML escaper. |
| `js/views-core.js` | Home Dashboard, Smart Task Capture, Deadlines tracker (`tickDeadlineTimers`), Interactive Calendar. |
| `js/views-modules.js` | Focus Pomodoro timer, Meditation sanctuary, Habits tracker, Goals/Projects manager, Stats & SVG Insights charts, Weekly Recap. |
| `desktop/flowstate_launcher.cpp` | Native Win32 HTTP server (`127.0.0.1:47821`) serving embedded HTML payload + `/api/state` atomic JSON persistence; launches Edge/Chrome `--app` window. |
| `desktop/flowstate_installer.cpp` | Single-file Win32 GUI + `/S` (`--silent`) installer & uninstaller embedding compiled `FlowState_stage.exe` and `README.md`. |

---

## 6. Build & Microsoft Store Submission Instructions

### A. Build App, Icons & Setup Installer Locally
```powershell
# 1. Regenerate .ico and Store PNG assets (requires Pillow)
python FlowState/store/generate_assets.py

# 2. Compile resource-embedded FlowState.exe + FlowState_Setup.exe and run --verify
python FlowState/desktop/build_installer.py
```
Verify silent install & uninstall flags on Windows:
```powershell
# Silent install to default folder or custom drive/folder (no UI prompts, exit 0)
.\FlowState\FlowState_Setup.exe /S /D=D:\Apps\FlowState

# Silent uninstall (preserves %LOCALAPPDATA%\FlowState user data)
"$env:LOCALAPPDATA\Programs\FlowState\FlowState_Uninstaller.exe" --uninstall --silent
```

### B. Submit as Traditional Win32 App (EXE) in Partner Center
1. Create a Win32 desktop submission in Microsoft Partner Center and reserve **`FlowState: Daily Energy Planner`**.
2. Host `FlowState_Setup.exe` over HTTPS (and **Authenticode code-sign** it using an EV/OV code-signing certificate or Azure Trusted Signing so Windows SmartScreen & Store certification accept the binary).
3. Enter Installer Parameters: `/S` (or `--silent`).

### C. Package & Submit as MSIX (Using Windows 10/11 SDK)
1. Update `Identity@Name` and `Identity@Publisher` in `store/AppxManifest.xml`.
2. Stage `FlowState.exe`, `store/AppxManifest.xml`, and `store/Assets/` into a clean staging folder (e.g. `dist/msix/`):
   ```powershell
   New-Item -ItemType Directory -Force dist\msix | Out-Null
   Copy-Item FlowState\FlowState.exe dist\msix\
   Copy-Item FlowState\store\AppxManifest.xml dist\msix\
   Copy-Item -Recurse -Force FlowState\store\Assets dist\msix\Assets
   ```
3. Pack & sign with Windows SDK (`makeappx.exe` & `signtool.exe`):
   ```powershell
   makeappx pack /d dist\msix /p FlowState_1.0.0.0_x64.msix
   ```
4. Upload `FlowState_1.0.0.0_x64.msix` to Partner Center (Microsoft Store re-signs Store MSIX packages automatically during certification).

---

## 7. Ready-to-Host Privacy Policy Statement (Partner Center Store Listing)

> **Privacy Policy — FlowState: Daily Energy Planner**
> FlowState is an offline-first productivity application. We do not collect, transmit, sell, or share any personal information, usage telemetry, crash logs, advertising identifiers, or task contents. All tasks, projects, habits, meditation logs, and local AI interaction weights are stored exclusively on your device under Windows `%LOCALAPPDATA%\FlowState` and browser local storage. If you choose to export a JSON backup file, you retain full ownership and control over where that file is saved.
