// Exercise the production query/layout logic without creating a device or
// installing anything. Only read-only Windows enumeration calls are injected.
#define wmain ambleVddHelperMain
#include "windows-vdd-helper.cpp"
#undef wmain
#include <cassert>
#include <cstdio>
static bool descriptor(const wchar_t* text) {
  PSECURITY_DESCRIPTOR value = nullptr;
  assert(ConvertStringSecurityDescriptorToSecurityDescriptorW(text, SDDL_REVISION_1, &value, nullptr));
  const bool allowed = amblePackageTrust::protectedDescriptor(value);
  LocalFree(value); return allowed;
}
static LONG WINAPI emptySizes(UINT32 flags, UINT32* paths, UINT32* modes) {
  assert(flags == QDC_ONLY_ACTIVE_PATHS);
  *paths = 0; *modes = 0; return ERROR_SUCCESS;
}
static LONG WINAPI deniedSizes(UINT32, UINT32*, UINT32*) { return ERROR_ACCESS_DENIED; }
static LONG WINAPI emptyQuery(UINT32 flags, UINT32* pathCount, DISPLAYCONFIG_PATH_INFO* paths,
    UINT32* modeCount, DISPLAYCONFIG_MODE_INFO* modes, DISPLAYCONFIG_TOPOLOGY_ID*) {
  // Match observed Windows behavior: zero capacities fail, although the sizing
  // call reported zero. A successful headless query returns zero paths/one mode.
  assert(flags == QDC_ONLY_ACTIVE_PATHS && *pathCount == 1 && *modeCount == 1 && paths && modes);
  *pathCount = 0; *modeCount = 1;
  return ERROR_SUCCESS;
}
static LONG WINAPI failedQuery(UINT32, UINT32*, DISPLAYCONFIG_PATH_INFO*,
    UINT32*, DISPLAYCONFIG_MODE_INFO*, DISPLAYCONFIG_TOPOLOGY_ID*) { return ERROR_GEN_FAILURE; }
static LONG WINAPI oversizedQuery(UINT32, UINT32* paths, DISPLAYCONFIG_PATH_INFO*,
    UINT32*, DISPLAYCONFIG_MODE_INFO*, DISPLAYCONFIG_TOPOLOGY_ID*) { *paths = 2; return ERROR_SUCCESS; }
static LONG WINAPI onePathSizes(UINT32, UINT32* paths, UINT32* modes) {
  *paths = 1; *modes = 2; return ERROR_SUCCESS;
}
static LONG WINAPI stalePathQuery(UINT32, UINT32*, DISPLAYCONFIG_PATH_INFO* paths,
    UINT32*, DISPLAYCONFIG_MODE_INFO*, DISPLAYCONFIG_TOPOLOGY_ID*) {
  paths[0].targetInfo.outputTechnology = DISPLAYCONFIG_OUTPUT_TECHNOLOGY_INDIRECT_WIRED;
  return ERROR_SUCCESS;
}
static LONG WINAPI physicalPathQuery(UINT32, UINT32*, DISPLAYCONFIG_PATH_INFO* paths,
    UINT32*, DISPLAYCONFIG_MODE_INFO*, DISPLAYCONFIG_TOPOLOGY_ID*) {
  paths[0].targetInfo.outputTechnology = DISPLAYCONFIG_OUTPUT_TECHNOLOGY_HDMI;
  return ERROR_SUCCESS;
}
static LONG WINAPI unnamedInfo(DISPLAYCONFIG_DEVICE_INFO_HEADER*) { return ERROR_SUCCESS; }
static LONG WINAPI deniedInfo(DISPLAYCONFIG_DEVICE_INFO_HEADER*) { return ERROR_ACCESS_DENIED; }
static bool absentMonitors() { return true; }
static bool presentOrUnknownMonitors() { return false; }
static BOOL WINAPI emptyInterfaces(HDEVINFO, PSP_DEVINFO_DATA, const GUID*, DWORD index,
    PSP_DEVICE_INTERFACE_DATA data) {
  assert(index == 0 && data->cbSize == sizeof(*data));
  SetLastError(ERROR_NO_MORE_ITEMS); return FALSE;
}
static BOOL WINAPI deniedInterfaces(HDEVINFO, PSP_DEVINFO_DATA, const GUID*, DWORD,
    PSP_DEVICE_INTERFACE_DATA) { SetLastError(ERROR_ACCESS_DENIED); return FALSE; }
static BOOL WINAPI presentInterface(HDEVINFO, PSP_DEVINFO_DATA, const GUID*, DWORD,
    PSP_DEVICE_INTERFACE_DATA) { SetLastError(ERROR_NO_MORE_ITEMS); return TRUE; }
