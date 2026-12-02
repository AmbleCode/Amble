// Fixed local service protocol. No paths, commands, PIDs or SIDs from clients.
#pragma once
#include <windows.h>
#include "custom-size-policy.h"
namespace ambleVddService {
constexpr DWORD version = 2;
constexpr DWORD refreshVersion = 3;
constexpr DWORD probe = 0, create = 1;
struct Request { DWORD version, operation, width, height; GUID nonce; };
struct RefreshRequest { Request base; DWORD refreshHz; };
struct Reply { DWORD version, status, worker; };
static_assert(sizeof(Request) == 32 && sizeof(Reply) == 12, "Fixed VDD framing");
static_assert(sizeof(RefreshRequest) == 36, "Fixed refresh VDD framing");
inline bool validRequest(const Request& r) {
  const GUID empty = {};
  const bool hasNonce = !IsEqualGUID(r.nonce, empty);
  const bool legacySize = (r.width == 1920 && r.height == 1080) || (r.width == 2560 && r.height == 1440);
  return (r.version == 1 || r.version == version) &&
    ((r.operation == probe && !r.width && !r.height && !hasNonce) ||
     (r.operation == create && hasNonce &&
      (r.version == 1 ? legacySize : ambleCustomDisplaySize(r.width, r.height))));
}
inline bool validFrame(const RefreshRequest& r, DWORD bytes) {
  if (bytes == sizeof(Request)) return validRequest(r.base);
  if (bytes != sizeof(RefreshRequest) || r.base.version != refreshVersion) return false;
  Request legacy = r.base; legacy.version = version;
  return validRequest(legacy) && (r.base.operation == probe ? r.refreshHz == 0 : ambleCustomDisplayRefresh(r.refreshHz));
}
struct Caller { bool exactImage, configuredUser, alive, activeUnlocked; DWORD session; };
inline bool allowed(const Caller& c) {
  return c.exactImage && c.configuredUser && c.alive && c.activeUnlocked && c.session != 0;
}
inline bool registryWrite(DWORD mask) {
  constexpr DWORD writes = GENERIC_ALL | GENERIC_WRITE | MAXIMUM_ALLOWED | WRITE_DAC | WRITE_OWNER |
    DELETE | KEY_SET_VALUE | KEY_CREATE_SUB_KEY | KEY_CREATE_LINK;
  return (mask & writes) != 0;
}
} // namespace ambleVddService
