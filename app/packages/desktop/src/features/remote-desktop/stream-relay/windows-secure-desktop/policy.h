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

// Frames may not leave the secure desktop until the same per-use proof that
// gates input has been verified. The worker defaults this to false.
inline bool framesAllowed(bool proofVerified, bool secureDesktop) {
  return !secureDesktop || proofVerified;
}

// The F5 bridge is admitted by its own signed identity, not by the Electron
// fuse sentinel. Amble.exe itself remains subject to hardenedCallerImage.
inline bool validBridgeAdmission(bool exactProgramFilesPath, bool publisherSigned,
    bool bridgeArgument, bool sameSession) {
  return exactProgramFilesPath && publisherSigned && bridgeArgument && sameSession;
}

// --- Owner secure-desktop enrollment policy (ADR, section 4) ----------------
// Pure checks shared by the elevated enroller, the worker and its native test.
// The enroller maps the real registry security descriptor to AclEntry before
// calling; unknown ACE kinds must never be accepted by a loose mapping.
enum class EnrollmentPresence { None, PerUseBiometric };
enum class EnrollmentAlgorithm { P256, RsaPss2048 };

inline bool enrollmentControlAllowed(bool platformKeystore, EnrollmentPresence presence) {
  return platformKeystore && presence == EnrollmentPresence::PerUseBiometric;
}

inline bool validEnrollmentAlgorithm(EnrollmentAlgorithm algorithm, size_t publicKeyLength) {
  return algorithm == EnrollmentAlgorithm::P256 ? publicKeyLength == 88
                                                : publicKeyLength >= 300 && publicKeyLength <= 1400;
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

// 65-byte uncompressed P-256 point (0x04 || X || Y) as standard base64.
inline bool validEnrollmentP256PublicKey(const char* key, size_t length) {
  if (!key || length != 88 || key[87] != '=') return false;
  // Base64 of the 0x04 uncompressed-point tag is "B" followed by A..P; decode
  // the point in the worker and reject an off-curve or identity value there.
  if (key[0] != 'B' || key[1] < 'A' || key[1] > 'P') return false;
  for (size_t i = 0; i < 87; ++i) {
    const char c = key[i];
    if (!((c >= 'A' && c <= 'Z') || (c >= 'a' && c <= 'z') ||
          (c >= '0' && c <= '9') || c == '+' || c == '/')) return false;
  }
  return true;
}

enum class AclAceType { Allow, Deny, Callback, Object, Conditional, Unknown };

struct AclEntry {
  AclAceType type;
  bool system;
  bool administrators;
  bool fullControl;
  bool inheritOnly;
};

// The enrollment store is usable only when the owner is SYSTEM or
// Administrators, the DACL is protected, the parent chain is protected, and
// every ACE is a non-inherited full-control allow for SYSTEM or Administrators.
inline bool validEnrollmentAcl(const char* ownerSid, bool daclProtected,
    bool parentChainProtected, const AclEntry* entries, size_t count) {
  if (!ownerSid || !daclProtected || !parentChainProtected || !entries || count == 0)
    return false;
  const bool systemOwner = !strcmp(ownerSid, "S-1-5-18");
  const bool administratorsOwner = !strcmp(ownerSid, "S-1-5-32-544");
  if (!systemOwner && !administratorsOwner) return false;
  bool system = false;
  bool administrators = false;
  for (size_t i = 0; i < count; ++i) {
    const AclEntry& entry = entries[i];
    if (entry.type != AclAceType::Allow || entry.inheritOnly || !entry.fullControl)
      return false;
    if (!entry.system && !entry.administrators) return false;
    if (entry.system) system = true;
    if (entry.administrators) administrators = true;
  }
  return system && administrators;
}
}
