// One-time elevated setup for one installed Amble virtual-display device.
// This tool is intentionally not called by a remote request or the renderer.
#define WIN32_LEAN_AND_MEAN
// Establish definitions before any SDK header can declare property/folder keys.
#include <initguid.h>
#include <windows.h>
#include <setupapi.h>
#include <sddl.h>
#include <shellapi.h>
#include <string>
#include <vector>
#include <cwchar>
#include <devpkey.h>
#include "windows-package-trust.h"

#pragma comment(lib, "setupapi.lib")
#pragma comment(lib, "advapi32.lib")
#pragma comment(lib, "shell32.lib")
#pragma comment(lib, "uuid.lib")

static const GUID driverInterface = {0x48e6ddf0, 0x9fdc, 0x44fa,
  {0x9d, 0xd7, 0x21, 0x10, 0x60, 0xdf, 0x23, 0x44}};
static constexpr wchar_t baseline[] =
  L"D:P(A;;GA;;;BA)(A;;GA;;;SY)(A;;GA;;;UD)";

static bool exactDevice(HDEVINFO set, SP_DEVINFO_DATA* device) {
  wchar_t service[128] = {};
  if (!SetupDiGetDeviceRegistryPropertyW(set, device, SPDRP_SERVICE, nullptr,
      reinterpret_cast<PBYTE>(service), sizeof(service), nullptr) ||
      _wcsicmp(service, L"WUDFRd") != 0) return false;
  wchar_t ids[256] = {};
  DWORD bytes = 0;
  if (!SetupDiGetDeviceRegistryPropertyW(set, device, SPDRP_HARDWAREID, nullptr,
      reinterpret_cast<PBYTE>(ids), sizeof(ids), &bytes) ||
      bytes < 2 * sizeof(wchar_t) || bytes > sizeof(ids) ||
      ids[bytes / sizeof(wchar_t) - 1] != L'\0') return false;
  const size_t count = bytes / sizeof(wchar_t);
  for (size_t i = 0; i < count && ids[i];) {
    const size_t length = wcsnlen_s(ids + i, count - i);
    if (length == count - i) return false;
    if (_wcsicmp(ids + i, L"Root\\AmbleVirtualIdd") == 0) return true;
    i += length + 1;
  }
  return false;
}

static bool installedPackage(HDEVINFO set, SP_DEVINFO_DATA* device,
    amblePackageTrust::Locks& locks, const std::wstring& expectedDirectory = L"") {
  wchar_t publishedInf[256] = {};
  DEVPROPTYPE type = 0;
  DWORD bytes = 0;
  if (!SetupDiGetDevicePropertyW(set, device, &DEVPKEY_Device_DriverInfPath,
      &type, reinterpret_cast<PBYTE>(publishedInf), sizeof(publishedInf), &bytes, 0) ||
      type != DEVPROP_TYPE_STRING || bytes < 2 * sizeof(wchar_t) ||
      bytes > sizeof(publishedInf) || bytes % sizeof(wchar_t) ||
      publishedInf[bytes / sizeof(wchar_t) - 1] ||
      wcschr(publishedInf, L'\\') || wcschr(publishedInf, L'/')) return false;
  const auto windows = amblePackageTrust::folder(FOLDERID_Windows);
  if (windows.empty()) return false;
  const auto published = windows + L"\\INF\\" + publishedInf;
  wchar_t storeInf[32768] = {};
  if (!SetupGetInfDriverStoreLocationW(published.c_str(), nullptr, nullptr,
      storeInf, 32768, nullptr)) return false;
  const std::wstring inf(storeInf);
  const auto separator = inf.find_last_of(L'\\');
  if (separator == std::wstring::npos) return false;
  const auto directory = inf.substr(0, separator + 1);
  const auto root = windows + L"\\System32\\DriverStore\\FileRepository";
  return amblePackageTrust::protectedFile(inf, root, locks) &&
    amblePackageTrust::protectedFile(directory + L"AmbleVirtualIdd.cat", root, locks) &&
    amblePackageTrust::protectedFile(directory + L"AmbleVirtualIdd.dll", root, locks) &&
    amblePackageTrust::driverPackage(inf) && (expectedDirectory.empty() ||
      (amblePackageTrust::sameBytes(inf, expectedDirectory + L"\\AmbleVirtualIdd.inf") &&
       amblePackageTrust::sameBytes(directory + L"AmbleVirtualIdd.cat", expectedDirectory + L"\\AmbleVirtualIdd.cat") &&
       amblePackageTrust::sameBytes(directory + L"AmbleVirtualIdd.dll", expectedDirectory + L"\\AmbleVirtualIdd.dll")));
}

