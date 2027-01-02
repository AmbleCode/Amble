// Amble elevated input service (stage 1: security prompts). A LocalSystem Windows service
// that relays device-authenticated input into the active console session. It trusts
// neither the Amble daemon nor anything running as the signed-in user: the daemon only
// carries bytes, every event is authenticated and sealed by a granted device key, and the
// worker re-checks the window under the pointer or the foreground window before each send.
//
// This file contains no installer. Nothing here registers, starts or signs the service.
#define WIN32_LEAN_AND_MEAN
#define NOMINMAX
#include <windows.h>
#include <aclapi.h>
#include <sddl.h>
#include <shlobj.h>
#include <userenv.h>
#include <wtsapi32.h>
#include <atomic>
#include <cwchar>
#include <iostream>
#include <mutex>
#include <set>
#include <string>
#include <thread>
#include <vector>
#include "crypto.h"
#include "grants.h"
#include "input_event.h"
#include "lock_policy.h"
#include "pipe_rights.h"
#include "relay.h"
#include "reveal_policy.h"
#include "sas_policy.h"
#include "screen_capture.h"
#include "screen_chunks.h"
#include "session.h"
#include "target_policy.h"
#include "wire.h"
#pragma comment(lib, "advapi32.lib")
#pragma comment(lib, "user32.lib")
#pragma comment(lib, "wtsapi32.lib")
#pragma comment(lib, "userenv.lib")
#pragma comment(lib, "shell32.lib")
#pragma comment(lib, "ole32.lib")

using namespace amble::elevated;

namespace {

constexpr DWORD kHandshakeMs = 5000;           // whole handshake, from connect to READY
constexpr DWORD kIdleMs = 15 * 60 * 1000;      // a connected device that sends nothing
constexpr DWORD kWriteMs = 5000;
constexpr LONG kMaxConnections = 4;
constexpr ULONGLONG kCaptureIntervalMs = 250;  // at most four lock screen pictures a second

std::atomic<bool> g_stopping{false};
HANDLE g_stopEvent = nullptr;
SERVICE_STATUS_HANDLE g_status = nullptr;
SERVICE_STATUS g_state = {};

void debug(const std::wstring& line) { OutputDebugStringW((L"amble-elevated-input: " + line + L"\n").c_str()); }

struct Handle {
  HANDLE h = nullptr;
  Handle() = default;
  explicit Handle(HANDLE v) : h(v == INVALID_HANDLE_VALUE ? nullptr : v) {}
  ~Handle() { if (h) CloseHandle(h); }
  Handle(const Handle&) = delete;
  Handle& operator=(const Handle&) = delete;
  Handle(Handle&& other) noexcept : h(other.release()) {}
  Handle& operator=(Handle&& other) noexcept {
    if (this != &other) { if (h) CloseHandle(h); h = other.release(); }
    return *this;
  }
  HANDLE release() { HANDLE v = h; h = nullptr; return v; }
};

struct LocalMem {
  void* p = nullptr;
  ~LocalMem() { if (p) LocalFree(p); }
};

std::wstring selfPath() {
  wchar_t file[32768] = {};
  const DWORD n = GetModuleFileNameW(nullptr, file, 32768);
  return n && n < 32768 ? std::wstring(file, n) : L"";
}

std::wstring knownFolder(const KNOWNFOLDERID& id) {
  PWSTR raw = nullptr;
  std::wstring out;
  if (SUCCEEDED(SHGetKnownFolderPath(id, KF_FLAG_DEFAULT, nullptr, &raw)) && raw) out = raw;
  CoTaskMemFree(raw);
  return out;
}

bool startsWithNoCase(const std::wstring& text, const std::wstring& prefix) {
  return !prefix.empty() && text.size() > prefix.size() &&
         _wcsnicmp(text.c_str(), prefix.c_str(), prefix.size()) == 0 &&
         (text[prefix.size()] == L'\\');
}

// The binary runs as SYSTEM, so it must live where only administrators can replace it.
bool installedUnderProgramFiles() {
  const std::wstring path = selfPath();
  return startsWithNoCase(path, knownFolder(FOLDERID_ProgramFiles));
}

// ---- protected storage --------------------------------------------------------------------

struct Storage {
  std::wstring dir, key, grants, pending, lockSwitch, revealPrevious;
};

bool pathIsReparse(const std::wstring& path) {
  const DWORD a = GetFileAttributesW(path.c_str());
  return a != INVALID_FILE_ATTRIBUTES && (a & FILE_ATTRIBUTE_REPARSE_POINT);
}

bool ownerIsTrusted(const std::wstring& path) {
  PSID owner = nullptr;
  PSECURITY_DESCRIPTOR sd = nullptr;
  if (GetNamedSecurityInfoW(path.c_str(), SE_FILE_OBJECT, OWNER_SECURITY_INFORMATION, &owner, nullptr,
                            nullptr, nullptr, &sd) != ERROR_SUCCESS) return false;
  LocalMem free{sd};
  return owner && (IsWellKnownSid(owner, WinLocalSystemSid) || IsWellKnownSid(owner, WinBuiltinAdministratorsSid));
}

// Creates the directory with a protected DACL (SYSTEM and Administrators only) when it is
// missing; when it exists it must be a real directory owned by SYSTEM or Administrators.
// Its DACL is then reasserted, so a weakened one cannot persist.
bool secureDirectory(const std::wstring& path, bool applyDacl) {
  const DWORD attributes = GetFileAttributesW(path.c_str());
  if (attributes == INVALID_FILE_ATTRIBUTES) {
    PSECURITY_DESCRIPTOR sd = nullptr;
    if (!ConvertStringSecurityDescriptorToSecurityDescriptorW(L"D:PAI(A;OICI;FA;;;SY)(A;OICI;FA;;;BA)",
                                                              SDDL_REVISION_1, &sd, nullptr)) return false;
    LocalMem free{sd};
    SECURITY_ATTRIBUTES sa = {sizeof(sa), sd, FALSE};
    if (!CreateDirectoryW(path.c_str(), &sa) && GetLastError() != ERROR_ALREADY_EXISTS) return false;
  }
  const DWORD now = GetFileAttributesW(path.c_str());
  if (now == INVALID_FILE_ATTRIBUTES || !(now & FILE_ATTRIBUTE_DIRECTORY) || (now & FILE_ATTRIBUTE_REPARSE_POINT)) return false;
  if (!ownerIsTrusted(path)) return false;
  if (!applyDacl) return true;
  PSECURITY_DESCRIPTOR sd = nullptr;
  if (!ConvertStringSecurityDescriptorToSecurityDescriptorW(L"D:PAI(A;OICI;FA;;;SY)(A;OICI;FA;;;BA)",
                                                            SDDL_REVISION_1, &sd, nullptr)) return false;
  LocalMem free{sd};
  PACL dacl = nullptr;
  BOOL present = FALSE, defaulted = FALSE;
  if (!GetSecurityDescriptorDacl(sd, &present, &dacl, &defaulted) || !present) return false;
  return SetNamedSecurityInfoW(const_cast<wchar_t*>(path.c_str()), SE_FILE_OBJECT,
                               DACL_SECURITY_INFORMATION | PROTECTED_DACL_SECURITY_INFORMATION, nullptr,
                               nullptr, dacl, nullptr) == ERROR_SUCCESS;
}

// `claim` is for setup, run by an administrator: a folder someone else made first is moved
// out of the way (a link is moved, never followed) so a fresh protected one can be made.
bool claimDirectory(const std::wstring& path) {
  if (GetFileAttributesW(path.c_str()) == INVALID_FILE_ATTRIBUTES) return true;
  if (!pathIsReparse(path) && ownerIsTrusted(path)) return true;
  const std::wstring aside = path + L".untrusted-" + std::to_wstring(GetTickCount64());
  return MoveFileExW(path.c_str(), aside.c_str(), 0) != FALSE;
}

// True when the folder is not one this program made, so nothing of ours can be in it.
bool storageIsForeign(const Storage& s) {
  const std::wstring parent = s.dir.substr(0, s.dir.find_last_of(L'\\'));
  for (const std::wstring& path : {parent, s.dir}) {
    if (GetFileAttributesW(path.c_str()) == INVALID_FILE_ATTRIBUTES) return true;
    if (pathIsReparse(path) || !ownerIsTrusted(path)) return true;
  }
  return false;
}

bool prepareStorage(Storage& s, bool claim = false) {
  const std::wstring data = knownFolder(FOLDERID_ProgramData);
  if (data.empty()) return false;
  const std::wstring parent = data + L"\\AmbleCode";
  s.dir = parent + L"\\ElevatedInput";
  s.key = s.dir + L"\\service-key.txt";
  s.grants = s.dir + L"\\grants.txt";
  s.pending = s.dir + L"\\pending.txt";
  s.lockSwitch = s.dir + L"\\lock-screen.txt";
  s.revealPrevious = s.dir + L"\\reveal-previous.txt";
  if (claim && !(claimDirectory(parent) && claimDirectory(s.dir))) return false;
  return secureDirectory(parent, false) && secureDirectory(s.dir, true);
}

bool readBounded(const std::wstring& path, size_t limit, std::string& out, bool& exists) {
  out.clear();
  exists = false;
  if (pathIsReparse(path)) return false;
  Handle file(CreateFileW(path.c_str(), GENERIC_READ, FILE_SHARE_READ | FILE_SHARE_WRITE, nullptr,
                          OPEN_EXISTING, FILE_ATTRIBUTE_NORMAL | FILE_FLAG_OPEN_REPARSE_POINT, nullptr));
  if (!file.h) return GetLastError() == ERROR_FILE_NOT_FOUND;
  exists = true;
  LARGE_INTEGER size = {};
  if (!GetFileSizeEx(file.h, &size) || size.QuadPart < 0 || static_cast<size_t>(size.QuadPart) > limit) return false;
  out.resize(static_cast<size_t>(size.QuadPart));
  DWORD done = 0;
  if (!out.empty() && (!ReadFile(file.h, &out[0], static_cast<DWORD>(out.size()), &done, nullptr) || done != out.size())) return false;
  return true;
}

// Writes a new file with the protected DACL and swaps it in. A reader sees the old or new
// file, never a partial one.
bool writeProtected(const std::wstring& path, const std::string& content, bool replace) {
  PSECURITY_DESCRIPTOR sd = nullptr;
  if (!ConvertStringSecurityDescriptorToSecurityDescriptorW(L"D:PAI(A;;FA;;;SY)(A;;FA;;;BA)", SDDL_REVISION_1, &sd, nullptr))
    return false;
  LocalMem free{sd};
  SECURITY_ATTRIBUTES sa = {sizeof(sa), sd, FALSE};
  Bytes random(8);
  if (!randomBytes(random.data(), random.size())) return false;
  const std::string suffix = toHex(random);
  const std::wstring temp = path + L".tmp" + std::wstring(suffix.begin(), suffix.end());
  bool wrote = false;
  {
    Handle file(CreateFileW(temp.c_str(), GENERIC_WRITE, 0, &sa, CREATE_NEW, FILE_ATTRIBUTE_NORMAL, nullptr));
    if (!file.h) return false;
    DWORD done = 0;
    wrote = (content.empty() || WriteFile(file.h, content.data(), static_cast<DWORD>(content.size()), &done, nullptr)) &&
            done == content.size() && FlushFileBuffers(file.h);
  }
  if (!wrote) { DeleteFileW(temp.c_str()); return false; }
  const DWORD flags = MOVEFILE_WRITE_THROUGH | (replace ? MOVEFILE_REPLACE_EXISTING : 0);
  if (!MoveFileExW(temp.c_str(), path.c_str(), flags)) { DeleteFileW(temp.c_str()); return false; }
  return true;
}

// ---- identity -----------------------------------------------------------------------------

// The service identity key: a P-256 scalar kept in a file only SYSTEM and Administrators can
// read (hex text). It is generated on first use, never replaced silently, and never logged.
bool loadOrCreateIdentity(const Storage& s, KeyPair& out, bool allowCreate) {
  std::string text;
  bool exists = false;
  if (!readBounded(s.key, 256, text, exists)) return false;
  if (exists) {
    while (!text.empty() && (text.back() == '\n' || text.back() == '\r' || text.back() == ' ')) text.pop_back();
    Bytes scalar;
    if (!fromHex(text, scalar) || scalar.size() != kScalar) return false;
    Bytes pub;
    if (!publicFromScalar(scalar, pub)) return false;
    out.priv = scalar;
    out.pub = pub;
    wipe(scalar);
    return true;
  }
  if (!allowCreate) return false;
  KeyPair fresh;
  if (!generateKeyPair(fresh)) return false;
  const std::string hex = toHex(fresh.priv) + "\n";
  if (!writeProtected(s.key, hex, false)) return false;
  out = fresh;
  return true;
}

// ---- the password reveal button -----------------------------------------------------------

constexpr wchar_t kCredUiPolicy[] = L"SOFTWARE\\Policies\\Microsoft\\Windows\\CredUI";
constexpr wchar_t kRevealValue[] = L"DisablePasswordReveal";

bool readRevealPolicy(bool& present, DWORD& value) {
  value = 0;
  DWORD size = sizeof(value);
  const LSTATUS status = RegGetValueW(HKEY_LOCAL_MACHINE, kCredUiPolicy, kRevealValue,
                                      RRF_RT_REG_DWORD, nullptr, &value, &size);
  present = status == ERROR_SUCCESS;
  return present || status == ERROR_FILE_NOT_FOUND;
}

bool revealDisabled() {
  bool present = false;
  DWORD value = 0;
  return readRevealPolicy(present, value) && present && value == 1;
}

bool writeRevealPolicy(bool present, DWORD value) {
  HKEY key = nullptr;
  if (RegCreateKeyExW(HKEY_LOCAL_MACHINE, kCredUiPolicy, 0, nullptr, 0, KEY_SET_VALUE | KEY_WOW64_64KEY,
                      nullptr, &key, nullptr) != ERROR_SUCCESS) return false;
  const LSTATUS status =
      present ? RegSetValueExW(key, kRevealValue, 0, REG_DWORD, reinterpret_cast<const BYTE*>(&value),
                               sizeof(value))
              : RegDeleteValueW(key, kRevealValue);
  RegCloseKey(key);
  return status == ERROR_SUCCESS || (!present && status == ERROR_FILE_NOT_FOUND);
}

// The previous value is saved once: turning access on twice must not save our own.
bool turnRevealOff(const Storage& s) {
  std::string text;
  bool exists = false;
  if (!readBounded(s.revealPrevious, 16, text, exists)) return false;
  if (!exists) {
    bool present = false;
    DWORD value = 0;
    if (!readRevealPolicy(present, value) ||
        !writeProtected(s.revealPrevious, formatPreviousReveal(present, value), false)) return false;
  }
  return writeRevealPolicy(true, 1);
}

bool restoreReveal(const Storage& s) {
  std::string text;
  bool exists = false;
  if (!readBounded(s.revealPrevious, 16, text, exists)) return false;
  if (!exists) return true;  // never changed by us
  bool present = false;
  unsigned value = 0;
  // Changed by someone else since: their choice stays.
  if (parsePreviousReveal(text, present, value) && revealDisabled() && !writeRevealPolicy(present, value))
    return false;
  return DeleteFileW(s.revealPrevious.c_str()) != 0;
}

// The computer's lock screen switch: off unless an administrator wrote "on". Read at every
// use, so turning it off takes effect at once.
bool lockSwitchOn(const Storage& s) {
  std::string text;
  bool exists = false;
  // Without the reveal button turned off there is no lock screen access at all.
  return readBounded(s.lockSwitch, 16, text, exists) && exists && ownerIsTrusted(s.lockSwitch) &&
         parseLockSwitch(text) && revealDisabled();
}

// ---- grants and pending requests --------------------------------------------------------

class GrantStore {
 public:
  explicit GrantStore(const Storage& s) : storage_(s) {}
  // Re-reads the file whenever it changed, so lowering or removal takes effect at once.
  bool lookup(const Bytes& deviceKey, Level& level) {
    uint8_t ignored = 0;
    return lookup(deviceKey, level, ignored);
  }
  bool lookup(const Bytes& deviceKey, Level& level, uint8_t& caps) {
    std::lock_guard<std::mutex> lock(mutex_);
    reloadIfChanged();
    const Grant* g = list_.find(deviceKey);
    if (!g) return false;
    level = g->level;
    caps = effectiveCaps(g->level, g->caps);
    return true;
  }
  void notePending(const Bytes& deviceKey) {
    std::lock_guard<std::mutex> lock(mutex_);
    const ULONGLONG tick = GetTickCount64();
    if (tick - lastPending_ < 1000) return;  // at most one write a second
    lastPending_ = tick;
    FILETIME ft; GetSystemTimeAsFileTime(&ft);
    ULARGE_INTEGER u; u.LowPart = ft.dwLowDateTime; u.HighPart = ft.dwHighDateTime;
    const uint64_t now = (u.QuadPart - 116444736000000000ULL) / 10000000ULL;
    std::string text; bool exists = false;
    std::vector<PendingDevice> pending;
    if (!readBounded(storage_.pending, kMaxGrantFile, text, exists) || !parsePending(text, pending)) pending.clear();
    if (!amble::elevated::notePending(pending, deviceKey, now)) return;
    writeProtected(storage_.pending, formatPending(pending), true);
  }

