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
}
