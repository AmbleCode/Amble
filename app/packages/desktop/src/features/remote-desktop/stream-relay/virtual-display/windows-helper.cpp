// Amble controller for its separate, owner-bound IddCx driver fork.
// Interface definitions adapted from RustDeskIddDriver
// under MS-PL; see windows-driver-source/LICENSE in this directory.
// This process owns one connector. It never changes the global display count.
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <setupapi.h>
#include <cfgmgr32.h>
#include <objbase.h>
#include <winioctl.h>
#include "windows-driver-source/RustDeskIddDriver/Public.h"
#include <initguid.h>
#include <devpkey.h>
#include <ntddvdeo.h>
#include <algorithm>
#include <cstdio>
#include <cwchar>
#include <string>
#include <vector>

#pragma comment(lib, "setupapi.lib")
#pragma comment(lib, "cfgmgr32.lib")
#pragma comment(lib, "ole32.lib")
#pragma comment(lib, "user32.lib")
#pragma comment(lib, "uuid.lib")

static const GUID driverInterface = {0x48e6ddf0, 0x9fdc, 0x44fa,
  {0x9d, 0xd7, 0x21, 0x10, 0x60, 0xdf, 0x23, 0x44}};
static const GUID monitorInterface = GUID_DEVINTERFACE_MONITOR;
static constexpr DWORD plugIn = IOCTL_AMBLE_IDD_PLUG_IN;
static constexpr DWORD plugOutOwned = IOCTL_AMBLE_IDD_PLUG_OUT_OWNED;
static constexpr DWORD updateModeOwned = IOCTL_AMBLE_IDD_UPDATE_MODE_OWNED;
using PlugIn = CtlPlugIn;
using PlugOutOwned = CtlPlugOutOwned;
using MonitorModeOwned = CtlOwnedMonitorModes;

static std::wstring lower(std::wstring value) {
  std::transform(value.begin(), value.end(), value.begin(), towlower);
  return value;
}

static bool isAmbleDevice(HDEVINFO set, SP_DEVINFO_DATA* device) {
  wchar_t service[128] = {};
  if (!SetupDiGetDeviceRegistryPropertyW(set, device, SPDRP_SERVICE, nullptr,
      reinterpret_cast<PBYTE>(service), sizeof(service), nullptr) ||
      _wcsicmp(service, L"WUDFRd") != 0) return false;
  // UMDF uses WUDFRd as the associated service. Require this fork's distinct
  // root hardware ID as well as its independent device interface.
  wchar_t ids[256] = {};
  DWORD bytes = 0;
  if (!SetupDiGetDeviceRegistryPropertyW(set, device, SPDRP_HARDWAREID, nullptr,
      reinterpret_cast<PBYTE>(ids), sizeof(ids), &bytes) ||
      bytes < 2 * sizeof(wchar_t) || bytes > sizeof(ids)) return false;
  const size_t count = bytes / sizeof(wchar_t);
  if (ids[count - 1] != L'\0') return false;
  for (size_t i = 0; i < count && ids[i] != L'\0';) {
    const size_t length = wcsnlen_s(ids + i, count - i);
    if (length == count - i) return false;
    if (_wcsicmp(ids + i, L"Root\\AmbleVirtualIdd") == 0) return true;
    i += length + 1;
  }
  return false;
}

static HANDLE openDriver() {
  HDEVINFO set = SetupDiGetClassDevsW(&driverInterface, nullptr, nullptr, DIGCF_PRESENT | DIGCF_DEVICEINTERFACE);
  if (set == INVALID_HANDLE_VALUE) return INVALID_HANDLE_VALUE;
  SP_DEVICE_INTERFACE_DATA data = {sizeof(data)};
  HANDLE handle = INVALID_HANDLE_VALUE;
  if (SetupDiEnumDeviceInterfaces(set, nullptr, &driverInterface, 0, &data)) {
    DWORD length = 0;
    SetupDiGetDeviceInterfaceDetailW(set, &data, nullptr, 0, &length, nullptr);
    std::vector<BYTE> storage(length);
    auto* detail = reinterpret_cast<SP_DEVICE_INTERFACE_DETAIL_DATA_W*>(storage.data());
    detail->cbSize = sizeof(*detail);
    SP_DEVINFO_DATA device = {sizeof(device)};
    if (SetupDiGetDeviceInterfaceDetailW(set, &data, detail, length, nullptr, &device)) {
      if (isAmbleDevice(set, &device)) {
        handle = CreateFileW(detail->DevicePath, GENERIC_READ | GENERIC_WRITE,
          FILE_SHARE_READ | FILE_SHARE_WRITE, nullptr, OPEN_EXISTING, FILE_ATTRIBUTE_NORMAL, nullptr);
      }
    }
  }
  SetupDiDestroyDeviceInfoList(set);
  return handle;
}

