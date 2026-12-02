#pragma once
#include <algorithm>
#include <cstddef>
#include <cstring>

namespace ambleOwnerDesktop {
// Electron's documented v1 fuse wire. A general Node runtime is not a trusted
// caller for SYSTEM capture, even when its executable has a valid signature.
inline bool hardenedCallerWire(const unsigned char* wire, size_t available) {
  if (!wire || available < 10 || wire[0] != 1 || wire[1] < 8 || wire[1] > 32 ||
      available < static_cast<size_t>(wire[1]) + 2) return false;
  for (size_t i = 0; i < wire[1]; ++i) {
    const auto state = wire[i + 2];
    if (state != '0' && state != '1' && state != 'r') return false;
  }
  const auto* fuses = wire + 2;
  return fuses[0] == '0' && fuses[2] == '0' && fuses[3] == '0' &&
    fuses[4] == '1' && fuses[5] == '1' && fuses[7] == '0';
}
inline bool hardenedCallerBytes(const unsigned char* bytes, size_t size) {
  static constexpr char sentinel[] = "dL7pKGdnNz796PbbjQWNKmHXBZaB9tsX";
  constexpr size_t length = sizeof(sentinel) - 1;
  if (!bytes || size < length + 10) return false;
  const auto* end = bytes + size;
  const auto* found = std::search(bytes, end, sentinel, sentinel + length);
  if (found == end || std::search(found + length, end, sentinel, sentinel + length) != end) return false;
  const auto* wire = found + length;
  return hardenedCallerWire(wire, static_cast<size_t>(end - wire));
}
}
