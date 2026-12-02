// Source-only ACL policy checks. No device is opened or changed by this test.
#define wmain ownerAccessEntryPoint
#include "windows-owner-access.cpp"
#undef wmain
#include <cassert>

int wmain() {
  using namespace amblePackageTrust;
  assert(below(L"C:\\Program Files\\Amble\\setup.exe", L"C:\\Program Files"));
  assert(!below(L"C:\\Program Files Evil\\setup.exe", L"C:\\Program Files"));
  assert(!below(L"C:\\Program Files", L"C:\\Program Files"));
  wchar_t badAction[] = L"--not-an-action";
  wchar_t name[] = L"fixture";
  wchar_t* invalid[] = {name, badAction};
  assert(ownerAccessEntryPoint(2, invalid) == 2);
  // An absent package never passes the Microsoft production policy.
  assert(!driverPackage(L"Z:\\amble-absent-package\\AmbleVirtualIdd.inf"));
  BYTE sidStorage[SECURITY_MAX_SID_SIZE] = {};
  DWORD sidBytes = sizeof(sidStorage);
  assert(CreateWellKnownSid(WinBuiltinAdministratorsSid, nullptr, sidStorage, &sidBytes));
  assert(privilegedSid(sidStorage));
  sidBytes = sizeof(sidStorage);
  assert(CreateWellKnownSid(WinAuthenticatedUserSid, nullptr, sidStorage, &sidBytes));
  assert(!privilegedSid(sidStorage));
  const auto descriptorAllowed = [](const wchar_t* text) {
    PSECURITY_DESCRIPTOR descriptor = nullptr;
    assert(ConvertStringSecurityDescriptorToSecurityDescriptorW(text,
      SDDL_REVISION_1, &descriptor, nullptr));
    const bool result = protectedDescriptor(descriptor);
    LocalFree(descriptor);
    return result;
  };
  assert(descriptorAllowed(L"O:BAD:P(A;;FA;;;BA)(A;;FA;;;SY)(A;;FR;;;BU)"));
  assert(!descriptorAllowed(L"O:BAD:P(A;;FA;;;BA)(A;;FW;;;BU)"));
  assert(!descriptorAllowed(L"O:BAD:P(A;;FA;;;BA)(A;;WD;;;AU)"));
  assert(!descriptorAllowed(L"O:BAD:P(A;;FA;;;BA)(A;;GA;;;WD)"));
  assert(!descriptorAllowed(L"O:BUD:P(A;;FR;;;BU)(A;;FA;;;BA)"));
  assert(!descriptorAllowed(L"O:BA")); // Absent/null DACL is never protected.
  HANDLE token = nullptr;
  assert(OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY, &token));
  DWORD bytes = 0;
  GetTokenInformation(token, TokenUser, nullptr, 0, &bytes);
  std::vector<BYTE> storage(bytes);
  assert(GetTokenInformation(token, TokenUser, storage.data(), bytes, &bytes));
  auto* user = reinterpret_cast<TOKEN_USER*>(storage.data());
  LPWSTR sid = nullptr;
  assert(ConvertSidToStringSidW(user->User.Sid, &sid));
  assert(isUserSid(sid));
  assert(!isUserSid(L"S-1-5-11")); // Authenticated Users is a group.
  const auto expected = ownerAcl(sid);
  assert(normalizedEqual(expected, expected));
  assert(!normalizedEqual(expected, baseline));
  assert(!normalizedEqual(expected,
    L"D:P(A;;GA;;;BA)(A;;GA;;;SY)(A;;GA;;;UD)(A;;GRGW;;;IU)"));
  assert(!normalizedEqual(expected,
    L"D:P(A;;GA;;;BA)(A;;GA;;;SY)(A;;GA;;;UD)(A;;GA;;;WD)"));
  LocalFree(sid);
  CloseHandle(token);
  return 0;
}