static bool io(HANDLE driver, DWORD code, void* payload, DWORD size) {
  DWORD returned = 0;
  // The pinned driver completes its WDF request with NTSTATUS and no output.
  return DeviceIoControl(driver, code, payload, size, nullptr, 0, &returned, nullptr) != 0;
}

// Find the exact active target whose PnP monitor has our generated ContainerId.
// This comparison proves the PnP-to-capture mapping. The driver independently
// checks the originating file and ContainerId atomically before removal.
static bool ownedTarget(const GUID& owner, DISPLAYCONFIG_PATH_INFO* found) {
  UINT32 pathsCount = 0, modesCount = 0;
  if (GetDisplayConfigBufferSizes(QDC_ONLY_ACTIVE_PATHS, &pathsCount, &modesCount) != ERROR_SUCCESS)
    return false;
  std::vector<DISPLAYCONFIG_PATH_INFO> paths(pathsCount);
  std::vector<DISPLAYCONFIG_MODE_INFO> modes(modesCount);
  if (QueryDisplayConfig(QDC_ONLY_ACTIVE_PATHS, &pathsCount, paths.data(), &modesCount,
      modes.data(), nullptr) != ERROR_SUCCESS) return false;
  HDEVINFO set = SetupDiGetClassDevsW(&monitorInterface, nullptr, nullptr,
    DIGCF_PRESENT | DIGCF_DEVICEINTERFACE);
  if (set == INVALID_HANDLE_VALUE) return false;
  bool matched = false;
  for (UINT32 p = 0; p < pathsCount && !matched; ++p) {
    DISPLAYCONFIG_TARGET_DEVICE_NAME target = {};
    target.header.type = DISPLAYCONFIG_DEVICE_INFO_GET_TARGET_NAME;
    target.header.size = sizeof(target);
    target.header.adapterId = paths[p].targetInfo.adapterId;
    target.header.id = paths[p].targetInfo.id;
    if (DisplayConfigGetDeviceInfo(&target.header) != ERROR_SUCCESS) continue;
    const auto targetPath = lower(target.monitorDevicePath);
    if (targetPath.empty()) continue;
    for (DWORD i = 0;; ++i) {
      SP_DEVICE_INTERFACE_DATA data = {sizeof(data)};
      if (!SetupDiEnumDeviceInterfaces(set, nullptr, &monitorInterface, i, &data)) break;
      DWORD length = 0;
      SetupDiGetDeviceInterfaceDetailW(set, &data, nullptr, 0, &length, nullptr);
      std::vector<BYTE> storage(length);
      auto* detail = reinterpret_cast<SP_DEVICE_INTERFACE_DETAIL_DATA_W*>(storage.data());
      detail->cbSize = sizeof(*detail);
      SP_DEVINFO_DATA device = {sizeof(device)};
      if (!SetupDiGetDeviceInterfaceDetailW(set, &data, detail, length, nullptr, &device)) continue;
      if (lower(detail->DevicePath) != targetPath) continue;
      DEVPROPTYPE type = 0;
      GUID actual = {};
      DWORD bytes = 0;
      if (SetupDiGetDevicePropertyW(set, &device, &DEVPKEY_Device_ContainerId,
          &type, reinterpret_cast<PBYTE>(&actual), sizeof(actual), &bytes, 0)
          && type == DEVPROP_TYPE_GUID && bytes == sizeof(actual)
          && IsEqualGUID(actual, owner)) {
        *found = paths[p];
        matched = true;
      }
      break;
    }
  }
  SetupDiDestroyDeviceInfoList(set);
  return matched;
}