int main() {
  assert(ambleVdd::mode(1280, 720)); assert(ambleVdd::mode(1920, 1080)); assert(ambleVdd::mode(2560, 1440));
  assert(!ambleVdd::mode(0, 0)); assert(!ambleVdd::mode(1920, 720)); assert(!ambleVdd::mode(800, 600));
  assert(ambleVdd::parentMatches(L"SWD\\AMBLEVDD\\{123}", L"swd\\AmbleVdd\\{123}"));
  assert(!ambleVdd::parentMatches(L"SWD\\AMBLEVDD\\{123}", L"SWD\\AMBLEVDD\\{124}"));
  assert(!ambleVdd::parentMatches(L"SWD\\AMBLEVDD\\{123}suffix", L"SWD\\AMBLEVDD\\{123}"));
  assert(!ambleVdd::parentMatches(L"", L""));
  assert(descriptor(L"O:BAG:BAD:P(A;;GA;;;BA)(A;;GA;;;SY)(A;;GRGX;;;BU)"));
  assert(!descriptor(L"O:BAG:BAD:P(A;;GA;;;BA)(A;;GA;;;WD)"));
  assert(!descriptor(L"O:BAG:BAD:P(A;;GA;;;BA)(A;;GW;;;AU)"));
  assert(!descriptor(L"O:BAG:BAD:NO_ACCESS_CONTROL"));
  assert(!ambleVdd::sha256(L"Z:\\amble-file-that-does-not-exist", ambleVdd::hashes[0]));
  assert(!ambleVdd::x64(L"Z:\\amble-file-that-does-not-exist"));
  BY_HANDLE_FILE_INFORMATION a = {}, b = {};
  a.dwVolumeSerialNumber = b.dwVolumeSerialNumber = 7;
  a.nFileIndexLow = b.nFileIndexLow = 12;
  assert(ambleVdd::sameFile(a, b));
  b.dwVolumeSerialNumber = 8; assert(!ambleVdd::sameFile(a, b));
  b = a; b.nFileIndexLow = 13; assert(!ambleVdd::sameFile(a, b));
  b = a; b.nFileIndexHigh = 1; assert(!ambleVdd::sameFile(a, b));
  a = {}; a.nNumberOfLinks = 1;
  assert(ambleVdd::replaceableFile(a, true));
  assert(!ambleVdd::replaceableFile(a, false));
  a.nNumberOfLinks = 2; assert(!ambleVdd::replaceableFile(a, true));
  a.nNumberOfLinks = 0; assert(!ambleVdd::replaceableFile(a, true));
  a.nNumberOfLinks = 1; a.dwFileAttributes = FILE_ATTRIBUTE_REPARSE_POINT;
  assert(!ambleVdd::replaceableFile(a, true));
  a.dwFileAttributes = FILE_ATTRIBUTE_DIRECTORY; assert(!ambleVdd::replaceableFile(a, true));
  std::vector<Target> empty;
  assert(targets(empty, emptySizes, emptyQuery) && empty.empty());
  assert(!targets(empty, deniedSizes, emptyQuery));
  assert(!targets(empty, emptySizes, failedQuery));
  assert(!targets(empty, emptySizes, oversizedQuery));
  auto fakeSet = reinterpret_cast<HDEVINFO>(static_cast<UINT_PTR>(1));
  assert(monitorSetEmpty(fakeSet, emptyInterfaces));
  assert(!monitorSetEmpty(INVALID_HANDLE_VALUE, emptyInterfaces));
  assert(!monitorSetEmpty(fakeSet, deniedInterfaces));
  assert(!monitorSetEmpty(fakeSet, presentInterface));
  assert(targets(empty, onePathSizes, stalePathQuery, unnamedInfo, absentMonitors) && empty.empty());
  assert(!targets(empty, onePathSizes, stalePathQuery, unnamedInfo, presentOrUnknownMonitors));
  assert(!targets(empty, onePathSizes, physicalPathQuery, unnamedInfo, absentMonitors));
  assert(!targets(empty, onePathSizes, stalePathQuery, deniedInfo, absentMonitors));
  assert(!targets(empty, onePathSizes, failedQuery, unnamedInfo, absentMonitors));
  Target original;
  original.interfacePath = L"existing-monitor"; original.source = L"existing-source";
  original.mode.dmPelsWidth = 3440; original.mode.dmPelsHeight = 1440;
  original.mode.dmDisplayFrequency = 60;
  Target added = original; added.interfacePath = L"owned-monitor"; added.source = L"owned-source";
  assert(sameLayout({}, {}));
  assert(sameLayout({}, {added}));
  assert(sameLayout({original}, {original, added}));
  assert(!sameLayout({original}, {}));
  assert(!sameLayout({original}, {added}));
  auto changed = original; changed.mode.dmPosition.x = 1;
  assert(!sameLayout({original}, {changed}));
  changed = original; changed.mode.dmPelsWidth = 1920;
  assert(!sameLayout({original}, {changed}));
  changed = original; changed.mode.dmDisplayFrequency = 30;
  assert(!sameLayout({original}, {changed}));
  puts("47 VDD policy checks passed (including zero-capacity Windows behavior, absent monitor proof and denials)");
}
