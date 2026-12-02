// VDD 25.7.23 is reused unchanged under MIT; see VirtualDrivers-LICENSE.txt.
// These pins admit one reviewed UMDF package, not arbitrary trusted drivers.
#pragma once
#include "windows-package-trust.h"
#include <knownfolders.h>
#include <setupapi.h>
#include <algorithm>
#include "custom-size-policy.h"
#pragma comment(lib, "bcrypt.lib")
#pragma comment(lib, "setupapi.lib")

namespace ambleVdd {
constexpr const wchar_t* names[] = {L"MttVDD.inf", L"MttVDD.dll", L"mttvdd.cat"};
constexpr const wchar_t* hashes[] = {
  L"550D211FE481E74DFE3F9D724ED78BE48B3A9113405965D683D9373E8D672F5D",
  L"C9CA837F57A98FBD43BC416A7F535A95843626E7759EAF85CF0CD7CE334DBB05",
  L"08A0093FC9B2E32B287A6F8A77CA4DE0A31830D29FC33D2B13A918DC859468F6"
};
inline bool mode(unsigned long w, unsigned long h) {
  return w <= UINT32_MAX && h <= UINT32_MAX && ambleCustomDisplaySize(static_cast<uint32_t>(w), static_cast<uint32_t>(h));
}
inline bool replaceableFile(const BY_HANDLE_FILE_INFORMATION& info, bool protectedAcl) {
  return protectedAcl && info.nNumberOfLinks == 1 &&
    !(info.dwFileAttributes & (FILE_ATTRIBUTE_DIRECTORY | FILE_ATTRIBUTE_REPARSE_POINT));
}
inline bool sha256(const std::wstring& path, const wchar_t* expected) {
  BCRYPT_ALG_HANDLE algorithm = nullptr;
  BCRYPT_HASH_HANDLE hash = nullptr;
  HANDLE file = INVALID_HANDLE_VALUE;
  bool valid = false;
  if (BCryptOpenAlgorithmProvider(&algorithm, BCRYPT_SHA256_ALGORITHM, nullptr, 0) < 0)
    return false;
  if (BCryptCreateHash(algorithm, &hash, nullptr, 0, nullptr, 0, 0) >= 0) {
    file = CreateFileW(path.c_str(), GENERIC_READ, FILE_SHARE_READ, nullptr,
      OPEN_EXISTING, FILE_FLAG_OPEN_REPARSE_POINT, nullptr);
    valid = file != INVALID_HANDLE_VALUE;
    BYTE buffer[16384], digest[32];
    while (valid) {
      DWORD bytes = 0;
      if (!ReadFile(file, buffer, sizeof(buffer), &bytes, nullptr)) { valid = false; break; }
      if (!bytes) break;
      valid = BCryptHashData(hash, buffer, bytes, 0) >= 0;
    }
    if (valid) valid = BCryptFinishHash(hash, digest, sizeof(digest), 0) >= 0;
    std::wstring hex;
    constexpr wchar_t digits[] = L"0123456789ABCDEF";
    if (valid) for (BYTE b : digest) { hex += digits[b >> 4]; hex += digits[b & 15]; }
    valid = valid && hex == expected;
  }
  if (file != INVALID_HANDLE_VALUE) CloseHandle(file);
  if (hash) BCryptDestroyHash(hash);
  BCryptCloseAlgorithmProvider(algorithm, 0);
  return valid;
}
inline bool x64(const std::wstring& path) {
  HANDLE file = CreateFileW(path.c_str(), GENERIC_READ, FILE_SHARE_READ, nullptr,
    OPEN_EXISTING, FILE_FLAG_OPEN_REPARSE_POINT, nullptr);
  if (file == INVALID_HANDLE_VALUE) return false;
  IMAGE_DOS_HEADER dos = {}; DWORD read = 0;
  bool valid = ReadFile(file, &dos, sizeof(dos), &read, nullptr) && read == sizeof(dos) &&
    dos.e_magic == IMAGE_DOS_SIGNATURE && dos.e_lfanew >= sizeof(dos) && dos.e_lfanew < 1048576;
  DWORD signature = 0; IMAGE_FILE_HEADER pe = {};
  if (valid) valid = SetFilePointer(file, dos.e_lfanew, nullptr, FILE_BEGIN) != INVALID_SET_FILE_POINTER &&
    ReadFile(file, &signature, sizeof(signature), &read, nullptr) && read == sizeof(signature) &&
    signature == IMAGE_NT_SIGNATURE && ReadFile(file, &pe, sizeof(pe), &read, nullptr) &&
    read == sizeof(pe) && pe.Machine == IMAGE_FILE_MACHINE_AMD64;
  CloseHandle(file);
  return valid;
}
inline bool package(const std::wstring& directory, const std::wstring& root,
    amblePackageTrust::Locks& locks) {
  for (size_t i = 0; i < 3; ++i) {
    const auto file = directory + L"\\" + names[i];
    if (!amblePackageTrust::protectedFile(file, root, locks) || !sha256(file, hashes[i])) return false;
  }
  // Trust the exact reviewed upstream UMDF catalog under Authenticode policy.
  // Its exact INF/DLL membership is also hash-pinned and enforced by Windows
  // SetupCopyOEMInf/PnP. This does not alter the fork's Microsoft/WHQL policy.
  return x64(directory + L"\\MttVDD.dll") &&
    amblePackageTrust::signedFile(directory + L"\\mttvdd.cat", false);
}
// PnP hard-links DIRID 12 UMDF DLLs into System32. A link has the same file ACL;
// verify both protected paths and the same file identity, and hold non-write/
// non-delete-shared handles. Do not weaken the fork or source-package policy.
inline HANDLE lockSystemDll(const std::wstring& path, const std::wstring& root,
    amblePackageTrust::Locks& locks, BY_HANDLE_FILE_INFORMATION& info) {
  if (!amblePackageTrust::below(path, root) || path.find(L"..") != std::wstring::npos ||
      path.find(L'/') != std::wstring::npos || path.find(L':', 2) != std::wstring::npos) return INVALID_HANDLE_VALUE;
  if (!amblePackageTrust::lockPath(path.substr(0, 3), true, false, locks)) return INVALID_HANDLE_VALUE;
  for (size_t end = path.find(L'\\', 3); end != std::wstring::npos; end = path.find(L'\\', end + 1)) {
    const auto parent = path.substr(0, end);
    const bool protectedParent = _wcsicmp(parent.c_str(), root.c_str()) == 0 || amblePackageTrust::below(parent, root);
    if (!amblePackageTrust::lockPath(parent, true, protectedParent, locks)) return INVALID_HANDLE_VALUE;
  }
  HANDLE file = CreateFileW(path.c_str(), GENERIC_READ | READ_CONTROL, FILE_SHARE_READ, nullptr,
    OPEN_EXISTING, FILE_FLAG_OPEN_REPARSE_POINT, nullptr);
  if (file == INVALID_HANDLE_VALUE) return file;
  if (!GetFileInformationByHandle(file, &info) ||
      (info.dwFileAttributes & (FILE_ATTRIBUTE_DIRECTORY | FILE_ATTRIBUTE_REPARSE_POINT)) ||
      info.nNumberOfLinks < 1 || info.nNumberOfLinks > 2 || !amblePackageTrust::protectedAcl(file)) {
    CloseHandle(file); return INVALID_HANDLE_VALUE;
  }
  locks.handles.push_back(file); return file;
}
inline bool sameFile(const BY_HANDLE_FILE_INFORMATION& a, const BY_HANDLE_FILE_INFORMATION& b) {
  return a.dwVolumeSerialNumber == b.dwVolumeSerialNumber && a.nFileIndexHigh == b.nFileIndexHigh &&
    a.nFileIndexLow == b.nFileIndexLow;
}
inline bool installedPackage(const std::wstring& directory, amblePackageTrust::Locks& locks) {
  const auto windows = amblePackageTrust::folder(FOLDERID_Windows);
  if (!amblePackageTrust::below(directory, windows + L"\\System32\\DriverStore\\FileRepository")) return false;
  for (size_t i : {size_t(0), size_t(2)}) {
    const auto file = directory + L"\\" + names[i];
    if (!amblePackageTrust::protectedFile(file, windows, locks) || !sha256(file, hashes[i])) return false;
  }
  const auto dll = directory + L"\\MttVDD.dll";
  BY_HANDLE_FILE_INFORMATION stored = {}, alias = {};
  if (lockSystemDll(dll, windows, locks, stored) == INVALID_HANDLE_VALUE || !sha256(dll, hashes[1])) return false;
  if (stored.nNumberOfLinks == 2 &&
      (lockSystemDll(windows + L"\\System32\\drivers\\UMDF\\MttVDD.dll", windows, locks, alias) == INVALID_HANDLE_VALUE ||
       alias.nNumberOfLinks != 2 || !sameFile(stored, alias))) return false;
  return x64(dll) && amblePackageTrust::signedFile(directory + L"\\mttvdd.cat", false);
}
inline std::wstring installed(const std::wstring& sourceInf) {
  wchar_t path[32768] = {};
  if (SetupGetInfDriverStoreLocationW(sourceInf.c_str(), nullptr, nullptr, path, 32768, nullptr)) return path;
  // A staged copy at Amble's install path is not necessarily the original INF
  // path recorded by Windows. Resolve the published OEM INF by its exact hash,
  // not by a machine-specific oem number, provider label or registry guess.
  const auto infRoot = amblePackageTrust::folder(FOLDERID_Windows) + L"\\INF\\";
  WIN32_FIND_DATAW entry = {};
  HANDLE find = FindFirstFileW((infRoot + L"oem*.inf").c_str(), &entry);
  if (find == INVALID_HANDLE_VALUE) return {};
  std::wstring result;
  do {
    if (entry.dwFileAttributes & (FILE_ATTRIBUTE_DIRECTORY | FILE_ATTRIBUTE_REPARSE_POINT)) continue;
    if (entry.nFileSizeHigh || entry.nFileSizeLow != 4132) continue;
    const auto candidate = infRoot + entry.cFileName;
    if (sha256(candidate, hashes[0]) &&
        SetupGetInfDriverStoreLocationW(candidate.c_str(), nullptr, nullptr, path, 32768, nullptr)) {
      result = path; break;
    }
  } while (FindNextFileW(find, &entry));
  FindClose(find);
  return result;
}
inline std::wstring published(const std::wstring& inf) {
  wchar_t path[32768] = {};
  if (!SetupGetInfPublishedNameW(inf.c_str(), path, 32768, nullptr)) return {};
  std::wstring value(path);
  const auto slash = value.find_last_of(L'\\');
  return slash == std::wstring::npos ? value : value.substr(slash + 1);
}
inline bool parentMatches(const std::wstring& actual, const std::wstring& owned) {
  return !owned.empty() && _wcsicmp(actual.c_str(), owned.c_str()) == 0;
}
} // namespace ambleVdd