// Chromium/Electron DisplayInfo uses PersistentHash("LUID-low/LUID-high/target-id").
// The stable hash is SuperFastHash; this implementation is derived from
// Chromium's base/third_party/superfasthash, Copyright (c) 2010, Paul Hsieh.
// Its BSD-3-Clause notice is retained in
// ../../../../../../../legal/licenses/superfasthash-BSD-3-Clause.txt.
static UINT32 persistentHash(const std::string& text) {
  const auto* data = reinterpret_cast<const unsigned char*>(text.data());
  int length = static_cast<int>(text.size());
  UINT32 hash = static_cast<UINT32>(length), temp = 0;
  int blocks = length >> 2;
  for (; blocks > 0; --blocks) {
    hash += static_cast<UINT32>(data[0] | (data[1] << 8));
    temp = (static_cast<UINT32>(data[2] | (data[3] << 8)) << 11) ^ hash;
    hash = (hash << 16) ^ temp;
    data += 4;
    hash += hash >> 11;
  }
  switch (length & 3) {
    case 3: hash += data[0] | (data[1] << 8); hash ^= hash << 16;
      hash ^= static_cast<UINT32>(data[2]) << 18; hash += hash >> 11; break;
    case 2: hash += data[0] | (data[1] << 8); hash ^= hash << 11;
      hash += hash >> 17; break;
    case 1: hash += data[0]; hash ^= hash << 10; hash += hash >> 1; break;
  }
  hash ^= hash << 3;
  hash += hash >> 5;
  hash ^= hash << 4;
  hash += hash >> 17;
  hash ^= hash << 25;
  hash += hash >> 6;
  return hash;
}

static UINT32 electronId(const DISPLAYCONFIG_PATH_INFO& path) {
  char value[96];
  snprintf(value, sizeof(value), "%lu/%li/%u", path.targetInfo.adapterId.LowPart,
    path.targetInfo.adapterId.HighPart, path.targetInfo.id);
  return persistentHash(value);
}

int wmain(int argc, wchar_t** argv) {
  if (argc != 2 && argc != 3) return 2;
  HANDLE driver = openDriver();
  if (argc == 2 && wcscmp(argv[1], L"--probe") == 0) {
    puts(driver == INVALID_HANDLE_VALUE ? "setup-required" : "supported");
    if (driver != INVALID_HANDLE_VALUE) CloseHandle(driver);
    return 0;
  }
  if (argc != 3 || driver == INVALID_HANDLE_VALUE) return 3;
  wchar_t* end = nullptr;
  const unsigned long width = wcstoul(argv[1], &end, 10);
  if (!end || *end) return 4;
  const unsigned long height = wcstoul(argv[2], &end, 10);
  if (!end || *end) return 4;
  if (!((width == 1280 && height == 720) || (width == 1920 && height == 1080)
      || (width == 2560 && height == 1440))) return 4;
  GUID owner = {};
  if (CoCreateGuid(&owner) != S_OK) return 5;
  int index = -1;
  for (UINT i = 0; i < 1; ++i) {
    PlugIn request = {i, 2, owner};
    if (io(driver, plugIn, &request, sizeof(request))) { index = static_cast<int>(i); break; }
  }
  if (index < 0) return 6;
  MonitorModeOwned mode = {};
  mode.ConnectorIndex = static_cast<UINT>(index);
  mode.ContainerId = owner;
  mode.ModeCount = 1;
  mode.Modes[0] = {width, height, 60};
  DISPLAYCONFIG_PATH_INFO target = {};
  bool ready = io(driver, updateModeOwned, &mode, sizeof(mode));
  for (int i = 0; i < 25 && ready; ++i) {
    if (ownedTarget(owner, &target)) break;
    Sleep(200);
  }
  ready = ready && ownedTarget(owner, &target);
  if (ready) {
    printf("display:%u\n", electronId(target));
    fflush(stdout);
    // Stdin belongs to Electron. Closing its pipe retires only this monitor.
    char byte;
    while (fread(&byte, 1, 1, stdin) == 1) {}
  }
  // The driver compares this token and originating file handle atomically.
  // Cleanup remains safe even when PnP enumeration never exposed the display.
  PlugOutOwned request = {static_cast<UINT>(index), owner};
  io(driver, plugOutOwned, &request, sizeof(request));
  CloseHandle(driver);
  return ready ? 0 : 7;
}