static bool setupAdmission(amblePackageTrust::Locks& locks, const std::wstring& expectedDirectory = L"") {
  wchar_t executable[32768] = {};
  const DWORD length = GetModuleFileNameW(nullptr, executable, 32768);
  if (!length || length >= 32768) return false;
  const std::wstring path(executable);
  const auto programFiles = amblePackageTrust::folder(FOLDERID_ProgramFiles);
  const auto programFilesX86 = amblePackageTrust::folder(FOLDERID_ProgramFilesX86);
  const auto root = amblePackageTrust::below(path, programFiles) ? programFiles : programFilesX86;
  if (!amblePackageTrust::protectedFile(path, root, locks) ||
      !amblePackageTrust::signedFile(path, false)) return false;
  const auto helper = path.substr(0, path.find_last_of(L'\\') + 1) + L"amble-virtual-display.exe";
  if (!amblePackageTrust::protectedFile(helper, root, locks) ||
      !amblePackageTrust::signedFile(helper, false)) return false;
  HDEVINFO set = SetupDiGetClassDevsW(&driverInterface, nullptr, nullptr,
    DIGCF_PRESENT | DIGCF_DEVICEINTERFACE);
  if (set == INVALID_HANDLE_VALUE) return false;
  int matches = 0;
  bool verified = false;
  for (DWORD i = 0;; ++i) {
    SP_DEVICE_INTERFACE_DATA interfaceData = {sizeof(interfaceData)};
    if (!SetupDiEnumDeviceInterfaces(set, nullptr, &driverInterface, i, &interfaceData)) {
      if (GetLastError() != ERROR_NO_MORE_ITEMS) matches = -1;
      break;
    }
    DWORD required = 0;
    SetupDiGetDeviceInterfaceDetailW(set, &interfaceData, nullptr, 0, &required, nullptr);
    if (required < sizeof(SP_DEVICE_INTERFACE_DETAIL_DATA_W) || required > 4096) {
      matches = -1; break;
    }
    std::vector<BYTE> storage(required);
    auto* detail = reinterpret_cast<SP_DEVICE_INTERFACE_DETAIL_DATA_W*>(storage.data());
    detail->cbSize = sizeof(*detail);
    SP_DEVINFO_DATA device = {sizeof(device)};
    if (!SetupDiGetDeviceInterfaceDetailW(set, &interfaceData, detail, required, nullptr, &device) ||
        !exactDevice(set, &device)) { matches = -1; break; }
    ++matches;
    verified = installedPackage(set, &device, locks, expectedDirectory);
  }
  SetupDiDestroyDeviceInfoList(set);
  return matches == 1 && verified;
}

static bool isAdministrator() {
  SID_IDENTIFIER_AUTHORITY authority = SECURITY_NT_AUTHORITY;
  PSID administrators = nullptr;
  const bool created = AllocateAndInitializeSid(&authority, 2, SECURITY_BUILTIN_DOMAIN_RID,
    DOMAIN_ALIAS_RID_ADMINS, 0, 0, 0, 0, 0, 0, &administrators) != 0;
  BOOL member = FALSE;
  const bool allowed = created && CheckTokenMembership(nullptr, administrators, &member) && member;
  if (administrators) FreeSid(administrators);
  return allowed;
}

static bool isUserSid(const wchar_t* text) {
  PSID sid = nullptr;
  if (!ConvertStringSidToSidW(text, &sid)) return false;
  wchar_t account[256] = {}, domain[256] = {};
  DWORD accountLength = 256, domainLength = 256;
  SID_NAME_USE type = SidTypeUnknown;
  const bool valid = LookupAccountSidW(nullptr, sid, account, &accountLength,
    domain, &domainLength, &type) && type == SidTypeUser;
  LocalFree(sid);
  return valid;
}

static std::wstring ownerAcl(const wchar_t* sid) {
  std::wstring acl = baseline;
  acl += L"(A;;GRGW;;;";
  acl += sid;
  acl += L")";
  return acl;
}

