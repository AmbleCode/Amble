#include "relay.h"
#include <cstdint>
#include <thread>
#include "pipe_rights.h"

namespace amble::elevated {
namespace {

// The process that owns the pipe must be the running service: a program that created the
// name while the service was stopped is refused before it is sent anything.
bool serverIsService(HANDLE pipe) {
  ULONG server = 0;
  if (!GetNamedPipeServerProcessId(pipe, &server) || server == 0) return false;
  bool same = false;
  SC_HANDLE manager = OpenSCManagerW(nullptr, nullptr, SC_MANAGER_CONNECT);
  if (!manager) return false;
  if (SC_HANDLE service = OpenServiceW(manager, kServiceName, SERVICE_QUERY_STATUS)) {
    SERVICE_STATUS_PROCESS status = {};
    DWORD needed = 0;
    same = QueryServiceStatusEx(service, SC_STATUS_PROCESS_INFO, reinterpret_cast<BYTE*>(&status),
                                sizeof(status), &needed) &&
           status.dwCurrentState == SERVICE_RUNNING && status.dwProcessId == server;
    CloseServiceHandle(service);
  }
  CloseServiceHandle(manager);
  return same;
}

// One overlapped transfer on the pipe, so a pending read never blocks a write.
bool transfer(HANDLE pipe, HANDLE event, uint8_t* buffer, DWORD size, DWORD& done, bool write) {
  OVERLAPPED ov = {};
  ov.hEvent = event;
  ResetEvent(event);
  const BOOL started = write ? WriteFile(pipe, buffer, size, nullptr, &ov)
                             : ReadFile(pipe, buffer, size, nullptr, &ov);
  if (!started && GetLastError() != ERROR_IO_PENDING) return false;
  return GetOverlappedResult(pipe, &ov, &done, TRUE) != 0;
}

bool writeOut(HANDLE out, const uint8_t* data, DWORD size) {
  DWORD sent = 0;
  while (sent < size) {
    DWORD done = 0;
    if (!WriteFile(out, data + sent, size - sent, &done, nullptr) || done == 0) return false;
    sent += done;
  }
  return true;
}

}  // namespace

int runRelay() {
  const HANDLE input = GetStdHandle(STD_INPUT_HANDLE);
  const HANDLE output = GetStdHandle(STD_OUTPUT_HANDLE);
  // Identification only: the server can learn who called but cannot act as them.
  const auto open = []() {
    return CreateFileW(kPipeName, kPipeClientRights, 0, nullptr, OPEN_EXISTING,
                       FILE_FLAG_OVERLAPPED | SECURITY_SQOS_PRESENT | SECURITY_IDENTIFICATION, nullptr);
  };
  HANDLE pipe = open();
  // The service listens with one instance at a time; another caller may just have taken it.
  const ULONGLONG deadline = GetTickCount64() + 1500;
  while (pipe == INVALID_HANDLE_VALUE && GetLastError() == ERROR_PIPE_BUSY && GetTickCount64() < deadline) {
    WaitNamedPipeW(kPipeName, 100);
    pipe = open();
  }
  if (pipe == INVALID_HANDLE_VALUE || !serverIsService(pipe)) return 1;
  const uint8_t connected = 1;  // the first byte out; everything after it is the service's
  if (!writeOut(output, &connected, 1)) return 1;
  std::thread([pipe, output]() {
    const HANDLE event = CreateEventW(nullptr, TRUE, FALSE, nullptr);
    uint8_t buffer[8192];
    DWORD got = 0;
    while (event && transfer(pipe, event, buffer, sizeof(buffer), got, false) && got &&
           writeOut(output, buffer, got)) {
    }
    ExitProcess(0);
  }).detach();
  const HANDLE event = CreateEventW(nullptr, TRUE, FALSE, nullptr);
  uint8_t buffer[8192];
  DWORD got = 0;
  while (event && ReadFile(input, buffer, sizeof(buffer), &got, nullptr) && got) {
    DWORD sent = 0;
    while (sent < got) {
      DWORD done = 0;
      if (!transfer(pipe, event, buffer + sent, got - sent, done, true) || !done) ExitProcess(0);
      sent += done;
    }
  }
  ExitProcess(0);
}

}  // namespace amble::elevated
