// Included by the native helper after its protected-package and display owners.
// The administrator installs this narrow local-user delegation once. No UAC,
// shell, arbitrary worker path or inherited cross-session handles at runtime.
#pragma once
#include "windows-vdd-service-policy.h"
#include <wtsapi32.h>
#pragma comment(lib, "wtsapi32.lib")
namespace vddService {
constexpr const wchar_t* name = L"AmbleVirtualDisplay";
constexpr const wchar_t* pipePath = L"\\\\.\\pipe\\AmbleVirtualDisplay-v1";
constexpr const wchar_t* configPath = L"SOFTWARE\\AmbleCode\\VirtualDisplay";
constexpr DWORD pipeRights = FILE_READ_DATA | FILE_WRITE_DATA | FILE_READ_ATTRIBUTES |
  FILE_WRITE_ATTRIBUTES | READ_CONTROL | SYNCHRONIZE;
struct ServiceHandle {
  SC_HANDLE value = nullptr;
  explicit ServiceHandle(SC_HANDLE h) : value(h) {}
  ~ServiceHandle() { if (value) CloseServiceHandle(value); }
};
struct Key {
  HKEY value = nullptr;
  ~Key() { if (value) RegCloseKey(value); }
};
bool systemProcess(HANDLE process) { return sid(process) == L"S-1-5-18"; }
bool registryDescriptor(PSECURITY_DESCRIPTOR descriptor) {
  PSID owner = nullptr; PACL acl = nullptr; BOOL present = FALSE, defaulted = FALSE;
  if (!GetSecurityDescriptorOwner(descriptor, &owner, &defaulted) || !owner ||
      !amblePackageTrust::privilegedSid(owner) ||
      !GetSecurityDescriptorDacl(descriptor, &present, &acl, &defaulted) || !present || !acl) return false;
  for (DWORD i = 0; i < acl->AceCount; ++i) {
    void* raw = nullptr;
    if (!GetAce(acl, i, &raw)) return false;
    const auto* header = static_cast<ACE_HEADER*>(raw);
    if (header->AceFlags & INHERIT_ONLY_ACE) continue;
    if (header->AceType == ACCESS_DENIED_ACE_TYPE) continue;
    if (header->AceType != ACCESS_ALLOWED_ACE_TYPE) return false;
    const auto* ace = static_cast<ACCESS_ALLOWED_ACE*>(raw);
    // Windows SOFTWARE includes an inheritable CREATOR OWNER ACE. It refers
    // to the object's owner, already proven privileged above, not another
    // writable user. A user-owned key still fails the initial owner check.
    PSID trustee = const_cast<DWORD*>(&ace->SidStart);
    if (ambleVddService::registryWrite(ace->Mask) && !amblePackageTrust::privilegedSid(trustee) &&
        !(IsWellKnownSid(trustee, WinCreatorOwnerSid) && (header->AceFlags & CONTAINER_INHERIT_ACE)))
      return false;
  }
  return true;
}
bool unlocked(DWORD session) {
  LPWSTR buffer = nullptr; DWORD bytes = 0;
  if (!session || !WTSQuerySessionInformationW(WTS_CURRENT_SERVER_HANDLE, session,
      WTSSessionInfoEx, &buffer, &bytes)) return false;
  const auto* info = reinterpret_cast<WTSINFOEXW*>(buffer);
  const bool result = bytes >= sizeof(WTSINFOEXW) && info->Level == 1 &&
    info->Data.WTSInfoExLevel1.SessionState == WTSActive &&
    info->Data.WTSInfoExLevel1.SessionFlags == WTS_SESSIONSTATE_UNLOCK;
  WTSFreeMemory(buffer); return result;
}
bool protectedKey(HKEY key) {
  DWORD bytes = 0;
  RegGetKeySecurity(key, OWNER_SECURITY_INFORMATION | DACL_SECURITY_INFORMATION, nullptr, &bytes);
  if (!bytes || bytes > 65536) return false;
  std::vector<BYTE> data(bytes);
  return RegGetKeySecurity(key, OWNER_SECURITY_INFORMATION | DACL_SECURITY_INFORMATION,
    reinterpret_cast<PSECURITY_DESCRIPTOR>(data.data()), &bytes) == ERROR_SUCCESS &&
    registryDescriptor(reinterpret_cast<PSECURITY_DESCRIPTOR>(data.data()));
}
bool userSid(const std::wstring& text, bool resolve = false) {
  PSID value = nullptr;
  if (text.empty() || text.size() > SECURITY_MAX_SID_SIZE * 2 ||
      !ConvertStringSidToSidW(text.c_str(), &value)) return false;
  PWSTR canonical = nullptr;
  bool valid = IsValidSid(value) && !amblePackageTrust::privilegedSid(value) &&
    ConvertSidToStringSidW(value, &canonical) && text == canonical;
  wchar_t account[256] = {}, domain[256] = {}; DWORD a = 256, d = 256; SID_NAME_USE kind = SidTypeUnknown;
  // The protected setup record was already admitted as SidTypeUser. Avoid a
  // network/domain reverse lookup on every probe or during offline boot.
  if (valid && resolve) valid = LookupAccountSidW(nullptr, value, account, &a, domain, &d, &kind) && kind == SidTypeUser;
  if (canonical) LocalFree(canonical);
  LocalFree(value); return valid;
}
std::wstring configuredUser() {
  // A protected child alone is insufficient if a writable ancestor can replace it.
  for (const auto* path : {L"SOFTWARE", L"SOFTWARE\\AmbleCode"}) {
    Key parent;
    if (RegOpenKeyExW(HKEY_LOCAL_MACHINE, path, 0, KEY_READ | READ_CONTROL | KEY_WOW64_64KEY,
        &parent.value) != ERROR_SUCCESS || !protectedKey(parent.value)) return {};
  }
  Key key;
  if (RegOpenKeyExW(HKEY_LOCAL_MACHINE, configPath, 0, KEY_READ | READ_CONTROL | KEY_WOW64_64KEY,
      &key.value) != ERROR_SUCCESS || !protectedKey(key.value)) return {};
  wchar_t value[184] = {}; DWORD bytes = sizeof(value), type = 0;
  if (RegQueryValueExW(key.value, L"OwnerSid", nullptr, &type, reinterpret_cast<BYTE*>(value), &bytes) != ERROR_SUCCESS ||
      type != REG_SZ || bytes < 4 || bytes > sizeof(value) || bytes % sizeof(wchar_t) ||
      value[bytes / sizeof(wchar_t) - 1] || wcslen(value) + 1 != bytes / sizeof(wchar_t)) return {};
  return userSid(value) ? value : L"";
}
std::wstring installerUser() {
  DWORD session = 0;
  if (!ProcessIdToSessionId(GetCurrentProcessId(), &session) || !unlocked(session)) return {};
  LPWSTR user = nullptr, domain = nullptr; DWORD u = 0, d = 0;
  bool valid = WTSQuerySessionInformationW(WTS_CURRENT_SERVER_HANDLE, session, WTSUserName, &user, &u) &&
    WTSQuerySessionInformationW(WTS_CURRENT_SERVER_HANDLE, session, WTSDomainName, &domain, &d) &&
    user && domain && u >= 4 && u <= 512 && d >= 2 && d <= 512 &&
    u % sizeof(wchar_t) == 0 && d % sizeof(wchar_t) == 0 && user[u / sizeof(wchar_t) - 1] == 0 &&
    domain[d / sizeof(wchar_t) - 1] == 0 && wcslen(user) + 1 == u / sizeof(wchar_t) &&
    wcslen(domain) + 1 == d / sizeof(wchar_t);
  std::wstring account = valid ? std::wstring(domain) + L"\\" + user : L"";
  if (user) WTSFreeMemory(user);
  if (domain) WTSFreeMemory(domain);
  BYTE raw[SECURITY_MAX_SID_SIZE] = {}; DWORD size = sizeof(raw), domainSize = 256;
  wchar_t resolved[256] = {}; SID_NAME_USE kind = SidTypeUnknown;
  if (!valid || !LookupAccountNameW(nullptr, account.c_str(), raw, &size, resolved, &domainSize, &kind) ||
      kind != SidTypeUser || !unlocked(session)) return {};
  PWSTR text = nullptr;
  if (!ConvertSidToStringSidW(raw, &text)) return {};
  std::wstring result(text); LocalFree(text); return userSid(result) ? result : L"";
}
bool configure() {
  const auto current = configuredUser();
  // An upgrade never silently grants another account this machine capability.
  if (!current.empty()) return true;
  Key existing;
  if (RegOpenKeyExW(HKEY_LOCAL_MACHINE, configPath, 0, KEY_READ | KEY_WOW64_64KEY, &existing.value) != ERROR_FILE_NOT_FOUND)
    return false;
  const auto owner = installerUser();
  if (owner.empty()) return false;
  Key software;
  if (RegOpenKeyExW(HKEY_LOCAL_MACHINE, L"SOFTWARE", 0, KEY_READ | READ_CONTROL | KEY_WOW64_64KEY,
      &software.value) != ERROR_SUCCESS || !protectedKey(software.value)) return false;
  Key parent;
  if (RegCreateKeyExW(HKEY_LOCAL_MACHINE, L"SOFTWARE\\AmbleCode", 0, nullptr, 0,
      KEY_READ | READ_CONTROL | KEY_WOW64_64KEY, nullptr, &parent.value, nullptr) != ERROR_SUCCESS ||
      !protectedKey(parent.value)) return false;
  PSECURITY_DESCRIPTOR descriptor = nullptr;
  if (!ConvertStringSecurityDescriptorToSecurityDescriptorW(
      L"O:BAG:BAD:P(A;;KA;;;SY)(A;;KA;;;BA)(A;;KR;;;BU)", SDDL_REVISION_1, &descriptor, nullptr)) return false;
  SECURITY_ATTRIBUTES security = {sizeof(security), descriptor, FALSE}; Key key; DWORD disposition = 0;
  const LONG result = RegCreateKeyExW(HKEY_LOCAL_MACHINE, configPath, 0, nullptr, 0,
    KEY_READ | KEY_SET_VALUE | READ_CONTROL | KEY_WOW64_64KEY, &security, &key.value, &disposition);
  LocalFree(descriptor);
  if (result != ERROR_SUCCESS || disposition != REG_CREATED_NEW_KEY || !protectedKey(key.value)) return false;
  if (RegSetValueExW(key.value, L"OwnerSid", 0, REG_SZ, reinterpret_cast<const BYTE*>(owner.c_str()),
      static_cast<DWORD>((owner.size() + 1) * sizeof(wchar_t))) != ERROR_SUCCESS) return false;
  return configuredUser() == owner;
}
bool caller(HANDLE process, const std::wstring& owner, DWORD& session) {
  const DWORD pid = GetProcessId(process);
  if (!pid || !ProcessIdToSessionId(pid, &session)) return false;
  return ambleVddService::allowed({_wcsicmp(image(process).c_str(), executable().c_str()) == 0,
    sid(process) == owner, WaitForSingleObject(process, 0) == WAIT_TIMEOUT, unlocked(session), session});
}
bool serviceConfig(SC_HANDLE service) {
  DWORD bytes = 0; QueryServiceConfigW(service, nullptr, 0, &bytes);
  if (!bytes || bytes > 65536) return false;
  std::vector<BYTE> data(bytes);
  auto* config = reinterpret_cast<QUERY_SERVICE_CONFIGW*>(data.data());
  const auto command = L"\"" + installRoot() + L"\\amble-vdd.exe\" --service";
  return QueryServiceConfigW(service, config, bytes, &bytes) &&
    config->dwServiceType == SERVICE_WIN32_OWN_PROCESS && config->dwStartType == SERVICE_AUTO_START &&
    command == config->lpBinaryPathName && !_wcsicmp(config->lpServiceStartName, L"LocalSystem");
}
// Caller holds the exact SCM process object while doing local pipe I/O.
HANDLE admittedService(HANDLE pipe) {
  ULONG pid = 0;
  if (!GetNamedPipeServerProcessId(pipe, &pid) || !pid) return nullptr;
  ServiceHandle scm(OpenSCManagerW(nullptr, nullptr, SC_MANAGER_CONNECT));
  ServiceHandle service(scm.value ? OpenServiceW(scm.value, name, SERVICE_QUERY_STATUS | SERVICE_QUERY_CONFIG) : nullptr);
  SERVICE_STATUS_PROCESS state = {}; DWORD bytes = 0;
  if (!service.value || !serviceConfig(service.value) ||
      !QueryServiceStatusEx(service.value, SC_STATUS_PROCESS_INFO, reinterpret_cast<BYTE*>(&state), sizeof(state), &bytes) ||
      state.dwCurrentState != SERVICE_RUNNING || state.dwProcessId != pid) return nullptr;
  Handle process(OpenProcess(SYNCHRONIZE | PROCESS_QUERY_LIMITED_INFORMATION, FALSE, pid));
  if (!process.value || process.value == INVALID_HANDLE_VALUE || !systemProcess(process.value) ||
      _wcsicmp(image(process.value).c_str(), executable().c_str()) || WaitForSingleObject(process.value, 0) != WAIT_TIMEOUT)
    return nullptr;
  HANDLE admitted = process.value; process.value = nullptr; return admitted;
}
bool transfer(HANDLE pipe, HANDLE process, HANDLE stop, void* data, DWORD size, bool write, DWORD timeout, DWORD* received = nullptr) {
  Handle event(CreateEventW(nullptr, TRUE, FALSE, nullptr));
  if (!event.value) return false;
  OVERLAPPED operation = {}; operation.hEvent = event.value; DWORD bytes = 0;
  const BOOL immediate = write ? WriteFile(pipe, data, size, &bytes, &operation) : ReadFile(pipe, data, size, &bytes, &operation);
  if (immediate) { if (received) *received = bytes; return received ? bytes <= size : bytes == size; }
  if (GetLastError() != ERROR_IO_PENDING) return false;
  HANDLE events[] = {event.value, process, stop};
  const DWORD state = WaitForMultipleObjects(stop ? 3 : 2, events, FALSE, timeout);
  if (state == WAIT_OBJECT_0) {
    if (!GetOverlappedResult(pipe, &operation, &bytes, FALSE)) return false;
    if (received) *received = bytes;
    return received ? bytes <= size : bytes == size;
  }
  CancelIoEx(pipe, &operation); WaitForSingleObject(event.value, INFINITE); return false;
}
bool request(ambleVddService::Request& value, ambleVddService::Reply& reply, DWORD refreshHz = 0) {
  ambleVddService::RefreshRequest packet = {value, refreshHz};
  const DWORD packetSize = value.version == ambleVddService::refreshVersion ? sizeof(packet) : sizeof(value);
  const auto owner = configuredUser(); DWORD session = 0;
  if (owner.empty() || !caller(GetCurrentProcess(), owner, session) || !ambleVddService::validFrame(packet, packetSize)) return false;
  // No elevation or service start fallback. Setup is an explicit administrator action.
  Handle pipe(CreateFileW(pipePath, pipeRights, 0, nullptr, OPEN_EXISTING,
    FILE_FLAG_OVERLAPPED | SECURITY_SQOS_PRESENT | SECURITY_IDENTIFICATION, nullptr));
  if (pipe.value == INVALID_HANDLE_VALUE) return false;
  DWORD mode = PIPE_READMODE_MESSAGE;
  if (!SetNamedPipeHandleState(pipe.value, &mode, nullptr, nullptr)) return false;
  Handle process(admittedService(pipe.value));
  if (!process.value || !transfer(pipe.value, process.value, nullptr, &packet, packetSize, true, 2000) ||
      !transfer(pipe.value, process.value, nullptr, &reply, sizeof(reply), false, 3000)) return false;
  return reply.version == value.version && reply.status == 0 &&
    (value.operation == ambleVddService::probe ? reply.worker == 0 : reply.worker != 0);
}
bool ready(DWORD version = 1) {
  ambleVddService::Request value = {version, ambleVddService::probe, 0, 0, {}};
  ambleVddService::Reply reply = {}; return request(value, reply);
}
SERVICE_STATUS_HANDLE statusHandle = nullptr;
SERVICE_STATUS status = {};
std::atomic<HANDLE> stopping{nullptr};
std::mutex statusMutex;
void report(DWORD state, DWORD error = ERROR_SUCCESS, DWORD detail = 0) {
  std::lock_guard<std::mutex> guard(statusMutex);
  status.dwServiceType = SERVICE_WIN32_OWN_PROCESS; status.dwCurrentState = state;
  status.dwWin32ExitCode = detail ? ERROR_SERVICE_SPECIFIC_ERROR : error;
  status.dwServiceSpecificExitCode = detail;
  status.dwWaitHint = state == SERVICE_START_PENDING ? 30000 : (state == SERVICE_STOP_PENDING ? 10000 : 0);
  status.dwCheckPoint = state == SERVICE_START_PENDING || state == SERVICE_STOP_PENDING ? 1 : 0;
  status.dwControlsAccepted = state == SERVICE_RUNNING ? SERVICE_ACCEPT_STOP | SERVICE_ACCEPT_SHUTDOWN : 0;
  SetServiceStatus(statusHandle, &status);
}
void WINAPI control(DWORD code) {
  if (code == SERVICE_CONTROL_STOP || code == SERVICE_CONTROL_SHUTDOWN) {
    report(SERVICE_STOP_PENDING); const auto event = stopping.load(); if (event) SetEvent(event);
  }
}
bool privilege(const wchar_t* nameValue) {
  Handle token;
  if (!OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY | TOKEN_ADJUST_PRIVILEGES, &token.value)) return false;
  TOKEN_PRIVILEGES privileges = {}; privileges.PrivilegeCount = 1;
  if (!LookupPrivilegeValueW(nullptr, nameValue, &privileges.Privileges[0].Luid)) return false;
  privileges.Privileges[0].Attributes = SE_PRIVILEGE_ENABLED; SetLastError(ERROR_SUCCESS);
  return AdjustTokenPrivileges(token.value, FALSE, &privileges, 0, nullptr, nullptr) && GetLastError() == ERROR_SUCCESS;
}
bool queryAccess(HANDLE object, PSID owner, DWORD rights) {
  PACL existing = nullptr, merged = nullptr; PSECURITY_DESCRIPTOR descriptor = nullptr;
  if (GetSecurityInfo(object, SE_KERNEL_OBJECT, DACL_SECURITY_INFORMATION, nullptr, nullptr,
      &existing, nullptr, &descriptor) != ERROR_SUCCESS || !existing) {
    if (descriptor) LocalFree(descriptor); return false;
  }
  EXPLICIT_ACCESSW access = {}; access.grfAccessPermissions = rights; access.grfAccessMode = GRANT_ACCESS;
  access.Trustee.TrusteeForm = TRUSTEE_IS_SID; access.Trustee.TrusteeType = TRUSTEE_IS_USER;
  access.Trustee.ptstrName = static_cast<LPWSTR>(owner);
  const bool valid = SetEntriesInAclW(1, &access, existing, &merged) == ERROR_SUCCESS &&
    SetSecurityInfo(object, SE_KERNEL_OBJECT, DACL_SECURITY_INFORMATION, nullptr, nullptr, merged, nullptr) == ERROR_SUCCESS;
  if (merged) LocalFree(merged);
  LocalFree(descriptor); return valid;
}
bool exposeTokenIdentity(HANDLE process, const std::wstring& owner) {
  PSID user = nullptr;
  if (!ConvertStringSidToSidW(owner.c_str(), &user)) return false;
  Handle token;
  // GetSecurityInfo must read the existing DACL before it can preserve and merge
  // the query-only ACE; WRITE_DAC alone does not grant READ_CONTROL.
  const bool valid = OpenProcessToken(process, TOKEN_QUERY | READ_CONTROL | WRITE_DAC, &token.value) &&
    queryAccess(token.value, user, TOKEN_QUERY);
  LocalFree(user); return valid;
}
bool exposeIdentity(const std::wstring& owner) {
  PSID user = nullptr;
  if (!ConvertStringSidToSidW(owner.c_str(), &user)) return false;
  const bool valid = queryAccess(GetCurrentProcess(), user, PROCESS_QUERY_LIMITED_INFORMATION | SYNCHRONIZE) &&
    exposeTokenIdentity(GetCurrentProcess(), owner);
  LocalFree(user); return valid;
}
HANDLE launch(HANDLE job, HANDLE parent, DWORD session, const std::wstring& owner, const ambleVddService::RefreshRequest& packet) {
  const auto& r = packet.base;
  if (!caller(parent, owner, session)) return nullptr;
  Handle ownToken, token;
  PSECURITY_DESCRIPTOR descriptor = nullptr;
  const auto tokenAcl = L"D:P(A;;GA;;;SY)(A;;GA;;;BA)(A;;0x8;;;" + owner + L")";
  if (!ConvertStringSecurityDescriptorToSecurityDescriptorW(tokenAcl.c_str(), SDDL_REVISION_1, &descriptor, nullptr)) return nullptr;
  SECURITY_ATTRIBUTES tokenSecurity = {sizeof(tokenSecurity), descriptor, FALSE};
  const bool gotToken = OpenProcessToken(GetCurrentProcess(), TOKEN_DUPLICATE | TOKEN_QUERY, &ownToken.value) &&
    DuplicateTokenEx(ownToken.value, TOKEN_ALL_ACCESS, &tokenSecurity, SecurityImpersonation, TokenPrimary, &token.value) &&
    SetTokenInformation(token.value, TokenSessionId, &session, sizeof(session));
  LocalFree(descriptor);
  if (!gotToken) return nullptr;
  SIZE_T size = 0; InitializeProcThreadAttributeList(nullptr, 1, 0, &size);
  std::vector<BYTE> data(size);
  auto* attributes = reinterpret_cast<LPPROC_THREAD_ATTRIBUTE_LIST>(data.data());
  if (!size || !InitializeProcThreadAttributeList(attributes, 1, 0, &size)) return nullptr;
  const bool assigned = UpdateProcThreadAttribute(attributes, 0, PROC_THREAD_ATTRIBUTE_JOB_LIST, &job, sizeof(job), nullptr, nullptr) != FALSE;
  STARTUPINFOEXW startup = {}; startup.StartupInfo.cb = sizeof(startup);
  startup.StartupInfo.lpDesktop = const_cast<LPWSTR>(L"WinSta0\\Default"); startup.lpAttributeList = attributes;
  wchar_t nonceText[40] = {}; StringFromGUID2(r.nonce, nonceText, 40);
  auto command = L"\"" + executable() + L"\" --worker " + std::to_wstring(GetProcessId(parent)) + L" " + nonceText +
    L" " + std::to_wstring(r.width) + L" " + std::to_wstring(r.height);
  if (r.version == ambleVddService::refreshVersion) command += L" " + std::to_wstring(packet.refreshHz);
  const auto processAcl = L"D:P(A;;GA;;;SY)(A;;GA;;;BA)(A;;0x101000;;;" + owner + L")";
  descriptor = nullptr;
  const bool secured = ConvertStringSecurityDescriptorToSecurityDescriptorW(processAcl.c_str(), SDDL_REVISION_1, &descriptor, nullptr) != FALSE;
  SECURITY_ATTRIBUTES processSecurity = {sizeof(processSecurity), descriptor, FALSE};
  PROCESS_INFORMATION process = {}; const auto root = installRoot();
  const bool started = assigned && secured && caller(parent, owner, session) &&
    CreateProcessAsUserW(token.value, executable().c_str(), command.data(), &processSecurity, nullptr, FALSE,
      CREATE_NO_WINDOW | CREATE_SUSPENDED | EXTENDED_STARTUPINFO_PRESENT, nullptr, root.c_str(), &startup.StartupInfo, &process);
  if (descriptor) LocalFree(descriptor);
  DeleteProcThreadAttributeList(attributes);
  if (!started) return nullptr;
  // Windows owns the child's actual primary token. Admit that exact object and
  // make only its identity queryable before the controller can receive its PID.
  // Atomic job assignment still covers every suspended/failed startup path.
  DWORD childSession = 0;
  const HANDLE stop = stopping.load();
  const bool ready = systemProcess(process.hProcess) &&
    _wcsicmp(image(process.hProcess).c_str(), executable().c_str()) == 0 &&
    ProcessIdToSessionId(process.dwProcessId, &childSession) && childSession == session &&
    exposeTokenIdentity(process.hProcess, owner) && caller(parent, owner, session) &&
    stop && WaitForSingleObject(stop, 0) == WAIT_TIMEOUT && ResumeThread(process.hThread) == 1;
  CloseHandle(process.hThread);
  if (ready) return process.hProcess;
  TerminateProcess(process.hProcess, 1);
  if (WaitForSingleObject(process.hProcess, 5000) != WAIT_OBJECT_0) {
    // Do not leave an untracked live child: main closes the kill-on-close job.
    if (stop) SetEvent(stop);
  }
  CloseHandle(process.hProcess); return nullptr;
}
void WINAPI main(DWORD, LPWSTR*) {
  statusHandle = RegisterServiceCtrlHandlerW(name, control); if (!statusHandle) return;
  report(SERVICE_START_PENDING);
  amblePackageTrust::Locks locks; std::wstring inf;
  const auto owner = configuredUser();
  Handle stop(CreateEventW(nullptr, TRUE, FALSE, nullptr)), job(CreateJobObjectW(nullptr, nullptr));
  JOBOBJECT_EXTENDED_LIMIT_INFORMATION limits = {}; limits.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
  const auto failed = [](DWORD detail) { report(SERVICE_STOPPED, ERROR_ACCESS_DENIED, detail); };
  if (!systemProcess(GetCurrentProcess())) { failed(1); return; }
  if (owner.empty()) { failed(2); return; }
  if (!admission(locks, inf)) { failed(3); return; }
  if (!stop.value || !job.value) { failed(4); return; }
  if (!SetInformationJobObject(job.value, JobObjectExtendedLimitInformation, &limits, sizeof(limits))) { failed(5); return; }
  if (!privilege(SE_TCB_NAME)) { failed(6); return; }
  if (!exposeIdentity(owner)) { failed(7); return; }
  stopping = stop.value;
  PSECURITY_DESCRIPTOR descriptor = nullptr;
  const auto acl = L"D:P(A;;GA;;;SY)(A;;0x120183;;;" + owner + L")";
  if (!ConvertStringSecurityDescriptorToSecurityDescriptorW(acl.c_str(), SDDL_REVISION_1, &descriptor, nullptr)) {
    stopping = nullptr; report(SERVICE_STOPPED, ERROR_ACCESS_DENIED); return;
  }
  SECURITY_ATTRIBUTES security = {sizeof(security), descriptor, FALSE};
  Handle pipe(CreateNamedPipeW(pipePath, PIPE_ACCESS_DUPLEX | FILE_FLAG_OVERLAPPED | FILE_FLAG_FIRST_PIPE_INSTANCE,
    PIPE_TYPE_MESSAGE | PIPE_READMODE_MESSAGE | PIPE_WAIT | PIPE_REJECT_REMOTE_CLIENTS, 1, 64, 64, 0, &security));
  LocalFree(descriptor);
  if (pipe.value == INVALID_HANDLE_VALUE) { stopping = nullptr; report(SERVICE_STOPPED, ERROR_ACCESS_DENIED); return; }
  Handle worker, creator;
  report(SERVICE_RUNNING);
  while (WaitForSingleObject(stop.value, 0) == WAIT_TIMEOUT) {
    Handle event(CreateEventW(nullptr, TRUE, FALSE, nullptr)); OVERLAPPED connect = {}; connect.hEvent = event.value;
    if (!event.value) break;
    const BOOL connected = ConnectNamedPipe(pipe.value, &connect); const DWORD error = connected ? ERROR_SUCCESS : GetLastError();
    if (!connected && error == ERROR_IO_PENDING) {
      DWORD state = WAIT_FAILED;
      for (;;) {
        HANDLE events[] = {event.value, stop.value, creator.value, worker.value};
        const bool owned = creator.value && creator.value != INVALID_HANDLE_VALUE &&
          worker.value && worker.value != INVALID_HANDLE_VALUE;
        state = WaitForMultipleObjects(owned ? 4 : 2, events, FALSE, INFINITE);
        if (owned && (state == WAIT_OBJECT_0 + 2 || state == WAIT_OBJECT_0 + 3)) {
          if (state == WAIT_OBJECT_0 + 2) { TerminateProcess(worker.value, 1); WaitForSingleObject(worker.value, 5000); }
          CloseHandle(worker.value); worker.value = nullptr;
          CloseHandle(creator.value); creator.value = nullptr;
          continue;
        }
        break;
      }
      if (state != WAIT_OBJECT_0) {
        CancelIoEx(pipe.value, &connect); WaitForSingleObject(event.value, INFINITE); break;
      }
      DWORD bytes = 0; if (!GetOverlappedResult(pipe.value, &connect, &bytes, FALSE)) break;
    } else if (!connected && error != ERROR_PIPE_CONNECTED) break;
    ULONG pid = 0; DWORD session = 0;
    Handle parent(GetNamedPipeClientProcessId(pipe.value, &pid) && pid ?
      OpenProcess(SYNCHRONIZE | PROCESS_QUERY_LIMITED_INFORMATION, FALSE, pid) : nullptr);
    // Authorization is ahead of record parsing. The handle prevents PID reuse.
    if (parent.value && caller(parent.value, owner, session)) {
      ambleVddService::RefreshRequest packet = {}; DWORD received = 0;
      const auto& r = packet.base;
      ambleVddService::Reply reply = {ambleVddService::version, 1, 0};
      if (transfer(pipe.value, parent.value, stop.value, &packet, sizeof(packet), false, 2000, &received) && ambleVddService::validFrame(packet, received)) {
        reply.version = r.version;
        if (worker.value && worker.value != INVALID_HANDLE_VALUE && WaitForSingleObject(worker.value, 0) == WAIT_OBJECT_0) {
          CloseHandle(worker.value); worker.value = nullptr;
          if (creator.value && creator.value != INVALID_HANDLE_VALUE) CloseHandle(creator.value);
          creator.value = nullptr;
        }
        if (r.operation == ambleVddService::probe) reply.status = 0;
        else if ((!worker.value || worker.value == INVALID_HANDLE_VALUE) && caller(parent.value, owner, session)) {
          worker.value = launch(job.value, parent.value, session, owner, packet);
          if (worker.value) {
            if (DuplicateHandle(GetCurrentProcess(), parent.value, GetCurrentProcess(), &creator.value, 0, FALSE, DUPLICATE_SAME_ACCESS)) {
              reply.status = 0; reply.worker = GetProcessId(worker.value);
            } else { TerminateProcess(worker.value, 1); WaitForSingleObject(worker.value, 5000); }
          }
        }
        if (!transfer(pipe.value, parent.value, stop.value, &reply, sizeof(reply), true, 2000) && reply.worker) {
          TerminateProcess(worker.value, 1); WaitForSingleObject(worker.value, 5000);
        }
      }
    }
    DisconnectNamedPipe(pipe.value);
  }
  TerminateJobObject(job.value, 0);
  if (worker.value && worker.value != INVALID_HANDLE_VALUE) WaitForSingleObject(worker.value, 5000);
  stopping = nullptr; report(SERVICE_STOPPED);
}
bool waitServiceExit(HANDLE process, DWORD timeout) {
  return process && WaitForSingleObject(process, timeout) == WAIT_OBJECT_0;
}
int stop(bool remove) {
  if (!elevated()) return 50;
  ServiceHandle scm(OpenSCManagerW(nullptr, nullptr, SC_MANAGER_CONNECT));
  if (!scm.value) return 51;
  ServiceHandle service(OpenServiceW(scm.value, name, SERVICE_QUERY_CONFIG | SERVICE_QUERY_STATUS | SERVICE_STOP | (remove ? DELETE : 0)));
  if (!service.value) return GetLastError() == ERROR_SERVICE_DOES_NOT_EXIST ? 0 : 51;
  if (!serviceConfig(service.value)) return 52;
  SERVICE_STATUS_PROCESS observed = {}; DWORD bytes = 0;
  if (!QueryServiceStatusEx(service.value, SC_STATUS_PROCESS_INFO, reinterpret_cast<BYTE*>(&observed), sizeof(observed), &bytes)) return 53;
  // A stopped service has no valid SCM PID. Deployment separately admits all
  // exclusive destination handles before writing; stopped is not exit proof.
  if (observed.dwCurrentState == SERVICE_STOPPED) return !remove || DeleteService(service.value) ? 0 : 54;
  if (!observed.dwProcessId) return 53;
  Handle process(observed.dwProcessId ? OpenProcess(SYNCHRONIZE | PROCESS_QUERY_LIMITED_INFORMATION, FALSE, observed.dwProcessId) : nullptr);
  if (observed.dwProcessId && (!process.value || !systemProcess(process.value) ||
      _wcsicmp(image(process.value).c_str(), (installRoot() + L"\\amble-vdd.exe").c_str()))) return 53;
  SERVICE_STATUS state = {}; state.dwCurrentState = observed.dwCurrentState;
  if (state.dwCurrentState != SERVICE_STOPPED &&
      !ControlService(service.value, SERVICE_CONTROL_STOP, &state) && GetLastError() != ERROR_SERVICE_NOT_ACTIVE) return 53;
  const ULONGLONG end = GetTickCount64() + 15000;
  while (GetTickCount64() < end) {
    if (!QueryServiceStatus(service.value, &state)) return 53;
    if (state.dwCurrentState == SERVICE_STOPPED) {
      // SCM state changes before ServiceMain's package locks and mapped image
      // finish teardown. Hold the admitted process object until its actual exit.
      const auto now = GetTickCount64();
      if (!waitServiceExit(process.value, now < end ? static_cast<DWORD>(end - now) : 0)) return 53;
      return !remove || DeleteService(service.value) ? 0 : 54;
    }
    Sleep(100);
  }
  return 53;
}
int install() {
  if (!elevated() || !configure()) return 55;
  if (stop(false)) return 56;
  ServiceHandle scm(OpenSCManagerW(nullptr, nullptr, SC_MANAGER_CONNECT | SC_MANAGER_CREATE_SERVICE));
  if (!scm.value) return 57;
  ServiceHandle service(OpenServiceW(scm.value, name, SERVICE_QUERY_CONFIG | SERVICE_START | SERVICE_QUERY_STATUS));
  if (!service.value) {
    if (GetLastError() != ERROR_SERVICE_DOES_NOT_EXIST) return 58;
    const auto command = L"\"" + installRoot() + L"\\amble-vdd.exe\" --service";
    service.value = CreateServiceW(scm.value, name, L"Amble virtual display", SERVICE_START | SERVICE_QUERY_STATUS | SERVICE_QUERY_CONFIG,
      SERVICE_WIN32_OWN_PROCESS, SERVICE_AUTO_START, SERVICE_ERROR_NORMAL, command.c_str(), nullptr, nullptr, nullptr, nullptr, nullptr);
  }
  if (!service.value || !serviceConfig(service.value) ||
      (!StartServiceW(service.value, 0, nullptr) && GetLastError() != ERROR_SERVICE_ALREADY_RUNNING)) return 59;
  SERVICE_STATUS state = {}; const ULONGLONG end = GetTickCount64() + 10000;
  while (GetTickCount64() < end && QueryServiceStatus(service.value, &state)) {
    if (state.dwCurrentState == SERVICE_RUNNING) return 0;
    if (state.dwCurrentState == SERVICE_STOPPED) break;
    Sleep(100);
  }
  return 60;
}
int worker(DWORD pid, const wchar_t* token, DWORD width, DWORD height, const std::wstring& inf, DWORD refreshHz = 60) {
  if (!ambleCustomDisplaySize(width, height) || !ambleCustomDisplayRefresh(refreshHz)) return 61;
  if (!systemProcess(GetCurrentProcess())) return 61;
  Handle parent(OpenProcess(SYNCHRONIZE | PROCESS_QUERY_LIMITED_INFORMATION, FALSE, pid));
  DWORD session = 0, ownSession = 0;
  if (!parent.value || !caller(parent.value, configuredUser(), session) ||
      !ProcessIdToSessionId(GetCurrentProcessId(), &ownSession) || ownSession != session) return 62;
  Handle pipe(CreateFileW(pipeName(pid, token).c_str(), GENERIC_READ | GENERIC_WRITE, 0, nullptr,
    OPEN_EXISTING, SECURITY_SQOS_PRESENT | SECURITY_IDENTIFICATION, nullptr));
  ULONG actual = 0;
  if (pipe.value == INVALID_HANDLE_VALUE || !GetNamedPipeServerProcessId(pipe.value, &actual) || actual != pid) return 63;
  return serve(parent.value, pipe.value, width, height, inf, refreshHz);
}
int controller(DWORD width, DWORD height, DWORD refreshHz = 60, bool customRefresh = false) {
  const bool legacySize = (width == 1920 && height == 1080) || (width == 2560 && height == 1440);
  ambleVddService::Request r = {customRefresh ? ambleVddService::refreshVersion : (legacySize ? 1u : ambleVddService::version), ambleVddService::create, width, height, {}};
  wchar_t token[40] = {}; const auto owner = configuredUser();
  if (owner.empty() || CoCreateGuid(&r.nonce) != S_OK || !ambleVddService::validFrame({r, refreshHz}, customRefresh ? sizeof(ambleVddService::RefreshRequest) : sizeof(r)) ||
      !StringFromGUID2(r.nonce, token, 40)) return 64;
  PSECURITY_DESCRIPTOR descriptor = nullptr;
  const auto acl = L"D:P(A;;GA;;;SY)(A;;0x120183;;;" + owner + L")";
  if (!ConvertStringSecurityDescriptorToSecurityDescriptorW(acl.c_str(), SDDL_REVISION_1, &descriptor, nullptr)) return 65;
  SECURITY_ATTRIBUTES security = {sizeof(security), descriptor, FALSE};
  Handle pipe(CreateNamedPipeW(pipeName(GetCurrentProcessId(), token).c_str(),
    PIPE_ACCESS_DUPLEX | FILE_FLAG_OVERLAPPED | FILE_FLAG_FIRST_PIPE_INSTANCE,
    PIPE_TYPE_BYTE | PIPE_READMODE_BYTE | PIPE_WAIT | PIPE_REJECT_REMOTE_CLIENTS, 1, 64, 64, 0, &security));
  LocalFree(descriptor);
  if (pipe.value == INVALID_HANDLE_VALUE || !inputAlive()) return 66;
  ambleVddService::Reply reply = {};
  if (!request(r, reply, refreshHz) || !inputAlive()) return 67;
  Handle child(OpenProcess(SYNCHRONIZE | PROCESS_QUERY_LIMITED_INFORMATION, FALSE, reply.worker));
  if (!child.value || _wcsicmp(image(child.value).c_str(), executable().c_str()) || !systemProcess(child.value)) return 68;
  Handle event(CreateEventW(nullptr, TRUE, FALSE, nullptr)); OVERLAPPED connect = {}; connect.hEvent = event.value;
  if (!event.value) return 69;
  const BOOL immediate = ConnectNamedPipe(pipe.value, &connect); const DWORD error = immediate ? ERROR_SUCCESS : GetLastError();
  bool valid = immediate || error == ERROR_PIPE_CONNECTED;
  if (error == ERROR_IO_PENDING) valid = operation(pipe.value, connect, child.value, 5000);
  ULONG peer = 0;
  valid = valid && GetNamedPipeClientProcessId(pipe.value, &peer) && peer == reply.worker;
  UINT32 id = 0;
  if (valid) {
    ResetEvent(event.value); OVERLAPPED read = {}; read.hEvent = event.value; DWORD bytes = 0;
    const BOOL now = ReadFile(pipe.value, &id, sizeof(id), &bytes, &read);
    valid = now || (GetLastError() == ERROR_IO_PENDING && operation(pipe.value, read, child.value, 35000));
    if (valid) valid = GetOverlappedResult(pipe.value, &read, &bytes, FALSE) && bytes == sizeof(id) && id != 0;
  }
  int result = 70;
  if (valid && inputAlive()) {
    printf("display:%u\n", id); fflush(stdout);
    while (inputAlive() && WaitForSingleObject(child.value, 100) == WAIT_TIMEOUT) {}
    result = 0;
  }
  DisconnectNamedPipe(pipe.value); WaitForSingleObject(child.value, 15000); return result;
}
} // namespace vddService