static bool normalizedEqual(const std::wstring& left, const std::wstring& right) {
  auto normalize = [](const std::wstring& source) -> std::wstring {
    PSECURITY_DESCRIPTOR descriptor = nullptr;
    if (!ConvertStringSecurityDescriptorToSecurityDescriptorW(source.c_str(),
        SDDL_REVISION_1, &descriptor, nullptr)) return {};
    LPWSTR result = nullptr;
    std::wstring normalized;
    if (ConvertSecurityDescriptorToStringSecurityDescriptorW(descriptor, SDDL_REVISION_1,
        DACL_SECURITY_INFORMATION, &result, nullptr)) {
      normalized = result;
      LocalFree(result);
    }
    LocalFree(descriptor);
    return normalized;
  };
  const auto a = normalize(left);
  return !a.empty() && a == normalize(right);
}

static bool readAcl(HDEVINFO set, SP_DEVINFO_DATA* device, std::wstring* value) {
  DWORD type = 0, bytes = 0;
  SetupDiGetDeviceRegistryPropertyW(set, device, SPDRP_SECURITY_SDS, &type,
    nullptr, 0, &bytes);
  if (GetLastError() != ERROR_INSUFFICIENT_BUFFER || type != REG_SZ ||
      bytes < 2 * sizeof(wchar_t) || bytes > 4096 || bytes % sizeof(wchar_t)) return false;
  std::vector<wchar_t> buffer(bytes / sizeof(wchar_t));
  if (!SetupDiGetDeviceRegistryPropertyW(set, device, SPDRP_SECURITY_SDS, &type,
      reinterpret_cast<PBYTE>(buffer.data()), bytes, &bytes) || type != REG_SZ ||
      bytes != buffer.size() * sizeof(wchar_t) || buffer.back() != L'\0' ||
      wcslen(buffer.data()) + 1 != buffer.size()) return false;
  *value = buffer.data();
  return true;
}

static bool writeAcl(HDEVINFO set, SP_DEVINFO_DATA* device, const std::wstring& value) {
  return SetupDiSetDeviceRegistryPropertyW(set, device, SPDRP_SECURITY_SDS,
    reinterpret_cast<const BYTE*>(value.c_str()),
    static_cast<DWORD>((value.size() + 1) * sizeof(wchar_t))) != 0;
}

static int requestElevation(const wchar_t* action) {
  // Capture the requesting desktop account before UAC. With over-the-shoulder
  // elevation, the elevated process can belong to a different administrator.
  HANDLE token = nullptr;
  if (!OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY, &token)) return 7;
  DWORD bytes = 0;
  GetTokenInformation(token, TokenUser, nullptr, 0, &bytes);
  if (GetLastError() != ERROR_INSUFFICIENT_BUFFER || bytes > 4096) {
    CloseHandle(token);
    return 7;
  }
  std::vector<BYTE> buffer(bytes);
  const bool found = GetTokenInformation(token, TokenUser, buffer.data(), bytes, &bytes) != 0;
  CloseHandle(token);
  if (!found) return 7;
  LPWSTR sid = nullptr;
  const auto* user = reinterpret_cast<TOKEN_USER*>(buffer.data());
  if (!ConvertSidToStringSidW(user->User.Sid, &sid)) return 7;
  const bool valid = isUserSid(sid);
  std::wstring parameters = action;
  parameters += L" ";
  parameters += sid;
  LocalFree(sid);
  if (!valid) return 7;

  wchar_t executable[32768] = {};
  const DWORD length = GetModuleFileNameW(nullptr, executable, 32768);
  if (!length || length >= 32768) return 7;
  SHELLEXECUTEINFOW launch = {sizeof(launch)};
  launch.fMask = SEE_MASK_NOCLOSEPROCESS;
  launch.lpVerb = L"runas";
  launch.lpFile = executable;
  launch.lpParameters = parameters.c_str();
  launch.nShow = SW_HIDE;
  if (!ShellExecuteExW(&launch) || !launch.hProcess) return 8; // UAC canceled or failed.
  const DWORD wait = WaitForSingleObject(launch.hProcess, 300000);
  DWORD exitCode = 9;
  const bool completed = wait == WAIT_OBJECT_0 &&
    GetExitCodeProcess(launch.hProcess, &exitCode);
  CloseHandle(launch.hProcess);
  return completed ? static_cast<int>(exitCode) : 9; // Unknown result; inspect state.
}

