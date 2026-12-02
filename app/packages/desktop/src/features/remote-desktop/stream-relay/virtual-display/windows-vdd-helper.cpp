// Amble-owned SwDevice lifetime over the unchanged, MIT-licensed VDD package.
// No VDD control pipe, global monitor count or signed-binary modification.
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <swdevice.h>
#include <cfgmgr32.h>
#include <shellapi.h>
#include <objbase.h>
#include <initguid.h>
#include <devpkey.h>
#include <ntddvdeo.h>
#include <knownfolders.h>
#include <wtsapi32.h>
#include "windows-vdd-service-policy.h"
#include "windows-vdd-policy.h"
#include "windows-vdd-custom-resolution.h"
#include <cstdio>
#include <cwchar>
#include <atomic>
#include <mutex>
#pragma comment(lib, "swdevice.lib")
#pragma comment(lib, "cfgmgr32.lib")
#pragma comment(lib, "user32.lib")

namespace {
struct Handle {
  HANDLE value = INVALID_HANDLE_VALUE;
  explicit Handle(HANDLE h = INVALID_HANDLE_VALUE) : value(h) {}
  ~Handle() { if (value && value != INVALID_HANDLE_VALUE) CloseHandle(value); }
  Handle(const Handle&) = delete;
  Handle& operator=(const Handle&) = delete;
};
struct Device {
  HSWDEVICE value = nullptr;
  ~Device() { if (value) SwDeviceClose(value); }
};
struct Created {
  HANDLE event = CreateEventW(nullptr, TRUE, FALSE, nullptr);
  HRESULT result = E_FAIL;
  std::wstring instance;
  ~Created() { if (event) CloseHandle(event); }
};
void CALLBACK created(HSWDEVICE, HRESULT result, PVOID raw, PCWSTR instance) {
  auto* context = static_cast<Created*>(raw);
  context->result = result;
  context->instance = instance ? instance : L"";
  SetEvent(context->event);
}
std::wstring image(HANDLE process) {
  wchar_t path[32768] = {}; DWORD size = 32768;
  return QueryFullProcessImageNameW(process, 0, path, &size) ? path : L"";
}
std::wstring sid(HANDLE process) {
  HANDLE token = nullptr;
  if (!OpenProcessToken(process, TOKEN_QUERY, &token)) return {};
  Handle held(token); DWORD size = 0;
  GetTokenInformation(token, TokenUser, nullptr, 0, &size);
  if (!size || size > 65536) return {};
  std::vector<BYTE> bytes(size);
  if (!GetTokenInformation(token, TokenUser, bytes.data(), size, &size)) return {};
  PWSTR value = nullptr;
  if (!ConvertSidToStringSidW(reinterpret_cast<TOKEN_USER*>(bytes.data())->User.Sid, &value)) return {};
  std::wstring result(value); LocalFree(value); return result;
}
bool elevated() {
  HANDLE token = nullptr;
  if (!OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY, &token)) return false;
  Handle held(token); TOKEN_ELEVATION value = {}; DWORD size = 0;
  return GetTokenInformation(token, TokenElevation, &value, sizeof(value), &size) && value.TokenIsElevated;
}
std::wstring executable() { return image(GetCurrentProcess()); }
std::wstring directory(const std::wstring& path) { return path.substr(0, path.find_last_of(L'\\')); }
std::wstring installRoot() {
  return amblePackageTrust::folder(FOLDERID_ProgramFiles) + L"\\AmbleCode\\VirtualDisplay";
}
bool admission(amblePackageTrust::Locks& locks, std::wstring& publishedInf) {
  const auto self = executable();
  if (_wcsicmp(self.c_str(), (installRoot() + L"\\amble-vdd.exe").c_str()) ||
      !amblePackageTrust::protectedFile(self, amblePackageTrust::folder(FOLDERID_ProgramFiles), locks) ||
      !ambleVdd::x64(self)) return false;
  const auto source = directory(self) + L"\\driver";
  if (!ambleVdd::package(source, amblePackageTrust::folder(FOLDERID_ProgramFiles), locks)) return false;
  const auto inf = ambleVdd::installed(source + L"\\MttVDD.inf");
  if (inf.empty() || !ambleVdd::installedPackage(directory(inf), locks))
    return false;
  publishedInf = ambleVdd::published(inf);
  return !publishedInf.empty();
}
bool devicePackage(const std::wstring& instance, const std::wstring& inf) {
  HDEVINFO set = SetupDiCreateDeviceInfoList(nullptr, nullptr);
  if (set == INVALID_HANDLE_VALUE) return false;
  SP_DEVINFO_DATA device = {sizeof(device)};
  wchar_t value[260] = {}; DEVPROPTYPE type = 0; DWORD bytes = 0;
  bool valid = SetupDiOpenDeviceInfoW(set, instance.c_str(), nullptr, 0, &device) &&
    SetupDiGetDevicePropertyW(set, &device, &DEVPKEY_Device_DriverInfPath, &type,
      reinterpret_cast<PBYTE>(value), sizeof(value), &bytes, 0) &&
    type == DEVPROP_TYPE_STRING && bytes >= 2 && bytes <= sizeof(value) &&
    value[bytes / sizeof(wchar_t) - 1] == L'\0' && _wcsicmp(value, inf.c_str()) == 0;
  ULONG status = 0, problem = 0;
  if (valid) valid = CM_Get_DevNode_Status(&status, &problem, device.DevInst, 0) == CR_SUCCESS &&
    problem == 0 && (status & DN_STARTED);
  SetupDiDestroyDeviceInfoList(set); return valid;
}
struct Target {
  DISPLAYCONFIG_PATH_INFO path = {};
  std::wstring interfacePath;
  std::wstring source;
  DEVMODEW mode = {};
};
bool monitorSetEmpty(HDEVINFO set,
    decltype(&SetupDiEnumDeviceInterfaces) enumerate = SetupDiEnumDeviceInterfaces) {
  if (set == INVALID_HANDLE_VALUE) return false;
  SP_DEVICE_INTERFACE_DATA data = {sizeof(data)};
  SetLastError(ERROR_SUCCESS);
  return !enumerate(set, nullptr, &GUID_DEVINTERFACE_MONITOR, 0, &data) &&
    GetLastError() == ERROR_NO_MORE_ITEMS;
}
bool noPresentMonitors() {
  HDEVINFO set = SetupDiGetClassDevsW(&GUID_DEVINTERFACE_MONITOR, nullptr, nullptr,
    DIGCF_PRESENT | DIGCF_DEVICEINTERFACE);
  const bool empty = monitorSetEmpty(set);
  if (set != INVALID_HANDLE_VALUE) SetupDiDestroyDeviceInfoList(set);
  return empty;
}
bool targets(std::vector<Target>& result,
    decltype(&GetDisplayConfigBufferSizes) sizes = GetDisplayConfigBufferSizes,
    decltype(&QueryDisplayConfig) query = QueryDisplayConfig,
    decltype(&DisplayConfigGetDeviceInfo) info = DisplayConfigGetDeviceInfo,
    bool (*monitorsAbsent)() = noPresentMonitors) {
  result.clear();
  UINT32 pc = 0, mc = 0;
  if (sizes(QDC_ONLY_ACTIVE_PATHS, &pc, &mc) != ERROR_SUCCESS) return false;
  // Zero active paths is a valid headless baseline, not a failed OS query.
  // Windows can report zero required elements yet reject zero query capacities
  // (and return a mode with zero paths). Supply the actual allocated capacities.
  pc = pc ? pc : 1; mc = mc ? mc : 1;
  std::vector<DISPLAYCONFIG_PATH_INFO> paths(pc);
  std::vector<DISPLAYCONFIG_MODE_INFO> modes(mc);
  if (query(QDC_ONLY_ACTIVE_PATHS, &pc, paths.data(), &mc, modes.data(), nullptr) != ERROR_SUCCESS)
    return false;
  if (pc > paths.size() || mc > modes.size()) return false;
  for (UINT32 i = 0; i < pc; ++i) {
    DISPLAYCONFIG_TARGET_DEVICE_NAME name = {};
    name.header = {DISPLAYCONFIG_DEVICE_INFO_GET_TARGET_NAME, sizeof(name), paths[i].targetInfo.adapterId,
      paths[i].targetInfo.id};
    DISPLAYCONFIG_SOURCE_DEVICE_NAME source = {};
    source.header = {DISPLAYCONFIG_DEVICE_INFO_GET_SOURCE_NAME, sizeof(source), paths[i].sourceInfo.adapterId,
      paths[i].sourceInfo.id};
    Target target; target.path = paths[i]; target.mode.dmSize = sizeof(target.mode);
    if (info(&name.header) || info(&source.header)) return false;
    target.interfacePath = name.monitorDevicePath; target.source = source.viewGdiDeviceName;
    // Windows can retain the last indirect display's active path after its
    // monitor disappears. An unnamed path alone is NOT evidence of headless
    // state: require a successful, empty present-monitor interface enumeration.
    // This never supplies identity to ownedTarget or skips an API failure.
    if (target.interfacePath.empty()) {
      if (target.path.targetInfo.outputTechnology != DISPLAYCONFIG_OUTPUT_TECHNOLOGY_INDIRECT_WIRED ||
          !monitorsAbsent()) return false;
      continue;
    }
    if (!EnumDisplaySettingsExW(target.source.c_str(), ENUM_CURRENT_SETTINGS,
        &target.mode, 0)) return false;
    result.push_back(target);
  }
  return true;
}
bool sameLayout(const std::vector<Target>& before, const std::vector<Target>& after) {
  for (const auto& old : before) {
    const auto found = std::find_if(after.begin(), after.end(), [&](const auto& now) {
      return _wcsicmp(old.interfacePath.c_str(), now.interfacePath.c_str()) == 0;
    });
    if (found == after.end() || old.source != found->source ||
        old.mode.dmPosition.x != found->mode.dmPosition.x || old.mode.dmPosition.y != found->mode.dmPosition.y ||
        old.mode.dmPelsWidth != found->mode.dmPelsWidth || old.mode.dmPelsHeight != found->mode.dmPelsHeight ||
        old.mode.dmDisplayFrequency != found->mode.dmDisplayFrequency) return false;
  }
  return true;
}
bool layoutPreserved(const std::vector<Target>& before) {
  std::vector<Target> after;
  return targets(after) && sameLayout(before, after);
}
bool parentOwned(const std::wstring& path, const std::wstring& owner) {
  HDEVINFO set = SetupDiGetClassDevsW(&GUID_DEVINTERFACE_MONITOR, nullptr, nullptr,
    DIGCF_PRESENT | DIGCF_DEVICEINTERFACE);
  if (set == INVALID_HANDLE_VALUE) return false;
  bool found = false;
  for (DWORD i = 0;; ++i) {
    SP_DEVICE_INTERFACE_DATA data = {sizeof(data)};
    if (!SetupDiEnumDeviceInterfaces(set, nullptr, &GUID_DEVINTERFACE_MONITOR, i, &data)) break;
    DWORD length = 0;
    SetupDiGetDeviceInterfaceDetailW(set, &data, nullptr, 0, &length, nullptr);
    if (length < sizeof(SP_DEVICE_INTERFACE_DETAIL_DATA_W) || length > 65536) continue;
    std::vector<BYTE> storage(length);
    auto* detail = reinterpret_cast<SP_DEVICE_INTERFACE_DETAIL_DATA_W*>(storage.data());
    detail->cbSize = sizeof(*detail); SP_DEVINFO_DATA node = {sizeof(node)};
    if (!SetupDiGetDeviceInterfaceDetailW(set, &data, detail, length, nullptr, &node) ||
        _wcsicmp(path.c_str(), detail->DevicePath)) continue;
    DEVINST parent = 0; wchar_t instance[MAX_DEVICE_ID_LEN] = {};
    found = CM_Get_Parent(&parent, node.DevInst, 0) == CR_SUCCESS &&
      CM_Get_Device_IDW(parent, instance, MAX_DEVICE_ID_LEN, 0) == CR_SUCCESS &&
      ambleVdd::parentMatches(instance, owner);
    break;
  }
  SetupDiDestroyDeviceInfoList(set); return found;
}
bool ownedTarget(const std::wstring& owner, Target& target) {
  std::vector<Target> active;
  if (!targets(active)) return false;
  size_t count = 0;
  for (const auto& candidate : active) if (parentOwned(candidate.interfacePath, owner)) {
    target = candidate; ++count;
  }
  if (count != 1) return false; // Never choose the first of multiple configured monitors.
  return std::count_if(active.begin(), active.end(), [&](const auto& item) {
    return item.source == target.source;
  }) == 1; // Changing a cloned source would also change somebody else's monitor.
}
bool sameTarget(const Target& a, const Target& b) {
  return a.interfacePath == b.interfacePath && a.source == b.source &&
    a.path.targetInfo.adapterId.LowPart == b.path.targetInfo.adapterId.LowPart &&
    a.path.targetInfo.adapterId.HighPart == b.path.targetInfo.adapterId.HighPart &&
    a.path.targetInfo.id == b.path.targetInfo.id;
}
bool setMode(const std::wstring& owner, const Target& target, DWORD width, DWORD height, DWORD refreshHz = 60) {
  DEVMODEW mode = {}; mode.dmSize = sizeof(mode);
  bool found = false;
  for (DWORD index = 0; EnumDisplaySettingsExW(target.source.c_str(), index, &mode, 0); ++index) {
    if (mode.dmPelsWidth == width && mode.dmPelsHeight == height && mode.dmDisplayFrequency == refreshHz) {
      found = true; break;
    }
    mode = {}; mode.dmSize = sizeof(mode);
  }
  if (!found) return false;
  mode.dmPosition = target.mode.dmPosition;
  mode.dmFields |= DM_POSITION;
  Target current;
  if (!ownedTarget(owner, current) || !sameTarget(target, current) ||
      ChangeDisplaySettingsExW(target.source.c_str(), &mode, nullptr, CDS_TEST, nullptr) != DISP_CHANGE_SUCCESSFUL)
    return false;
  return ownedTarget(owner, current) && sameTarget(target, current) &&
    ChangeDisplaySettingsExW(target.source.c_str(), &mode, nullptr, 0, nullptr) == DISP_CHANGE_SUCCESSFUL;
}

