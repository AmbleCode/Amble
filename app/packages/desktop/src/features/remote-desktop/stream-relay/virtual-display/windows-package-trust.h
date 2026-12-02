// Windows-only package/setup admission. No installation or trust-store mutation.
#pragma once
#include <windows.h>
#include <wintrust.h>
#include <softpub.h>
#include <mscat.h>
#include <wincrypt.h>
#include <aclapi.h>
#include <shlobj.h>
#include <sddl.h>
#include <bcrypt.h>
#include <string>
#include <vector>
#include <cwchar>
#include <cstring>

#pragma comment(lib, "wintrust.lib")
#pragma comment(lib, "crypt32.lib")
#pragma comment(lib, "advapi32.lib")
#pragma comment(lib, "shell32.lib")
#pragma comment(lib, "ole32.lib")
#pragma comment(lib, "uuid.lib") // Known-folder GUIDs when this header is used without INITGUID.

namespace amblePackageTrust {
struct Locks {
  std::vector<HANDLE> handles;
  ~Locks() { for (HANDLE value : handles) CloseHandle(value); }
  Locks() = default;
  Locks(const Locks&) = delete;
  Locks& operator=(const Locks&) = delete;
};

inline bool below(const std::wstring& path, const std::wstring& root) {
  return path.size() > root.size() && path[root.size()] == L'\\' &&
    _wcsnicmp(path.c_str(), root.c_str(), root.size()) == 0;
}

inline std::wstring folder(REFKNOWNFOLDERID id) {
  PWSTR value = nullptr;
  if (FAILED(SHGetKnownFolderPath(id, KF_FLAG_DEFAULT, nullptr, &value))) return {};
  std::wstring result(value);
  CoTaskMemFree(value);
  return result;
}

inline bool privilegedSid(PSID sid) {
  // Administrators, SYSTEM and the Windows servicing identity only.
  if (IsWellKnownSid(sid, WinBuiltinAdministratorsSid) ||
      IsWellKnownSid(sid, WinLocalSystemSid)) return true;
  PSID installer = nullptr;
  if (!ConvertStringSidToSidW(
      L"S-1-5-80-956008885-3418522649-1831038044-1853292631-2271478464",
      &installer)) return false;
  const bool result = EqualSid(sid, installer) != FALSE;
  LocalFree(installer);
  return result;
}

inline bool protectedDescriptor(PSECURITY_DESCRIPTOR descriptor) {
  PSID owner = nullptr;
  PACL acl = nullptr;
  BOOL present = FALSE, defaulted = FALSE;
  if (!GetSecurityDescriptorOwner(descriptor, &owner, &defaulted) ||
      !GetSecurityDescriptorDacl(descriptor, &present, &acl, &defaulted) || !present) return false;
  bool allowed = owner && privilegedSid(owner) && acl;
  constexpr DWORD writes = GENERIC_ALL | GENERIC_WRITE | MAXIMUM_ALLOWED |
    WRITE_DAC | WRITE_OWNER | DELETE | FILE_WRITE_DATA | FILE_APPEND_DATA |
    FILE_WRITE_EA | FILE_WRITE_ATTRIBUTES | FILE_DELETE_CHILD;
  for (DWORD i = 0; allowed && i < acl->AceCount; ++i) {
    void* raw = nullptr;
    if (!GetAce(acl, i, &raw)) { allowed = false; break; }
    const auto* header = static_cast<ACE_HEADER*>(raw);
    if (header->AceFlags & INHERIT_ONLY_ACE) continue;
    if (header->AceType == ACCESS_DENIED_ACE_TYPE) continue;
    // Object/callback ACEs require a richer policy; do not guess their effect.
    if (header->AceType != ACCESS_ALLOWED_ACE_TYPE) { allowed = false; break; }
    auto* ace = static_cast<ACCESS_ALLOWED_ACE*>(raw);
    if ((ace->Mask & writes) && !privilegedSid(&ace->SidStart)) allowed = false;
  }
  return allowed;
}

inline bool protectedAcl(HANDLE handle) {
  PSECURITY_DESCRIPTOR descriptor = nullptr;
  if (GetSecurityInfo(handle, SE_FILE_OBJECT,
      OWNER_SECURITY_INFORMATION | DACL_SECURITY_INFORMATION,
      nullptr, nullptr, nullptr, nullptr, &descriptor) != ERROR_SUCCESS) return false;
  const bool allowed = protectedDescriptor(descriptor);
  if (descriptor) LocalFree(descriptor);
  return allowed;
}

inline bool sameBytes(const std::wstring& left, const std::wstring& right) {
  HANDLE a = CreateFileW(left.c_str(), GENERIC_READ, FILE_SHARE_READ, nullptr,
    OPEN_EXISTING, FILE_FLAG_OPEN_REPARSE_POINT, nullptr);
  HANDLE b = CreateFileW(right.c_str(), GENERIC_READ, FILE_SHARE_READ, nullptr,
    OPEN_EXISTING, FILE_FLAG_OPEN_REPARSE_POINT, nullptr);
  bool equal = a != INVALID_HANDLE_VALUE && b != INVALID_HANDLE_VALUE;
  BYTE first[4096], second[4096];
  while (equal) {
    DWORD sizeA = 0, sizeB = 0;
    if (!ReadFile(a, first, sizeof(first), &sizeA, nullptr) ||
        !ReadFile(b, second, sizeof(second), &sizeB, nullptr)) { equal = false; break; }
    if (sizeA != sizeB || memcmp(first, second, sizeA)) { equal = false; break; }
    if (!sizeA) break;
  }
  if (a != INVALID_HANDLE_VALUE) CloseHandle(a);
  if (b != INVALID_HANDLE_VALUE) CloseHandle(b);
  return equal;
}

inline bool lockPath(const std::wstring& path, bool directory, bool checkAcl, Locks& locks) {
  HANDLE handle = CreateFileW(path.c_str(), GENERIC_READ | READ_CONTROL,
    directory ? FILE_SHARE_READ | FILE_SHARE_WRITE : FILE_SHARE_READ,
    nullptr, OPEN_EXISTING, FILE_FLAG_OPEN_REPARSE_POINT |
      (directory ? FILE_FLAG_BACKUP_SEMANTICS : 0), nullptr);
  if (handle == INVALID_HANDLE_VALUE) return false;
  BY_HANDLE_FILE_INFORMATION info = {};
  const bool valid = GetFileInformationByHandle(handle, &info) &&
    !(info.dwFileAttributes & FILE_ATTRIBUTE_REPARSE_POINT) &&
    !!(info.dwFileAttributes & FILE_ATTRIBUTE_DIRECTORY) == directory &&
    (directory || info.nNumberOfLinks == 1) && (!checkAcl || protectedAcl(handle));
  if (!valid) { CloseHandle(handle); return false; }
  locks.handles.push_back(handle);
  return true;
}

inline bool protectedFile(const std::wstring& path, const std::wstring& root, Locks& locks) {
  if (root.empty() || !below(path, root) || path.find(L"/") != std::wstring::npos ||
      path.find(L"..") != std::wstring::npos || path.find(L':', 2) != std::wstring::npos ||
      path.size() < 4 || path[1] != L':' || path[2] != L'\\') return false;
  // Reject redirection at every ancestor, including the volume root. Hold
  // non-delete-shared handles through verification and the privileged action.
  if (!lockPath(path.substr(0, 3), true, false, locks)) return false;
  for (size_t end = path.find(L'\\', 3); end != std::wstring::npos;
       end = path.find(L'\\', end + 1)) {
    const auto parent = path.substr(0, end);
    const bool inRoot = _wcsicmp(parent.c_str(), root.c_str()) == 0 || below(parent, root);
    if (!lockPath(parent, true, inRoot, locks)) return false;
  }
  return lockPath(path, false, true, locks);
}

inline bool hardwarePublisher(PCCERT_CONTEXT cert) {
  if (!cert) return false;
  wchar_t name[256] = {};
  if (!CertGetNameStringW(cert, CERT_NAME_ATTR_TYPE, 0,
      const_cast<char*>(szOID_COMMON_NAME), name, 256) ||
      wcscmp(name, L"Microsoft Windows Hardware Compatibility Publisher") != 0) return false;
  DWORD bytes = 0;
  if (!CertGetEnhancedKeyUsage(cert, 0, nullptr, &bytes) || bytes > 65536) return false;
  std::vector<BYTE> storage(bytes);
  auto* usage = reinterpret_cast<PCERT_ENHKEY_USAGE>(storage.data());
  if (!CertGetEnhancedKeyUsage(cert, 0, usage, &bytes)) return false;
  for (DWORD i = 0; i < usage->cUsageIdentifier; ++i)
    if (strcmp(usage->rgpszUsageIdentifier[i], "1.3.6.1.4.1.311.10.3.5") == 0) return true;
  return false;
}

inline bool signerPolicy(HANDLE state, bool driver) {
  auto* data = WTHelperProvDataFromStateData(state);
  auto* signer = data ? WTHelperGetProvSignerFromChain(data, 0, FALSE, 0) : nullptr;
  if (!signer || !signer->pChainContext || signer->csCertChain < 2 ||
      !signer->pasCertChain[0].pCert) return false;
  if (!driver) return true; // Authenticode is sufficient for setup, never for a driver.
  if (!hardwarePublisher(signer->pasCertChain[0].pCert)) return false;
  CERT_CHAIN_POLICY_PARA parameters = {sizeof(parameters)};
  CERT_CHAIN_POLICY_STATUS status = {sizeof(status)};
  // Microsoft's built-in root policy, no test-root enabling flags. A trusted
  // local/self-signed root with a Microsoft-looking subject cannot satisfy it.
  return CertVerifyCertificateChainPolicy(CERT_CHAIN_POLICY_MICROSOFT_ROOT,
    signer->pChainContext, &parameters, &status) && status.dwError == 0;
}

inline bool verifyTrust(WINTRUST_DATA& data, bool driver) {
  GUID action = WINTRUST_ACTION_GENERIC_VERIFY_V2;
  data.cbStruct = sizeof(data);
  data.dwUIChoice = WTD_UI_NONE;
  data.fdwRevocationChecks = WTD_REVOKE_WHOLECHAIN;
  data.dwProvFlags = WTD_REVOCATION_CHECK_CHAIN_EXCLUDE_ROOT;
  data.dwStateAction = WTD_STATEACTION_VERIFY;
  const LONG result = WinVerifyTrust(nullptr, &action, &data);
  const bool trusted = result == ERROR_SUCCESS && signerPolicy(data.hWVTStateData, driver);
  data.dwStateAction = WTD_STATEACTION_CLOSE;
  WinVerifyTrust(nullptr, &action, &data);
  return trusted;
}

inline bool signedFile(const std::wstring& path, bool driver) {
  WINTRUST_FILE_INFO file = {sizeof(file)};
  file.pcwszFilePath = path.c_str();
  WINTRUST_DATA data = {};
  data.dwUnionChoice = WTD_CHOICE_FILE;
  data.pFile = &file;
  return verifyTrust(data, driver);
}

inline bool catalogMember(const std::wstring& catalog, const std::wstring& member) {
  HCATADMIN admin = nullptr;
  if (!CryptCATAdminAcquireContext2(&admin, nullptr, BCRYPT_SHA256_ALGORITHM, nullptr, 0))
    return false;
  HANDLE file = CreateFileW(member.c_str(), GENERIC_READ, FILE_SHARE_READ,
    nullptr, OPEN_EXISTING, FILE_ATTRIBUTE_NORMAL, nullptr);
  DWORD size = 0;
  bool valid = file != INVALID_HANDLE_VALUE &&
    CryptCATAdminCalcHashFromFileHandle2(admin, file, &size, nullptr, 0) && size <= 128;
  std::vector<BYTE> hash(size);
  if (valid) valid = CryptCATAdminCalcHashFromFileHandle2(admin, file, &size, hash.data(), 0) != FALSE;
  std::wstring tag;
  if (valid) {
    constexpr wchar_t hex[] = L"0123456789ABCDEF";
    for (BYTE byte : hash) { tag += hex[byte >> 4]; tag += hex[byte & 15]; }
    WINTRUST_CATALOG_INFO info = {sizeof(info)};
    info.pcwszCatalogFilePath = catalog.c_str();
    info.pcwszMemberTag = tag.c_str();
    info.pcwszMemberFilePath = member.c_str();
    info.hMemberFile = file;
    info.pbCalculatedFileHash = hash.data();
    info.cbCalculatedFileHash = size;
    info.hCatAdmin = admin;
    WINTRUST_DATA data = {};
    data.dwUnionChoice = WTD_CHOICE_CATALOG;
    data.pCatalog = &info;
    valid = verifyTrust(data, true);
  }
  if (file != INVALID_HANDLE_VALUE) CloseHandle(file);
  CryptCATAdminReleaseContext(admin, 0);
  return valid;
}

inline bool driverPackage(const std::wstring& inf) {
  const size_t separator = inf.find_last_of(L'\\');
  if (separator == std::wstring::npos) return false;
  const auto directory = inf.substr(0, separator + 1);
  return signedFile(directory + L"AmbleVirtualIdd.cat", true) &&
    catalogMember(directory + L"AmbleVirtualIdd.cat", inf) &&
    catalogMember(directory + L"AmbleVirtualIdd.cat", directory + L"AmbleVirtualIdd.dll");
}
} // namespace amblePackageTrust
