#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <commctrl.h>
#include <shlobj.h>
#include <objbase.h>
#include <shellapi.h>

#include <cctype>
#include <cstdio>
#include <cstring>
#include <fstream>
#include <string>

#include "embedded_payload.h"

#pragma comment(lib, "comctl32.lib")
#pragma comment(lib, "ole32.lib")
#pragma comment(lib, "uuid.lib")
#pragma comment(lib, "shell32.lib")

#define IDC_EDIT_DIR     100
#define IDC_CHK_DESKTOP  101
#define IDC_CHK_START    102
#define IDC_CHK_LAUNCH   103
#define IDC_CHK_PORTABLE 104
#define IDC_BTN_INSTALL  105
#define IDC_BTN_CANCEL   106
#define IDC_BTN_BROWSE   107

// Modern Cozy-Tech Dark Slate Palette (matches FlowState logo)
static const COLORREF CLR_BG         = RGB(22, 22, 28);   // #16161C window canvas
static const COLORREF CLR_CARD       = RGB(32, 32, 41);   // #202029 elevated panel
static const COLORREF CLR_CARD_BDR   = RGB(52, 52, 66);   // #343442 hairline border
static const COLORREF CLR_INPUT_BG   = RGB(20, 20, 26);   // #14141A path input
static const COLORREF CLR_INPUT_BDR  = RGB(64, 64, 82);   // #404052 input rim
static const COLORREF CLR_TEXT       = RGB(244, 243, 238);// #F4F3EE crisp ivory
static const COLORREF CLR_MUTED      = RGB(158, 156, 168);// #9E9CA8 secondary label
static const COLORREF CLR_ACCENT     = RGB(57, 137, 116); // #398974 mint teal
static const COLORREF CLR_ACCENT_HOV = RGB(69, 160, 136); // #45A088 hover teal
static const COLORREF CLR_AMBER      = RGB(243, 179, 64); // #F3B340 progress end
static const COLORREF CLR_BTN_SEC    = RGB(44, 44, 56);   // #2C2C38 secondary pill
static const COLORREF CLR_BTN_HOV    = RGB(58, 58, 74);   // #3A3A4A secondary hover
static const COLORREF CLR_PILL_BG    = RGB(40, 56, 54);   // muted teal pill bg
static const COLORREF CLR_PILL_FG    = RGB(116, 214, 186);// bright mint badge text

static HWND g_hwnd = nullptr;
static HWND g_editDir = nullptr;
static HWND g_btnBrowse = nullptr;
static HWND g_chkPortable = nullptr;
static HWND g_chkDesktop = nullptr;
static HWND g_chkStart = nullptr;
static HWND g_chkLaunch = nullptr;
static HWND g_btnInstall = nullptr;
static HWND g_btnCancel = nullptr;

static HFONT g_fontTitle = nullptr;
static HFONT g_fontSub = nullptr;
static HFONT g_fontBody = nullptr;
static HFONT g_fontSmall = nullptr;
static HFONT g_fontBold = nullptr;
static HBRUSH g_brBg = nullptr;
static HBRUSH g_brCard = nullptr;
static HBRUSH g_brInput = nullptr;
static HICON g_hBigIcon = nullptr;
static WNDPROC g_origBtnProc = nullptr;

static int g_dpi = 96;
static int g_progressPct = 0;
static std::string g_statusText = "Ready to install  -  Offline single-file package";
static std::string g_selfPath;

// [0]=portable, [1]=desktop, [2]=start, [3]=launch
static bool g_chkStates[4] = { false, true, true, true };

static int S(int px) { return MulDiv(px, g_dpi, 96); }

static std::string get_env_str(const char* name, const char* fallback = ".") {
    char buf[MAX_PATH] = {0};
    DWORD n = GetEnvironmentVariableA(name, buf, MAX_PATH);
    return (n > 0 && n < MAX_PATH) ? std::string(buf) : std::string(fallback);
}

static std::string get_special_folder(int csidl) {
    char buf[MAX_PATH] = {0};
    if (SHGetFolderPathA(nullptr, csidl, nullptr, SHGFP_TYPE_CURRENT, buf) == S_OK) {
        return std::string(buf);
    }
    return "";
}

static void mkdir_recursive(const std::string& dir) {
    std::string cur;
    for (size_t i = 0; i < dir.size(); ++i) {
        cur.push_back(dir[i]);
        if (dir[i] == '\\' || dir[i] == '/' || i + 1 == dir.size()) {
            if (cur.size() > 2 && cur.back() != ':') {
                CreateDirectoryA(cur.c_str(), nullptr);
            }
        }
    }
}

static bool write_bytes(const std::string& path, const unsigned char* data, size_t len) {
    std::ofstream ofs(path, std::ios::binary | std::ios::trunc);
    if (!ofs) return false;
    ofs.write(reinterpret_cast<const char*>(data), static_cast<std::streamsize>(len));
    return ofs.good();
}