int wmain(int argc, wchar_t** argv) {
  // Read-only release tooling entry point. This never elevates or changes ACLs;
  // package trust is deliberately stricter than ordinary Authenticode trust.
  if (argc == 3 && wcscmp(argv[1], L"--verify-package") == 0) {
    const std::wstring directory(argv[2]);
    return amblePackageTrust::driverPackage(directory + L"\\AmbleVirtualIdd.inf") ? 0 : 10;
  }
  if (argc == 3 && wcscmp(argv[1], L"--verify-installed-package") == 0) {
    amblePackageTrust::Locks locks;
    return setupAdmission(locks, argv[2]) ? 0 : 10;
  }
  const bool request = argc == 2 &&
    (wcscmp(argv[1], L"--request-grant-owner") == 0 ||
     wcscmp(argv[1], L"--request-revoke-owner") == 0);
  const bool elevated = argc == 3 &&
    (wcscmp(argv[1], L"--grant-owner") == 0 || wcscmp(argv[1], L"--revoke-owner") == 0);
  if (!request && !elevated) return 2;
  amblePackageTrust::Locks packageLocks;
  // Repeat admission in the elevated half; neither the SID nor a successful
  // parent preflight is a transferable authorization to modify another package.
  if (!setupAdmission(packageLocks)) return 10;
  if (argc == 2 && wcscmp(argv[1], L"--request-grant-owner") == 0)
    return requestElevation(L"--grant-owner");
  if (argc == 2 && wcscmp(argv[1], L"--request-revoke-owner") == 0)
    return requestElevation(L"--revoke-owner");
  // The installer must pass its original interactive account SID explicitly.
  // An over-the-shoulder UAC elevation may run as a different administrator.
  if (argc != 3 ||
      (wcscmp(argv[1], L"--grant-owner") != 0 &&
       wcscmp(argv[1], L"--revoke-owner") != 0) ||
      !isAdministrator() || !isUserSid(argv[2])) return 2;

  HDEVINFO set = SetupDiGetClassDevsW(&driverInterface, nullptr, nullptr,
    DIGCF_PRESENT | DIGCF_DEVICEINTERFACE);
  if (set == INVALID_HANDLE_VALUE) return 3;
  SP_DEVINFO_DATA selected = {sizeof(selected)};
  int matches = 0;
  for (DWORD i = 0;; ++i) {
    SP_DEVICE_INTERFACE_DATA interfaceData = {sizeof(interfaceData)};
    if (!SetupDiEnumDeviceInterfaces(set, nullptr, &driverInterface, i,
        &interfaceData)) {
      if (GetLastError() != ERROR_NO_MORE_ITEMS) matches = -1;
      break;
    }
    DWORD required = 0;
    SetupDiGetDeviceInterfaceDetailW(set, &interfaceData, nullptr, 0, &required, nullptr);
    if (required < sizeof(SP_DEVICE_INTERFACE_DETAIL_DATA_W) || required > 4096) continue;
    std::vector<BYTE> detailBytes(required);
    auto* detail = reinterpret_cast<SP_DEVICE_INTERFACE_DETAIL_DATA_W*>(detailBytes.data());
    detail->cbSize = sizeof(*detail);
    SP_DEVINFO_DATA device = {sizeof(device)};
    if (SetupDiGetDeviceInterfaceDetailW(set, &interfaceData, detail,
        required, nullptr, &device) && exactDevice(set, &device)) {
      selected = device;
      ++matches;
    }
  }
  if (matches != 1) {
    SetupDiDestroyDeviceInfoList(set);
    return 3;
  }
  // Bind to the selected device again immediately before the ACL operation.
  if (!installedPackage(set, &selected, packageLocks)) {
    SetupDiDestroyDeviceInfoList(set);
    return 10;
  }
  const std::wstring owner = ownerAcl(argv[2]);
  const bool granting = wcscmp(argv[1], L"--grant-owner") == 0;
  const std::wstring beforeExpected = granting ? baseline : owner;
  const std::wstring afterExpected = granting ? owner : baseline;
  std::wstring before;
  if (!readAcl(set, &selected, &before)) {
    SetupDiDestroyDeviceInfoList(set);
    return 4;
  }
  if (normalizedEqual(before, afterExpected)) {
    SetupDiDestroyDeviceInfoList(set);
    return 0;
  }
  if (!normalizedEqual(before, beforeExpected)) {
    SetupDiDestroyDeviceInfoList(set);
    return 4; // Refuse foreign or another owner's ACL.
  }
  if (!writeAcl(set, &selected, afterExpected)) {
    SetupDiDestroyDeviceInfoList(set);
    return 5;
  }
  std::wstring observed;
  const bool verified = readAcl(set, &selected, &observed) &&
    normalizedEqual(observed, afterExpected);
  if (!verified) writeAcl(set, &selected, before); // Best-effort rollback.
  SetupDiDestroyDeviceInfoList(set);
  return verified ? 0 : 6;
}
