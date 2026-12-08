#define WIN32_LEAN_AND_MEAN
#include <winsock2.h>
#include <ws2tcpip.h>
#include <windows.h>
#include <shellapi.h>
#include <shlobj.h>

#include <atomic>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <fstream>
#include <mutex>
#include <sstream>
#include <string>
#include <thread>

#include "embedded_html.h"

#pragma comment(lib, "ws2_32.lib")

static std::mutex g_file_mutex;
static std::atomic<bool> g_running{true};
static std::string g_state_path;
static std::string g_profile_dir;

static std::string get_local_appdata_dir() {
    char buf[MAX_PATH] = {0};
    DWORD len = GetEnvironmentVariableA("LOCALAPPDATA", buf, MAX_PATH);
    if (len > 0 && len < MAX_PATH) return std::string(buf);
    return ".";
}

static void ensure_dir(const std::string& path) {
    CreateDirectoryA(path.c_str(), nullptr);
}

static std::string read_file_str(const std::string& path) {
    std::lock_guard<std::mutex> lk(g_file_mutex);
    std::ifstream ifs(path, std::ios::binary);
    if (!ifs) return "{}";
    std::ostringstream oss;
    oss << ifs.rdbuf();
    std::string out = oss.str();
    return out.empty() ? "{}" : out;
}

static void write_file_str(const std::string& path, const std::string& data) {
    std::lock_guard<std::mutex> lk(g_file_mutex);
    std::string tmp = path + ".tmp";
    {
        std::ofstream ofs(tmp, std::ios::binary | std::ios::trunc);
        if (!ofs) return;
        ofs.write(data.data(), static_cast<std::streamsize>(data.size()));
    }
    MoveFileExA(tmp.c_str(), path.c_str(), MOVEFILE_REPLACE_EXISTING);
}

static bool is_port_open(unsigned short port) {
    SOCKET s = socket(AF_INET, SOCK_STREAM, IPPROTO_TCP);
    if (s == INVALID_SOCKET) return false;
    sockaddr_in addr{};
    addr.sin_family = AF_INET;
    addr.sin_port = htons(port);
    inet_pton(AF_INET, "127.0.0.1", &addr.sin_addr);
    bool ok = (connect(s, reinterpret_cast<sockaddr*>(&addr), sizeof(addr)) == 0);
    closesocket(s);
    return ok;
}

static void send_all(SOCKET s, const char* data, size_t len) {
    size_t sent = 0;
    while (sent < len) {
        int n = send(s, data + sent, static_cast<int>(len - sent), 0);
        if (n <= 0) break;
        sent += static_cast<size_t>(n);
    }
}

static void send_response(SOCKET s, const char* status, const char* content_type, const char* body, size_t len) {
    std::ostringstream hdr;
    hdr << "HTTP/1.1 " << status << "\r\n"
        << "Content-Type: " << content_type << "\r\n"
        << "Content-Length: " << len << "\r\n"
        << "Cache-Control: no-store\r\n"
        << "Connection: close\r\n\r\n";
    std::string h = hdr.str();
    send_all(s, h.data(), h.size());
    if (len > 0) send_all(s, body, len);
}

static void handle_client(SOCKET client) {
    std::string req;
    char buf[4096];
    size_t header_end = std::string::npos;

    while (true) {
        int n = recv(client, buf, sizeof(buf), 0);
        if (n <= 0) break;
        req.append(buf, static_cast<size_t>(n));
        header_end = req.find("\r\n\r\n");
        if (header_end != std::string::npos) break;
        if (req.size() > 65536) break;
    }

    if (header_end == std::string::npos) {
        closesocket(client);
        return;
    }

    std::string headers = req.substr(0, header_end);
    std::string body = req.substr(header_end + 4);

    // Parse method & path
    std::istringstream iss(headers);
    std::string method, path;
    iss >> method >> path;

    // Parse Content-Length if POST
    size_t content_len = 0;
    std::string low_hdr = headers;
    for (char& c : low_hdr) c = static_cast<char>(tolower(static_cast<unsigned char>(c)));
    size_t cl_pos = low_hdr.find("content-length:");
    if (cl_pos != std::string::npos) {
        content_len = static_cast<size_t>(std::strtoul(low_hdr.c_str() + cl_pos + 15, nullptr, 10));
    }

    while (body.size() < content_len && body.size() < 8 * 1024 * 1024) {
        int n = recv(client, buf, sizeof(buf), 0);
        if (n <= 0) break;
        body.append(buf, static_cast<size_t>(n));
    }
    if (content_len > 0 && body.size() > content_len) {
        body.resize(content_len);
    }

    if (method == "GET" && (path == "/" || path == "/index.html")) {
        send_response(client, "200 OK", "text/html; charset=utf-8",
                      reinterpret_cast<const char*>(FLOWSTATE_HTML), FLOWSTATE_HTML_LEN);
    } else if (method == "GET" && path == "/api/state") {
        std::string json = read_file_str(g_state_path);
        send_response(client, "200 OK", "application/json; charset=utf-8", json.data(), json.size());
    } else if (method == "POST" && path == "/api/state") {
        size_t first = body.find_first_not_of(" \t\r\n");
        size_t last = body.find_last_not_of(" \t\r\n");
        bool valid_json = (first != std::string::npos && last != std::string::npos &&
                           body[first] == '{' && body[last] == '}' && body.size() <= 10 * 1024 * 1024);
        if (!valid_json) {
            const char* bad = "{\"ok\":false,\"error\":\"Invalid JSON object\"}";
            send_response(client, "400 Bad Request", "application/json", bad, std::strlen(bad));
        } else {
            write_file_str(g_state_path, body);
            const char* ok = "{\"ok\":true}";
            send_response(client, "200 OK", "application/json", ok, std::strlen(ok));
        }
    } else {
        const char* nf = "Not Found";
        send_response(client, "404 Not Found", "text/plain", nf, std::strlen(nf));
    }

    closesocket(client);
}