// Chromium's BSD-licensed SuperFastHash for its LUID/target persistent ID.
// See Chromium-LICENSE.txt and legal/licenses/superfasthash-BSD-3-Clause.txt.
UINT32 persistentHash(const std::string& text) {
  const auto* data = reinterpret_cast<const unsigned char*>(text.data());
  int length = static_cast<int>(text.size()); UINT32 hash = static_cast<UINT32>(length), temp = 0;
  for (int blocks = length >> 2; blocks > 0; --blocks) {
    hash += static_cast<UINT32>(data[0] | (data[1] << 8));
    temp = (static_cast<UINT32>(data[2] | (data[3] << 8)) << 11) ^ hash;
    hash = (hash << 16) ^ temp; data += 4; hash += hash >> 11;
  }
  switch (length & 3) {
    case 3: hash += data[0] | (data[1] << 8); hash ^= hash << 16;
      hash ^= static_cast<UINT32>(data[2]) << 18; hash += hash >> 11; break;
    case 2: hash += data[0] | (data[1] << 8); hash ^= hash << 11; hash += hash >> 17; break;
    case 1: hash += data[0]; hash ^= hash << 10; hash += hash >> 1; break;
  }
  hash ^= hash << 3; hash += hash >> 5; hash ^= hash << 4; hash += hash >> 17;
  hash ^= hash << 25; hash += hash >> 6; return hash;
}
UINT32 electronId(const Target& target) {
  char text[96]; snprintf(text, sizeof(text), "%lu/%li/%u", target.path.targetInfo.adapterId.LowPart,
    target.path.targetInfo.adapterId.HighPart, target.path.targetInfo.id);
  return persistentHash(text);
}
int snapshot() {
  std::vector<Target> active;
  if (!targets(active)) return 43;
  printf("[");
  for (size_t i = 0; i < active.size(); ++i) {
    const auto& target = active[i];
    printf("%s{\"id\":%u,\"x\":%ld,\"y\":%ld,\"width\":%lu,\"height\":%lu,\"refreshHz\":%lu}",
      i ? "," : "", electronId(target), target.mode.dmPosition.x, target.mode.dmPosition.y,
      target.mode.dmPelsWidth, target.mode.dmPelsHeight, target.mode.dmDisplayFrequency);
  }
  puts("]"); return 0;
}
bool peerAlive(HANDLE process, HANDLE pipe) {
  DWORD bytes = 0;
  DWORD session = 0; LPWSTR buffer = nullptr; DWORD size = 0;
  if (!ProcessIdToSessionId(GetProcessId(process), &session) || !session ||
      !WTSQuerySessionInformationW(WTS_CURRENT_SERVER_HANDLE, session, WTSSessionInfoEx, &buffer, &size)) return false;
  const auto* info = reinterpret_cast<WTSINFOEXW*>(buffer);
  const bool active = size >= sizeof(WTSINFOEXW) && info->Level == 1 &&
    info->Data.WTSInfoExLevel1.SessionState == WTSActive &&
    info->Data.WTSInfoExLevel1.SessionFlags == WTS_SESSIONSTATE_UNLOCK;
  WTSFreeMemory(buffer);
  return active && WaitForSingleObject(process, 0) == WAIT_TIMEOUT &&
    PeekNamedPipe(pipe, nullptr, 0, nullptr, &bytes, nullptr);
}
int serve(HANDLE parent, HANDLE pipe, DWORD width, DWORD height, const std::wstring& inf, DWORD refreshHz = 60) {
  if (!ambleCustomDisplaySize(width, height) || !ambleCustomDisplayRefresh(refreshHz)) return 21;
  std::vector<Target> baseline;
  if (!targets(baseline) || !peerAlive(parent, pipe)) return 10;
  const bool legacySize = (width == 1920 && height == 1080) || (width == 2560 && height == 1440);
  if ((!legacySize || refreshHz != 60) && (!ambleVddCustom::ensure(width, height, refreshHz) || !peerAlive(parent, pipe))) return 21;
  GUID guid = {}; wchar_t instance[64] = {};
  if (CoCreateGuid(&guid) != S_OK || !StringFromGUID2(guid, instance, 64)) return 11;
  // A pending callback may outlive a canceled wait. Keep its context alive to
  // process termination on that failure path rather than freeing under Windows.
  auto* context = new Created;
  if (!context->event) { delete context; return 12; }
  Device device; SW_DEVICE_CREATE_INFO info = {}; info.cbSize = sizeof(info);
  info.pszInstanceId = instance; info.pszzHardwareIds = L"MttVDD\0\0";
  info.CapabilityFlags = SWDeviceCapabilitiesRemovable | SWDeviceCapabilitiesDriverRequired;
  info.pszDeviceDescription = L"Amble owned virtual desktop";
  if (FAILED(SwDeviceCreate(L"AmbleVdd", L"HTREE\\ROOT\\0", &info, 0, nullptr, created, context, &device.value)))
    return 13;
  bool ready = false;
  for (int attempt = 0; attempt < 150 && peerAlive(parent, pipe); ++attempt) {
    if (WaitForSingleObject(context->event, 100) == WAIT_OBJECT_0) { ready = true; break; }
  }
  if (!ready || FAILED(context->result)) return 14;
  const auto owner = context->instance;
  delete context;
  Target target;
  ready = false;
  for (int attempt = 0; attempt < 150 && peerAlive(parent, pipe); ++attempt) {
    if (devicePackage(owner, inf) && ownedTarget(owner, target)) { ready = true; break; }
    Sleep(100);
  }
  if (!ready || !layoutPreserved(baseline) || !setMode(owner, target, width, height, refreshHz)) return 16;
  ready = false;
  for (int attempt = 0; attempt < 25 && peerAlive(parent, pipe); ++attempt) {
    if (!layoutPreserved(baseline)) return 17;
    if (ownedTarget(owner, target) && target.mode.dmPelsWidth == width &&
        target.mode.dmPelsHeight == height && target.mode.dmDisplayFrequency == refreshHz) { ready = true; break; }
    Sleep(100);
  }
  if (!ready || !peerAlive(parent, pipe)) return 17;
  const UINT32 id = electronId(target);
  if (!id) return 18;
  DWORD sent = 0;
  if (!WriteFile(pipe, &id, sizeof(id), &sent, nullptr) || sent != sizeof(id)) return 19;
  ULONGLONG nextObservation = GetTickCount64() + 1000;
  while (peerAlive(parent, pipe)) {
    Sleep(100);
    if (GetTickCount64() >= nextObservation) {
      Target observed;
      if (!ownedTarget(owner, observed) || !sameTarget(target, observed) ||
          observed.mode.dmPelsWidth != width || observed.mode.dmPelsHeight != height) return 20;
      nextObservation = GetTickCount64() + 1000;
    }
  }
  return 0; // SwDeviceClose removes this entire instance, including failed creates.
}
bool number(const wchar_t* text, DWORD& value) {
  if (!text || !*text) return false;
  for (const auto* p = text; *p; ++p) if (*p < L'0' || *p > L'9') return false;
  wchar_t* end = nullptr; unsigned long long parsed = wcstoull(text, &end, 10);
  if (!end || *end || parsed == 0 || parsed > MAXDWORD) return false;
  value = static_cast<DWORD>(parsed); return true;
}
bool nonce(const wchar_t* text) {
  GUID guid = {}; wchar_t canonical[40] = {};
  return text && wcslen(text) == 38 && CLSIDFromString(text, &guid) == S_OK &&
    StringFromGUID2(guid, canonical, 40) && _wcsicmp(text, canonical) == 0;
}
std::wstring pipeName(DWORD pid, const wchar_t* token) {
  return L"\\\\.\\pipe\\AmbleVdd-" + std::to_wstring(pid) + L"-" + token;
}
bool inputAlive() {
  // Electron owns this anonymous pipe. No input thread survives cancellation.
  HANDLE input = GetStdHandle(STD_INPUT_HANDLE); DWORD bytes = 0;
  return input && input != INVALID_HANDLE_VALUE && GetFileType(input) == FILE_TYPE_PIPE &&
    PeekNamedPipe(input, nullptr, 0, nullptr, &bytes, nullptr);
}
bool operation(HANDLE pipe, OVERLAPPED& overlapped, HANDLE brokerProcess, DWORD milliseconds) {
  HANDLE events[] = {overlapped.hEvent, brokerProcess};
  const ULONGLONG deadline = GetTickCount64() + milliseconds;
  while (inputAlive() && GetTickCount64() < deadline) {
    const DWORD state = WaitForMultipleObjects(2, events, FALSE, 100);
    if (state == WAIT_OBJECT_0) {
      DWORD transferred = 0;
      return GetOverlappedResult(pipe, &overlapped, &transferred, FALSE) != FALSE;
    }
    if (state != WAIT_TIMEOUT) break;
  }
  CancelIoEx(pipe, &overlapped);
  WaitForSingleObject(overlapped.hEvent, INFINITE);
  return false;
}
#include "windows-vdd-service.h"
int install() {
  const auto self = executable(); amblePackageTrust::Locks locks;
  if (!elevated() || _wcsicmp(self.c_str(), (installRoot() + L"\\amble-vdd.exe").c_str()) ||
      !amblePackageTrust::protectedFile(self, amblePackageTrust::folder(FOLDERID_ProgramFiles), locks) ||
      !ambleVdd::package(directory(self) + L"\\driver", amblePackageTrust::folder(FOLDERID_ProgramFiles), locks)) return 30;
  const auto inf = directory(self) + L"\\driver\\MttVDD.inf";
  // Stage only. Do not rebind existing root devices, change their ACL or install
  // a global monitor. Windows independently enforces this package's signature.
  if (!SetupCopyOEMInfW(inf.c_str(), nullptr, SPOST_PATH, 0, nullptr, 0, nullptr, nullptr)) return 31;
  std::wstring published; return admission(locks, published) ? vddService::install() : 32;
}
struct ProtectedCopy {
  Handle input, output;
  bool open(const std::wstring& source, const std::wstring& target) {
  input.value = CreateFileW(source.c_str(), GENERIC_READ, FILE_SHARE_READ, nullptr,
    OPEN_EXISTING, FILE_FLAG_OPEN_REPARSE_POINT, nullptr);
  if (input.value == INVALID_HANDLE_VALUE) return false;
  // OPEN_ALWAYS does not truncate. Inspect the opened object before any write;
  // directory handles already held by deploy prevent ancestor replacement.
  output.value = CreateFileW(target.c_str(), GENERIC_READ | GENERIC_WRITE | READ_CONTROL,
    0, nullptr, OPEN_ALWAYS, FILE_FLAG_OPEN_REPARSE_POINT, nullptr);
  BY_HANDLE_FILE_INFORMATION info = {};
  if (output.value == INVALID_HANDLE_VALUE || !GetFileInformationByHandle(output.value, &info) ||
      !ambleVdd::replaceableFile(info, amblePackageTrust::protectedAcl(output.value))) return false;
  return true;
  }
  bool write() {
  BYTE buffer[16384];
  for (;;) {
    DWORD read = 0, written = 0;
    if (!ReadFile(input.value, buffer, sizeof(buffer), &read, nullptr)) return false;
    if (!read) break;
    if (!WriteFile(output.value, buffer, read, &written, nullptr) || written != read) return false;
  }
  return SetEndOfFile(output.value) && FlushFileBuffers(output.value);
  }
};
int deploy() {
  if (!elevated()) return 33;
  const auto self = executable(), source = directory(self);
  const auto programFiles = amblePackageTrust::folder(FOLDERID_ProgramFiles);
  amblePackageTrust::Locks locks;
  if (_wcsicmp(self.c_str(), (installRoot() + L"\\amble-vdd.exe").c_str()) == 0 ||
      !amblePackageTrust::protectedFile(self, programFiles, locks) || !ambleVdd::x64(self) ||
      !ambleVdd::package(source + L"\\driver", programFiles, locks)) return 34;
  const wchar_t* notices[] = {L"VirtualDrivers-LICENSE.txt", L"Chromium-LICENSE.txt", L"SuperFastHash-LICENSE.txt"};
  for (const auto* name : notices)
    if (!amblePackageTrust::protectedFile(source + L"\\" + name, programFiles, locks)) return 34;
  // Stop the exact owned service before replacing its locked helper/package.
  if (vddService::stop(false)) return 37;
  // Program Files and all its ancestors are already locked by protectedFile.
  // Newly created directories inherit its admin ownership/ACL. Existing
  // user-owned or redirected directories are refused without repairing them.
  for (const auto& target : {programFiles + L"\\AmbleCode", installRoot(), installRoot() + L"\\driver"}) {
    if (!CreateDirectoryW(target.c_str(), nullptr) && GetLastError() != ERROR_ALREADY_EXISTS) return 35;
    if (!amblePackageTrust::lockPath(target, true, true, locks)) return 35;
  }
  ProtectedCopy copies[sizeof(ambleVdd::names) / sizeof(*ambleVdd::names) + sizeof(notices) / sizeof(*notices) + 1];
  size_t next = 0;
  // Stopped SCM state alone cannot prove mapped files have been released.
  // Admit every exclusive destination before copying any source bytes. Holding
  // these handles also prevents another service admission during replacement.
  for (const auto* name : ambleVdd::names)
    if (!copies[next++].open(source + L"\\driver\\" + name, installRoot() + L"\\driver\\" + name)) return 36;
  for (const auto* name : notices)
    if (!copies[next++].open(source + L"\\" + name, installRoot() + L"\\" + name)) return 36;
  if (!copies[next].open(self, installRoot() + L"\\amble-vdd.exe")) return 36;
  // Publish the helper last. Failure leaves readiness denied, never a fallback
  // to an unprotected executable or an altered driver package.
  for (auto& copy : copies) if (!copy.write()) return 36;
  return 0;
}
} // namespace