static std::string trim_path(std::string p) {
    while (!p.empty() && (p.back() == ' ' || p.back() == '"' || p.back() == '\\' || p.back() == '/')) {
        if (p.size() == 3 && p[1] == ':' && p[2] == '\\') break;
        p.pop_back();
    }
    size_t start = 0;
    while (start < p.size() && (p[start] == ' ' || p[start] == '"')) start++;
    return p.substr(start);
}

static bool is_non_system_drive(const std::string& dir) {
    if (dir.size() < 2 || dir[1] != ':') return false;
    std::string sysDrive = get_env_str("SystemDrive", "C:");
    char d = static_cast<char>(toupper(static_cast<unsigned char>(dir[0])));
    char s = static_cast<char>(toupper(static_cast<unsigned char>(sysDrive[0])));
    return d != s;
}

static bool create_shortcut(const std::string& targetExe, const std::string& lnkPath, const std::string& workDir, const std::string& desc) {
    IShellLinkA* psl = nullptr;
    HRESULT hr = CoCreateInstance(CLSID_ShellLink, nullptr, CLSCTX_INPROC_SERVER, IID_IShellLinkA, reinterpret_cast<void**>(&psl));
    if (FAILED(hr) || !psl) return false;

    psl->SetPath(targetExe.c_str());
    psl->SetWorkingDirectory(workDir.c_str());
    psl->SetDescription(desc.c_str());
    psl->SetIconLocation(targetExe.c_str(), 0);

    IPersistFile* ppf = nullptr;
    hr = psl->QueryInterface(IID_IPersistFile, reinterpret_cast<void**>(&ppf));
    bool ok = false;
    if (SUCCEEDED(hr) && ppf) {
        wchar_t wpath[MAX_PATH] = {0};
        MultiByteToWideChar(CP_ACP, 0, lnkPath.c_str(), -1, wpath, MAX_PATH);
        ok = SUCCEEDED(ppf->Save(wpath, TRUE));
        ppf->Release();
    }
    psl->Release();
    return ok;
}

static void register_uninstall(const std::string& installDir, const std::string& uninstExe) {
    HKEY hKey = nullptr;
    const char* subkey = "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\FlowState";
    if (RegCreateKeyExA(HKEY_CURRENT_USER, subkey, 0, nullptr, 0, KEY_WRITE, nullptr, &hKey, nullptr) == ERROR_SUCCESS) {
        auto setStr = [&](const char* name, const std::string& val) {
            RegSetValueExA(hKey, name, 0, REG_SZ, reinterpret_cast<const BYTE*>(val.c_str()), static_cast<DWORD>(val.size() + 1));
        };
        setStr("DisplayName", "FlowState: Daily Energy Planner");
        setStr("DisplayVersion", "1.0.0");
        setStr("Publisher", "FlowState Labs");
        setStr("InstallLocation", installDir);
        setStr("DisplayIcon", installDir + "\\FlowState.exe");
        setStr("UninstallString", "\"" + uninstExe + "\" --uninstall");
        setStr("QuietUninstallString", "\"" + uninstExe + "\" --uninstall --silent");
        DWORD estKB = static_cast<DWORD>((FLOWSTATE_EXE_LEN + FLOWSTATE_README_LEN) / 1024);
        RegSetValueExA(hKey, "EstimatedSize", 0, REG_DWORD, reinterpret_cast<const BYTE*>(&estKB), sizeof(estKB));
        DWORD noModify = 1;
        RegSetValueExA(hKey, "NoModify", 0, REG_DWORD, reinterpret_cast<const BYTE*>(&noModify), sizeof(noModify));
        RegSetValueExA(hKey, "NoRepair", 0, REG_DWORD, reinterpret_cast<const BYTE*>(&noModify), sizeof(noModify));
        RegCloseKey(hKey);
    }
}

static std::string read_install_location_from_reg() {
    HKEY hKey = nullptr;
    const char* subkey = "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\FlowState";
    if (RegOpenKeyExA(HKEY_CURRENT_USER, subkey, 0, KEY_READ, &hKey) == ERROR_SUCCESS) {
        char buf[MAX_PATH] = {0};
        DWORD sz = sizeof(buf);
        DWORD type = 0;
        LONG rc = RegQueryValueExA(hKey, "InstallLocation", nullptr, &type, reinterpret_cast<LPBYTE>(buf), &sz);
        RegCloseKey(hKey);
        if (rc == ERROR_SUCCESS && type == REG_SZ && buf[0]) return std::string(buf);
    }
    return "";
}