 private:
  void reloadIfChanged() {
    WIN32_FILE_ATTRIBUTE_DATA data = {};
    if (!GetFileAttributesExW(storage_.grants.c_str(), GetFileExInfoStandard, &data)) { list_.entries.clear(); stamp_ = {}; return; }
    ULARGE_INTEGER t; t.LowPart = data.ftLastWriteTime.dwLowDateTime; t.HighPart = data.ftLastWriteTime.dwHighDateTime;
    ULARGE_INTEGER sz; sz.LowPart = data.nFileSizeLow; sz.HighPart = data.nFileSizeHigh;
    if (t.QuadPart == stamp_.QuadPart && sz.QuadPart == size_.QuadPart && loaded_) return;
    std::string text; bool exists = false;
    GrantList next;
    if (!readBounded(storage_.grants, kMaxGrantFile, text, exists) || !parseGrants(text, next)) next.entries.clear();  // fail closed
    list_ = next; stamp_ = t; size_ = sz; loaded_ = true;
  }
  Storage storage_;
  std::mutex mutex_;
  GrantList list_;
  ULARGE_INTEGER stamp_ = {}, size_ = {};
  bool loaded_ = false;
  ULONGLONG lastPending_ = 0;
};

// ---- secure attention sequence (service only; the worker never sees it) --------------------

// The facts and the one send behind a SAS request. The decision itself is decideSas in
// sas_policy.h. SendSAS must be called from the service (AsUser = FALSE), never the worker.
SessionLock sessionLockState(DWORD sessionId) {
  LPWSTR buffer = nullptr;
  DWORD bytes = 0;
  bool ok = false, levelOne = false, active = false;
  uint32_t flags = 0xFFFFFFFFu;
  if (WTSQuerySessionInformationW(WTS_CURRENT_SERVER_HANDLE, sessionId, WTSSessionInfoEx, &buffer, &bytes) &&
      buffer && bytes >= sizeof(WTSINFOEXW)) {
    const auto* info = reinterpret_cast<WTSINFOEXW*>(buffer);
    ok = true;
    levelOne = info->Level == 1;
    active = levelOne && info->Data.WTSInfoExLevel1.SessionState == WTSActive;
    if (levelOne) flags = static_cast<uint32_t>(info->Data.WTSInfoExLevel1.SessionFlags);
  }
  if (buffer) WTSFreeMemory(buffer);
  return lockStateFrom(ok, levelOne, active, flags);
}

uint32_t sasPolicyValue() {
  DWORD value = 0, size = sizeof(value);
  if (RegGetValueW(HKEY_LOCAL_MACHINE, L"SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Policies\\System",
                   L"SoftwareSASGeneration", RRF_RT_REG_DWORD, nullptr, &value, &size) != ERROR_SUCCESS)
    return kSasPolicyUnreadable;
  return value;
}

bool callSendSas() {
  // Loaded by name from System32 only, at the moment of use; nothing else is searched.
  HMODULE module = LoadLibraryExW(L"sas.dll", nullptr, LOAD_LIBRARY_SEARCH_SYSTEM32);
  if (!module) return false;
  using SendSasFn = VOID(WINAPI*)(BOOL);
  const auto send = reinterpret_cast<SendSasFn>(reinterpret_cast<void*>(GetProcAddress(module, "SendSAS")));
  if (send) send(FALSE);
  FreeLibrary(module);
  return send != nullptr;
}

std::mutex g_sasMutex;
SasLimiter g_sasLimiter;  // one for the whole service, so devices cannot add up

// Returns the decision; sends only when it is Send.
SasDecision handleSecureAttention(Level level, uint8_t caps, DWORD clientSession) {
  std::lock_guard<std::mutex> lock(g_sasMutex);
  // The certain check first, so a device without the capability reads no system state.
  if (!(effectiveCaps(level, caps) & kCapSecureAttention)) return SasDecision::NotGranted;
  const SasDecision decision =
      decideSas(level, caps, sessionLockState(clientSession), sasPolicyValue(), GetTickCount64(), g_sasLimiter);
  if (decision != SasDecision::Send) return decision;
  if (!callSendSas()) debug(L"SendSAS unavailable");
  return decision;
}

// ---- worker (in the console session) --------------------------------------------------------

constexpr wchar_t kWorkerMappingPrefix[] = L"Global\\AmbleElevatedInputWorker-";

// Raised at every Windows session change (lock, unlock, sign in or out, switch). A lock
// screen picture carries it, and input made on the picture must still match it.
std::atomic<uint32_t> g_lockInstance{1};

struct WorkerLink {
  Handle process, job, write, read;
  bool alive() const { return process.h && WaitForSingleObject(process.h, 0) == WAIT_TIMEOUT; }
  bool send(const std::vector<uint8_t>& message) {
    DWORD done = 0;
    return write.h && WriteFile(write.h, message.data(), static_cast<DWORD>(message.size()), &done, nullptr) && done == message.size();
  }
  // Waits, with a deadline, for bytes from the worker.
  bool receive(uint8_t* buffer, size_t size, ULONGLONG deadline) {
    size_t got = 0;
    while (got < size) {
      DWORD available = 0, done = 0;
      if (!read.h || !PeekNamedPipe(read.h, nullptr, 0, nullptr, &available, nullptr)) return false;
      if (!available) {
        if (!alive() || GetTickCount64() >= deadline || g_stopping) return false;
        Sleep(10);
        continue;
      }
      const DWORD want = static_cast<DWORD>(std::min<size_t>(available, size - got));
      if (!ReadFile(read.h, buffer + got, want, &done, nullptr) || done == 0) return false;
      got += done;
    }
    return true;
  }
  // One screen reply: u32 LE length, then u16 LE width, u16 LE height and the JPEG. A
  // length of 0 means no picture.
  bool receiveScreen(Bytes& jpeg, uint16_t& width, uint16_t& height) {
    const ULONGLONG deadline = GetTickCount64() + 3000;
    uint8_t header[4];
    jpeg.clear();
    width = height = 0;
    if (!receive(header, 4, deadline)) return false;
    const size_t length = static_cast<size_t>(header[0]) | static_cast<size_t>(header[1]) << 8 |
                          static_cast<size_t>(header[2]) << 16 | static_cast<size_t>(header[3]) << 24;
    if (length == 0) return true;
    if (length <= 4 || length > 4 + kMaxScreenBytes) return false;
    uint8_t size[4];
    if (!receive(size, 4, deadline)) return false;
    width = static_cast<uint16_t>(size[0] | size[1] << 8);
    height = static_cast<uint16_t>(size[2] | size[3] << 8);
    jpeg.resize(length - 4);
    return receive(jpeg.data(), jpeg.size(), deadline);
  }
  void end() {
    write = Handle();  // EOF: the worker releases anything held, then exits
    if (process.h && WaitForSingleObject(process.h, 2500) == WAIT_TIMEOUT) TerminateProcess(process.h, 1);
    process = Handle();
    job = Handle();  // kill-on-close job: nothing outlives the session
    read = Handle();
  }
};

// Handles cannot be inherited across Windows sessions, so the worker's two pipe ends are
// duplicated into it while it is suspended and their values published in a SYSTEM-only
// mapping with a random name. The worker must answer before the session may continue.
bool launchWorker(DWORD sessionId, WorkerLink& link) {
  const std::wstring exe = selfPath();
  if (exe.empty()) return false;
  HANDLE readEnd = nullptr, writeEnd = nullptr;
  if (!CreatePipe(&readEnd, &writeEnd, nullptr, 64 * 1024)) return false;
  Handle childRead(readEnd), parentWrite(writeEnd);
  HANDLE pictureRead = nullptr, pictureWrite = nullptr;
  if (!CreatePipe(&pictureRead, &pictureWrite, nullptr, 64 * 1024)) return false;
  Handle parentRead(pictureRead), childWrite(pictureWrite);

  Handle self, token;
  if (!OpenProcessToken(GetCurrentProcess(), TOKEN_ALL_ACCESS, &self.h)) return false;
  if (!DuplicateTokenEx(self.h, MAXIMUM_ALLOWED, nullptr, SecurityImpersonation, TokenPrimary, &token.h)) return false;
  if (!SetTokenInformation(token.h, TokenSessionId, &sessionId, sizeof(sessionId))) return false;
  // The worker needs the SYSTEM identity for the integrity level, not its privileges.
  Handle restricted;
  if (!CreateRestrictedToken(token.h, DISABLE_MAX_PRIVILEGE, 0, nullptr, 0, nullptr, 0, nullptr, &restricted.h)) return false;
  token = std::move(restricted);

  Handle job(CreateJobObjectW(nullptr, nullptr));
  if (!job.h) return false;
  JOBOBJECT_EXTENDED_LIMIT_INFORMATION limits = {};
  limits.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE | JOB_OBJECT_LIMIT_ACTIVE_PROCESS;
  limits.BasicLimitInformation.ActiveProcessLimit = 1;
  if (!SetInformationJobObject(job.h, JobObjectExtendedLimitInformation, &limits, sizeof(limits))) return false;

  Bytes random(16);
  if (!randomBytes(random.data(), random.size())) return false;
  const std::string hex = toHex(random);
  const std::wstring mappingName = kWorkerMappingPrefix + std::wstring(hex.begin(), hex.end());
  PSECURITY_DESCRIPTOR sd = nullptr;
  if (!ConvertStringSecurityDescriptorToSecurityDescriptorW(L"D:P(A;;GA;;;SY)", SDDL_REVISION_1, &sd, nullptr))
    return false;
  LocalMem free{sd};
  SECURITY_ATTRIBUTES system = {sizeof(system), sd, FALSE};
  Handle mapping(CreateFileMappingW(INVALID_HANDLE_VALUE, &system, PAGE_READWRITE, 0,
                                    2 * sizeof(uint64_t), mappingName.c_str()));
  if (!mapping.h || GetLastError() == ERROR_ALREADY_EXISTS) return false;

  wchar_t desktop[] = L"winsta0\\default";
  STARTUPINFOW startup = {};
  startup.cb = sizeof(startup);
  startup.lpDesktop = desktop;
  std::wstring command = L"\"" + exe + L"\" --worker " + mappingName;
  std::vector<wchar_t> mutableCommand(command.begin(), command.end());
  mutableCommand.push_back(0);
  PROCESS_INFORMATION info = {};
  if (!CreateProcessAsUserW(token.h, exe.c_str(), mutableCommand.data(), nullptr, nullptr, FALSE,
                            CREATE_SUSPENDED | CREATE_NO_WINDOW, nullptr, nullptr, &startup, &info))
    return false;
  Handle thread(info.hThread), process(info.hProcess);
  const auto abandon = [&]() {
    TerminateProcess(process.h, 1);
    return false;
  };
  if (!AssignProcessToJobObject(job.h, process.h)) return abandon();
  HANDLE workerRead = nullptr, workerWrite = nullptr;
  if (!DuplicateHandle(GetCurrentProcess(), childRead.h, process.h, &workerRead, 0, FALSE, DUPLICATE_SAME_ACCESS) ||
      !DuplicateHandle(GetCurrentProcess(), childWrite.h, process.h, &workerWrite, 0, FALSE, DUPLICATE_SAME_ACCESS))
    return abandon();
  auto* mapped = static_cast<uint64_t*>(MapViewOfFile(mapping.h, FILE_MAP_WRITE, 0, 0, 2 * sizeof(uint64_t)));
  if (!mapped) return abandon();
  mapped[0] = reinterpret_cast<uintptr_t>(workerRead);
  mapped[1] = reinterpret_cast<uintptr_t>(workerWrite);
  UnmapViewOfFile(mapped);
  if (ResumeThread(thread.h) == static_cast<DWORD>(-1)) return abandon();
  childRead = Handle();
  childWrite = Handle();  // so a dead worker reads as end of file
  link.process = Handle(process.release());
  link.job = Handle(job.release());
  link.write = Handle(parentWrite.release());
  link.read = Handle(parentRead.release());
  uint8_t ready = 0;
  if (link.receive(&ready, 1, GetTickCount64() + 5000) && ready == 1) return true;
  link.end();
  return false;
}

// ---- pipe I/O with deadlines -----------------------------------------------------------------

struct Io {
  HANDLE pipe;
  HANDLE event;
};

// Waits for an overlapped operation, the stop event or the deadline.
bool finish(Io& io, OVERLAPPED& ov, ULONGLONG deadline, DWORD& bytes) {
  const ULONGLONG now = GetTickCount64();
  const DWORD wait = deadline > now ? static_cast<DWORD>(std::min<ULONGLONG>(deadline - now, 0x7fffffff)) : 0;
  HANDLE handles[2] = {io.event, g_stopEvent};
  const DWORD r = WaitForMultipleObjects(2, handles, FALSE, wait);
  if (r != WAIT_OBJECT_0) {
    CancelIoEx(io.pipe, &ov);
    GetOverlappedResult(io.pipe, &ov, &bytes, TRUE);
    return false;
  }
  return GetOverlappedResult(io.pipe, &ov, &bytes, FALSE) != 0;
}

bool readExact(Io& io, uint8_t* buffer, size_t size, ULONGLONG deadline) {
  size_t got = 0;
  while (got < size) {
    OVERLAPPED ov = {};
    ov.hEvent = io.event;
    ResetEvent(io.event);
    DWORD bytes = 0;
    if (!ReadFile(io.pipe, buffer + got, static_cast<DWORD>(size - got), nullptr, &ov) && GetLastError() != ERROR_IO_PENDING) return false;
    if (!finish(io, ov, deadline, bytes) || bytes == 0) return false;
    got += bytes;
  }
  return true;
}

bool writeAll(Io& io, const Bytes& data) {
  size_t sent = 0;
  const ULONGLONG deadline = GetTickCount64() + kWriteMs;
  while (sent < data.size()) {
    OVERLAPPED ov = {};
    ov.hEvent = io.event;
    ResetEvent(io.event);
    DWORD bytes = 0;
    if (!WriteFile(io.pipe, data.data() + sent, static_cast<DWORD>(data.size() - sent), nullptr, &ov) && GetLastError() != ERROR_IO_PENDING) return false;
    if (!finish(io, ov, deadline, bytes) || bytes == 0) return false;
    sent += bytes;
  }
  return true;
}

std::atomic<LONG> g_connections{0};
std::atomic<bool> g_slot{false};

struct Context {
  Storage storage;
  KeyPair identity;
  GrantStore* grants = nullptr;
};

bool changeGrants(const Storage& s, const std::function<bool(GrantList&)>& change);

void serveConnection(HANDLE pipeHandle, Context* context) {
  Handle pipe(pipeHandle);
  struct Count { Count() { ++g_connections; } ~Count() { --g_connections; } } count;
  // Only a client in the interactive console session is served.
  ULONG clientSession = 0;
  if (!GetNamedPipeClientSessionId(pipe.h, &clientSession) || clientSession == 0 ||
      clientSession != WTSGetActiveConsoleSessionId()) {
    DisconnectNamedPipe(pipe.h);
    return;
  }
  Handle event(CreateEventW(nullptr, TRUE, FALSE, nullptr));
  if (!event.h) return;
  Io io{pipe.h, event.h};

  SessionEnv env;
  env.serviceKey = context->identity.pub;
  env.signAsService = [context](const Bytes& t, Bytes& s) { return sign(context->identity, t, s); };
  env.lookupGrant = [context](const Bytes& key, Level& level) { return context->grants->lookup(key, level); };
  env.lookupGrantCaps = [context](const Bytes& key, Level& level, uint8_t& caps) {
    if (!context->grants->lookup(key, level, caps)) return false;
    caps = capsWithSwitch(caps, lockSwitchOn(context->storage));
    return true;
  };
  env.noteRequest = [context](const Bytes& key) { context->grants->notePending(key); };
  env.makeEphemeral = [](KeyPair& k) { return generateKeyPair(k); };
  env.makeChallenge = [](Bytes& c) { c.resize(kChallenge); return randomBytes(c.data(), c.size()); };
  env.claimSlot = []() { bool expected = false; return g_slot.compare_exchange_strong(expected, true); };
  env.releaseSlot = []() { g_slot = false; };
  Session session(std::move(env));
  WorkerLink worker;
  uint32_t picture = 0;
  ULONGLONG lastCapture = 0;
  const ULONGLONG handshakeEnd = GetTickCount64() + kHandshakeMs;

  while (!g_stopping) {
    uint8_t header[4];
    const ULONGLONG deadline = session.ready() ? GetTickCount64() + kIdleMs : handshakeEnd;
    if (!readExact(io, header, 4, deadline)) break;
    uint32_t length = 0;
    // The length is judged against what this state can accept before any buffer exists.
    if (!parseLength(header, session.nextLimit(), length)) {
      writeAll(io, encodeFrame(kRefused, Bytes{kMalformed}));
      break;
    }
    Bytes body(length);
    if (!readExact(io, body.data(), body.size(), session.ready() ? GetTickCount64() + kIdleMs : handshakeEnd)) break;
    // A pairing was removed in Amble. Removing a grant is lowering, which needs no approval.
    if (!session.ready() && body[0] == kForget && body.size() == 1 + kPoint) {
      const Bytes key(body.begin() + 1, body.end());
      // Echoed only once saved, so the sender knows whether to ask again.
      if (changeGrants(context->storage, [&key](GrantList& list) {
            removeGrant(list, key);
            return true;
          }))
        writeAll(io, encodeFrame(kForget, key));
      break;
    }
    const Bytes payload(body.begin() + 1, body.end());
    Session::Result result = session.onFrame(body[0], payload);
    // The saved level is enforced by the worker; the service only places it in this session.
    // READY is not sent until the worker that will act on it has answered.
    if (session.ready() && !worker.process.h && !launchWorker(clientSession, worker)) {
      debug(L"worker launch failed");
      break;
    }
    bool failed = false;
    for (const Bytes& reply : result.replies) failed = failed || !writeAll(io, reply);
    if (failed) break;
    if (result.hasInput) {
      InputEvent parsed;
      if (WTSGetActiveConsoleSessionId() != clientSession || !worker.alive()) break;
      if (!parseInputEvent(result.input.data(), result.input.size(), parsed)) {
        writeAll(io, encodeFrame(kRefused, Bytes{kMalformed}));
        break;
      }
      if (parsed.kind == EventKind::Sas) {
        // Handled here, in the service, from this frame's own grant read (result.caps).
        // A device without the capability is refused; a locked session, a policy that does
        // not allow it, or a request inside the rate limit is dropped.
        if (handleSecureAttention(result.level, result.caps, clientSession) == SasDecision::NotGranted) {
          writeAll(io, encodeFrame(kRefused, Bytes{kNotGranted}));
          break;
        }
        continue;
      }
      // Input made on a lock screen picture reaches only the lock screen it was made on, for a
      // device that still holds the capability (already masked by the computer's switch).
      // Ordinary input never reaches a lock screen. The worker checks again.
      if (parsed.lock != 0 &&
          !mayForwardInput(parsed.lock, g_lockInstance.load(), isRelease(parsed), result.caps,
                           sessionLockState(clientSession)))
        continue;
      const std::vector<uint8_t> message =
          encodeWorkerMessage(static_cast<uint8_t>(result.level), result.caps, parsed);
      if (parsed.kind == EventKind::Screen) {
        Bytes jpeg;
        uint16_t width = 0, height = 0;
        const uint32_t instance = g_lockInstance.load();
        // Read again for the whole picture and each part of it: nothing more is sent after a
        // session change, a removed grant or a switch turned off.
        const auto stillAllowed = [&]() {
          Level level = Level::Standard;
          uint8_t caps = 0;
          return session.currentGrant(level, caps) && (caps & kCapLockScreen) &&
                 lockSwitchOn(context->storage) && instance == g_lockInstance.load() &&
                 sessionLockState(clientSession) == SessionLock::Locked;
        };
        if ((result.caps & kCapLockScreen) && sessionLockState(clientSession) == SessionLock::Locked) {
          const ULONGLONG now = GetTickCount64();
          if (now - lastCapture < kCaptureIntervalMs) Sleep(static_cast<DWORD>(kCaptureIntervalMs - (now - lastCapture)));
          lastCapture = GetTickCount64();
          if (!worker.send(message) || !worker.receiveScreen(jpeg, width, height)) break;
          if (!stillAllowed()) jpeg.clear();
        }
        // With no picture, instance 0 tells the device the computer is not locked.
        const uint32_t named =
            jpeg.empty() && sessionLockState(clientSession) == SessionLock::Unlocked ? 0 : instance;
        const ULONGLONG pictureEnd = GetTickCount64() + kWriteMs;
        bool sent = true;
        for (const Bytes& chunk : screenChunks(++picture, width, height, jpeg, named)) {
          if (!jpeg.empty() && !stillAllowed()) break;
          if (GetTickCount64() >= pictureEnd) { sent = false; break; }
          Bytes frame;
          sent = session.sealToDevice(chunk, frame) && writeAll(io, frame);
          if (!sent) break;
        }
        if (!sent) break;
        continue;
      }
      // The worker answers each event, so nothing queues behind a check made for an earlier
      // screen and a write never waits on a full pipe.
      uint8_t done = 0;
      if (message.empty() || !worker.send(message) || !worker.receive(&done, 1, GetTickCount64() + 2000)) break;
    }
    if (result.close) break;
  }
  worker.end();  // releases held keys and buttons in the worker before anything else
  // Give the client a moment to read a final refusal and hang up. FlushFileBuffers would
  // wait without a deadline on a client that never reads.
  uint8_t ignored = 0;
  const ULONGLONG drainEnd = GetTickCount64() + 1000;
  while (GetTickCount64() < drainEnd && readExact(io, &ignored, 1, drainEnd)) {}
  DisconnectNamedPipe(pipe.h);
}

SECURITY_ATTRIBUTES* pipeSecurity(SECURITY_ATTRIBUTES& sa, LocalMem& holder) {
  // SYSTEM and Administrators full; network logons denied; the interactive user gets
  // kPipeClientRights, which does not include creating another instance. Else nothing.
  PSECURITY_DESCRIPTOR sd = nullptr;
  wchar_t sddl[128] = {};
  swprintf_s(sddl, L"D:(D;;GA;;;NU)(A;;GA;;;SY)(A;;GA;;;BA)(A;;0x%x;;;IU)", static_cast<unsigned>(kPipeClientRights));
  if (!ConvertStringSecurityDescriptorToSecurityDescriptorW(sddl, SDDL_REVISION_1, &sd, nullptr)) return nullptr;
  holder.p = sd;
  sa = {sizeof(sa), sd, FALSE};
  return &sa;
}

Handle createPipeInstance(bool first) {
  SECURITY_ATTRIBUTES sa;
  LocalMem holder;
  SECURITY_ATTRIBUTES* security = pipeSecurity(sa, holder);
  if (!security) return Handle();
  return Handle(CreateNamedPipeW(kPipeName,
                                 PIPE_ACCESS_DUPLEX | FILE_FLAG_OVERLAPPED | (first ? FILE_FLAG_FIRST_PIPE_INSTANCE : 0),
                                 PIPE_TYPE_BYTE | PIPE_READMODE_BYTE | PIPE_WAIT | PIPE_REJECT_REMOTE_CLIENTS,
                                 static_cast<DWORD>(kMaxConnections + 1), 8192, 8192, 0, security));
}

// `pipe` is the first instance, made before the service says it is running.
void pipeServer(Context* context, Handle pipe) {
  while (!g_stopping) {
    if (!pipe.h) pipe = createPipeInstance(false);
    if (!pipe.h) {
      debug(L"cannot create pipe instance");
      Sleep(250);
      continue;
    }
    Handle event(CreateEventW(nullptr, TRUE, FALSE, nullptr));
    OVERLAPPED ov = {};
    ov.hEvent = event.h;
    BOOL connected = ConnectNamedPipe(pipe.h, &ov);
    if (!connected) {
      const DWORD error = GetLastError();
      if (error == ERROR_IO_PENDING) {
        HANDLE handles[2] = {event.h, g_stopEvent};
        if (WaitForMultipleObjects(2, handles, FALSE, INFINITE) != WAIT_OBJECT_0) { CancelIoEx(pipe.h, &ov); return; }
      } else if (error != ERROR_PIPE_CONNECTED) {
        continue;
      }
    }
    if (g_connections.load() >= kMaxConnections) { DisconnectNamedPipe(pipe.h); continue; }
    HANDLE raw = pipe.release();
    std::thread(serveConnection, raw, context).detach();
  }
}

// ---- worker process ----------------------------------------------------------------------------

struct Injector {
  std::set<std::pair<uint16_t, bool>> keys;
  bool buttons[3] = {false, false, false};
  HDESK desktop = nullptr;
  std::wstring desktopName;
  std::wstring systemDirectory;
  bool heldOnLockScreen = false;
  ULONGLONG curtainDismissed = 0;

