// The grant list: which viewing device key holds which level. Plain text, one entry per
// line: "<130 hex digits of the uncompressed point> <level name>". The file is writable
// only by Administrators and SYSTEM; this module only parses and formats it.
#pragma once
#include "crypto.h"

namespace amble::elevated {

// Same order as DESKTOP_PERMISSION_LEVELS in desktop-permission-levels.ts.
enum class Level : uint8_t { Standard = 0, SecurityPrompts = 1, AdministratorWindows = 2, AdministratorApproval = 3 };

inline const char* levelName(Level level) {
  switch (level) {
    case Level::Standard: return "standard";
    case Level::SecurityPrompts: return "security-prompts";
    case Level::AdministratorWindows: return "administrator-windows";
    case Level::AdministratorApproval: return "administrator-approval";
  }
  return "standard";
}
inline bool parseLevel(const std::string& text, Level& out) {
  for (int i = 0; i < 4; ++i) {
    if (text == levelName(static_cast<Level>(i))) { out = static_cast<Level>(i); return true; }
  }
  return false;
}
inline Level levelFromByte(uint8_t value) {
  return value <= 3 ? static_cast<Level>(value) : Level::Standard;  // unknown reads as standard
}

// Single actions a grant may carry beyond its level. Saved as a trailing word on the
// grant line; granting one is raising (approved at the computer), dropping one is lowering.
constexpr uint8_t kCapSecureAttention = 1;  // Ctrl+Alt+Del, TS name "secure-attention"
constexpr uint8_t kCapLockScreen = 2;  // see and type on the lock screen, TS name "lock-screen"
constexpr uint8_t kKnownCaps = kCapSecureAttention | kCapLockScreen;
inline const char* capName(uint8_t cap) {
  return cap == kCapSecureAttention ? "secure-attention" : cap == kCapLockScreen ? "lock-screen" : "";
}

// The trailing words of a grant line, in this order, each at most once.
inline std::string capWords(uint8_t caps) {
  std::string out;
  for (uint8_t cap : {kCapSecureAttention, kCapLockScreen})
    if (caps & cap) out += std::string(" ") + capName(cap);
  return out;
}

// A capability is meaningful only on a level above standard; unknown bits are never kept.
inline uint8_t effectiveCaps(Level level, uint8_t caps) {
  return level == Level::Standard ? 0 : static_cast<uint8_t>(caps & kKnownCaps);
}

struct Grant {
  Bytes deviceKey;
  Level level = Level::Standard;
  uint8_t caps = 0;
};

constexpr size_t kMaxGrantFile = 32 * 1024;
constexpr size_t kMaxGrants = 64;

struct GrantList {
  std::vector<Grant> entries;
  const Grant* find(const Bytes& deviceKey) const {
    for (const Grant& g : entries) if (g.deviceKey == deviceKey) return &g;
    return nullptr;
  }
};

// Strict: any bad line, duplicate, oversize file or unknown level fails the whole parse,
// which the caller treats as an empty list (fail closed).
inline bool parseGrants(const std::string& text, GrantList& out) {
  out.entries.clear();
  if (text.size() > kMaxGrantFile) return false;
  size_t at = 0;
  while (at < text.size()) {
    size_t end = text.find('\n', at);
    if (end == std::string::npos) end = text.size();
    std::string line = text.substr(at, end - at);
    at = end + 1;
    if (!line.empty() && line.back() == '\r') line.pop_back();
    if (line.empty()) continue;
    if (line[0] == '#') continue;
    const size_t space = line.find(' ');
    if (space != 2 * kPoint) { out.entries.clear(); return false; }
    Grant grant;
    Level level = Level::Standard;
    std::string levelText = line.substr(space + 1);
    uint8_t caps = 0;
    const size_t second = levelText.find(' ');
    if (second != std::string::npos) {
      // Only the exact words formatGrants writes, and only above standard.
      const std::string words = levelText.substr(second);
      for (uint8_t candidate = 1; candidate <= kKnownCaps; ++candidate)
        if (words == capWords(candidate)) caps = candidate;
      if (caps == 0) { out.entries.clear(); return false; }
      levelText.resize(second);
    }
    if (!fromHex(line.substr(0, space), grant.deviceKey) || grant.deviceKey.size() != kPoint ||
        grant.deviceKey[0] != 4 || !parseLevel(levelText, level) ||
        (caps != 0 && level == Level::Standard) ||
        out.find(grant.deviceKey) || out.entries.size() >= kMaxGrants) {
      out.entries.clear();
      return false;
    }
    grant.level = level;
    grant.caps = caps;
    out.entries.push_back(grant);
  }
  return true;
}

inline std::string formatGrants(const GrantList& list) {
  std::string text = "# Amble elevated input grants. Edit only with amble-elevated-input.exe.\n";
  for (const Grant& g : list.entries) {
    text += toHex(g.deviceKey) + " " + levelName(g.level);
    text += capWords(effectiveCaps(g.level, g.caps));
    text += "\n";
  }
  return text;
}

// Applies one approval made at the computer: exactly this device, level and capabilities,
// leaving every other entry as it is now. False when the list is full.
inline bool applyApproval(GrantList& list, const Bytes& deviceKey, Level level, uint8_t caps) {
  for (Grant& g : list.entries) {
    if (g.deviceKey != deviceKey) continue;
    g.level = level;
    g.caps = effectiveCaps(level, caps);
    return true;
  }
  if (list.entries.size() >= kMaxGrants) return false;
  list.entries.push_back({deviceKey, level, effectiveCaps(level, caps)});
  return true;
}

// Removes one device's grant. False when it held none.
inline bool removeGrant(GrantList& list, const Bytes& deviceKey) {
  for (size_t i = 0; i < list.entries.size(); ++i) {
    if (list.entries[i].deviceKey != deviceKey) continue;
    list.entries.erase(list.entries.begin() + static_cast<ptrdiff_t>(i));
    return true;
  }
  return false;
}

// Devices that have asked, newest information first. Only the service writes this file.
struct PendingDevice {
  Bytes deviceKey;
  uint64_t seen = 0;  // seconds since the Unix epoch
};
constexpr size_t kMaxPending = 32;
constexpr uint64_t kPendingLifetimeSeconds = 600;

inline bool parsePending(const std::string& text, std::vector<PendingDevice>& out) {
  out.clear();
  if (text.size() > kMaxGrantFile) return false;
  size_t at = 0;
  while (at < text.size()) {
    size_t end = text.find('\n', at);
    if (end == std::string::npos) end = text.size();
    std::string line = text.substr(at, end - at);
    at = end + 1;
    if (!line.empty() && line.back() == '\r') line.pop_back();
    if (line.empty()) continue;
    const size_t space = line.find(' ');
    if (space != 2 * kPoint || out.size() >= kMaxPending) { out.clear(); return false; }
    PendingDevice entry;
    const std::string number = line.substr(space + 1);
    if (!fromHex(line.substr(0, space), entry.deviceKey) || entry.deviceKey.size() != kPoint ||
        entry.deviceKey[0] != 4 || number.empty() || number.size() > 12) {
      out.clear();
      return false;
    }
    for (char c : number) {
      if (c < '0' || c > '9') { out.clear(); return false; }
      entry.seen = entry.seen * 10 + static_cast<uint64_t>(c - '0');
    }
    out.push_back(entry);
  }
  return true;
}

inline std::string formatPending(const std::vector<PendingDevice>& list) {
  std::string text;
  for (const PendingDevice& p : list) text += toHex(p.deviceKey) + " " + std::to_string(p.seen) + "\n";
  return text;
}

// Adds or refreshes a request. Expired entries go first; when the list is still full the
// new request is dropped rather than evicting one the person may be about to confirm.
inline bool notePending(std::vector<PendingDevice>& list, const Bytes& deviceKey, uint64_t now) {
  std::vector<PendingDevice> kept;
  for (const PendingDevice& p : list) {
    if (now >= p.seen && now - p.seen <= kPendingLifetimeSeconds) kept.push_back(p);
  }
  list = kept;
  for (PendingDevice& p : list) {
    if (p.deviceKey == deviceKey) { p.seen = now; return true; }
  }
  if (list.size() >= kMaxPending) return false;
  list.push_back({deviceKey, now});
  return true;
}

}  // namespace amble::elevated