static void run_uninstall(bool silent) {
    std::string installDir = read_install_location_from_reg();
    if (installDir.empty()) {
        size_t pos = g_selfPath.find_last_of("\\/");
        if (pos != std::string::npos) installDir = g_selfPath.substr(0, pos);
    }
    if (installDir.empty()) installDir = get_env_str("LOCALAPPDATA") + "\\Programs\\FlowState";

    std::string desktop = get_special_folder(CSIDL_DESKTOPDIRECTORY);
    std::string startMenu = get_special_folder(CSIDL_PROGRAMS) + "\\FlowState";

    if (!desktop.empty()) DeleteFileA((desktop + "\\FlowState.lnk").c_str());
    DeleteFileA((startMenu + "\\FlowState.lnk").c_str());
    RemoveDirectoryA(startMenu.c_str());

    DeleteFileA((installDir + "\\FlowState.exe").c_str());
    DeleteFileA((installDir + "\\README.md").c_str());
    DeleteFileA((installDir + "\\portable_data.flag").c_str());
    RegDeleteKeyA(HKEY_CURRENT_USER, "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\FlowState");

    if (!silent) {
        MessageBoxA(nullptr,
            "FlowState has been uninstalled.\n\nYour personal tasks and saved FlowState data folder were preserved.",
            "FlowState Uninstaller", MB_OK | MB_ICONINFORMATION);
    }
}

static void set_step(int pct, const char* msg) {
    g_progressPct = pct;
    g_statusText = msg ? msg : "";
    if (!g_hwnd) return;
    RECT rc{ S(26), S(320), S(494), S(370) };
    InvalidateRect(g_hwnd, &rc, FALSE);
    UpdateWindow(g_hwnd);
}

static void browse_install_folder() {
    BROWSEINFOA bi{};
    bi.hwndOwner = g_hwnd;
    bi.lpszTitle = "Select destination folder where FlowState will be installed:";
    bi.ulFlags = BIF_RETURNONLYFSDIRS | BIF_NEWDIALOGSTYLE | BIF_EDITBOX;
    LPITEMIDLIST pidl = SHBrowseForFolderA(&bi);
    if (!pidl) return;

    char chosen[MAX_PATH] = {0};
    if (SHGetPathFromIDListA(pidl, chosen)) {
        std::string folder = trim_path(chosen);
        if (!folder.empty()) {
            const char* suffix = "FlowState";
            bool hasSuffix = folder.size() >= 9 && _stricmp(folder.c_str() + folder.size() - 9, suffix) == 0;
            if (!hasSuffix) {
                if (folder.back() != '\\') folder.push_back('\\');
                folder += "FlowState";
            }
            SetWindowTextA(g_editDir, folder.c_str());
            if (is_non_system_drive(folder)) {
                g_chkStates[0] = true;
                InvalidateRect(g_chkPortable, nullptr, FALSE);
            }
        }
    }
    CoTaskMemFree(pidl);
}

static bool perform_install(bool silent, const std::string& customDir, bool mkDesk, bool mkStart, bool launchNow, bool portableData) {
    if (!silent && g_btnInstall) {
        EnableWindow(g_btnInstall, FALSE);
        EnableWindow(g_btnCancel, FALSE);
        EnableWindow(g_btnBrowse, FALSE);
        EnableWindow(g_editDir, FALSE);
    }

    std::string installDir = trim_path(customDir);
    if (installDir.empty()) {
        installDir = get_env_str("LOCALAPPDATA") + "\\Programs\\FlowState";
    }
    std::string exePath = installDir + "\\FlowState.exe";
    std::string readmePath = installDir + "\\README.md";
    std::string uninstCopy = installDir + "\\FlowState_Uninstaller.exe";
    std::string flagPath = installDir + "\\portable_data.flag";

    set_step(20, "Creating destination directory...");
    mkdir_recursive(installDir);

    set_step(52, "Extracting FlowState.exe (Offline + Mini-AI + Themes)...");
    if (!write_bytes(exePath, FLOWSTATE_EXE_BYTES, FLOWSTATE_EXE_LEN)) {
        if (!silent) {
            set_step(0, "Write failed  -  close running FlowState or pick another folder.");
            MessageBoxA(g_hwnd, ("Could not write FlowState.exe to:\n" + installDir + "\n\nCheck folder permissions or close any running FlowState window.").c_str(), "Install Error", MB_OK | MB_ICONERROR);
            EnableWindow(g_btnInstall, TRUE);
            EnableWindow(g_btnCancel, TRUE);
            EnableWindow(g_btnBrowse, TRUE);
            EnableWindow(g_editDir, TRUE);
        }
        return false;
    }
    write_bytes(readmePath, FLOWSTATE_README_BYTES, FLOWSTATE_README_LEN);
    CopyFileA(g_selfPath.c_str(), uninstCopy.c_str(), FALSE);

    if (portableData) {
        const unsigned char note[] = "FlowState keeps FlowStateData\\Profile & flowstate_disk.json next to FlowState.exe.\r\n";
        write_bytes(flagPath, note, sizeof(note) - 1);
        mkdir_recursive(installDir + "\\FlowStateData");
    } else {
        DeleteFileA(flagPath.c_str());
    }

    set_step(78, "Creating shortcuts...");
    if (mkDesk) {
        std::string desktop = get_special_folder(CSIDL_DESKTOPDIRECTORY);
        if (!desktop.empty()) {
            create_shortcut(exePath, desktop + "\\FlowState.lnk", installDir, "FlowState: Daily Energy Planner");
        }
    }
    if (mkStart) {
        std::string startDir = get_special_folder(CSIDL_PROGRAMS) + "\\FlowState";
        if (!startDir.empty()) {
            mkdir_recursive(startDir);
            create_shortcut(exePath, startDir + "\\FlowState.lnk", installDir, "FlowState: Daily Energy Planner");
        }
    }

    set_step(92, "Registering in Windows Apps...");
    register_uninstall(installDir, uninstCopy);

    set_step(100, "Installed successfully!");
    if (launchNow) {
        ShellExecuteA(nullptr, "open", exePath.c_str(), nullptr, installDir.c_str(), SW_SHOWNORMAL);
    } else if (!silent) {
        MessageBoxA(g_hwnd, ("FlowState installed cleanly to:\n" + installDir).c_str(), "FlowState Setup", MB_OK | MB_ICONINFORMATION);
    }
    if (!silent) PostQuitMessage(0);
    return true;
}