  Injector() {
    wchar_t dir[MAX_PATH] = {};
    const UINT n = GetSystemDirectoryW(dir, MAX_PATH);
    if (n && n < MAX_PATH) systemDirectory.assign(dir, n);
  }

  // Joins the desktop that currently receives input. It runs again on every event and again
  // before the one retry, because the input desktop can change between events.
  bool attachInputDesktop() {
    HDESK next = OpenInputDesktop(0, FALSE, GENERIC_ALL);
    if (!next) return false;
    if (!SetThreadDesktop(next)) { CloseDesktop(next); return false; }
    if (desktop) CloseDesktop(desktop);
    desktop = next;
    wchar_t name[128] = {};
    DWORD needed = 0;
    desktopName = GetUserObjectInformationW(desktop, UOI_NAME, name, sizeof(name), &needed) ? name : L"";
    return true;
  }

  static SessionLock ownLockState() {
    DWORD session = 0;
    if (!ProcessIdToSessionId(GetCurrentProcessId(), &session)) return SessionLock::Unknown;
    return sessionLockState(session);
  }

  static bool sessionUnlocked() { return ownLockState() == SessionLock::Unlocked; }  // unclear counts as locked

  // The lock screen itself: the capability, a locked session and the Winlogon desktop. The
  // computer's switch is applied by the service before the capability reaches this process.
  bool onLockScreen(Level level, uint8_t caps) const {
    return mayReachLockScreen(level, caps, true, ownLockState(), _wcsicmp(desktopName.c_str(), L"Winlogon") == 0);
  }

