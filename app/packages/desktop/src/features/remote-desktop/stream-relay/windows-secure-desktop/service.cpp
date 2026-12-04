// Amble-owned Windows UAC capture. No shell, registry UAC edits or network listener.
#define WIN32_LEAN_AND_MEAN
#define NOMINMAX
#include <windows.h>
#include <wtsapi32.h>
#include <tlhelp32.h>
#include <sddl.h>
#include <winternl.h>
#include <algorithm>
#include <atomic>
#include <thread>
#include <vector>
#include <string>
#include <cmath>
#include "policy.h"
#include "caller-policy.h"
#include "../virtual-display/windows-package-trust.h"
#pragma comment(lib, "wtsapi32.lib")
#pragma comment(lib, "user32.lib")
#pragma comment(lib, "gdi32.lib")

using namespace ambleOwnerDesktop;
static constexpr wchar_t serviceName[] = L"AmbleCodeOwnerDesktop";
static constexpr wchar_t pipeName[] = L"\\\\.\\pipe\\AmbleCode.OwnerDesktop.v1";
static SERVICE_STATUS_HANDLE statusHandle = nullptr;
static SERVICE_STATUS serviceStatus = {};
static std::atomic<bool> stopping{false};
static HANDLE workersJob = nullptr;

struct Handle {
  HANDLE value = nullptr;
  ~Handle() { if (value && value != INVALID_HANDLE_VALUE) CloseHandle(value); }
  explicit Handle(HANDLE h = nullptr) : value(h) {}
  Handle(const Handle&) = delete;
  Handle& operator=(const Handle&) = delete;
};
struct ServiceHandle {
  SC_HANDLE value = nullptr;
  ~ServiceHandle() { if (value) CloseServiceHandle(value); }
  explicit ServiceHandle(SC_HANDLE h = nullptr) : value(h) {}
};
static std::wstring selfPath() {
  wchar_t file[32768] = {};
  DWORD length = GetModuleFileNameW(nullptr, file, 32768);
  return length && length < 32768 ? std::wstring(file, length) : L"";
}
static std::wstring executablePath(HANDLE process) {
  wchar_t file[32768] = {};
  DWORD length = 32768;
  return QueryFullProcessImageNameW(process, 0, file, &length) ? std::wstring(file, length) : L"";
}
static bool systemProcess(HANDLE process) {
  Handle token;
  if (!OpenProcessToken(process, TOKEN_QUERY, &token.value)) return false;
  BYTE buffer[512] = {};
  DWORD size = 0;
  return GetTokenInformation(token.value, TokenUser, buffer, sizeof(buffer), &size) &&
    IsWellKnownSid(reinterpret_cast<TOKEN_USER*>(buffer)->User.Sid, WinLocalSystemSid);
}
static bool trustedSelf(amblePackageTrust::Locks& locks) {
  const auto path = selfPath();
  const auto root = amblePackageTrust::folder(FOLDERID_ProgramFiles);
  return path.size() > 60 && amblePackageTrust::protectedFile(path, root, locks) &&
    amblePackageTrust::signedFile(path, false);
}
static std::wstring installationRoot() {
  auto path = selfPath();
  const std::wstring suffix = L"\\resources\\native-owner-desktop\\amble-owner-desktop.exe";
  if (path.size() <= suffix.size() ||
    _wcsicmp(path.c_str() + path.size() - suffix.size(), suffix.c_str())) return L"";
  return path.substr(0, path.size() - suffix.size());
}
static DWORD parentId(DWORD pid) {
  Handle snapshot(CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0));
  PROCESSENTRY32W entry = {};
  entry.dwSize = sizeof(entry);
  if (!Process32FirstW(snapshot.value, &entry)) return 0;
  do { if (entry.th32ProcessID == pid) return entry.th32ParentProcessID; }
  while (Process32NextW(snapshot.value, &entry));
  return 0;
}
static bool hardenedCallerImage(const std::wstring& path) {
  Handle file(CreateFileW(path.c_str(), GENERIC_READ, FILE_SHARE_READ, nullptr,
    OPEN_EXISTING, FILE_ATTRIBUTE_NORMAL, nullptr));
  LARGE_INTEGER size = {};
  if (!file.value || file.value == INVALID_HANDLE_VALUE || !GetFileSizeEx(file.value, &size) ||
      size.QuadPart <= 0 || size.QuadPart > 512LL * 1024 * 1024) return false;
  Handle mapping(CreateFileMappingW(file.value, nullptr, PAGE_READONLY, 0, 0, nullptr));
  const auto* bytes = mapping.value ? static_cast<const BYTE*>(
    MapViewOfFile(mapping.value, FILE_MAP_READ, 0, 0, 0)) : nullptr;
  if (!bytes) return false;
  const bool result = hardenedCallerBytes(bytes, static_cast<size_t>(size.QuadPart));
  UnmapViewOfFile(bytes);
  return result;
}
static bool authoredMainProcess(HANDLE process, const std::wstring& path) {
  BOOL wow64 = FALSE, debugged = TRUE;
  if (!IsWow64Process(process, &wow64) || wow64 ||
      !CheckRemoteDebuggerPresent(process, &debugged) || debugged) return false;
  const auto query = reinterpret_cast<decltype(NtQueryInformationProcess)*>(
    GetProcAddress(GetModuleHandleW(L"ntdll.dll"), "NtQueryInformationProcess"));
  PROCESS_BASIC_INFORMATION info = {};
  PEB peb = {};
  RTL_USER_PROCESS_PARAMETERS parameters = {};
  if (!query || query(process, ProcessBasicInformation, &info, sizeof(info), nullptr) < 0 ||
      !ReadProcessMemory(process, info.PebBaseAddress, &peb, sizeof(peb), nullptr) ||
      !ReadProcessMemory(process, peb.ProcessParameters, &parameters, sizeof(parameters), nullptr) ||
      !parameters.CommandLine.Length || parameters.CommandLine.Length > 32766 ||
      parameters.CommandLine.Length % sizeof(wchar_t) ||
      parameters.CommandLine.Length > parameters.CommandLine.MaximumLength) return false;
  std::wstring command(parameters.CommandLine.Length / sizeof(wchar_t), L'\0');
  if (!ReadProcessMemory(process, parameters.CommandLine.Buffer, command.data(),
      parameters.CommandLine.Length, nullptr)) return false;
  while (!command.empty() && (command.back() == L' ' || command.back() == L'\t')) command.pop_back();
  // Debug/alternate-entry flags and Node scripts never identify the authored UI.
  return command == path || command == L"\"" + path + L"\"";
}
// ADR-0092 and the 2026-11-06 Amble rename: the desktop executable is Amble.exe. An
// installation not yet upgraded still holds Lyre.exe, or Lyre Foundation.exe from 0.1.9 and
// earlier; accept an older name only while every newer one is absent, and until at least
// 2027-10-27. Exactly one path is returned, so the admission check never accepts two images.
static std::wstring desktopExecutablePath(const std::wstring& root) {
  for (const wchar_t* name : {L"\\Amble.exe", L"\\Lyre.exe"}) {
    const auto candidate = root + name;
    if (GetFileAttributesW(candidate.c_str()) != INVALID_FILE_ATTRIBUTES) return candidate;
  }
  return root + L"\\Lyre Foundation.exe";
}
static bool clientAdmission(HANDLE pipe, DWORD& sessionId, DWORD& parentPid,
    amblePackageTrust::Locks& locks) {
  ULONG pid = 0;
  if (!GetNamedPipeClientProcessId(pipe, &pid)) return false;
  Handle client(OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION | SYNCHRONIZE, FALSE, pid));
  if (!client.value || executablePath(client.value) != selfPath() ||
    !ProcessIdToSessionId(pid, &sessionId) || !sessionId) return false;
  parentPid = parentId(pid);
  Handle parent(OpenProcess(PROCESS_QUERY_INFORMATION | PROCESS_VM_READ | SYNCHRONIZE, FALSE, parentPid));
  const auto root = installationRoot();
  const auto path = desktopExecutablePath(root);
  DWORD parentSession = 0;
  if (root.empty() || !parent.value || executablePath(parent.value) != path ||
    !ProcessIdToSessionId(parentPid, &parentSession) || parentSession != sessionId ||
    !amblePackageTrust::protectedFile(path, amblePackageTrust::folder(FOLDERID_ProgramFiles), locks) ||
    !amblePackageTrust::signedFile(path, false) || !hardenedCallerImage(path) ||
    !authoredMainProcess(parent.value, path)) return false;
  Handle clientToken, parentToken;
  BYTE a[512] = {}, b[512] = {};
  DWORD size = 0;
  return OpenProcessToken(client.value, TOKEN_QUERY, &clientToken.value) &&
    OpenProcessToken(parent.value, TOKEN_QUERY, &parentToken.value) &&
    GetTokenInformation(clientToken.value, TokenUser, a, sizeof(a), &size) &&
    GetTokenInformation(parentToken.value, TokenUser, b, sizeof(b), &size) &&
    EqualSid(reinterpret_cast<TOKEN_USER*>(a)->User.Sid, reinterpret_cast<TOKEN_USER*>(b)->User.Sid);
}
static bool serverAdmission(HANDLE pipe) {
  ULONG pid = 0;
  if (!GetNamedPipeServerProcessId(pipe, &pid)) return false;
  Handle server(OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, FALSE, pid));
  ServiceHandle scm(OpenSCManagerW(nullptr, nullptr, SC_MANAGER_CONNECT));
  ServiceHandle service(OpenServiceW(scm.value, serviceName, SERVICE_QUERY_STATUS));
  SERVICE_STATUS_PROCESS status = {};
  DWORD bytes = 0;
  return server.value && service.value && systemProcess(server.value) &&
    executablePath(server.value) == selfPath() && QueryServiceStatusEx(service.value,
      SC_STATUS_PROCESS_INFO, reinterpret_cast<BYTE*>(&status), sizeof(status), &bytes) &&
    status.dwCurrentState == SERVICE_RUNNING && status.dwProcessId == pid;
}
static bool readBytes(HANDLE pipe, void* target, DWORD bytes) {
  auto* output = static_cast<BYTE*>(target);
  DWORD offset = 0;
  while (offset < bytes) {
    DWORD count = 0;
    if (!ReadFile(pipe, output + offset, bytes - offset, &count, nullptr) || !count) return false;
    offset += count;
  }
  return true;
}
static bool writeBytes(HANDLE pipe, const void* data, DWORD bytes) {
  const auto* input = static_cast<const BYTE*>(data);
  DWORD offset = 0;
  while (offset < bytes) {
    DWORD count = 0;
    if (!WriteFile(pipe, input + offset, bytes - offset, &count, nullptr) || !count) return false;
    offset += count;
  }
  return true;
}
static int proxy() {
  amblePackageTrust::Locks locks;
  if (!trustedSelf(locks)) return 10;
  Handle pipe(CreateFileW(pipeName, GENERIC_READ | GENERIC_WRITE, 0, nullptr, OPEN_EXISTING,
    SECURITY_SQOS_PRESENT | SECURITY_IDENTIFICATION, nullptr));
  if (pipe.value == INVALID_HANDLE_VALUE && GetLastError() == ERROR_PIPE_BUSY && WaitNamedPipeW(pipeName, 1000))
    pipe.value = CreateFileW(pipeName, GENERIC_READ | GENERIC_WRITE, 0, nullptr, OPEN_EXISTING,
      SECURITY_SQOS_PRESENT | SECURITY_IDENTIFICATION, nullptr);
  if (pipe.value == INVALID_HANDLE_VALUE || !serverAdmission(pipe.value)) return 11;
  Hello hello = {};
  if (!readBytes(GetStdHandle(STD_INPUT_HANDLE), &hello, sizeof(hello)) || !validHello(hello) ||
      !writeBytes(pipe.value, &hello, sizeof(hello))) return 12;
  std::atomic<bool> ended{false};
  std::thread output([&]() {
    std::vector<BYTE> buffer(65536);
    while (!ended) {
      DWORD count = 0;
      if (!ReadFile(pipe.value, buffer.data(), static_cast<DWORD>(buffer.size()), &count, nullptr) ||
          !count || !writeBytes(GetStdHandle(STD_OUTPUT_HANDLE), buffer.data(), count)) break;
    }
    ended = true;
  });
  // Input is fixed-size records; EOF disposes the pipe and its worker.
  Command command = {};
  while (!ended) {
    DWORD available = 0;
    if (!PeekNamedPipe(GetStdHandle(STD_INPUT_HANDLE), nullptr, 0, nullptr, &available, nullptr)) break;
    if (available < sizeof(command)) { Sleep(5); continue; }
    if (!readBytes(GetStdHandle(STD_INPUT_HANDLE), &command, sizeof(command))) break;
    if (memcmp(command.magic, "LWC1", 4) || !writeBytes(pipe.value, &command, sizeof(command))) break;
  }
  ended = true;
  CancelSynchronousIo(output.native_handle());
  output.join();
  return 0;
}
static bool unlocked(DWORD sessionId) {
  LPWSTR buffer = nullptr;
  DWORD bytes = 0;
  if (!WTSQuerySessionInformationW(WTS_CURRENT_SERVER_HANDLE, sessionId, WTSSessionInfoEx, &buffer, &bytes))
    return false;
  const auto* info = reinterpret_cast<WTSINFOEXW*>(buffer);
  const bool valid = bytes >= sizeof(WTSINFOEXW) && info->Level == 1 &&
    info->Data.WTSInfoExLevel1.SessionState == WTSActive &&
    info->Data.WTSInfoExLevel1.SessionFlags == WTS_SESSIONSTATE_UNLOCK;
  WTSFreeMemory(buffer);
  return valid;
}
struct Desktop {
  HDESK handle = nullptr;
  ~Desktop() { if (handle) CloseDesktop(handle); }
};
static std::wstring desktopName(HDESK desktop) {
  wchar_t name[256] = {};
  DWORD bytes = 0;
  return GetUserObjectInformationW(desktop, UOI_NAME, name, sizeof(name), &bytes) ? name : L"";
}
struct MonitorMatch { const Hello* hello; bool found = false; };
static BOOL CALLBACK matchMonitor(HMONITOR monitor, HDC, LPRECT, LPARAM context) {
  auto* match = reinterpret_cast<MonitorMatch*>(context);
  MONITORINFO info = {};
  info.cbSize = sizeof(info);
  if (GetMonitorInfoW(monitor, &info) && info.rcMonitor.left == match->hello->x &&
      info.rcMonitor.top == match->hello->y &&
      info.rcMonitor.right - info.rcMonitor.left == static_cast<LONG>(match->hello->width) &&
      info.rcMonitor.bottom - info.rcMonitor.top == static_cast<LONG>(match->hello->height))
    match->found = true;
  return TRUE;
}
static bool exactMonitor(const Hello& hello) {
  MonitorMatch match{&hello};
  return EnumDisplayMonitors(nullptr, nullptr, matchMonitor, reinterpret_cast<LPARAM>(&match)) && match.found;
}
static bool capture(HANDLE pipe, const Hello& h, uint32_t sequence, DWORD sessionId) {
  const double factor = std::min({1.0, double(h.maxWidth) / h.width, double(h.maxHeight) / h.height});
  const auto width = static_cast<uint32_t>(std::floor(h.width * factor));
  const auto height = static_cast<uint32_t>(std::floor(h.height * factor));
  if (width < 320 || height < 200) return false;
  HDC source = GetDC(nullptr);
  HDC destination = source ? CreateCompatibleDC(source) : nullptr;
  BITMAPINFO bitmap = {};
  bitmap.bmiHeader.biSize = sizeof(BITMAPINFOHEADER);
  bitmap.bmiHeader.biWidth = static_cast<LONG>(width);
  bitmap.bmiHeader.biHeight = -static_cast<LONG>(height);
  bitmap.bmiHeader.biPlanes = 1;
  bitmap.bmiHeader.biBitCount = 32;
  bitmap.bmiHeader.biCompression = BI_RGB;
  void* pixels = nullptr;
  HBITMAP image = destination ? CreateDIBSection(destination, &bitmap, DIB_RGB_COLORS, &pixels, nullptr, 0) : nullptr;
  HGDIOBJ previous = image ? SelectObject(destination, image) : nullptr;
  bool result = image && previous && StretchBlt(destination, 0, 0, static_cast<int>(width),
    static_cast<int>(height), source, h.x, h.y, static_cast<int>(h.width),
    static_cast<int>(h.height), SRCCOPY | CAPTUREBLT);
  if (result) {
    CURSORINFO cursor = {};
    cursor.cbSize = sizeof(cursor);
    if (GetCursorInfo(&cursor) && (cursor.flags & CURSOR_SHOWING) &&
        cursor.ptScreenPos.x >= h.x && cursor.ptScreenPos.x < h.x + static_cast<LONG>(h.width) &&
        cursor.ptScreenPos.y >= h.y && cursor.ptScreenPos.y < h.y + static_cast<LONG>(h.height))
      DrawIconEx(destination, static_cast<int>((cursor.ptScreenPos.x - h.x) * factor),
        static_cast<int>((cursor.ptScreenPos.y - h.y) * factor), cursor.hCursor, 0, 0, 0, nullptr, DI_NORMAL);
    auto* bytes = static_cast<BYTE*>(pixels);
    const uint32_t size = width * height * 4;
    for (uint32_t i = 0; i < size; i += 4) { std::swap(bytes[i], bytes[i + 2]); bytes[i + 3] = 255; }
    FrameHeader header{{'L','W','F','1'}, size, width, height, sequence, 3};
    // Never publish an image captured during a transition to the login desktop.
    Desktop fresh;
    fresh.handle = OpenInputDesktop(0, FALSE, DESKTOP_READOBJECTS | DESKTOP_WRITEOBJECTS);
    if (!unlocked(sessionId) || !fresh.handle) result = false;
    else if (desktopName(fresh.handle) == L"Winlogon")
      result = writeBytes(pipe, &header, sizeof(header)) && writeBytes(pipe, pixels, size);
  }
  if (previous) SelectObject(destination, previous);
  if (image) DeleteObject(image);
  if (destination) DeleteDC(destination);
  if (source) ReleaseDC(nullptr, source);
  return result;
}
static INPUT keyboard(const Command& c) {
  INPUT input = {};
  input.type = INPUT_KEYBOARD;
  input.ki.wVk = c.kind == 4 ? 0 : static_cast<WORD>(c.a);
  input.ki.wScan = c.kind == 4 ? static_cast<WORD>(c.a) : 0;
  input.ki.dwFlags = c.kind == 4 ? KEYEVENTF_UNICODE : ((c.flags & 1) ? KEYEVENTF_EXTENDEDKEY : 0);
  if (c.flags & 2) input.ki.dwFlags |= KEYEVENTF_KEYUP;
  return input;
}
static bool inject(const Hello& h, const Command& c, std::vector<INPUT>& held) {
  std::vector<INPUT> inputs;
  if (c.kind == 1 || c.kind == 4) inputs.push_back(keyboard(c));
  else {
    INPUT input = {};
    input.type = INPUT_MOUSE;
    if (c.kind == 2) {
      const auto x = h.x + MulDiv(c.a, static_cast<int>(h.width - 1), 16384);
      const auto y = h.y + MulDiv(c.b, static_cast<int>(h.height - 1), 16384);
      const int virtualWidth = GetSystemMetrics(SM_CXVIRTUALSCREEN);
      const int virtualHeight = GetSystemMetrics(SM_CYVIRTUALSCREEN);
      if (virtualWidth <= 1 || virtualHeight <= 1) return false;
      input.mi.dx = MulDiv(x - GetSystemMetrics(SM_XVIRTUALSCREEN), 65535, virtualWidth - 1);
      input.mi.dy = MulDiv(y - GetSystemMetrics(SM_YVIRTUALSCREEN), 65535, virtualHeight - 1);
      input.mi.dwFlags = MOUSEEVENTF_MOVE | MOUSEEVENTF_ABSOLUTE | MOUSEEVENTF_VIRTUALDESK;
      static constexpr DWORD down[] = {0, MOUSEEVENTF_LEFTDOWN, MOUSEEVENTF_RIGHTDOWN, MOUSEEVENTF_MIDDLEDOWN};
      static constexpr DWORD up[] = {0, MOUSEEVENTF_LEFTUP, MOUSEEVENTF_RIGHTUP, MOUSEEVENTF_MIDDLEUP};
      if (c.flags) input.mi.dwFlags |= (c.flags & 4 ? up : down)[c.flags & 3];
      inputs.push_back(input);
    } else {
      if (c.a) { input.mi.dwFlags = MOUSEEVENTF_HWHEEL; input.mi.mouseData = static_cast<DWORD>(c.a); inputs.push_back(input); }
      if (c.b) { input.mi.dwFlags = MOUSEEVENTF_WHEEL; input.mi.mouseData = static_cast<DWORD>(-c.b); inputs.push_back(input); }
    }
  }
  if (inputs.empty()) return true;
  if (SendInput(static_cast<UINT>(inputs.size()), inputs.data(), sizeof(INPUT)) != inputs.size()) return false;
  if (c.kind == 1 || c.kind == 4) {
    auto match = [&](const INPUT& i) { return i.type == INPUT_KEYBOARD &&
      (c.kind == 4 ? i.ki.wVk == 0 && i.ki.wScan == c.a : i.ki.wVk == c.a); };
    const auto found = std::find_if(held.begin(), held.end(), match);
    if (c.flags & 2) { if (found != held.end()) held.erase(found); }
    else if (found == held.end()) { auto release = inputs[0]; release.ki.dwFlags |= KEYEVENTF_KEYUP; held.push_back(release); }
  }
  if (c.kind == 2 && c.flags) {
    const DWORD up = (c.flags & 3) == 1 ? MOUSEEVENTF_LEFTUP : (c.flags & 3) == 2 ? MOUSEEVENTF_RIGHTUP : MOUSEEVENTF_MIDDLEUP;
    auto match = [&](const INPUT& i) { return i.type == INPUT_MOUSE && i.mi.dwFlags == up; };
    const auto found = std::find_if(held.begin(), held.end(), match);
    if (c.flags & 4) { if (found != held.end()) held.erase(found); }
    else if (found == held.end()) { INPUT release = {}; release.type = INPUT_MOUSE; release.mi.dwFlags = up; held.push_back(release); }
  }
  return true;
}
static int worker(HANDLE pipe, DWORD sessionId, DWORD parentPid) {
  if (!systemProcess(GetCurrentProcess())) return 20;
  DWORD ownSession = 0;
  if (!ProcessIdToSessionId(GetCurrentProcessId(), &ownSession) || ownSession != sessionId) return 21;
  Handle parent(OpenProcess(SYNCHRONIZE, FALSE, parentPid));
  if (!parent.value) return 22;
  Hello hello = {};
  DWORD available = 0;
  const auto deadline = GetTickCount64() + 5000;
  while (GetTickCount64() < deadline && PeekNamedPipe(pipe, nullptr, 0, nullptr, &available, nullptr) && available < sizeof(hello)) Sleep(10);
  if (available < sizeof(hello) || !readBytes(pipe, &hello, sizeof(hello)) || !validHello(hello)) return 23;
  SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
  std::wstring previousName;
  HDESK boundDesktop = nullptr;
  std::vector<INPUT> held;
  PSECURITY_DESCRIPTOR mutexDescriptor = nullptr;
  if (!ConvertStringSecurityDescriptorToSecurityDescriptorW(L"D:P(A;;GA;;;SY)",
      SDDL_REVISION_1, &mutexDescriptor, nullptr)) return 24;
  SECURITY_ATTRIBUTES mutexSecurity{sizeof(mutexSecurity), mutexDescriptor, FALSE};
  const auto mutexName = L"Global\\AmbleOwnerDesktopInput-" + std::to_wstring(sessionId);
  Handle inputLease(CreateMutexW(&mutexSecurity, FALSE, mutexName.c_str()));
  LocalFree(mutexDescriptor);
  PSECURITY_DESCRIPTOR actualDescriptor = nullptr;
  if (!inputLease.value || GetSecurityInfo(inputLease.value, SE_KERNEL_OBJECT,
      OWNER_SECURITY_INFORMATION | DACL_SECURITY_INFORMATION, nullptr, nullptr,
      nullptr, nullptr, &actualDescriptor) != ERROR_SUCCESS) return 24;
  const bool trustedLease = amblePackageTrust::protectedDescriptor(actualDescriptor);
  LocalFree(actualDescriptor);
  if (!trustedLease) return 24;
  bool leaseHeld = false;
  uint32_t sequence = 0;
  ULONGLONG lastFrame = 0;
  // The sealed, proof-bearing open is slice 4. Until it exists, no secure
  // desktop frame may leave this process; default deny, not clientAdmission.
  const bool proofVerified = false;
  auto releaseLease = [&]() { if (leaseHeld) ReleaseMutex(inputLease.value); leaseHeld = false; };
  auto release = [&]() {
    if (!held.empty()) SendInput(static_cast<UINT>(held.size()), held.data(), sizeof(INPUT));
    held.clear(); releaseLease();
  };
  while (WaitForSingleObject(parent.value, 0) == WAIT_TIMEOUT) {
    if (!unlocked(sessionId) || !exactMonitor(hello)) break;
    Desktop desktop;
    desktop.handle = OpenInputDesktop(0, FALSE, DESKTOP_READOBJECTS | DESKTOP_WRITEOBJECTS);
    const auto name = desktop.handle ? desktopName(desktop.handle) : L"";
    if (name != L"Default" && name != L"Winlogon") break;
    const bool secure = name == L"Winlogon";
    // Never capture or announce a secure desktop before the per-use proof.
    if (!ambleOwnerDesktop::framesAllowed(proofVerified, secure)) return 25;
    if (name != previousName) {
      release();
      if (!SetThreadDesktop(desktop.handle)) break;
      if (boundDesktop) CloseDesktop(boundDesktop);
      boundDesktop = desktop.handle;
      desktop.handle = nullptr;
      previousName = name;
      FrameHeader status{{'L','W','F','1'}, 0, 0, 0, sequence, secure ? 1u : 0u};
      if (!writeBytes(pipe, &status, sizeof(status))) break;
      lastFrame = 0;
    }
    const auto now = GetTickCount64();
    if (secure && (now - lastFrame >= 1000 / hello.fps)) {
      // Recheck lock and desktop immediately before capture, including first frame.
      if (!unlocked(sessionId) || !capture(pipe, hello, ++sequence, sessionId)) break;
      lastFrame = GetTickCount64();
    }
    if (!PeekNamedPipe(pipe, nullptr, 0, nullptr, &available, nullptr)) break;
    if (available > 65536) break;
    unsigned processed = 0;
    bool failed = false;
    while (available >= sizeof(Command) && processed++ < 64) {
      Command c = {};
      if (!readBytes(pipe, &c, sizeof(c))) { failed = true; break; }
      Desktop fresh;
      fresh.handle = OpenInputDesktop(0, FALSE, DESKTOP_READOBJECTS | DESKTOP_WRITEOBJECTS);
      const bool currentSecure = fresh.handle && desktopName(fresh.handle) == L"Winlogon";
      if (!validCommand(c, hello.control != 0, unlocked(sessionId), secure && currentSecure,
          sequence, lastFrame ? GetTickCount64() - lastFrame : 1000) ||
          !exactMonitor(hello)) { failed = true; break; }
      // Windows has one keyboard/mouse per OS session. A second owner may
      // view, but cannot release or interleave another owner's held input.
      if (!leaseHeld) {
        const auto acquired = WaitForSingleObject(inputLease.value, 0);
        if (acquired != WAIT_OBJECT_0 && acquired != WAIT_ABANDONED) { failed = true; break; }
        leaseHeld = true;
      }
      if (!inject(hello, c, held)) { failed = true; break; }
      if (held.empty()) releaseLease();
      available -= sizeof(Command);
    }
    if (failed) break;
    Sleep(secure ? 5 : 100);
  }
  release();
  if (boundDesktop) {
    // A bound thread keeps its desktop alive until process exit.
    CloseDesktop(boundDesktop);
  }
  return 0;
}
static void report(DWORD state) {
  serviceStatus.dwServiceType = SERVICE_WIN32_OWN_PROCESS;
  serviceStatus.dwCurrentState = state;
  serviceStatus.dwControlsAccepted = state == SERVICE_RUNNING ? SERVICE_ACCEPT_STOP | SERVICE_ACCEPT_SHUTDOWN : 0;
  SetServiceStatus(statusHandle, &serviceStatus);
}
static void WINAPI control(DWORD code) {
  if (code != SERVICE_CONTROL_STOP && code != SERVICE_CONTROL_SHUTDOWN) return;
  stopping = true;
  report(SERVICE_STOP_PENDING);
  Handle wake(CreateFileW(pipeName, GENERIC_READ | GENERIC_WRITE, 0, nullptr, OPEN_EXISTING, 0, nullptr));
}
static HANDLE createPipe(bool first) {
  PSECURITY_DESCRIPTOR descriptor = nullptr;
  if (!ConvertStringSecurityDescriptorToSecurityDescriptorW(
      L"D:P(A;;GA;;;SY)(A;;GRGW;;;IU)", SDDL_REVISION_1, &descriptor, nullptr)) return INVALID_HANDLE_VALUE;
  SECURITY_ATTRIBUTES security{sizeof(security), descriptor, TRUE};
  HANDLE pipe = CreateNamedPipeW(pipeName, PIPE_ACCESS_DUPLEX | (first ? FILE_FLAG_FIRST_PIPE_INSTANCE : 0),
    PIPE_TYPE_BYTE | PIPE_READMODE_BYTE | PIPE_WAIT | PIPE_REJECT_REMOTE_CLIENTS, 9, 65536, 65536, 0, &security);
  LocalFree(descriptor);
  return pipe;
}
static bool launchWorker(HANDLE pipe, DWORD sessionId, DWORD parentPid, PROCESS_INFORMATION& process) {
  Handle ownToken, token;
  if (!OpenProcessToken(GetCurrentProcess(), TOKEN_DUPLICATE | TOKEN_QUERY, &ownToken.value) ||
      !DuplicateTokenEx(ownToken.value, TOKEN_ALL_ACCESS, nullptr, SecurityImpersonation,
        TokenPrimary, &token.value) ||
      !SetTokenInformation(token.value, TokenSessionId, &sessionId, sizeof(sessionId))) return false;
  // Windows forbids inheriting handles across OS sessions. Duplicate exactly
  // this pipe into the suspended worker and publish its value through a
  // random SYSTEM-only mapping, then wait for the worker's bounded ACK.
  GUID guid = {};
  wchar_t identifier[40] = {};
  if (FAILED(CoCreateGuid(&guid)) || !StringFromGUID2(guid, identifier, 40)) return false;
  const auto mappingName = L"Global\\AmbleOwnerDesktopBootstrap-" + std::wstring(identifier);
  PSECURITY_DESCRIPTOR descriptor = nullptr;
  if (!ConvertStringSecurityDescriptorToSecurityDescriptorW(L"D:P(A;;GA;;;SY)",
      SDDL_REVISION_1, &descriptor, nullptr)) return false;
  SECURITY_ATTRIBUTES security{sizeof(security), descriptor, FALSE};
  Handle mapping(CreateFileMappingW(INVALID_HANDLE_VALUE, &security, PAGE_READWRITE,
    0, sizeof(uintptr_t), mappingName.c_str()));
  const bool freshMapping = mapping.value && GetLastError() != ERROR_ALREADY_EXISTS;
  Handle ready(CreateEventW(&security, TRUE, FALSE, (mappingName + L"-ready").c_str()));
  const bool freshEvent = ready.value && GetLastError() != ERROR_ALREADY_EXISTS;
  LocalFree(descriptor);
  if (!freshMapping || !freshEvent) return false;
  auto* mapped = static_cast<uintptr_t*>(MapViewOfFile(mapping.value, FILE_MAP_WRITE, 0, 0, sizeof(uintptr_t)));
  if (!mapped) return false;
  *mapped = 0;
  STARTUPINFOW startup = {};
  startup.cb = sizeof(startup);
  startup.lpDesktop = const_cast<LPWSTR>(L"WinSta0\\Default");
  auto command = L"\"" + selfPath() + L"\" --worker " + mappingName +
    L" " + std::to_wstring(sessionId) + L" " + std::to_wstring(parentPid);
  bool result = CreateProcessAsUserW(token.value, selfPath().c_str(), command.data(),
    nullptr, nullptr, FALSE, CREATE_NO_WINDOW | CREATE_SUSPENDED,
    nullptr, nullptr, &startup, &process) != FALSE;
  HANDLE duplicated = nullptr;
  if (result) result = AssignProcessToJobObject(workersJob, process.hProcess) &&
    DuplicateHandle(GetCurrentProcess(), pipe, process.hProcess, &duplicated, 0, FALSE, DUPLICATE_SAME_ACCESS);
  if (result) {
    *mapped = reinterpret_cast<uintptr_t>(duplicated);
    MemoryBarrier();
    ResumeThread(process.hThread);
    HANDLE wait[] = {ready.value, process.hProcess};
    result = WaitForMultipleObjects(2, wait, FALSE, 5000) == WAIT_OBJECT_0;
  }
  UnmapViewOfFile(mapped);
  if (!result && process.hProcess) TerminateProcess(process.hProcess, 1);
  return result;
}
static bool enableSessionPrivilege() {
  Handle token;
  if (!OpenProcessToken(GetCurrentProcess(), TOKEN_ADJUST_PRIVILEGES | TOKEN_QUERY, &token.value)) return false;
  TOKEN_PRIVILEGES privileges = {};
  privileges.PrivilegeCount = 1;
  if (!LookupPrivilegeValueW(nullptr, SE_TCB_NAME, &privileges.Privileges[0].Luid)) return false;
  privileges.Privileges[0].Attributes = SE_PRIVILEGE_ENABLED;
  return AdjustTokenPrivileges(token.value, FALSE, &privileges, 0, nullptr, nullptr) && GetLastError() == ERROR_SUCCESS;
}
static void WINAPI serviceMain(DWORD, LPWSTR*) {
  statusHandle = RegisterServiceCtrlHandlerW(serviceName, control);
  if (!statusHandle) return;
  report(SERVICE_START_PENDING);
  amblePackageTrust::Locks locks;
  if (!systemProcess(GetCurrentProcess()) || !trustedSelf(locks) || installationRoot().empty() ||
      !hardenedCallerImage(desktopExecutablePath(installationRoot())) ||
      !enableSessionPrivilege()) { report(SERVICE_STOPPED); return; }
  Handle job(CreateJobObjectW(nullptr, nullptr));
  JOBOBJECT_EXTENDED_LIMIT_INFORMATION limits = {};
  limits.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
  if (!job.value || !SetInformationJobObject(job.value, JobObjectExtendedLimitInformation, &limits, sizeof(limits))) { report(SERVICE_STOPPED); return; }
  workersJob = job.value;
  std::vector<HANDLE> children;
  HANDLE nextPipe = createPipe(true);
  if (nextPipe == INVALID_HANDLE_VALUE) { report(SERVICE_STOPPED); return; }
  report(SERVICE_RUNNING);
  while (!stopping) {
    Handle pipe(nextPipe);
    nextPipe = INVALID_HANDLE_VALUE;
    if (!ConnectNamedPipe(pipe.value, nullptr) && GetLastError() != ERROR_PIPE_CONNECTED) break;
    if (stopping) break;
    // Hold the next instance before handing this one off; no pipe-name squatting gap.
    nextPipe = createPipe(false);
    if (nextPipe == INVALID_HANDLE_VALUE) break;
    for (auto it = children.begin(); it != children.end();) {
      if (WaitForSingleObject(*it, 0) == WAIT_OBJECT_0) { CloseHandle(*it); it = children.erase(it); }
      else ++it;
    }
    DWORD sessionId = 0, parentPid = 0;
    amblePackageTrust::Locks clientLocks;
    if (children.size() >= 8 || !clientAdmission(pipe.value, sessionId, parentPid, clientLocks)) continue;
    PROCESS_INFORMATION process = {};
    if (launchWorker(pipe.value, sessionId, parentPid, process)) {
      CloseHandle(process.hThread);
      children.push_back(process.hProcess);
    } else {
      if (process.hThread) CloseHandle(process.hThread);
      if (process.hProcess) CloseHandle(process.hProcess);
    }
  }
  if (nextPipe != INVALID_HANDLE_VALUE) CloseHandle(nextPipe);
  // Closing the job stops every inherited pipe; no orphaned SYSTEM worker remains.
  TerminateJobObject(job.value, 0);
  for (HANDLE child : children) CloseHandle(child);
  workersJob = nullptr;
  report(SERVICE_STOPPED);
}
static int install(bool remove) {
  amblePackageTrust::Locks locks;
  if (!trustedSelf(locks) || installationRoot().empty()) return 30;
  // Current Amble uses Electron as its Node CLI and deliberately fails this
  // admission gate. No service is registered until that trust boundary changes.
  if (!remove && !hardenedCallerImage(desktopExecutablePath(installationRoot()))) return 38;
  ServiceHandle scm(OpenSCManagerW(nullptr, nullptr, SC_MANAGER_CONNECT | SC_MANAGER_CREATE_SERVICE));
  if (!scm.value) return 31;
  const auto command = L"\"" + selfPath() + L"\" --service";
  ServiceHandle service(OpenServiceW(scm.value, serviceName, SERVICE_QUERY_CONFIG | SERVICE_CHANGE_CONFIG |
    SERVICE_START | SERVICE_STOP | SERVICE_QUERY_STATUS | DELETE));
  if (service.value) {
    DWORD size = 0;
    QueryServiceConfigW(service.value, nullptr, 0, &size);
    if (!size || size > 65536) return 32;
    std::vector<BYTE> storage(size);
    auto* config = reinterpret_cast<QUERY_SERVICE_CONFIGW*>(storage.data());
    if (!QueryServiceConfigW(service.value, config, size, &size) ||
      command != config->lpBinaryPathName || _wcsicmp(config->lpServiceStartName, L"LocalSystem")) return 33;
    SERVICE_STATUS status = {};
    ControlService(service.value, SERVICE_CONTROL_STOP, &status);
    const auto deadline = GetTickCount64() + 10000;
    do {
      if (!QueryServiceStatus(service.value, &status)) return 34;
      if (status.dwCurrentState == SERVICE_STOPPED) break;
      Sleep(50);
    } while (GetTickCount64() < deadline);
    if (status.dwCurrentState != SERVICE_STOPPED) return 34;
    if (remove) return DeleteService(service.value) ? 0 : 34;
  } else {
    if (remove) return GetLastError() == ERROR_SERVICE_DOES_NOT_EXIST ? 0 : 35;
    service.value = CreateServiceW(scm.value, serviceName, L"Amble owner desktop prompts",
      SERVICE_START | SERVICE_QUERY_CONFIG, SERVICE_WIN32_OWN_PROCESS, SERVICE_DEMAND_START,
      SERVICE_ERROR_NORMAL, command.c_str(), nullptr, nullptr, nullptr, nullptr, nullptr);
    if (!service.value) return 36;
  }
  if (!StartServiceW(service.value, 0, nullptr) && GetLastError() != ERROR_SERVICE_ALREADY_RUNNING) return 37;
  return 0;
}
int wmain(int argc, wchar_t** argv) {
  if (argc == 2 && !wcscmp(argv[1], L"--client")) return proxy();
  if (argc == 2 && !wcscmp(argv[1], L"--install")) return install(false);
  if (argc == 2 && !wcscmp(argv[1], L"--uninstall")) return install(true);
  if (argc == 2 && !wcscmp(argv[1], L"--service")) {
    SERVICE_TABLE_ENTRYW table[] = {{const_cast<LPWSTR>(serviceName), serviceMain}, {nullptr, nullptr}};
    return StartServiceCtrlDispatcherW(table) ? 0 : 40;
  }
  if (argc == 5 && !wcscmp(argv[1], L"--worker") && systemProcess(GetCurrentProcess())) {
    wchar_t* end = nullptr;
    const std::wstring mappingName(argv[2]);
    if (mappingName.find(L"Global\\AmbleOwnerDesktopBootstrap-") != 0 || mappingName.size() > 100) return 41;
    const auto session = wcstoul(argv[3], &end, 10);
    if (!session || !end || *end) return 41;
    const auto parent = wcstoul(argv[4], &end, 10);
    if (!parent || !end || *end) return 41;
    Handle mapping(OpenFileMappingW(FILE_MAP_READ, FALSE, mappingName.c_str()));
    Handle ready(OpenEventW(EVENT_MODIFY_STATE, FALSE, (mappingName + L"-ready").c_str()));
    const auto* mapped = mapping.value ? static_cast<const uintptr_t*>(
      MapViewOfFile(mapping.value, FILE_MAP_READ, 0, 0, sizeof(uintptr_t))) : nullptr;
    if (!mapped || !ready.value) return 42;
    const auto pipe = *mapped;
    UnmapViewOfFile(mapped);
    Handle handle(reinterpret_cast<HANDLE>(pipe));
    if (!pipe || GetFileType(handle.value) != FILE_TYPE_PIPE || !SetEvent(ready.value)) return 43;
    return worker(handle.value, session, parent);
  }
  return 2;
}