static LRESULT CALLBACK HoverBtnProc(HWND hwnd, UINT msg, WPARAM wp, LPARAM lp) {
    if (msg == WM_MOUSEMOVE) {
        if (GetWindowLongPtrA(hwnd, GWLP_USERDATA) == 0) {
            SetWindowLongPtrA(hwnd, GWLP_USERDATA, 1);
            TRACKMOUSEEVENT tme{ sizeof(tme), TME_LEAVE, hwnd, 0 };
            TrackMouseEvent(&tme);
            InvalidateRect(hwnd, nullptr, FALSE);
        }
    } else if (msg == WM_MOUSELEAVE) {
        SetWindowLongPtrA(hwnd, GWLP_USERDATA, 0);
        InvalidateRect(hwnd, nullptr, FALSE);
    }
    return CallWindowProcA(g_origBtnProc, hwnd, msg, wp, lp);
}

static void attach_hover(HWND hBtn) {
    WNDPROC prev = reinterpret_cast<WNDPROC>(SetWindowLongPtrA(hBtn, GWLP_WNDPROC, reinterpret_cast<LONG_PTR>(HoverBtnProc)));
    if (!g_origBtnProc) g_origBtnProc = prev;
}

static void fill_round_rect(HDC hdc, const RECT& r, int rad, COLORREF fill, COLORREF border, bool drawBorder = true) {
    HBRUSH br = CreateSolidBrush(fill);
    HPEN pen = drawBorder ? CreatePen(PS_SOLID, 1, border) : static_cast<HPEN>(GetStockObject(NULL_PEN));
    HGDIOBJ oldBr = SelectObject(hdc, br);
    HGDIOBJ oldPen = SelectObject(hdc, pen);
    RoundRect(hdc, r.left, r.top, r.right, r.bottom, rad, rad);
    SelectObject(hdc, oldBr);
    SelectObject(hdc, oldPen);
    DeleteObject(br);
    if (drawBorder) DeleteObject(pen);
}

static void draw_modern_button(const DRAWITEMSTRUCT* dis) {
    HDC hdc = dis->hDC;
    RECT rc = dis->rcItem;
    bool hover = (GetWindowLongPtrA(dis->hwndItem, GWLP_USERDATA) == 1);
    bool pressed = (dis->itemState & ODS_SELECTED) != 0;
    bool disabled = (dis->itemState & ODS_DISABLED) != 0;
    bool isPrimary = (dis->CtlID == IDC_BTN_INSTALL);

    // Paint behind rounded corners cleanly
    HBRUSH parentBr = (dis->CtlID == IDC_BTN_BROWSE) ? g_brCard : g_brBg;
    FillRect(hdc, &rc, parentBr);

    COLORREF bg = isPrimary
        ? (disabled ? RGB(48, 86, 76) : (pressed ? RGB(44, 114, 96) : (hover ? CLR_ACCENT_HOV : CLR_ACCENT)))
        : (pressed ? RGB(34, 34, 44) : (hover ? CLR_BTN_HOV : CLR_BTN_SEC));
    COLORREF border = isPrimary ? RGB(78, 178, 152) : RGB(68, 68, 84);

    RECT box{ rc.left, rc.top, rc.right, rc.bottom };
    fill_round_rect(hdc, box, S(10), bg, border, !isPrimary || hover);

    char txt[128] = {0};
    GetWindowTextA(dis->hwndItem, txt, sizeof(txt));
    SetBkMode(hdc, TRANSPARENT);
    SetTextColor(hdc, disabled ? CLR_MUTED : CLR_TEXT);
    HGDIOBJ oldFont = SelectObject(hdc, isPrimary ? g_fontBold : g_fontBody);
    DrawTextA(hdc, txt, -1, &box, DT_CENTER | DT_VCENTER | DT_SINGLELINE | DT_NOPREFIX);
    SelectObject(hdc, oldFont);
}

static int chk_index(UINT id) {
    if (id == IDC_CHK_PORTABLE) return 0;
    if (id == IDC_CHK_DESKTOP)  return 1;
    if (id == IDC_CHK_START)    return 2;
    return 3;
}