  Target classifyProcessOf(HWND window, bool unlocked) {
    WindowFacts facts;
    facts.inputDesktopIsDefault = _wcsicmp(desktopName.c_str(), L"Default") == 0;
    facts.sessionLocked = !unlocked;
    DWORD pid = 0;
    if (!window || !GetWindowThreadProcessId(window, &pid) || pid == 0) return Target::Unknown;
    Handle process(OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, FALSE, pid));
    if (process.h) {
      wchar_t image[32768] = {};
      DWORD size = 32768;
      if (QueryFullProcessImageNameW(process.h, 0, image, &size) && size > 0 && size < 32768) {
        facts.imageKnown = true;
        facts.imagePath.assign(image, size);
      }
      Handle token;
      if (OpenProcessToken(process.h, TOKEN_QUERY, &token.h)) {
        BYTE buffer[128] = {};
        DWORD needed = 0;
        if (GetTokenInformation(token.h, TokenIntegrityLevel, buffer, sizeof(buffer), &needed)) {
          auto* label = reinterpret_cast<TOKEN_MANDATORY_LABEL*>(buffer);
          const DWORD count = *GetSidSubAuthorityCount(label->Label.Sid);
          if (count > 0) {
            facts.integrityKnown = true;
            facts.integrityRid = *GetSidSubAuthority(label->Label.Sid, count - 1);
          }
        }
      }
    }
    return classifyWindow(facts, systemDirectory);
  }

