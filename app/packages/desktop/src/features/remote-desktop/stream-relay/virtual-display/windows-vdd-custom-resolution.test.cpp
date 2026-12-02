#include "windows-vdd-custom-resolution.h"
#include <cassert>
#include <cstdio>
int main() {
  using namespace ambleVddCustom;
  const std::string before = "<?xml version='1.0' encoding='utf-8'?>\n<vdd_settings><monitors><count>1</count></monitors><global><g_refresh_rate>60</g_refresh_rate></global><resolutions><resolution><width>1920</width><height>1080</height><refresh_rate>60</refresh_rate></resolution></resolutions><options><HardwareCursor>true</HardwareCursor></options></vdd_settings>";
  std::string after;
  assert(prepare(before, 390, 844, after));
  assert(after.find("<width>390</width><height>844</height>") != std::string::npos);
  assert(after.find("<monitors><count>1</count></monitors>") != std::string::npos);
  assert(after.find("<HardwareCursor>true</HardwareCursor>") != std::string::npos);
  assert(after.find("<width>1920</width><height>1080</height>") != std::string::npos);
  std::string again;
  assert(prepare(after, 390, 844, again) && again == after);
  assert(prepare(before, 1080, 2400, after));
  assert(prepare(before, 3840, 2160, after));
  for (DWORD hz : {30u, 75u, 120u, 144u, 240u}) {
    assert(prepare(before, 1920, 1080, after, hz));
    assert(after.find("<refresh_rate>" + std::to_string(hz) + "</refresh_rate>") != std::string::npos);
    assert(after.find("<HardwareCursor>true</HardwareCursor>") != std::string::npos);
    assert(prepare(after, 1920, 1080, again, hz) && again == after);
  }
  assert(!prepare(before, 390, 844, after, 29));
  assert(!prepare(before, 390, 844, after, 241));
  assert(!prepare(before, 319, 844, after));
  assert(!prepare(before, 390, 199, after));
  assert(!prepare(before, 7680, 7680, after));
  assert(!prepare("<!DOCTYPE vdd_settings [<!ENTITY x SYSTEM 'file:///C:/Windows/win.ini'>]>" + before, 390, 844, after));
  assert(!prepare("<vdd_settings><resolutions></resolutions></vdd_settings>", 390, 844, after));
  assert(!prepare("<vdd_settings><resolutions><resolution><width>1920</width><width>1440</width><height>1080</height></resolution></resolutions></vdd_settings>", 390, 844, after));
  assert(!prepare("<vdd_settings><resolutions><resolution><width>1920</width><height>1080</height></resolution></resolutions><resolutions/></vdd_settings>", 390, 844, after));
  assert(!prepare(std::string(maxBytes + 1, 'x'), 390, 844, after));
  std::string many = "<vdd_settings><global><g_refresh_rate>60</g_refresh_rate></global><resolutions>";
  for (size_t i = 0; i < maxModes; ++i) many += "<resolution><width>1920</width><height>1080</height><refresh_rate>60</refresh_rate></resolution>";
  many += "</resolutions></vdd_settings>";
  assert(!prepare(many, 390, 844, after));
  assert(prepare(many, 1920, 1080, after) && after == many);
  Catalog full; assert(parse(many, full) && !hasCapacity(full));
  Catalog tight;
  tight.globalRates.insert(60);
  for (size_t i = 0; i < maxModes - 1; ++i) tight.resolutions.push_back({1920, 1080, {60}});
  assert(hasCapacity(tight) && !hasCapacity(tight, true));
  assert(ambleCustomDisplaySize(393, 852));
  assert(ambleCustomDisplaySize(1440, 3200));
  assert(!ambleCustomDisplaySize(UINT32_MAX, UINT32_MAX));
  wchar_t temporary[MAX_PATH] = {}, target[MAX_PATH] = {};
  assert(GetTempPathW(MAX_PATH, temporary) && GetTempFileNameW(temporary, L"lyc", 0, target));
  HANDLE file = CreateFileW(target, GENERIC_WRITE, 0, nullptr, OPEN_EXISTING, FILE_ATTRIBUTE_NORMAL, nullptr);
  DWORD written = 0;
  assert(file != INVALID_HANDLE_VALUE && WriteFile(file, before.data(), static_cast<DWORD>(before.size()), &written, nullptr));
  CloseHandle(file);
  {
    amblePackageTrust::Locks locks; std::string bytes;
    assert(!readProtected(target, locks, bytes)); // Never accept a user-writable catalog as SYSTEM write authority.
  }
  assert(DeleteFileW(target));
  puts("Custom resolution policy and catalog tests pass; no native displays or driver settings changed.");
}