int wmain(int argc, wchar_t** argv) {
#ifndef _M_X64
  puts("setup-required"); return 40;
#else
  SYSTEM_INFO system = {}; GetNativeSystemInfo(&system);
  if (system.wProcessorArchitecture != PROCESSOR_ARCHITECTURE_AMD64) {
    puts("setup-required"); return 40;
  }
  if (argc == 2 && wcscmp(argv[1], L"--install") == 0) return install();
  if (argc == 2 && wcscmp(argv[1], L"--deploy") == 0) return deploy();
  if (argc == 2 && wcscmp(argv[1], L"--service") == 0) {
    // SCM needs its dispatcher promptly; ServiceMain owns full admission and
    // reports startup before any potentially slow package/identity checks.
    SERVICE_TABLE_ENTRYW table[] = {{const_cast<LPWSTR>(vddService::name), vddService::main}, {nullptr, nullptr}};
    return StartServiceCtrlDispatcherW(table) ? 0 : 43;
  }
  amblePackageTrust::Locks locks; std::wstring inf;
  if (!admission(locks, inf)) { if (argc == 2) puts("setup-required"); return 41; }
  if (argc == 2 && wcscmp(argv[1], L"--uninstall") == 0) return vddService::stop(true);
  if (argc == 2 && wcscmp(argv[1], L"--probe") == 0) {
    if (!vddService::ready()) { puts("setup-required"); return 44; }
    puts("supported-vdd-25.7.23-service-1"); return 0;
  }
  if (argc == 2 && wcscmp(argv[1], L"--probe-custom") == 0) {
    if (!vddService::ready(ambleVddService::version) || !ambleVddCustom::ready()) { puts("setup-required"); return 44; }
    puts("supported-vdd-25.7.23-service-2-custom-1"); return 0;
  }
  if (argc == 2 && wcscmp(argv[1], L"--probe-refresh") == 0) {
    if (!vddService::ready(ambleVddService::refreshVersion) || !ambleVddCustom::ready(true)) { puts("setup-required"); return 44; }
    puts("supported-vdd-25.7.23-service-3-refresh-1"); return 0;
  }
  if (argc == 2 && wcscmp(argv[1], L"--snapshot") == 0) return snapshot();
  DWORD width = 0, height = 0, pid = 0, refreshHz = 60;
  if ((argc == 6 || argc == 7) && wcscmp(argv[1], L"--worker") == 0 && number(argv[2], pid) && nonce(argv[3]) &&
      number(argv[4], width) && number(argv[5], height) && ambleVdd::mode(width, height) &&
      (argc == 6 || number(argv[6], refreshHz)) && ambleCustomDisplayRefresh(refreshHz))
    return vddService::worker(pid, argv[3], width, height, inf, refreshHz);
  if ((argc != 3 && argc != 4) || !number(argv[1], width) || !number(argv[2], height) || !ambleVdd::mode(width, height) ||
      (argc == 4 && !number(argv[3], refreshHz)) || !ambleCustomDisplayRefresh(refreshHz)) return 42;
  return vddService::controller(width, height, refreshHz, argc == 4);
#endif
}