  // The window must be visible, and its own process and its root owner's must agree.
  Target targetOf(HWND window, bool unlocked) {
    if (!window) return Target::Unknown;
    const HWND root = GetAncestor(window, GA_ROOTOWNER);
    if (!root || !IsWindowVisible(root)) return Target::Unknown;
    const Target leaf = classifyProcessOf(window, unlocked);
    const Target top = classifyProcessOf(root, unlocked);
    return leaf == top ? leaf : Target::Unknown;
  }

  bool allowedAt(Level level, HWND window, bool unlocked) {
    return mayInject(level, targetOf(window, unlocked));
  }

  static void screenPoint(const InputEvent& e, LONG& x, LONG& y) {
    const int vx = GetSystemMetrics(SM_XVIRTUALSCREEN), vy = GetSystemMetrics(SM_YVIRTUALSCREEN);
    const int vw = GetSystemMetrics(SM_CXVIRTUALSCREEN), vh = GetSystemMetrics(SM_CYVIRTUALSCREEN);
    if (e.normalized) {
      x = vx + static_cast<LONG>((static_cast<long long>(e.x) * (vw - 1)) / kNormalizedRange);
      y = vy + static_cast<LONG>((static_cast<long long>(e.y) * (vh - 1)) / kNormalizedRange);
    } else {
      x = e.x;
      y = e.y;
    }
  }
  static void absolute(LONG px, LONG py, LONG& ax, LONG& ay) {
    const int vx = GetSystemMetrics(SM_XVIRTUALSCREEN), vy = GetSystemMetrics(SM_YVIRTUALSCREEN);
    const int vw = GetSystemMetrics(SM_CXVIRTUALSCREEN), vh = GetSystemMetrics(SM_CYVIRTUALSCREEN);
    ax = static_cast<LONG>((static_cast<long long>(px - vx) * 65535) / (vw > 1 ? vw - 1 : 1));
    ay = static_cast<LONG>((static_cast<long long>(py - vy) * 65535) / (vh > 1 ? vh - 1 : 1));
  }

  static INPUT keyInput(uint16_t vk, bool extended, bool down) {
    INPUT in = {};
    in.type = INPUT_KEYBOARD;
    in.ki.wVk = vk;
    in.ki.wScan = static_cast<WORD>(MapVirtualKeyW(vk, MAPVK_VK_TO_VSC));
    in.ki.dwFlags = (extended ? KEYEVENTF_EXTENDEDKEY : 0) | (down ? 0 : KEYEVENTF_KEYUP);
    return in;
  }
  static INPUT mouseInput(DWORD flags, LONG dx = 0, LONG dy = 0, DWORD data = 0) {
    INPUT in = {};
    in.type = INPUT_MOUSE;
    in.mi.dx = dx;
    in.mi.dy = dy;
    in.mi.mouseData = data;
    in.mi.dwFlags = flags;
    return in;
  }
  static DWORD buttonFlag(uint8_t button, bool down) {
    switch (button) {
      case 1: return down ? MOUSEEVENTF_RIGHTDOWN : MOUSEEVENTF_RIGHTUP;
      case 2: return down ? MOUSEEVENTF_MIDDLEDOWN : MOUSEEVENTF_MIDDLEUP;
      default: return down ? MOUSEEVENTF_LEFTDOWN : MOUSEEVENTF_LEFTUP;
    }
  }

  // Builds the input for one event, or nothing when the target is not allowed. A release of
  // something this worker pressed is always allowed: letting go is never an escalation.
  bool plan(Level level, uint8_t caps, const InputEvent& e, std::vector<INPUT>& out) {
    out.clear();
    const bool unlocked = sessionUnlocked();
    // On the lock screen there are no window targets to tell apart: the whole screen is it.
    // Input made on its picture goes there or nowhere, and other input never does.
    const bool lockScreen = e.lock != 0 && onLockScreen(level, caps);
    const auto allowed = [&](HWND window) {
      return e.lock != 0 ? lockScreen : allowedAt(level, window, unlocked);
    };
    switch (e.kind) {
      case EventKind::Key: {
        const auto id = std::make_pair(e.vk, e.extended);
        if (!e.down) {
          if (!keys.count(id)) return false;
          out.push_back(keyInput(e.vk, e.extended, false));
          return true;
        }
        if (!allowed(GetForegroundWindow())) return false;
        out.push_back(keyInput(e.vk, e.extended, true));
        return true;
      }
      case EventKind::Text: {
        if (!allowed(GetForegroundWindow())) return false;
        for (uint16_t unit : e.text) {
          const bool special = unit == 0x0a || unit == 0x09;
          for (bool down : {true, false}) {
            INPUT in = {};
            in.type = INPUT_KEYBOARD;
            if (special) {
              in.ki.wVk = unit == 0x0a ? VK_RETURN : VK_TAB;
              in.ki.dwFlags = down ? 0 : KEYEVENTF_KEYUP;
            } else {
              in.ki.wScan = unit;
              in.ki.dwFlags = KEYEVENTF_UNICODE | (down ? 0 : KEYEVENTF_KEYUP);
            }
            out.push_back(in);
          }
        }
        return !out.empty();
      }
      case EventKind::Wheel: {
        POINT cursor;
        if (!GetCursorPos(&cursor) || !allowed(WindowFromPoint(cursor))) return false;
        if (e.dy) out.push_back(mouseInput(MOUSEEVENTF_WHEEL, 0, 0, static_cast<DWORD>(static_cast<int>(e.dy) * WHEEL_DELTA)));
        if (e.dx) out.push_back(mouseInput(MOUSEEVENTF_HWHEEL, 0, 0, static_cast<DWORD>(static_cast<int>(-e.dx) * WHEEL_DELTA)));
        return !out.empty();
      }
      default: break;
    }
    // Pointer events.
    LONG px = 0, py = 0, ax = 0, ay = 0;
    screenPoint(e, px, py);
    absolute(px, py, ax, ay);
    const DWORD move = MOUSEEVENTF_MOVE | MOUSEEVENTF_ABSOLUTE | MOUSEEVENTF_VIRTUALDESK;
    const bool onAllowed = allowed(WindowFromPoint(POINT{px, py}));
    if (e.kind == EventKind::MouseMove) {
      if (!onAllowed) return false;
      out.push_back(mouseInput(move, ax, ay));
      return true;
    }
    if (e.kind == EventKind::MouseDown) {
      if (!onAllowed) return false;
      out.push_back(mouseInput(move | buttonFlag(e.button, true), ax, ay));
      return true;
    }
    // MouseUp: only a button this worker pressed. Over an allowed target it lands where the
    // viewer pointed; elsewhere it lifts where the pointer already is, without moving it.
    if (!buttons[e.button % 3]) return false;
    out.push_back(onAllowed ? mouseInput(move | buttonFlag(e.button, false), ax, ay)
                            : mouseInput(buttonFlag(e.button, false)));
    return true;
  }

  bool holding() const { return !keys.empty() || buttons[0] || buttons[1] || buttons[2]; }