static std::string find_browser_exe() {
    const char* candidates[] = {
        "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
        "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
        "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
        "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe"
    };
    for (const char* p : candidates) {
        DWORD attr = GetFileAttributesA(p);
        if (attr != INVALID_FILE_ATTRIBUTES && !(attr & FILE_ATTRIBUTE_DIRECTORY)) {
            return std::string(p);
        }
    }
    return "";
}

static HANDLE launch_app_window(const std::string& url) {
    std::string browser = find_browser_exe();
    if (!browser.empty()) {
        std::string cmd = "\"" + browser + "\" --app=\"" + url + "\" --user-data-dir=\"" + g_profile_dir + "\" --new-window";
        STARTUPINFOA si{};
        si.cb = sizeof(si);
        PROCESS_INFORMATION pi{};
        std::string mutable_cmd = cmd;
        if (CreateProcessA(nullptr, &mutable_cmd[0], nullptr, nullptr, FALSE, 0, nullptr, nullptr, &si, &pi)) {
            CloseHandle(pi.hThread);
            return pi.hProcess;
        }
    }
    ShellExecuteA(nullptr, "open", url.c_str(), nullptr, nullptr, SW_SHOWNORMAL);
    return nullptr;
}

static std::string get_exe_dir() {
    char buf[MAX_PATH] = {0};
    DWORD n = GetModuleFileNameA(nullptr, buf, MAX_PATH);
    if (n == 0 || n >= MAX_PATH) return ".";
    std::string p(buf);
    size_t pos = p.find_last_of("\\/");
    return (pos != std::string::npos) ? p.substr(0, pos) : ".";
}

static bool file_exists(const std::string& path) {
    DWORD attr = GetFileAttributesA(path.c_str());
    return attr != INVALID_FILE_ATTRIBUTES && !(attr & FILE_ATTRIBUTE_DIRECTORY);
}

int WINAPI WinMain(HINSTANCE, HINSTANCE, LPSTR, int) {
    WSADATA wsa{};
    if (WSAStartup(MAKEWORD(2, 2), &wsa) != 0) return 1;

    std::string exe_dir = get_exe_dir();
    std::string app_root = file_exists(exe_dir + "\\portable_data.flag")
        ? (exe_dir + "\\FlowStateData")
        : (get_local_appdata_dir() + "\\FlowState");
    ensure_dir(app_root);
    g_profile_dir = app_root + "\\Profile";
    ensure_dir(g_profile_dir);
    g_state_path = app_root + "\\flowstate_disk.json";

    const unsigned short PREFERRED_PORT = 47821;
    if (is_port_open(PREFERRED_PORT)) {
        std::string url = "http://127.0.0.1:" + std::to_string(PREFERRED_PORT);
        HANDLE h = launch_app_window(url);
        if (h) CloseHandle(h);
        WSACleanup();
        return 0;
    }

    SOCKET srv = socket(AF_INET, SOCK_STREAM, IPPROTO_TCP);
    if (srv == INVALID_SOCKET) {
        WSACleanup();
        return 1;
    }

    sockaddr_in addr{};
    addr.sin_family = AF_INET;
    inet_pton(AF_INET, "127.0.0.1", &addr.sin_addr);
    addr.sin_port = htons(PREFERRED_PORT);

    if (bind(srv, reinterpret_cast<sockaddr*>(&addr), sizeof(addr)) == SOCKET_ERROR) {
        addr.sin_port = 0; // Fallback to any free port
        if (bind(srv, reinterpret_cast<sockaddr*>(&addr), sizeof(addr)) == SOCKET_ERROR) {
            closesocket(srv);
            WSACleanup();
            return 1;
        }
    }

    int addr_len = sizeof(addr);
    getsockname(srv, reinterpret_cast<sockaddr*>(&addr), &addr_len);
    unsigned short bound_port = ntohs(addr.sin_port);

    if (listen(srv, SOMAXCONN) == SOCKET_ERROR) {
        closesocket(srv);
        WSACleanup();
        return 1;
    }

    std::thread server_thread([srv]() {
        while (g_running.load()) {
            SOCKET client = accept(srv, nullptr, nullptr);
            if (client == INVALID_SOCKET) break;
            std::thread(handle_client, client).detach();
        }
    });

    std::string url = "http://127.0.0.1:" + std::to_string(bound_port);
    HANDLE proc = launch_app_window(url);
    if (proc) {
        // If spawned window stays open, wait for user to close it; if handed off early, keep serving gracefully
        DWORD wait_res = WaitForSingleObject(proc, 4000);
        if (wait_res == WAIT_TIMEOUT) {
            WaitForSingleObject(proc, INFINITE);
        } else {
            // Browser handed off to an existing process; keep serving for session
            Sleep(1800000);
        }
        CloseHandle(proc);
    } else {
        Sleep(1800000);
    }

    g_running = false;
    closesocket(srv);
    if (server_thread.joinable()) server_thread.join();
    WSACleanup();
    return 0;
}