static void draw_modern_checkbox(const DRAWITEMSTRUCT* dis) {
    HDC hdc = dis->hDC;
    RECT rc = dis->rcItem;
    FillRect(hdc, &rc, g_brCard);

    int idx = chk_index(dis->CtlID);
    bool checked = g_chkStates[idx];
    bool hover = (GetWindowLongPtrA(dis->hwndItem, GWLP_USERDATA) == 1);

    int boxSz = S(17);
    int cy = (rc.top + rc.bottom - boxSz) / 2;
    RECT box{ rc.left + S(2), cy, rc.left + S(2) + boxSz, cy + boxSz };

    COLORREF boxBg = checked ? CLR_ACCENT : (hover ? RGB(46, 46, 60) : CLR_INPUT_BG);
    COLORREF boxBdr = checked ? CLR_ACCENT_HOV : (hover ? CLR_ACCENT : CLR_INPUT_BDR);
    fill_round_rect(hdc, box, S(6), boxBg, boxBdr, true);

    if (checked) {
        HPEN ckPen = CreatePen(PS_SOLID, S(2), RGB(255, 255, 255));
        HGDIOBJ oldPen = SelectObject(hdc, ckPen);
        MoveToEx(hdc, box.left + S(4), box.top + S(9), nullptr);
        LineTo(hdc, box.left + S(7), box.top + S(12));
        LineTo(hdc, box.left + S(13), box.top + S(5));
        SelectObject(hdc, oldPen);
        DeleteObject(ckPen);
    }

    char txt[160] = {0};
    GetWindowTextA(dis->hwndItem, txt, sizeof(txt));
    RECT tr{ box.right + S(10), rc.top, rc.right, rc.bottom };
    SetBkMode(hdc, TRANSPARENT);
    SetTextColor(hdc, hover ? RGB(255, 255, 255) : CLR_TEXT);
    HGDIOBJ oldFont = SelectObject(hdc, g_fontBody);
    DrawTextA(hdc, txt, -1, &tr, DT_LEFT | DT_VCENTER | DT_SINGLELINE | DT_NOPREFIX);
    SelectObject(hdc, oldFont);
}

static void apply_dark_dwm(HWND hwnd) {
    HMODULE dwm = LoadLibraryA("dwmapi.dll");
    if (!dwm) return;
    typedef HRESULT (WINAPI *PFN_DwmSetWindowAttribute)(HWND, DWORD, LPCVOID, DWORD);
    auto fn = reinterpret_cast<PFN_DwmSetWindowAttribute>(GetProcAddress(dwm, "DwmSetWindowAttribute"));
    if (fn) {
        BOOL dark = TRUE;
        DWORD cornerPref = 2; // DWMWCP_ROUND
        COLORREF capColor = CLR_BG;
        fn(hwnd, 20 /* DWMWA_USE_IMMERSIVE_DARK_MODE */, &dark, sizeof(dark));
        fn(hwnd, 33 /* DWMWA_WINDOW_CORNER_PREFERENCE */, &cornerPref, sizeof(cornerPref));
        fn(hwnd, 35 /* DWMWA_CAPTION_COLOR */, &capColor, sizeof(capColor));
    }
    FreeLibrary(dwm);
}