  void record(const InputEvent& e) {
    if (e.lock != 0 && !isRelease(e)) heldOnLockScreen = true;
    if (e.kind == EventKind::Key) {
      const auto id = std::make_pair(e.vk, e.extended);
      if (e.down) keys.insert(id); else keys.erase(id);
    } else if (e.kind == EventKind::MouseDown) {
      buttons[e.button % 3] = true;
    } else if (e.kind == EventKind::MouseUp) {
      buttons[e.button % 3] = false;
    }
  }

  // Decide and send, re-attaching to the input desktop and retrying once after a refusal.
  bool handle(Level level, uint8_t caps, const InputEvent& e) {
    for (int attempt = 0; attempt < 2; ++attempt) {
      if (!attachInputDesktop()) return false;
      std::vector<INPUT> inputs;
      if (!plan(level, caps, e, inputs)) return false;
      const UINT sent = SendInput(static_cast<UINT>(inputs.size()), inputs.data(), sizeof(INPUT));
      if (sent == inputs.size()) { record(e); return true; }
      if (sent != 0) return false;  // a partial batch is never retried
    }
    return false;
  }

  // The service has already checked the computer's switch and the grant for this request.
  void dismissCurtain(Level level, uint8_t caps) {
    const ULONGLONG now = GetTickCount64();
    if (now - curtainDismissed < 2000 ||
        !mayDismissLockCurtain(level, caps, ownLockState(), _wcsicmp(desktopName.c_str(), L"Default") == 0))
      return;
    curtainDismissed = now;
    INPUT press[2] = {keyInput(VK_SPACE, false, true), keyInput(VK_SPACE, false, false)};
    SendInput(2, press, sizeof(INPUT));
  }

  // One picture of the lock screen, or nothing. Never a picture of anything else.
  bool screen(Level level, uint8_t caps, Bytes& jpeg, uint16_t& width, uint16_t& height) {
    if (!attachInputDesktop()) return false;
    if (!onLockScreen(level, caps)) {
      dismissCurtain(level, caps);
      return false;  // the next request finds the sign-in screen
    }
    if (!captureScreenJpeg(jpeg, width, height)) return false;
    // Unlocked or switched away while capturing: the picture is discarded, not sent.
    if (!attachInputDesktop() || !onLockScreen(level, caps)) { jpeg.clear(); return false; }
    return true;
  }

  void releaseAll() {
    attachInputDesktop();
    for (const auto& k : keys) {
      INPUT in = keyInput(k.first, k.second, false);
      SendInput(1, &in, sizeof(INPUT));
    }
    keys.clear();
    for (uint8_t b = 0; b < 3; ++b) {
      if (!buttons[b]) continue;
      INPUT in = mouseInput(buttonFlag(b, false));
      SendInput(1, &in, sizeof(INPUT));
      buttons[b] = false;
    }
    heldOnLockScreen = false;
  }
};

bool readFully(HANDLE pipe, uint8_t* buffer, size_t size) {
  size_t got = 0;
  while (got < size) {
    DWORD n = 0;
    if (!ReadFile(pipe, buffer + got, static_cast<DWORD>(size - got), &n, nullptr) || n == 0) return false;
    got += n;
  }
  return true;
}

bool runningAsSystem() {
  Handle token;
  if (!OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY, &token.h)) return false;
  BYTE buffer[256] = {};
  DWORD needed = 0;
  return GetTokenInformation(token.h, TokenUser, buffer, sizeof(buffer), &needed) &&
         IsWellKnownSid(reinterpret_cast<TOKEN_USER*>(buffer)->User.Sid, WinLocalSystemSid);
}

bool writeFully(HANDLE pipe, const uint8_t* data, size_t size) {
  size_t sent = 0;
  while (sent < size) {
    DWORD n = 0;
    if (!WriteFile(pipe, data + sent, static_cast<DWORD>(size - sent), &n, nullptr) || n == 0) return false;
    sent += n;
  }
  return true;
}

// Reads the two pipe ends the service duplicated into this process.
bool workerPipes(const wchar_t* name, HANDLE& commands, HANDLE& reply) {
  if (std::wcsncmp(name, kWorkerMappingPrefix, std::wcslen(kWorkerMappingPrefix)) != 0) return false;
  Handle mapping(OpenFileMappingW(FILE_MAP_READ, FALSE, name));
  if (!mapping.h) return false;
  const auto* mapped =
      static_cast<const uint64_t*>(MapViewOfFile(mapping.h, FILE_MAP_READ, 0, 0, 2 * sizeof(uint64_t)));
  if (!mapped) return false;
  commands = reinterpret_cast<HANDLE>(static_cast<uintptr_t>(mapped[0]));
  reply = reinterpret_cast<HANDLE>(static_cast<uintptr_t>(mapped[1]));
  UnmapViewOfFile(mapped);
  return commands && reply && GetFileType(commands) == FILE_TYPE_PIPE && GetFileType(reply) == FILE_TYPE_PIPE;
}

int runWorker(const wchar_t* mappingName) {
  if (!runningAsSystem()) return 3;  // only the service starts this, as SYSTEM
  using SetAwareness = BOOL(WINAPI*)(DPI_AWARENESS_CONTEXT);
  if (auto set = reinterpret_cast<SetAwareness>(GetProcAddress(GetModuleHandleW(L"user32.dll"), "SetProcessDpiAwarenessContext")))
    set(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
  HANDLE pipe = nullptr, reply = nullptr;
  if (!workerPipes(mappingName, pipe, reply)) return 2;
  // Multithreaded COM creates no window, so the thread can still change desktops.
  if (FAILED(CoInitializeEx(nullptr, COINIT_MULTITHREADED))) return 2;
  const uint8_t ready = 1;
  if (!writeFully(reply, &ready, 1)) return 2;
  Injector injector;
  while (true) {
    // Something pressed on the lock screen is let go as soon as that screen is gone, even
    // when nothing more arrives from the viewer.
    DWORD waiting = 0;
    while (injector.heldOnLockScreen && injector.holding() &&
           PeekNamedPipe(pipe, nullptr, 0, nullptr, &waiting, nullptr) && !waiting) {
      if (Injector::ownLockState() != SessionLock::Locked) injector.releaseAll();
      else Sleep(50);
    }
    uint8_t header[2];
    if (!readFully(pipe, header, 2)) break;  // EOF: the session ended
    const size_t length = static_cast<size_t>(header[0] | header[1] << 8);
    if (length < 31 || length > kMaxWorkerBody) break;
    std::vector<uint8_t> body(length);
    if (!readFully(pipe, body.data(), body.size())) break;
    uint8_t level = 0, caps = 0;
    InputEvent event;
    if (!decodeWorkerBody(body.data(), body.size(), level, caps, event)) break;
    if (event.kind != EventKind::Screen) {
      injector.handle(levelFromByte(level), caps, event);
      const uint8_t done = 1;
      if (!writeFully(reply, &done, 1)) break;
      continue;
    }
    Bytes jpeg;
    uint16_t width = 0, height = 0;
    Bytes out;
    if (injector.screen(levelFromByte(level), caps, jpeg, width, height)) {
      out = {static_cast<uint8_t>(width), static_cast<uint8_t>(width >> 8),
             static_cast<uint8_t>(height), static_cast<uint8_t>(height >> 8)};
      out.insert(out.end(), jpeg.begin(), jpeg.end());
    }
    const uint32_t size = static_cast<uint32_t>(out.size());
    const uint8_t prefix[4] = {static_cast<uint8_t>(size), static_cast<uint8_t>(size >> 8),
                               static_cast<uint8_t>(size >> 16), static_cast<uint8_t>(size >> 24)};
    if (!writeFully(reply, prefix, 4) || !writeFully(reply, out.data(), out.size())) break;
  }
  injector.releaseAll();
  return 0;
}

// ---- service control ---------------------------------------------------------------------------

void setState(DWORD state, DWORD exitCode = NO_ERROR) {
  g_state.dwServiceType = SERVICE_WIN32_OWN_PROCESS;
  g_state.dwCurrentState = state;
  g_state.dwControlsAccepted =
      state == SERVICE_RUNNING ? SERVICE_ACCEPT_STOP | SERVICE_ACCEPT_SHUTDOWN | SERVICE_ACCEPT_SESSIONCHANGE : 0;
  g_state.dwWin32ExitCode = exitCode;
  g_state.dwWaitHint = state == SERVICE_START_PENDING || state == SERVICE_STOP_PENDING ? 10000 : 0;
  if (g_status) SetServiceStatus(g_status, &g_state);
}

DWORD WINAPI control(DWORD code, DWORD, LPVOID, LPVOID) {
  if (code == SERVICE_CONTROL_STOP || code == SERVICE_CONTROL_SHUTDOWN) {
    setState(SERVICE_STOP_PENDING);
    g_stopping = true;
    SetEvent(g_stopEvent);
    return NO_ERROR;
  }
  if (code == SERVICE_CONTROL_SESSIONCHANGE) {
    ++g_lockInstance;
    return NO_ERROR;
  }
  return code == SERVICE_CONTROL_INTERROGATE ? NO_ERROR : ERROR_CALL_NOT_IMPLEMENTED;
}

void WINAPI serviceMain(DWORD, LPWSTR*) {
  g_status = RegisterServiceCtrlHandlerExW(kServiceName, control, nullptr);
  if (!g_status) return;
  setState(SERVICE_START_PENDING);
  g_stopEvent = CreateEventW(nullptr, TRUE, FALSE, nullptr);
  Context context;
  GrantStore* store = nullptr;
  if (!g_stopEvent || !installedUnderProgramFiles() || !prepareStorage(context.storage) ||
      !loadOrCreateIdentity(context.storage, context.identity, true)) {
    debug(L"startup refused: install location, storage or identity is not trustworthy");
    setState(SERVICE_STOPPED, ERROR_ACCESS_DENIED);
    return;
  }
  store = new GrantStore(context.storage);
  context.grants = store;
  // A squatted first instance means the pipe cannot be trusted: fail instead of serving.
  Handle first = createPipeInstance(true);
  if (!first.h) {
    debug(L"startup refused: the pipe name is taken");
    setState(SERVICE_STOPPED, ERROR_PIPE_BUSY);
    return;
  }
  setState(SERVICE_RUNNING);
  pipeServer(&context, std::move(first));
  g_stopping = true;
  SetEvent(g_stopEvent);
  for (int i = 0; i < 100 && g_connections.load() > 0; ++i) Sleep(50);
  setState(SERVICE_STOPPED);
  // Connection threads that did not finish are ended with the process.
}

// ---- elevated command line -------------------------------------------------------------------

bool isElevated() {
  Handle token;
  TOKEN_ELEVATION elevation = {};
  DWORD size = 0;
  return OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY, &token.h) &&
         GetTokenInformation(token.h, TokenElevation, &elevation, sizeof(elevation), &size) && elevation.TokenIsElevated;
}

