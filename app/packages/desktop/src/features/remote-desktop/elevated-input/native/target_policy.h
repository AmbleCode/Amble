// Which windows the service may inject into for a saved level. This mirrors
// elevatedServiceMayInject in packages/protocol/src/desktop-permission-levels.ts.
//
// Stages 2 and 3 are one table change: add the target to kEnabledTargets. Nothing else in
// the service decides what may be reached.
#pragma once
#include <cstdint>
#include <string>
#include "grants.h"

namespace amble::elevated {

enum class Target : uint8_t {
  OrdinaryWindow,
  CredentialPrompt,
  AdministratorWindow,
  AdministratorApproval,
  LockScreen,
  Unknown,
};

// The lowest level that reaches each target; kNever for targets nothing reaches.
constexpr int kNever = 99;
constexpr int requiredLevel(Target target) {
  switch (target) {
    case Target::CredentialPrompt: return 1;        // security-prompts
    case Target::AdministratorWindow: return 2;     // administrator-windows
    case Target::AdministratorApproval: return 3;   // administrator-approval
    default: return kNever;                         // ordinary, lock screen, unknown
  }
}

// STAGE 1: security prompts only. Raising a stage means adding a bit here.
constexpr bool targetEnabled(Target target) { return target == Target::CredentialPrompt; }

constexpr bool mayInject(Level level, Target target) {
  const int required = requiredLevel(target);
  return required != kNever && targetEnabled(target) && static_cast<int>(level) >= required;
}

// Whether the enrollment command may grant a level at the current stage: a level is offered
// only when some enabled target needs exactly that level.
constexpr bool levelOffered(Level level) {
  for (Target t : {Target::CredentialPrompt, Target::AdministratorWindow, Target::AdministratorApproval}) {
    if (targetEnabled(t) && requiredLevel(t) == static_cast<int>(level)) return true;
  }
  return level == Level::Standard;
}

// Facts the worker gathers about the window an event would reach. A missing fact is
// recorded as unknown and never as a pass.
struct WindowFacts {
  bool inputDesktopIsDefault = false;  // the interactive "Default" desktop
  bool sessionLocked = true;           // from WTS session flags; assume locked when unknown
  bool imageKnown = false;
  std::wstring imagePath;              // full Win32 path from the kernel's process image name
  bool integrityKnown = false;
  uint32_t integrityRid = 0;           // SECURITY_MANDATORY_*_RID
};

inline std::wstring lowerAscii(std::wstring text) {
  for (wchar_t& c : text) if (c >= L'A' && c <= L'Z') c = static_cast<wchar_t>(c - L'A' + L'a');
  return text;
}

// `systemDirectory` is the System32 directory, for example C:\Windows\System32.
inline Target classifyWindow(const WindowFacts& facts, const std::wstring& systemDirectory) {
  // The lock screen, sign-in screen and secure desktop are never reached at any stage.
  if (!facts.inputDesktopIsDefault || facts.sessionLocked) return Target::LockScreen;
  if (!facts.imageKnown || facts.imagePath.empty() || systemDirectory.empty()) return Target::Unknown;
  const std::wstring image = lowerAscii(facts.imagePath);
  std::wstring broker = lowerAscii(systemDirectory);
  if (broker.back() != L'\\') broker += L'\\';
  broker += L"credentialuibroker.exe";
  if (image == broker) return Target::CredentialPrompt;
  if (image.find(L"\\logonui.exe") != std::wstring::npos) return Target::LockScreen;
  if (!facts.integrityKnown) return Target::Unknown;
  if (facts.integrityRid >= 0x3000) return Target::AdministratorWindow;
  return Target::OrdinaryWindow;
}

}  // namespace amble::elevated