static void paint_window(HWND hwnd) {
    PAINTSTRUCT ps{};
    HDC hdc = BeginPaint(hwnd, &ps);

    RECT cr{};
    GetClientRect(hwnd, &cr);
    HDC mem = CreateCompatibleDC(hdc);
    HBITMAP bmp = CreateCompatibleBitmap(hdc, cr.right, cr.bottom);
    HGDIOBJ oldBmp = SelectObject(mem, bmp);

    FillRect(mem, &cr, g_brBg);

    // Header: App Icon + Title + Version Pill
    if (g_hBigIcon) {
        DrawIconEx(mem, S(26), S(20), g_hBigIcon, S(46), S(46), 0, nullptr, DI_NORMAL);
    }

    SetBkMode(mem, TRANSPARENT);
    HGDIOBJ oldFont = SelectObject(mem, g_fontTitle);
    SetTextColor(mem, CLR_TEXT);
    RECT rTitle{ S(84), S(18), S(350), S(46) };
    DrawTextA(mem, "FlowState", -1, &rTitle, DT_LEFT | DT_TOP | DT_SINGLELINE);

    // Pill badge: OFFLINE · v1.0.0
    RECT rPill{ S(204), S(23), S(328), S(42) };
    fill_round_rect(mem, rPill, S(10), CLR_PILL_BG, RGB(65, 110, 102), true);
    SelectObject(mem, g_fontSmall);
    SetTextColor(mem, CLR_PILL_FG);
    DrawTextA(mem, "v1.0.0  OFFLINE", -1, &rPill, DT_CENTER | DT_VCENTER | DT_SINGLELINE | DT_NOPREFIX);

    SelectObject(mem, g_fontSub);
    SetTextColor(mem, CLR_MUTED);
    RECT rSub{ S(84), S(47), cr.right - S(24), S(68) };
    DrawTextA(mem, "Energy-Aware Daily Planner  +  FlowAI & UI Worlds", -1, &rSub, DT_LEFT | DT_TOP | DT_SINGLELINE | DT_NOPREFIX);

    // Main Elevated Card
    RECT card{ S(24), S(82), cr.right - S(24), S(308) };
    fill_round_rect(mem, card, S(14), CLR_CARD, CLR_CARD_BDR, true);

    SelectObject(mem, g_fontSmall);
    SetTextColor(mem, CLR_MUTED);
    RECT rLbl{ S(40), S(96), S(470), S(114) };
    DrawTextA(mem, "INSTALL DESTINATION FOLDER", -1, &rLbl, DT_LEFT | DT_TOP | DT_SINGLELINE | DT_NOPREFIX);

    // Rounded wrapper box behind borderless EDIT control
    RECT editBox{ S(40), S(118), cr.right - S(132), S(148) };
    fill_round_rect(mem, editBox, S(9), CLR_INPUT_BG, CLR_INPUT_BDR, true);

    // Subtle divider inside card
    HPEN divPen = CreatePen(PS_SOLID, 1, RGB(44, 44, 56));
    HGDIOBJ oldPen = SelectObject(mem, divPen);
    MoveToEx(mem, S(40), S(162), nullptr);
    LineTo(mem, cr.right - S(40), S(162));
    SelectObject(mem, oldPen);
    DeleteObject(divPen);

    // Progress Track & Smooth Mint -> Amber Bar
    RECT track{ S(26), S(324), cr.right - S(26), S(333) };
    fill_round_rect(mem, track, S(8), RGB(34, 34, 44), RGB(50, 50, 64), true);

    if (g_progressPct > 0) {
        int fw = ((track.right - track.left - 2) * g_progressPct) / 100;
        if (fw > S(8)) {
            int steps = fw;
            for (int x = 0; x < steps; ++x) {
                double t = static_cast<double>(x) / static_cast<double>(steps);
                int r = static_cast<int>(57 + (243 - 57) * t);
                int g = static_cast<int>(137 + (179 - 137) * t);
                int b = static_cast<int>(116 + (64 - 116) * t);
                HPEN p = CreatePen(PS_SOLID, 1, RGB(r, g, b));
                HGDIOBJ op = SelectObject(mem, p);
                MoveToEx(mem, track.left + 1 + x, track.top + 1, nullptr);
                LineTo(mem, track.left + 1 + x, track.bottom - 1);
                SelectObject(mem, op);
                DeleteObject(p);
            }
        }
    }

    // Status line
    SelectObject(mem, g_fontSmall);
    SetTextColor(mem, g_progressPct >= 100 ? CLR_PILL_FG : CLR_MUTED);
    RECT rStat{ S(26), S(340), cr.right - S(26), S(362) };
    DrawTextA(mem, g_statusText.c_str(), -1, &rStat, DT_LEFT | DT_TOP | DT_SINGLELINE | DT_NOPREFIX);

    SelectObject(mem, oldFont);

    BitBlt(hdc, 0, 0, cr.right, cr.bottom, mem, 0, 0, SRCCOPY);
    SelectObject(mem, oldBmp);
    DeleteObject(bmp);
    DeleteDC(mem);
    EndPaint(hwnd, &ps);
}