std::string asciiOnly(const std::wstring& wide) {
  std::string out;
  for (wchar_t c : wide) out += c < 0x80 ? static_cast<char>(c) : '?';
  return out;
}

std::string normalizeCode(std::string text) {
  std::string out;
  for (char c : text) {
    if (c == '-' || c == ' ' || c == '\t' || c == '\r') continue;
    out += static_cast<char>(c >= 'a' && c <= 'z' ? c - 'a' + 'A' : c);
  }
  return out;
}
std::string undashed(const std::string& code) { return normalizeCode(code); }

bool loadGrants(const Storage& s, GrantList& list) {
  std::string text; bool exists = false;
  if (!readBounded(s.grants, kMaxGrantFile, text, exists)) return false;
  return parseGrants(text, list);
}

// Only one administrator command changes the grant list at a time, and each change is made
// to the list as it is now, so a removal is never undone by an older copy.
Handle lockGrantList(const Storage& s) {
  const std::wstring path = s.dir + L"\\grants.lock";
  for (int attempt = 0; attempt < 50; ++attempt) {
    Handle file(CreateFileW(path.c_str(), GENERIC_WRITE, 0, nullptr, OPEN_ALWAYS, FILE_ATTRIBUTE_NORMAL, nullptr));
    if (file.h) return file;
    Sleep(100);
  }
  return Handle();
}

bool changeGrants(const Storage& s, const std::function<bool(GrantList&)>& change) {
  const Handle held = lockGrantList(s);
  GrantList list;
  return held.h && loadGrants(s, list) && change(list) &&
         writeProtected(s.grants, formatGrants(list), true);
}

bool setLockScreen(const Storage& s, bool on) {
  if (on && !turnRevealOff(s)) {
    std::wcerr << L"Could not turn off the password reveal button. Lock screen access stays off.\n";
    return false;
  }
  if (!writeProtected(s.lockSwitch, on ? "on\n" : "off\n", true)) {
    std::wcerr << L"Could not save the switch.\n";
    return false;
  }
  if (!on && !restoreReveal(s)) {
    std::wcerr << L"Lock screen access is off, but the password reveal setting could not be restored.\n";
    return false;
  }
  return true;
}

int commandLine(int argc, wchar_t** argv) {
  const std::wstring verb = argv[1];
  if (!isElevated()) {
    std::wcerr << L"Run this from an elevated (administrator) command prompt.\n";
    return 1;
  }
  Storage storage;
  KeyPair identity;
  const bool prepared = prepareStorage(storage);
  // The switch is handled first: turning it off must not depend on the grants or the key.
  if (prepared && verb == L"--lock-screen" && argc == 3) {
    const std::wstring value = argv[2];
    if (value != L"on" && value != L"off") { std::wcerr << L"usage: --lock-screen on|off\n"; return 2; }
    return setLockScreen(storage, value == L"on") ? 0 : 1;
  }
  if (!prepared || !loadOrCreateIdentity(storage, identity, true)) {
    std::wcerr << L"The Amble elevated input store is not trustworthy or could not be opened.\n";
    return 1;
  }
  GrantList grants;
  if (!loadGrants(storage, grants)) {
    std::wcerr << L"The grant list is unreadable. Fix or remove it before continuing.\n";
    return 1;
  }
  // Changes one listed device, found again by its key in the list as it is when saved.
  const auto changeListed = [&](int index, const std::function<void(GrantList&, size_t)>& change) {
    const Bytes key = grants.entries[static_cast<size_t>(index - 1)].deviceKey;
    const bool saved = changeGrants(storage, [&](GrantList& list) {
      for (size_t i = 0; i < list.entries.size(); ++i) {
        if (list.entries[i].deviceKey != key) continue;
        change(list, i);
        return true;
      }
      return false;
    });
    if (!saved) std::wcerr << L"Could not save the grant list.\n";
    return saved ? 0 : 1;
  };

  if (verb == L"--list") {
    for (size_t i = 0; i < grants.entries.size(); ++i)
      std::cout << (i + 1) << "  " << enrollmentCode(grants.entries[i].deviceKey, identity.pub) << "  "
                << levelName(grants.entries[i].level)
                << capWords(effectiveCaps(grants.entries[i].level, grants.entries[i].caps)) << "\n";
    std::cout << "Lock screen access on this computer: " << (lockSwitchOn(storage) ? "on" : "off") << "\n";
    return 0;
  }
  if ((verb == L"--drop-secure-attention" || verb == L"--drop-lock-screen") && argc == 3) {
    // Dropping a capability is lowering: no approval, no prompt.
    const int index = _wtoi(argv[2]);
    if (index < 1 || static_cast<size_t>(index) > grants.entries.size()) { std::wcerr << L"No such entry.\n"; return 1; }
    const uint8_t dropped = verb == L"--drop-lock-screen" ? kCapLockScreen : kCapSecureAttention;
    return changeListed(index, [&](GrantList& list, size_t at) {
      list.entries[at].caps &= static_cast<uint8_t>(~dropped);
    });
  }
  if ((verb == L"--lower" && argc == 4) || (verb == L"--remove" && argc == 3)) {
    const int index = _wtoi(argv[2]);
    if (index < 1 || static_cast<size_t>(index) > grants.entries.size()) { std::wcerr << L"No such entry.\n"; return 1; }
    if (verb == L"--remove")
      return changeListed(index, [](GrantList& list, size_t at) {
        list.entries.erase(list.entries.begin() + static_cast<ptrdiff_t>(at));
      });
    Level target;
    if (!parseLevel(asciiOnly(argv[3]), target) ||
        static_cast<int>(target) >= static_cast<int>(grants.entries[static_cast<size_t>(index - 1)].level)) {
      std::wcerr << L"Lowering needs a level below the current one. Raising only works through --enroll.\n";
      return 1;
    }
    return changeListed(index, [&](GrantList& list, size_t at) {
      Grant& grant = list.entries[at];
      if (static_cast<int>(target) < static_cast<int>(grant.level)) grant.level = target;
      grant.caps = effectiveCaps(grant.level, grant.caps);  // standard keeps no capability
    });
  }
  if (verb != L"--enroll") {
    std::wcerr << L"usage: amble-elevated-input.exe --enroll [--level security-prompts] [--secure-attention] [--lock-screen] | --list | --lower N LEVEL | --remove N | --drop-secure-attention N | --drop-lock-screen N | --lock-screen on|off | --setup | --remove-all\n";
    return 2;
  }

  Level level = Level::SecurityPrompts;
  uint8_t wantedCaps = 0;
  for (int i = 2; i < argc; ++i) {
    if (std::wstring(argv[i]) == L"--secure-attention") {
      wantedCaps |= kCapSecureAttention;
    } else if (std::wstring(argv[i]) == L"--lock-screen") {
      wantedCaps |= kCapLockScreen;
    } else if (std::wstring(argv[i]) == L"--level" && i + 1 < argc) {
      std::wstring wide = argv[++i];
      if (!parseLevel(asciiOnly(wide), level)) { std::wcerr << L"Unknown level.\n"; return 2; }
    } else {
      std::wcerr << L"Unknown option.\n";
      return 2;
    }
  }
  if (level == Level::Standard || !levelOffered(level)) {
    std::wcerr << L"That level is not offered by this version of Amble.\n";
    return 2;
  }

  std::string text; bool exists = false;
  std::vector<PendingDevice> pending;
  if (!readBounded(storage.pending, kMaxGrantFile, text, exists) || !parsePending(text, pending) || pending.empty()) {
    std::wcerr << L"No device has asked to connect. Start the request on the viewing device first.\n";
    return 1;
  }
  FILETIME ft; GetSystemTimeAsFileTime(&ft);
  ULARGE_INTEGER u; u.LowPart = ft.dwLowDateTime; u.HighPart = ft.dwHighDateTime;
  const uint64_t now = (u.QuadPart - 116444736000000000ULL) / 10000000ULL;
  std::vector<PendingDevice> live;
  for (const PendingDevice& p : pending) if (now >= p.seen && now - p.seen <= kPendingLifetimeSeconds) live.push_back(p);
  if (live.empty()) { std::wcerr << L"The requests have expired. Start the request on the viewing device again.\n"; return 1; }

  std::cout << "Devices that asked to connect (code, last seen):\n";
  for (const PendingDevice& p : live) {
    const Grant* current = grants.find(p.deviceKey);
    std::cout << "  " << enrollmentCode(p.deviceKey, identity.pub) << "   " << (now - p.seen) << "s ago   now: "
              << (current ? levelName(current->level) : "not granted") << "\n";
  }
  std::cout << "\nType the code shown on the viewing device (Enter alone cancels): ";
  std::string typed;
  std::getline(std::cin, typed);
  const std::string wanted = normalizeCode(typed);
  if (wanted.empty()) { std::cout << "Cancelled.\n"; return 1; }
  const PendingDevice* match = nullptr;
  for (const PendingDevice& p : live) {
    if (undashed(enrollmentCode(p.deviceKey, identity.pub)) == wanted) { match = &p; break; }
  }
  if (!match) { std::cout << "No request has that code. Nothing was changed.\n"; return 1; }
  const std::string code = enrollmentCode(match->deviceKey, identity.pub);
  std::cout << "\nThis lets the device with code " << code << " answer Windows security prompts on this computer\n"
            << "(" << levelName(level) << "). It stays until you lower or remove it.\n";
  if (wantedCaps & kCapSecureAttention)
    std::cout << "It can ALSO send Ctrl+Alt+Del (the secure attention sequence) to this computer while it is signed in\n"
                 "and unlocked. Only grant that to a device you control.\n";
  if (wantedCaps & kCapLockScreen)
    std::cout << "It can ALSO see this computer's lock screen and type into it, so someone holding that device\n"
                 "and your Windows password or PIN can unlock this computer from elsewhere. It works only while\n"
                 "lock screen access is on for this computer (--lock-screen on). Only grant it to a device you control.\n";
  std::cout << "Press Enter to grant it, or Ctrl+C to cancel: ";
  std::getline(std::cin, typed);
  // Exactly what was approved just now, added to the list as it is after the wait above.
  if (!changeGrants(storage, [&](GrantList& list) {
        return applyApproval(list, match->deviceKey, level, wantedCaps);
      })) {
    std::wcerr << L"Could not save the grant list (it may be full).\n";
    return 1;
  }
  std::cout << "Granted " << levelName(level) << capWords(wantedCaps) << " to " << code << ".\n";
  return 0;
}

