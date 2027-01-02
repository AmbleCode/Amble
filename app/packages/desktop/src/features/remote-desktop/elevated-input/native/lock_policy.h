// The lock screen rule. Pure: no Windows calls, so the service, the worker and the tests
// share it. A device reaches the lock screen (seeing it and typing into it) only when every
// fact holds: an administrator turned the computer's switch on, the same administrator
// approval gave this device the lock-screen capability, Windows reports the session as
// locked, and the desktop receiving input is Winlogon. Anything unknown is a no.
//
// The same Winlogon desktop also shows UAC prompts, which is why "locked" is required: an
// unlocked session never passes, whatever desktop is showing.
#pragma once
#include <string>
#include "grants.h"
#include "sas_policy.h"

namespace amble::elevated {

constexpr bool mayReachLockScreen(Level level, uint8_t caps, bool computerSwitchOn, SessionLock lock,
                                  bool inputDesktopIsWinlogon) {
  return computerSwitchOn && (effectiveCaps(level, caps) & kCapLockScreen) != 0 &&
         lock == SessionLock::Locked && inputDesktopIsWinlogon;
}

// Windows shows its lock curtain on the ordinary desktop, where no picture is taken. For a
// device that may see the lock screen, one key press brings up the sign-in desktop.
inline bool mayDismissLockCurtain(Level level, uint8_t caps, SessionLock lock, bool inputDesktopIsDefault) {
  return (effectiveCaps(level, caps) & kCapLockScreen) != 0 && lock == SessionLock::Locked && inputDesktopIsDefault;
}

// Before the first picture of a lock the password box is emptied with Escape, so what was
// typed at the computer earlier is never pictured and cannot be revealed. The sign-in screen
// is then left alone for a moment, so no picture is taken before Escape has taken effect.
enum class BeforePicture { Empty, Wait, Show };
constexpr uint64_t kEmptyingMs = 1500;
constexpr BeforePicture beforePicture(uint32_t emptiedLock, uint32_t lock, uint64_t sinceEmptiedMs) {
  return emptiedLock != lock ? BeforePicture::Empty
         : sinceEmptiedMs < kEmptyingMs ? BeforePicture::Wait
                                        : BeforePicture::Show;
}

// While the computer's own keyboard or mouse is in use, a device neither sees the lock screen
// nor types into it: what is being typed there could be revealed with the eye button. It
// resumes after a quiet moment, and empties the box again first.
constexpr uint32_t kQuietMs = 5000;
constexpr bool someoneAtComputer(bool otherInputSeen, uint32_t sinceMs) {
  return otherInputSeen && sinceMs < kQuietMs;
}

// Whether the service passes one input event to its worker. An event made on a picture of
// the lock screen names that picture's lock instance, which changes at every session change,
// so typing queued for one lock screen never reaches another desktop. A release is always
// passed: letting go of something already pressed is not an escalation.
constexpr bool mayForwardInput(uint32_t eventLock, uint32_t currentLock, bool release, uint8_t caps,
                               SessionLock lock) {
  return release || eventLock == 0 ||
         (eventLock == currentLock && (caps & kCapLockScreen) != 0 && lock == SessionLock::Locked);
}

// The switch file holds exactly "on" (with an optional newline). Anything else is off.
inline bool parseLockSwitch(const std::string& text) {
  return text == "on" || text == "on\n" || text == "on\r\n";
}

// What the session may be told: without the computer's switch the capability does not exist.
constexpr uint8_t capsWithSwitch(uint8_t caps, bool computerSwitchOn) {
  return computerSwitchOn ? caps : static_cast<uint8_t>(caps & ~kCapLockScreen);
}

}  // namespace amble::elevated