static LRESULT CALLBACK WndProc(HWND hwnd, UINT msg, WPARAM wp, LPARAM lp) {
    switch (msg) {
        case WM_CREATE: {
            HINSTANCE hInst = reinterpret_cast<LPCREATESTRUCT>(lp)->hInstance;
            g_hBigIcon = static_cast<HICON>(LoadImageA(hInst, MAKEINTRESOURCEA(1), IMAGE_ICON, S(48), S(48), 0));

            g_fontTitle = CreateFontA(S(24), 0, 0, 0, FW_BOLD, FALSE, FALSE, FALSE, DEFAULT_CHARSET, 0, 0, CLEARTYPE_QUALITY, 0, "Segoe UI");
            g_fontSub   = CreateFontA(S(14), 0, 0, 0, FW_NORMAL, FALSE, FALSE, FALSE, DEFAULT_CHARSET, 0, 0, CLEARTYPE_QUALITY, 0, "Segoe UI");
            g_fontBody  = CreateFontA(S(15), 0, 0, 0, FW_NORMAL, FALSE, FALSE, FALSE, DEFAULT_CHARSET, 0, 0, CLEARTYPE_QUALITY, 0, "Segoe UI");
            g_fontBold  = CreateFontA(S(15), 0, 0, 0, FW_SEMIBOLD, FALSE, FALSE, FALSE, DEFAULT_CHARSET, 0, 0, CLEARTYPE_QUALITY, 0, "Segoe UI");
            g_fontSmall = CreateFontA(S(12), 0, 0, 0, FW_SEMIBOLD, FALSE, FALSE, FALSE, DEFAULT_CHARSET, 0, 0, CLEARTYPE_QUALITY, 0, "Segoe UI");

            std::string defaultDir = get_env_str("LOCALAPPDATA") + "\\Programs\\FlowState";
            g_editDir = CreateWindowA("EDIT", defaultDir.c_str(),
                WS_CHILD | WS_VISIBLE | ES_AUTOHSCROLL,
                S(50), S(124), S(366), S(18), hwnd, reinterpret_cast<HMENU>(IDC_EDIT_DIR), nullptr, nullptr);
            SendMessageA(g_editDir, WM_SETFONT, reinterpret_cast<WPARAM>(g_fontBody), TRUE);

            g_btnBrowse = CreateWindowA("BUTTON", "Browse...", WS_CHILD | WS_VISIBLE | BS_OWNERDRAW,
                S(434), S(118), S(86), S(30), hwnd, reinterpret_cast<HMENU>(IDC_BTN_BROWSE), nullptr, nullptr);
            attach_hover(g_btnBrowse);

            g_chkPortable = CreateWindowA("BUTTON", "Store app data & cache inside install folder (off C:)", WS_CHILD | WS_VISIBLE | BS_OWNERDRAW,
                S(40), S(174), S(480), S(26), hwnd, reinterpret_cast<HMENU>(IDC_CHK_PORTABLE), nullptr, nullptr);
            g_chkDesktop = CreateWindowA("BUTTON", "Create Desktop shortcut", WS_CHILD | WS_VISIBLE | BS_OWNERDRAW,
                S(40), S(204), S(320), S(26), hwnd, reinterpret_cast<HMENU>(IDC_CHK_DESKTOP), nullptr, nullptr);
            g_chkStart = CreateWindowA("BUTTON", "Create Start Menu shortcut", WS_CHILD | WS_VISIBLE | BS_OWNERDRAW,
                S(40), S(234), S(320), S(26), hwnd, reinterpret_cast<HMENU>(IDC_CHK_START), nullptr, nullptr);
            g_chkLaunch = CreateWindowA("BUTTON", "Launch FlowState right after installation", WS_CHILD | WS_VISIBLE | BS_OWNERDRAW,
                S(40), S(264), S(360), S(26), hwnd, reinterpret_cast<HMENU>(IDC_CHK_LAUNCH), nullptr, nullptr);

            attach_hover(g_chkPortable);
            attach_hover(g_chkDesktop);
            attach_hover(g_chkStart);
            attach_hover(g_chkLaunch);

            g_btnInstall = CreateWindowA("BUTTON", "Install FlowState", WS_CHILD | WS_VISIBLE | BS_OWNERDRAW,
                S(290), S(374), S(146), S(36), hwnd, reinterpret_cast<HMENU>(IDC_BTN_INSTALL), nullptr, nullptr);
            g_btnCancel = CreateWindowA("BUTTON", "Cancel", WS_CHILD | WS_VISIBLE | BS_OWNERDRAW,
                S(444), S(374), S(92), S(36), hwnd, reinterpret_cast<HMENU>(IDC_BTN_CANCEL), nullptr, nullptr);
            attach_hover(g_btnInstall);
            attach_hover(g_btnCancel);
            return 0;
        }
        case WM_ERASEBKGND:
            return 1;
        case WM_PAINT:
            paint_window(hwnd);
            return 0;
        case WM_DRAWITEM: {
            auto* dis = reinterpret_cast<const DRAWITEMSTRUCT*>(lp);
            if (dis->CtlID == IDC_BTN_INSTALL || dis->CtlID == IDC_BTN_CANCEL || dis->CtlID == IDC_BTN_BROWSE) {
                draw_modern_button(dis);
            } else {
                draw_modern_checkbox(dis);
            }
            return TRUE;
        }
        case WM_CTLCOLOREDIT: {
            HDC hdc = reinterpret_cast<HDC>(wp);
            SetBkColor(hdc, CLR_INPUT_BG);
            SetTextColor(hdc, CLR_TEXT);
            return reinterpret_cast<LRESULT>(g_brInput);
        }
        case WM_COMMAND: {
            int id = LOWORD(wp);
            if (id == IDC_BTN_BROWSE) {
                browse_install_folder();
            } else if (id == IDC_CHK_PORTABLE || id == IDC_CHK_DESKTOP || id == IDC_CHK_START || id == IDC_CHK_LAUNCH) {
                int idx = chk_index(id);
                g_chkStates[idx] = !g_chkStates[idx];
                InvalidateRect(reinterpret_cast<HWND>(lp), nullptr, FALSE);
            } else if (id == IDC_BTN_INSTALL) {
                char dirBuf[MAX_PATH] = {0};
                GetWindowTextA(g_editDir, dirBuf, MAX_PATH);
                perform_install(false, dirBuf, g_chkStates[1], g_chkStates[2], g_chkStates[3], g_chkStates[0]);
            } else if (id == IDC_BTN_CANCEL) {
                PostQuitMessage(0);
            }
            return 0;
        }
        case WM_DESTROY:
            if (g_hBigIcon) DestroyIcon(g_hBigIcon);
            if (g_fontTitle) DeleteObject(g_fontTitle);
            if (g_fontSub) DeleteObject(g_fontSub);
            if (g_fontBody) DeleteObject(g_fontBody);
            if (g_fontBold) DeleteObject(g_fontBold);
            if (g_fontSmall) DeleteObject(g_fontSmall);
            if (g_brBg) DeleteObject(g_brBg);
            if (g_brCard) DeleteObject(g_brCard);
            if (g_brInput) DeleteObject(g_brInput);
            PostQuitMessage(0);
            return 0;
    }
    return DefWindowProcA(hwnd, msg, wp, lp);
}