// ---- setup and removal (elevated) ---------------------------------------------------------

std::wstring installFolder() {
  const std::wstring root = knownFolder(FOLDERID_ProgramFiles);
  return root.empty() ? L"" : root + L"\\AmbleCode\\ElevatedInput";
}
std::wstring installedExe() { return installFolder() + L"\\amble-elevated-input.exe"; }

struct ScHandle {
  SC_HANDLE h = nullptr;
  explicit ScHandle(SC_HANDLE v) : h(v) {}
  ~ScHandle() { if (h) CloseServiceHandle(h); }
  ScHandle(const ScHandle&) = delete;
  ScHandle& operator=(const ScHandle&) = delete;
};

bool waitForServiceState(SC_HANDLE service, DWORD wanted) {
  for (int i = 0; i < 200; ++i) {
    SERVICE_STATUS status = {};
    if (!QueryServiceStatus(service, &status)) return false;
    if (status.dwCurrentState == wanted) return true;
    Sleep(100);
  }
  return false;
}

// Stops the service when it exists, and with `remove` deletes it. A missing service is done.
bool stopService(bool remove) {
  ScHandle manager(OpenSCManagerW(nullptr, nullptr, SC_MANAGER_CONNECT));
  if (!manager.h) return false;
  ScHandle service(OpenServiceW(manager.h, kServiceName, SERVICE_STOP | SERVICE_QUERY_STATUS | DELETE));
  if (!service.h) return GetLastError() == ERROR_SERVICE_DOES_NOT_EXIST;
  // Held from before the stop: the service reports stopped before its process has exited.
  SERVICE_STATUS_PROCESS running = {};
  DWORD needed = 0;
  Handle process;
  if (QueryServiceStatusEx(service.h, SC_STATUS_PROCESS_INFO, reinterpret_cast<BYTE*>(&running),
                           sizeof(running), &needed) && running.dwProcessId)
    process = Handle(OpenProcess(SYNCHRONIZE, FALSE, running.dwProcessId));
  SERVICE_STATUS status = {};
  if (!ControlService(service.h, SERVICE_CONTROL_STOP, &status) && GetLastError() != ERROR_SERVICE_NOT_ACTIVE)
    return false;
  if (!waitForServiceState(service.h, SERVICE_STOPPED)) return false;
  if (process.h && WaitForSingleObject(process.h, 10000) != WAIT_OBJECT_0) return false;
  return !remove || DeleteService(service.h) || GetLastError() == ERROR_SERVICE_MARKED_FOR_DELETE;
}

bool serviceExists() {
  ScHandle manager(OpenSCManagerW(nullptr, nullptr, SC_MANAGER_CONNECT));
  if (!manager.h) return false;
  ScHandle service(OpenServiceW(manager.h, kServiceName, SERVICE_QUERY_STATUS));
  return service.h != nullptr;
}

// A running program can be renamed but not overwritten, and Amble's relay may be running it.
bool setAside(const std::wstring& path) {
  if (GetFileAttributesW(path.c_str()) == INVALID_FILE_ATTRIBUTES) return true;
  const std::wstring old = path + L"." + std::to_wstring(GetTickCount64()) + L".old";
  if (!MoveFileExW(path.c_str(), old.c_str(), 0)) return false;
  if (!DeleteFileW(old.c_str())) MoveFileExW(old.c_str(), nullptr, MOVEFILE_DELAY_UNTIL_REBOOT);
  return true;
}

bool replaceProgram(const std::wstring& target) {
  const std::wstring fresh = target + L".new";
  if (!CopyFileW(selfPath().c_str(), fresh.c_str(), FALSE)) return false;
  if (setAside(target) && MoveFileExW(fresh.c_str(), target.c_str(), MOVEFILE_REPLACE_EXISTING)) return true;
  DeleteFileW(fresh.c_str());
  return false;
}

void startService() {
  ScHandle manager(OpenSCManagerW(nullptr, nullptr, SC_MANAGER_CONNECT));
  if (!manager.h) return;
  ScHandle service(OpenServiceW(manager.h, kServiceName, SERVICE_START));
  if (service.h) StartServiceW(service.h, 0, nullptr);
}

// Copies this program to its own folder and registers and starts it. Run from Amble's
// all-users folder only, which only administrators can write.
bool installService() {
  if (!installedUnderProgramFiles()) {
    std::wcerr << L"Install Amble for all users first, then try again.\n";
    return false;
  }
  const std::wstring folder = installFolder();
  if (folder.empty() || !stopService(false)) return false;
  const std::wstring parent = folder.substr(0, folder.find_last_of(L'\\'));
  for (const std::wstring& dir : {parent, folder}) {
    if (!CreateDirectoryW(dir.c_str(), nullptr) && GetLastError() != ERROR_ALREADY_EXISTS) return false;
    if (pathIsReparse(dir)) return false;
  }
  const std::wstring target = installedExe();
  if (_wcsicmp(selfPath().c_str(), target.c_str()) != 0 && !replaceProgram(target)) {
    startService();  // the previous copy keeps working
    return false;
  }
  ScHandle manager(OpenSCManagerW(nullptr, nullptr, SC_MANAGER_CONNECT | SC_MANAGER_CREATE_SERVICE));
  if (!manager.h) return false;
  const std::wstring command = L"\"" + target + L"\"";
  const DWORD access = SERVICE_CHANGE_CONFIG | SERVICE_START | SERVICE_QUERY_STATUS;
  SC_HANDLE raw = CreateServiceW(manager.h, kServiceName, L"Amble lock screen access", access,
                                 SERVICE_WIN32_OWN_PROCESS, SERVICE_AUTO_START, SERVICE_ERROR_NORMAL,
                                 command.c_str(), nullptr, nullptr, nullptr, nullptr, nullptr);
  if (!raw && GetLastError() == ERROR_SERVICE_EXISTS) {
    raw = OpenServiceW(manager.h, kServiceName, access);
    if (raw && !ChangeServiceConfigW(raw, SERVICE_WIN32_OWN_PROCESS, SERVICE_AUTO_START, SERVICE_ERROR_NORMAL,
                                     command.c_str(), nullptr, nullptr, nullptr, L"LocalSystem", L"", nullptr)) {
      CloseServiceHandle(raw);
      return false;
    }
  }
  ScHandle service(raw);
  if (!service.h) return false;
  if (!StartServiceW(service.h, 0, nullptr) && GetLastError() != ERROR_SERVICE_ALREADY_RUNNING) return false;
  return waitForServiceState(service.h, SERVICE_RUNNING);
}

void pause(const wchar_t* text) {
  std::wcout << text << std::flush;
  std::string ignored;
  std::getline(std::cin, ignored);
}

// The administrator approval Amble opens from Settings. Every change is said before it is made.
int setup() {
  std::wcout << L"Amble lock screen access\n\n"
                L"This lets a device you approve see this computer's lock screen and type into it.\n"
                L"It will:\n"
                L"  - install the Amble service, which runs with system rights\n"
                L"  - let the devices you approve answer Windows security (administrator) prompts\n"
                L"  - turn off the password reveal button in Windows for everyone on this computer,\n"
                L"    so a typed password cannot be shown. Removing this feature puts it back.\n\n";
  pause(L"Press Enter to continue, or close this window to change nothing. ");
  if (!std::cin) return 1;
  Storage storage;
  // Storage first: the service refuses to start while someone else's folder is in the way.
  if (!prepareStorage(storage, true) || !installService() || !setLockScreen(storage, true)) {
    std::wcerr << L"Setup did not finish.\n";
    pause(L"Press Enter to close. ");
    return 1;
  }
  pause(L"\nOn the other device, open this computer's screen and choose \"Set up lock screen access\".\n"
        L"Then press Enter here. ");
  wchar_t self[] = L"amble-elevated-input", enroll[] = L"--enroll", lock[] = L"--lock-screen";
  wchar_t* args[] = {self, enroll, lock};
  const int result = commandLine(3, args);
  pause(L"Press Enter to close. ");
  return result;
}

// Removes everything setup made, and puts the password reveal setting back.
int removeAll() {
  Storage storage;
  // Where someone else's folder is in the way, nothing was ever stored or changed, and it
  // must not stop Amble from being uninstalled.
  const bool stopped = stopService(true);
  const bool prepared = stopped && prepareStorage(storage);
  if (!stopped || (prepared ? !setLockScreen(storage, false) : !storageIsForeign(storage))) {
    std::wcerr << L"Lock screen access could not be removed completely.\n";
    return 1;
  }
  if (prepared) {
    for (const std::wstring& file : {storage.key, storage.grants, storage.pending, storage.lockSwitch,
                                     storage.revealPrevious, storage.dir + L"\\grants.lock"})
      DeleteFileW(file.c_str());
    RemoveDirectoryW(storage.dir.c_str());
  }
  setAside(installedExe());
  RemoveDirectoryW(installFolder().c_str());
  return 0;
}

// An Amble update replaces the installed copy. Where setup never ran, nothing happens.
int upgrade() { return !serviceExists() || installService() ? 0 : 1; }

}  // namespace

int wmain(int argc, wchar_t** argv) {
  if (argc == 3 && std::wstring(argv[1]) == L"--worker") return runWorker(argv[2]);
  if (argc == 2 && std::wstring(argv[1]) == L"--relay") return runRelay();
  if (argc == 2) {
    const std::wstring verb = argv[1];
    if ((verb == L"--setup" || verb == L"--remove-all" || verb == L"--upgrade") && !isElevated()) {
      std::wcerr << L"Run this from an elevated (administrator) command prompt.\n";
      return 1;
    }
    if (verb == L"--setup") return setup();
    if (verb == L"--remove-all") return removeAll();
    if (verb == L"--upgrade") return upgrade();
  }
  if (argc >= 2) return commandLine(argc, argv);
  SERVICE_TABLE_ENTRYW table[] = {{const_cast<LPWSTR>(kServiceName), serviceMain}, {nullptr, nullptr}};
  if (!StartServiceCtrlDispatcherW(table)) {
    std::wcerr << L"This program is the Amble elevated input service. It is started by Windows, not run by hand.\n"
                  L"Administrator commands: --enroll, --list, --lower N LEVEL, --remove N, --drop-secure-attention N\n";
    return 1;
  }
  return 0;
}
