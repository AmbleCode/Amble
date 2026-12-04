#pragma once
#include <cstdint>
#include <cstring>

namespace ambleOwnerDesktop {
struct Hello {
  char magic[4];
  int32_t x, y;
  uint32_t width, height, control, fps, maxWidth, maxHeight, reserved;
};
struct Command {
  char magic[4];
  uint32_t kind;
  int32_t a, b;
  uint32_t flags, sequence;
};
struct FrameHeader {
  char magic[4];
  uint32_t size, width, height, sequence, flags;
};
static_assert(sizeof(Hello) == 40 && sizeof(Command) == 24 && sizeof(FrameHeader) == 24);
inline bool validHello(const Hello& h) {
  return !memcmp(h.magic, "LWI1", 4) && h.x >= -32768 && h.x <= 32768 &&
    h.y >= -32768 && h.y <= 32768 && h.width >= 320 && h.width <= 7680 &&
    h.height >= 200 && h.height <= 4320 && h.control <= 1 && h.fps >= 15 &&
    h.fps <= 60 && h.maxWidth >= 320 && h.maxWidth <= 3840 &&
    h.maxHeight >= 200 && h.maxHeight <= 2160 && h.reserved == 0;
}
inline bool validCommand(const Command& c, bool control, bool unlocked, bool secure,
    uint32_t latest, uint64_t frameAge) {
  if (!control || !unlocked || !secure || frameAge > 500 ||
      memcmp(c.magic, "LWC1", 4) || c.sequence > latest || latest - c.sequence > 8) return false;
  switch (c.kind) {
    case 1: return c.a > 0 && c.a <= 255 && c.b == 0 && c.flags <= 3;
    case 2: return c.a >= 0 && c.a <= 16384 && c.b >= 0 && c.b <= 16384 &&
      (c.flags == 0 || (c.flags >= 1 && c.flags <= 3) || (c.flags >= 5 && c.flags <= 7));
    case 3: return c.a >= -32768 && c.a <= 32768 && c.b >= -32768 && c.b <= 32768 && !c.flags;
    case 4: return c.a > 0 && c.a <= 65535 && c.b == 0 && (c.flags == 0 || c.flags == 2);
    default: return false;
  }
}

// --- Owner secure-desktop enrollment policy (ADR draft, section 4) ----------
// Pure checks shared by the elevated writer, the worker and its native test.
// The writer maps the real registry DACL to AclEntry before calling.
enum class EnrollmentPresence { None, Biometric, WindowsHello };

inline bool enrollmentControlAllowed(bool hardwareBacked, EnrollmentPresence presence) {
  return hardwareBacked && presence != EnrollmentPresence::None;
}

// A key id is the registry subkey name: lowercase UUID, nothing else.
inline bool validEnrollmentKeyId(const char* id, size_t length) {
  if (!id || length != 36) return false;
  for (size_t i = 0; i < length; ++i) {
    const char c = id[i];
    if (i == 8 || i == 13 || i == 18 || i == 23) {
      if (c != '-') return false;
      continue;
    }
    if (!((c >= '0' && c <= '9') || (c >= 'a' && c <= 'f'))) return false;
  }
  return true;
}

// 32 bytes of Ed25519 public key as standard base64: 43 data characters + '='.
inline bool validEnrollmentPublicKey(const char* key, size_t length) {
  if (!key || length != 44 || key[43] != '=') return false;
  for (size_t i = 0; i < 43; ++i) {
    const char c = key[i];
    if (!((c >= 'A' && c <= 'Z') || (c >= 'a' && c <= 'z') ||
          (c >= '0' && c <= '9') || c == '+' || c == '/')) return false;
  }
  return true;
}

struct AclEntry {
  bool allow;
  bool system;
  bool administrators;
};

// The enrollment key may grant only SYSTEM and Administrators, and both must be
// present. Any other identity, or any deny ACE, makes the store unusable.
inline bool validEnrollmentAcl(const AclEntry* entries, size_t count) {
  if (!entries || count == 0) return false;
  bool system = false;
  bool administrators = false;
  for (size_t i = 0; i < count; ++i) {
    if (!entries[i].allow) return false;
    if (entries[i].system) system = true;
    if (entries[i].administrators) administrators = true;
    if (!entries[i].system && !entries[i].administrators) return false;
  }
  return system && administrators;
}
}
