// Production protocol/admission and real overlapped pipe denial, without setup,
// elevation, installed-service changes, monitor creation or network listeners.
#define wmain ambleVddHelperMain
#include "windows-vdd-helper.cpp"
#undef wmain
#include <cassert>
#include <cstdio>
int main(int argc, char** argv) {
  if (argc == 2 && !strcmp(argv[1], "--identity-child")) return 0;
  using namespace ambleVddService;
  Request p = {version, probe, 0, 0, {}};
  assert(validRequest(p));
  RefreshRequest refresh = {{refreshVersion, probe, 0, 0, {}}, 0};
  assert(validFrame(refresh, sizeof(refresh)));
  assert(!validFrame(refresh, sizeof(Request)));
  assert(!validFrame(refresh, sizeof(refresh) - 1));
  assert(!validFrame(refresh, sizeof(refresh) + 1));
  refresh.refreshHz = 60; assert(!validFrame(refresh, sizeof(refresh)));
  refresh.base.operation = create; refresh.base.width = 390; refresh.base.height = 844; refresh.base.nonce.Data1 = 1;
  for (DWORD hz : {30u, 60u, 75u, 120u, 144u, 240u}) { refresh.refreshHz = hz; assert(validFrame(refresh, sizeof(refresh))); }
  for (DWORD hz : {0u, 29u, 241u, MAXDWORD}) { refresh.refreshHz = hz; assert(!validFrame(refresh, sizeof(refresh))); }
  refresh.refreshHz = 144;
  refresh.base.version = version; assert(!validFrame(refresh, sizeof(refresh))); assert(validFrame(refresh, sizeof(Request)));
  refresh.base.version = 1; assert(!validFrame(refresh, sizeof(Request)));
  p.version = 0; assert(!validRequest(p)); p.version = version;
  p.operation = 2; assert(!validRequest(p)); p.operation = probe;
  p.width = 1920; assert(!validRequest(p)); p.width = 0;
  p.height = 1080; assert(!validRequest(p)); p.height = 0;
  p.nonce.Data1 = 1; assert(!validRequest(p));
  p.operation = create; p.width = 1920; p.height = 1080; assert(validRequest(p));
  p.width = 2560; p.height = 1440; assert(validRequest(p));
  p.version = 1;
  p.width = 1280; p.height = 720; assert(!validRequest(p));
  p.width = 1920; p.height = 720; assert(!validRequest(p));
  p.width = MAXDWORD; p.height = MAXDWORD; assert(!validRequest(p));
  p.width = 1920; p.height = 1080; p.nonce = {}; assert(!validRequest(p));
  p.version = version; p.nonce.Data1 = 1;
  p.width = 390; p.height = 844; assert(validRequest(p));
  p.width = 1080; p.height = 2400; assert(validRequest(p));
  p.width = 7680; p.height = 7680; assert(!validRequest(p));
  p.width = 319; p.height = 844; assert(!validRequest(p));
  p.width = 390; p.height = 199; assert(!validRequest(p));
  const Caller good = {true, true, true, true, 1}; assert(allowed(good));
  Caller bad = good; bad.exactImage = false; assert(!allowed(bad));
  bad = good; bad.configuredUser = false; assert(!allowed(bad));
  bad = good; bad.alive = false; assert(!allowed(bad));
  bad = good; bad.activeUnlocked = false; assert(!allowed(bad));
  bad = good; bad.session = 0; assert(!allowed(bad));
  assert(!vddService::userSid(L"")); assert(!vddService::userSid(L"invalid"));
  assert(!vddService::userSid(L"S-1-5-18")); assert(!vddService::userSid(L"S-1-5-32-544"));
  assert((vddService::pipeRights & FILE_CREATE_PIPE_INSTANCE) == 0);
  // Exercise the real identity-visibility operation on this test's own process
  // and token. Existing ACL entries must be readable before the query-only ACE
  // can be merged; omitting READ_CONTROL on the token regresses this check.
  assert(vddService::exposeIdentity(sid(GetCurrentProcess())));
  // Grant on the child's actual primary token before resuming it. A distinct
  // SID lets the real DACL prove the added ACE contains TOKEN_QUERY only.
  auto command = L"\"" + executable() + L"\" --identity-child";
  Handle job(CreateJobObjectW(nullptr, nullptr)); assert(job.value);
  JOBOBJECT_EXTENDED_LIMIT_INFORMATION limits = {}; limits.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
  assert(SetInformationJobObject(job.value, JobObjectExtendedLimitInformation, &limits, sizeof(limits)));
  SIZE_T attributeBytes = 0; InitializeProcThreadAttributeList(nullptr, 1, 0, &attributeBytes);
  std::vector<BYTE> attributeData(attributeBytes);
  auto* attributes = reinterpret_cast<LPPROC_THREAD_ATTRIBUTE_LIST>(attributeData.data());
  assert(InitializeProcThreadAttributeList(attributes, 1, 0, &attributeBytes));
  assert(UpdateProcThreadAttribute(attributes, 0, PROC_THREAD_ATTRIBUTE_JOB_LIST, &job.value, sizeof(job.value), nullptr, nullptr));
  STARTUPINFOEXW startup = {}; startup.StartupInfo.cb = sizeof(startup); startup.lpAttributeList = attributes;
  PROCESS_INFORMATION child = {};
  // Atomic job assignment covers assertion aborts before the child is resumed.
  assert(CreateProcessW(nullptr, command.data(), nullptr, nullptr, FALSE,
    CREATE_SUSPENDED | CREATE_NO_WINDOW | EXTENDED_STARTUPINFO_PRESENT, nullptr, nullptr, &startup.StartupInfo, &child));
  DeleteProcThreadAttributeList(attributes);
  Handle process(child.hProcess), thread(child.hThread);
  const std::wstring queryUser = L"S-1-5-21-0-0-0-9102";
  assert(vddService::exposeTokenIdentity(process.value, queryUser));
  Handle childToken;
  assert(OpenProcessToken(process.value, TOKEN_QUERY | READ_CONTROL, &childToken.value));
  PSECURITY_DESCRIPTOR childDescriptor = nullptr; PACL childAcl = nullptr; PSID querySid = nullptr;
  assert(ConvertStringSidToSidW(queryUser.c_str(), &querySid));
  assert(GetSecurityInfo(childToken.value, SE_KERNEL_OBJECT, DACL_SECURITY_INFORMATION, nullptr, nullptr,
    &childAcl, nullptr, &childDescriptor) == ERROR_SUCCESS && childAcl);
  bool foundQuery = false;
  for (DWORD i = 0; i < childAcl->AceCount; ++i) {
    void* raw = nullptr; assert(GetAce(childAcl, i, &raw));
    const auto* header = static_cast<ACE_HEADER*>(raw);
    if (header->AceType != ACCESS_ALLOWED_ACE_TYPE) continue;
    const auto* ace = static_cast<ACCESS_ALLOWED_ACE*>(raw);
    if (EqualSid(const_cast<DWORD*>(&ace->SidStart), querySid)) {
      assert(ace->Mask == TOKEN_QUERY); foundQuery = true;
    }
  }
  LocalFree(querySid); LocalFree(childDescriptor); assert(foundQuery);
  assert(!vddService::waitServiceExit(nullptr, 0));
  assert(!vddService::waitServiceExit(process.value, 0));
  assert(ResumeThread(thread.value) == 1);
  assert(WaitForSingleObject(process.value, 5000) == WAIT_OBJECT_0);
  assert(vddService::waitServiceExit(process.value, 100));
  DWORD childExit = 1; assert(GetExitCodeProcess(process.value, &childExit) && childExit == 0);
  wchar_t temporary[MAX_PATH] = {}, target[MAX_PATH] = {};
  assert(GetTempPathW(MAX_PATH, temporary) && GetTempFileNameW(temporary, L"lyv", 0, target));
  {
    Handle file(CreateFileW(target, GENERIC_WRITE, 0, nullptr, OPEN_EXISTING, FILE_ATTRIBUTE_NORMAL, nullptr));
    DWORD written = 0; assert(file.value != INVALID_HANDLE_VALUE && WriteFile(file.value, "retained", 8, &written, nullptr) && written == 8);
  }
  {
    ProtectedCopy copy;
    assert(!copy.open(executable(), target)); // Ordinary user-owned destination is denied without truncation.
  }
  {
    Handle file(CreateFileW(target, GENERIC_READ, 0, nullptr, OPEN_EXISTING, FILE_ATTRIBUTE_NORMAL, nullptr));
    char retained[8] = {}; DWORD read = 0;
    assert(file.value != INVALID_HANDLE_VALUE && ReadFile(file.value, retained, sizeof(retained), &read, nullptr) && read == 8 && !memcmp(retained, "retained", 8));
  }
  assert(DeleteFileW(target));
  const auto registry = [](const wchar_t* sddl) {
    PSECURITY_DESCRIPTOR descriptor = nullptr;
    assert(ConvertStringSecurityDescriptorToSecurityDescriptorW(sddl, SDDL_REVISION_1, &descriptor, nullptr));
    const bool result = vddService::registryDescriptor(descriptor); LocalFree(descriptor); return result;
  };
  assert(registry(L"O:BAG:BAD:P(A;;KA;;;SY)(A;;KA;;;BA)(A;;KR;;;BU)"));
  assert(!registry(L"O:BAG:BAD:P(A;;KA;;;SY)(A;;0x2;;;BU)"));
  assert(!registry(L"O:BAG:BAD:P(A;;KA;;;SY)(A;;0x4;;;BU)"));
  assert(!registry(L"O:BAG:BAD:P(A;;KA;;;SY)(A;;0x20;;;BU)"));
  assert(!registry(L"O:BAG:BAD:NO_ACCESS_CONTROL"));
  assert(!registry(L"O:BUG:BAD:P(A;;KA;;;SY)(A;;KR;;;BU)"));
  assert(registry(L"O:BAG:BAD:P(A;CI;KA;;;CO)(A;;KA;;;SY)(A;;KR;;;BU)"));
  assert(!registry(L"O:BUG:BAD:P(A;CI;KA;;;CO)(A;;KA;;;SY)(A;;KR;;;BU)"));
  assert(!registry(L"O:BAG:BAD:P(A;;KA;;;CO)(A;;KA;;;SY)(A;;KR;;;BU)"));
  assert(!registry(L"O:BAG:BAD:P(A;CI;KA;;;CG)(A;;KA;;;SY)(A;;KR;;;BU)"));
  assert(!registryWrite(KEY_READ)); assert(registryWrite(KEY_SET_VALUE));
  assert(registryWrite(KEY_CREATE_SUB_KEY)); assert(registryWrite(KEY_CREATE_LINK));
  // Fixed message records reject both oversized and short messages. A stalled
  // client is canceled within its deadline, leaving no live OVERLAPPED storage.
  GUID guid = {}; wchar_t text[40] = {}; assert(CoCreateGuid(&guid) == S_OK);
  assert(StringFromGUID2(guid, text, 40));
  const auto path = std::wstring(L"\\\\.\\pipe\\AmbleVddServiceTest-") + text;
  PSECURITY_DESCRIPTOR descriptor = nullptr;
  const auto acl = L"D:P(A;;GA;;;SY)(A;;0x120183;;;" + sid(GetCurrentProcess()) + L")";
  assert(ConvertStringSecurityDescriptorToSecurityDescriptorW(acl.c_str(), SDDL_REVISION_1, &descriptor, nullptr));
  SECURITY_ATTRIBUTES security = {sizeof(security), descriptor, FALSE};
  Handle server(CreateNamedPipeW(path.c_str(), PIPE_ACCESS_DUPLEX | FILE_FLAG_OVERLAPPED | FILE_FLAG_FIRST_PIPE_INSTANCE,
    PIPE_TYPE_MESSAGE | PIPE_READMODE_MESSAGE | PIPE_WAIT | PIPE_REJECT_REMOTE_CLIENTS, 2, 64, 64, 0, &security));
  LocalFree(descriptor);
  assert(server.value != INVALID_HANDLE_VALUE);
  Handle extra(CreateNamedPipeW(path.c_str(), PIPE_ACCESS_DUPLEX, PIPE_TYPE_MESSAGE | PIPE_READMODE_MESSAGE,
    2, 64, 64, 0, nullptr));
  assert(extra.value == INVALID_HANDLE_VALUE && GetLastError() == ERROR_ACCESS_DENIED);
  Handle client(CreateFileW(path.c_str(), vddService::pipeRights, 0, nullptr, OPEN_EXISTING,
    SECURITY_SQOS_PRESENT | SECURITY_IDENTIFICATION, nullptr));
  assert(client.value != INVALID_HANDLE_VALUE);
  assert(!ConnectNamedPipe(server.value, nullptr) && GetLastError() == ERROR_PIPE_CONNECTED);
  BYTE data[64] = {}; DWORD bytes = 0;
  assert(WriteFile(client.value, data, sizeof(Request) + 1, &bytes, nullptr));
  Request received = {};
  assert(!vddService::transfer(server.value, GetCurrentProcess(), nullptr, &received, sizeof(received), false, 50));
  // Drain the remaining oversized-message byte before testing the next message.
  Handle event(CreateEventW(nullptr, TRUE, FALSE, nullptr)); OVERLAPPED read = {}; read.hEvent = event.value;
  assert(ReadFile(server.value, data, sizeof(data), &bytes, &read) && bytes == 1);
  assert(WriteFile(client.value, data, sizeof(Request) - 1, &bytes, nullptr));
  assert(!vddService::transfer(server.value, GetCurrentProcess(), nullptr, &received, sizeof(received), false, 50));
  const auto started = GetTickCount64();
  assert(!vddService::transfer(server.value, GetCurrentProcess(), nullptr, &received, sizeof(received), false, 30));
  assert(GetTickCount64() - started < 1000);
  assert(WriteFile(client.value, &p, sizeof(p), &bytes, nullptr));
  assert(vddService::transfer(server.value, GetCurrentProcess(), nullptr, &received, sizeof(received), false, 50));
  assert(!validRequest(received));
  // The production service's bounded read admits exactly legacy or refresh
  // frames, never a truncated refresh record or an appended legacy record.
  RefreshRequest packet = {}; DWORD count = 0;
  Request legacy = {version, probe, 0, 0, {}};
  assert(WriteFile(client.value, &legacy, sizeof(legacy), &bytes, nullptr));
  assert(vddService::transfer(server.value, GetCurrentProcess(), nullptr, &packet, sizeof(packet), false, 50, &count));
  assert(count == sizeof(legacy) && validFrame(packet, count));
  refresh = {{refreshVersion, probe, 0, 0, {}}, 0};
  assert(WriteFile(client.value, &refresh, sizeof(refresh), &bytes, nullptr));
  assert(vddService::transfer(server.value, GetCurrentProcess(), nullptr, &packet, sizeof(packet), false, 50, &count));
  assert(count == sizeof(refresh) && validFrame(packet, count));
  assert(WriteFile(client.value, &refresh, sizeof(Request), &bytes, nullptr));
  assert(vddService::transfer(server.value, GetCurrentProcess(), nullptr, &packet, sizeof(packet), false, 50, &count));
  assert(!validFrame(packet, count));
  Handle stop(CreateEventW(nullptr, TRUE, TRUE, nullptr));
  assert(!vddService::transfer(server.value, GetCurrentProcess(), stop.value, &received, sizeof(received), false, 1000));
  assert(vddService::admittedService(server.value) == nullptr);
  puts("VDD service protocol, caller denial, framing, timeout and stop tests passed");
}
