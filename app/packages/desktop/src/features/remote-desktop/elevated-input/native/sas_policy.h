// Decides whether one secure attention sequence (Ctrl+Alt+Del) request may be sent. Pure:
// no Windows calls, so the service and the tests share it. The service supplies the facts and
// performs the send; nothing here can send anything.
//
// Method, from Microsoft documentation only: the SendSAS function (sas.h, sas.dll) takes
// AsUser = FALSE from a service, and a service may simulate the sequence only when the
// SoftwareSASGeneration policy (Policies\System) allows services (1) or services and Ease of
// Access applications (3).
#pragma once
#include <cstdint>
#include "grants.h"

namespace amble::elevated {

constexpr uint64_t kSasMinIntervalMs = 2000;  // at most one request in this window, service-wide

enum class SessionLock : uint8_t { Unlocked, Locked, Unknown };

// WTSINFOEX_LEVEL1 SessionFlags values (wtsapi32.h): lock 0, unlock 1, unknown 0xFFFFFFFF.
constexpr uint32_t kWtsFlagLock = 0;
constexpr uint32_t kWtsFlagUnlock = 1;

// Only an active session reported as unlocked counts. Anything else, including a failed
// query, is not unlocked.
constexpr SessionLock lockStateFrom(bool queryOk, bool levelOne, bool sessionActive, uint32_t flags) {
  if (!queryOk || !levelOne || !sessionActive) return SessionLock::Unknown;
  if (flags == kWtsFlagUnlock) return SessionLock::Unlocked;
  if (flags == kWtsFlagLock) return SessionLock::Locked;
  return SessionLock::Unknown;
}

// SoftwareSASGeneration: 0 none, 1 services, 2 Ease of Access applications, 3 both.
constexpr uint32_t kSasPolicyUnreadable = 0xFFFFFFFFu;
constexpr bool policyAllowsServices(uint32_t value) { return value == 1 || value == 3; }

enum class SasDecision : uint8_t {
  Send,
  NotGranted,   // device lacks the capability: the session is refused, not just ignored
  Locked,       // locked, signed out, secure desktop unknown or not an active session: dropped
  PolicyOff,    // Windows policy does not allow a service to send it: dropped
  RateLimited,  // sooner than kSasMinIntervalMs after the last send: dropped
};

struct SasLimiter {
  bool any = false;
  uint64_t lastSendMs = 0;
};

// `nowMs` must be monotonic (GetTickCount64). The limiter is updated only on Send, so a
// refused or dropped request never delays a later legitimate one.
inline SasDecision decideSas(Level level, uint8_t caps, SessionLock lock, uint32_t policyValue,
                             uint64_t nowMs, SasLimiter& limiter) {
  if (!(effectiveCaps(level, caps) & kCapSecureAttention)) return SasDecision::NotGranted;
  if (lock != SessionLock::Unlocked) return SasDecision::Locked;
  if (!policyAllowsServices(policyValue)) return SasDecision::PolicyOff;
  if (limiter.any && (nowMs < limiter.lastSendMs || nowMs - limiter.lastSendMs < kSasMinIntervalMs))
    return SasDecision::RateLimited;
  limiter.any = true;
  limiter.lastSendMs = nowMs;
  return SasDecision::Send;
}

}  // namespace amble::elevated