int WINAPI WinMain(HINSTANCE hInst, HINSTANCE, LPSTR lpCmdLine, int nCmdShow) {
    char selfBuf[MAX_PATH] = {0};
    GetModuleFileNameA(nullptr, selfBuf, MAX_PATH);
    g_selfPath = selfBuf;

    if (lpCmdLine && std::strstr(lpCmdLine, "--verify") != nullptr) {
        bool ok = (FLOWSTATE_EXE_LEN > 100000 && FLOWSTATE_EXE_BYTES[0] == 'M' && FLOWSTATE_EXE_BYTES[1] == 'Z' && FLOWSTATE_README_LEN > 100);
        return ok ? 0 : 2;
    }

    CoInitializeEx(nullptr, COINIT_APARTMENTTHREADED);

    bool silent = lpCmdLine && (std::strstr(lpCmdLine, "/S") != nullptr ||
                                std::strstr(lpCmdLine, "/s") != nullptr ||
                                std::strstr(lpCmdLine, "--silent") != nullptr);

    if (lpCmdLine && std::strstr(lpCmdLine, "--uninstall") != nullptr) {
        run_uninstall(silent);
        CoUninitialize();
        return 0;
    }

    if (silent) {
        std::string cliDir;
        if (lpCmdLine) {
            const char* p = std::strstr(lpCmdLine, "/D=");
            if (!p) p = std::strstr(lpCmdLine, "--dir=");
            if (p) {
                const char* val = std::strchr(p, '=') + 1;
                if (*val == '"') {
                    val++;
                    const char* endq = std::strchr(val, '"');
                    cliDir = endq ? std::string(val, endq) : std::string(val);
                } else {
                    const char* endsp = std::strchr(val, ' ');
                    cliDir = endsp ? std::string(val, endsp) : std::string(val);
                }
            }
        }
        bool portable = !cliDir.empty() && is_non_system_drive(cliDir);
        bool ok = perform_install(true, cliDir, true, true, false, portable);
        CoUninitialize();
        return ok ? 0 : 1;
    }

    // Query system DPI cleanly under PerMonitorV2 manifest
    HDC screenDc = GetDC(nullptr);
    if (screenDc) {
        g_dpi = GetDeviceCaps(screenDc, LOGPIXELSX);
        ReleaseDC(nullptr, screenDc);
    }

    g_brBg = CreateSolidBrush(CLR_BG);
    g_brCard = CreateSolidBrush(CLR_CARD);
    g_brInput = CreateSolidBrush(CLR_INPUT_BG);

    INITCOMMONCONTROLSEX icc{ sizeof(icc), ICC_STANDARD_CLASSES };
    InitCommonControlsEx(&icc);

    const char* cls = "FlowStateModernSetupWnd";
    WNDCLASSA wc{};
    wc.lpfnWndProc = WndProc;
    wc.hInstance = hInst;
    wc.lpszClassName = cls;
    wc.hIcon = LoadIconA(hInst, MAKEINTRESOURCEA(1));
    wc.hCursor = LoadCursor(nullptr, IDC_ARROW);
    wc.hbrBackground = g_brBg;
    RegisterClassA(&wc);

    int cw = S(560), ch = S(430);
    DWORD style = WS_OVERLAPPED | WS_CAPTION | WS_SYSMENU | WS_MINIMIZEBOX;
    RECT wr{ 0, 0, cw, ch };
    AdjustWindowRectEx(&wr, style, FALSE, 0);
    int ww = wr.right - wr.left;
    int wh = wr.bottom - wr.top;
    int sx = (GetSystemMetrics(SM_CXSCREEN) - ww) / 2;
    int sy = (GetSystemMetrics(SM_CYSCREEN) - wh) / 2;

    g_hwnd = CreateWindowExA(0, cls, "FlowState Setup", style,
                             sx, sy, ww, wh, nullptr, nullptr, hInst, nullptr);
    apply_dark_dwm(g_hwnd);
    ShowWindow(g_hwnd, nCmdShow);
    UpdateWindow(g_hwnd);

    MSG msg{};
    while (GetMessageA(&msg, nullptr, 0, 0)) {
        if (msg.message == WM_KEYDOWN && msg.wParam == VK_ESCAPE) {
            PostQuitMessage(0);
            break;
        }
        TranslateMessage(&msg);
        DispatchMessageA(&msg);
    }

    CoUninitialize();
    return 0;
}
