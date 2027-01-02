// The plaintext inside a sealed input frame: one JSON object in the same shapes as the
// WindowsInputCommand lines in stream-relay/input-windows.ts (key, mouse, wheel, text).
// The parser is deliberately small and strict: a flat object, an allow-list of keys, no
// duplicate keys, bounded sizes, and nothing is guessed. Anything else is rejected.
#pragma once
#include <cstdint>
#include <string>
#include <vector>

namespace amble::elevated {

// Sas (Ctrl+Alt+Del) is never sent to the worker: the worker's decoder rejects it and
// encodeWorkerMessage refuses to encode it. Screen asks for one picture of the lock screen.
enum class EventKind : uint8_t { Key, MouseMove, MouseDown, MouseUp, Wheel, Text, Sas, Screen };

constexpr size_t kMaxTextUnits = 512;
constexpr int kMaxWheelNotches = 50;
constexpr int kNormalizedRange = 16384;

struct InputEvent {
  EventKind kind = EventKind::Key;
  bool down = true;        // Key
  uint16_t vk = 0;         // Key
  bool extended = false;   // Key
  uint8_t button = 0;      // Mouse: 0 left, 1 right, 2 middle
  bool normalized = false; // Mouse: x,y are 0..16384 fractions of the virtual screen
  int32_t x = 0, y = 0;    // Mouse
  int32_t dx = 0, dy = 0;  // Wheel
  std::vector<uint16_t> text;  // Text: UTF-16 units; 0x000A is sent as Return
  uint32_t lock = 0;  // the lock instance of the picture this was made on; 0 is ordinary input
};

inline bool isRelease(const InputEvent& e) {
  return (e.kind == EventKind::Key && !e.down) || e.kind == EventKind::MouseUp;
}

// Parses and validates one event. False for anything not exactly understood.
bool parseInputEvent(const uint8_t* data, size_t size, InputEvent& out);

// Service -> worker message (empty for Sas, which only the service handles): u16 LE length, then
// level, capabilities, kind, down, extended, button, normalized, vk(u16), x, y, dx, dy, lock (i32 LE), textCount(u16), text units (u16 LE).
// The worker decodes with the same strict bounds and trusts nothing it is sent.
constexpr size_t kMaxWorkerBody = 1 + 1 + 1 + 1 + 1 + 1 + 1 + 2 + 20 + 2 + 2 * kMaxTextUnits;
std::vector<uint8_t> encodeWorkerMessage(uint8_t level, uint8_t caps, const InputEvent& event);
bool decodeWorkerBody(const uint8_t* data, size_t size, uint8_t& level, uint8_t& caps, InputEvent& out);

}  // namespace amble::elevated
