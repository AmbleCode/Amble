#include "input_event.h"
#include <cstring>
#include <map>

namespace amble::elevated {

namespace {

struct Reader {
  const uint8_t* p;
  const uint8_t* end;
  bool eof() const { return p >= end; }
  void space() { while (p < end && (*p == ' ' || *p == '\t' || *p == '\r' || *p == '\n')) ++p; }
  bool take(char c) { if (p < end && *p == static_cast<uint8_t>(c)) { ++p; return true; } return false; }
};

enum class Type { String, Number, Bool, Null, NumberArray };
struct Value {
  Type type = Type::Null;
  std::string text;             // String, raw UTF-8 after unescaping to UTF-16 handled in `units`
  std::vector<uint16_t> units;  // String as UTF-16
  double number = 0;
  bool boolean = false;
};

bool hex4(Reader& r, uint32_t& v) {
  if (r.end - r.p < 4) return false;
  v = 0;
  for (int i = 0; i < 4; ++i) {
    const uint8_t c = *r.p++;
    v <<= 4;
    if (c >= '0' && c <= '9') v |= c - '0';
    else if (c >= 'a' && c <= 'f') v |= c - 'a' + 10;
    else if (c >= 'A' && c <= 'F') v |= c - 'A' + 10;
    else return false;
  }
  return true;
}

void pushCodePoint(std::vector<uint16_t>& units, uint32_t cp) {
  if (cp >= 0x10000) {
    cp -= 0x10000;
    units.push_back(static_cast<uint16_t>(0xD800 + (cp >> 10)));
    units.push_back(static_cast<uint16_t>(0xDC00 + (cp & 0x3FF)));
  } else {
    units.push_back(static_cast<uint16_t>(cp));
  }
}

bool parseString(Reader& r, Value& v) {
  if (!r.take('"')) return false;
  v.type = Type::String;
  v.units.clear();
  while (true) {
    if (r.eof()) return false;
    const uint8_t c = *r.p++;
    if (c == '"') break;
    if (v.units.size() > kMaxTextUnits + 2) return false;
    if (c < 0x20 || c == 0x7f) return false;
    if (c == '\\') {
      if (r.eof()) return false;
      const uint8_t e = *r.p++;
      switch (e) {
        case '"': case '\\': case '/': v.units.push_back(e); break;
        case 'b': v.units.push_back(8); break;
        case 'f': v.units.push_back(12); break;
        case 'n': v.units.push_back(10); break;
        case 'r': v.units.push_back(13); break;
        case 't': v.units.push_back(9); break;
        case 'u': {
          uint32_t u;
          if (!hex4(r, u)) return false;
          if (u >= 0xD800 && u <= 0xDBFF) {
            uint32_t low;
            if (r.end - r.p < 2 || r.p[0] != '\\' || r.p[1] != 'u') return false;
            r.p += 2;
            if (!hex4(r, low) || low < 0xDC00 || low > 0xDFFF) return false;
            v.units.push_back(static_cast<uint16_t>(u));
            v.units.push_back(static_cast<uint16_t>(low));
          } else if (u >= 0xDC00 && u <= 0xDFFF) {
            return false;
          } else {
            v.units.push_back(static_cast<uint16_t>(u));
          }
          break;
        }
        default: return false;
      }
      continue;
    }
    if (c < 0x80) { v.units.push_back(c); continue; }
    // Strict UTF-8: no overlongs, surrogates or values above U+10FFFF.
    int extra; uint32_t cp, minimum;
    if ((c & 0xE0) == 0xC0) { extra = 1; cp = c & 0x1F; minimum = 0x80; }
    else if ((c & 0xF0) == 0xE0) { extra = 2; cp = c & 0x0F; minimum = 0x800; }
    else if ((c & 0xF8) == 0xF0) { extra = 3; cp = c & 0x07; minimum = 0x10000; }
    else return false;
    if (r.end - r.p < extra) return false;
    for (int i = 0; i < extra; ++i) {
      const uint8_t n = *r.p++;
      if ((n & 0xC0) != 0x80) return false;
      cp = (cp << 6) | (n & 0x3F);
    }
    if (cp < minimum || cp > 0x10FFFF || (cp >= 0xD800 && cp <= 0xDFFF)) return false;
    pushCodePoint(v.units, cp);
  }
  v.text.clear();
  for (uint16_t u : v.units) {
    if (u >= 0x80) { v.text.clear(); break; }
    v.text.push_back(static_cast<char>(u));
  }
  return true;
}

bool parseNumber(Reader& r, double& out) {
  const uint8_t* start = r.p;
  bool negative = r.take('-');
  if (r.eof() || *r.p < '0' || *r.p > '9') return false;
  double value = 0;
  int digits = 0;
  while (!r.eof() && *r.p >= '0' && *r.p <= '9') {
    if (++digits > 9) return false;
    value = value * 10 + (*r.p++ - '0');
  }
  if (r.take('.')) {
    double scale = 0.1;
    int fraction = 0;
    while (!r.eof() && *r.p >= '0' && *r.p <= '9') {
      if (++fraction > 9) return false;
      value += (*r.p++ - '0') * scale;
      scale /= 10;
    }
    if (!fraction) return false;
  }
  if (!r.eof() && (*r.p == 'e' || *r.p == 'E')) return false;
  if (r.p == start) return false;
  out = negative ? -value : value;
  return true;
}

bool parseValue(Reader& r, Value& v) {
  r.space();
  if (r.eof()) return false;
  const uint8_t c = *r.p;
  if (c == '"') return parseString(r, v);
  if (c == '[') {
    ++r.p;
    v.type = Type::NumberArray;
    r.space();
    if (r.take(']')) return true;
    for (int count = 0;; ++count) {
      if (count >= 1024) return false;
      double ignored;
      r.space();
      if (!parseNumber(r, ignored)) return false;
      r.space();
      if (r.take(']')) return true;
      if (!r.take(',')) return false;
    }
  }
  if (c == 't' && r.end - r.p >= 4 && !std::memcmp(r.p, "true", 4)) { r.p += 4; v.type = Type::Bool; v.boolean = true; return true; }
  if (c == 'f' && r.end - r.p >= 5 && !std::memcmp(r.p, "false", 5)) { r.p += 5; v.type = Type::Bool; v.boolean = false; return true; }
  if (c == 'n' && r.end - r.p >= 4 && !std::memcmp(r.p, "null", 4)) { r.p += 4; v.type = Type::Null; return true; }
  v.type = Type::Number;
  return parseNumber(r, v.number);
}

struct KeyDef { const char* name; uint16_t vk; bool extended; };
const KeyDef kCodes[] = {
  {"Space", 0x20, false}, {"Enter", 0x0d, false}, {"Tab", 0x09, false}, {"Escape", 0x1b, false},
  {"Backspace", 0x08, false}, {"CapsLock", 0x14, false}, {"NumLock", 0x90, false},
  {"ScrollLock", 0x91, false}, {"Pause", 0x13, false}, {"PrintScreen", 0x2c, false},
  {"NumpadAdd", 0x6b, false}, {"NumpadSubtract", 0x6d, false}, {"NumpadMultiply", 0x6a, false},
  {"NumpadDecimal", 0x6e, false},
  {"ArrowUp", 0x26, true}, {"ArrowDown", 0x28, true}, {"ArrowLeft", 0x25, true}, {"ArrowRight", 0x27, true},
  {"Home", 0x24, true}, {"End", 0x23, true}, {"PageUp", 0x21, true}, {"PageDown", 0x22, true},
  {"Insert", 0x2d, true}, {"Delete", 0x2e, true}, {"NumpadDivide", 0x6f, true}, {"NumpadEnter", 0x0d, true},
  {"ShiftLeft", 0xa0, false}, {"ShiftRight", 0xa1, false}, {"ControlLeft", 0xa2, false},
  {"ControlRight", 0xa3, true}, {"AltLeft", 0xa4, false}, {"AltRight", 0xa5, true},
  {"MetaLeft", 0x5b, false}, {"MetaRight", 0x5c, true}, {"ContextMenu", 0x5d, true},
};
// Key names a viewer without physical codes may send.
const KeyDef kNames[] = {
  {"Enter", 0x0d, false}, {"Tab", 0x09, false}, {"Escape", 0x1b, false}, {"Backspace", 0x08, false},
  {"Delete", 0x2e, true}, {" ", 0x20, false}, {"Space", 0x20, false},
  {"ArrowUp", 0x26, true}, {"ArrowDown", 0x28, true}, {"ArrowLeft", 0x25, true}, {"ArrowRight", 0x27, true},
  {"Home", 0x24, true}, {"End", 0x23, true}, {"PageUp", 0x21, true}, {"PageDown", 0x22, true},
  {"Shift", 0x10, false}, {"Control", 0x11, false}, {"Alt", 0x12, false},
};

bool lookup(const KeyDef* table, size_t count, const std::string& name, uint16_t& vk, bool& extended) {
  for (size_t i = 0; i < count; ++i) {
    if (name == table[i].name) { vk = table[i].vk; extended = table[i].extended; return true; }
  }
  return false;
}

bool keyFromCode(const std::string& code, uint16_t& vk, bool& extended) {
  extended = false;
  if (code.size() == 4 && code.compare(0, 3, "Key") == 0 && code[3] >= 'A' && code[3] <= 'Z') { vk = static_cast<uint16_t>(code[3]); return true; }
  if (code.size() == 6 && code.compare(0, 5, "Digit") == 0 && code[5] >= '0' && code[5] <= '9') { vk = static_cast<uint16_t>(code[5]); return true; }
  if (code.size() == 7 && code.compare(0, 6, "Numpad") == 0 && code[6] >= '0' && code[6] <= '9') { vk = static_cast<uint16_t>(0x60 + code[6] - '0'); return true; }
  if (code.size() >= 2 && code.size() <= 3 && code[0] == 'F') {
    int n = 0;
    for (size_t i = 1; i < code.size(); ++i) { if (code[i] < '0' || code[i] > '9') return false; n = n * 10 + code[i] - '0'; }
    if (code[1] == '0' || n < 1 || n > 12) return false;
    vk = static_cast<uint16_t>(0x70 + n - 1);
    return true;
  }
  return lookup(kCodes, sizeof(kCodes) / sizeof(kCodes[0]), code, vk, extended);
}

bool whole(double v, int32_t low, int32_t high, int32_t& out) {
  if (v < low || v > high) return false;
  const double rounded = v < 0 ? v - 0.5 : v + 0.5;
  out = static_cast<int32_t>(rounded);
  return true;
}

}  // namespace

bool parseInputEvent(const uint8_t* data, size_t size, InputEvent& out) {
  out = InputEvent{};
  if (!data || size == 0 || size > 4096) return false;
  Reader r{data, data + size};
  r.space();
  if (!r.take('{')) return false;
  std::map<std::string, Value> fields;
  r.space();
  if (!r.take('}')) {
    while (true) {
      r.space();
      Value keyValue;
      if (!parseString(r, keyValue) || keyValue.text.empty() && !keyValue.units.empty()) return false;
      static const char* allowed[] = {"kind", "key", "code", "down", "vk", "sessionId", "action",
                                      "x", "y", "button", "normalized", "dx", "dy", "text", "units", "lock"};
      bool known = false;
      for (const char* name : allowed) if (keyValue.text == name) known = true;
      if (!known || fields.count(keyValue.text) || fields.size() >= 16) return false;
      r.space();
      if (!r.take(':')) return false;
      Value value;
      if (!parseValue(r, value)) return false;
      fields[keyValue.text] = std::move(value);
      r.space();
      if (r.take('}')) break;
      if (!r.take(',')) return false;
    }
  }
  r.space();
  if (!r.eof()) return false;

  auto str = [&](const char* name, const Value*& v) {
    auto it = fields.find(name);
    v = it == fields.end() ? nullptr : &it->second;
    return v == nullptr || v->type == Type::String;
  };
  auto num = [&](const char* name, const Value*& v) {
    auto it = fields.find(name);
    v = it == fields.end() ? nullptr : &it->second;
    return v == nullptr || v->type == Type::Number;
  };
  auto flag = [&](const char* name, const Value*& v) {
    auto it = fields.find(name);
    v = it == fields.end() ? nullptr : &it->second;
    return v == nullptr || v->type == Type::Bool;
  };
  const Value *kind, *key, *code, *down, *vk, *action, *x, *y, *button, *normalized, *dx, *dy, *text;
  if (!str("kind", kind) || !kind || !str("key", key) || !str("code", code) || !flag("down", down) ||
      !num("vk", vk) || !str("action", action) || !num("x", x) || !num("y", y) || !str("button", button) ||
      !flag("normalized", normalized) || !num("dx", dx) || !num("dy", dy) || !str("text", text))
    return false;
  const Value* ignored;
  if (!str("sessionId", ignored)) return false;
  auto units = fields.find("units");
  if (units != fields.end() && units->second.type != Type::NumberArray) return false;

  if (kind->text == "sas" || kind->text == "screen") {
    // Exactly {"kind":...}: any other field, even an ignored one, is rejected.
    if (fields.size() != 1) return false;
    out.kind = kind->text == "sas" ? EventKind::Sas : EventKind::Screen;
    return true;
  }
  const Value* lock;
  if (!num("lock", lock)) return false;
  if (lock) {
    int32_t instance;
    if (!whole(lock->number, 1, 0x7fffffff, instance) || instance != lock->number) return false;
    out.lock = static_cast<uint32_t>(instance);
  }
  if (kind->text == "key") {
    if (x || y || action || button || normalized || dx || dy || text) return false;
    out.kind = EventKind::Key;
    out.down = down ? down->boolean : true;
    if (code && keyFromCode(code->text, out.vk, out.extended)) return true;
    if (code && !code->text.empty() && !(key && !key->text.empty())) return false;
    if (vk) {
      int32_t v;
      if (!whole(vk->number, 0, 255, v) || !((v >= 0x30 && v <= 0x39) || (v >= 0x41 && v <= 0x5A))) return false;
      out.vk = static_cast<uint16_t>(v);
      out.extended = false;
      return true;
    }
    if (!key) return false;
    if (lookup(kNames, sizeof(kNames) / sizeof(kNames[0]), key->text, out.vk, out.extended)) return true;
    if (key->text.size() == 1) {
      char c = key->text[0];
      if (c >= 'a' && c <= 'z') c = static_cast<char>(c - 'a' + 'A');
      if ((c >= '0' && c <= '9') || (c >= 'A' && c <= 'Z')) { out.vk = static_cast<uint16_t>(c); out.extended = false; return true; }
    }
    return false;
  }
  if (kind->text == "mouse") {
    if (key || code || down || vk || dx || dy || text) return false;
    if (!action || !x || !y) return false;
    out.normalized = normalized ? normalized->boolean : false;
    const int32_t low = out.normalized ? 0 : -100000, high = out.normalized ? kNormalizedRange : 100000;
    if (!whole(x->number, low, high, out.x) || !whole(y->number, low, high, out.y)) return false;
    if (action->text == "move") out.kind = EventKind::MouseMove;
    else if (action->text == "down") out.kind = EventKind::MouseDown;
    else if (action->text == "up") out.kind = EventKind::MouseUp;
    else return false;
    if (button) {
      if (out.kind == EventKind::MouseMove) return false;
      if (button->text == "left") out.button = 0;
      else if (button->text == "right") out.button = 1;
      else if (button->text == "middle") out.button = 2;
      else return false;
    }
    return true;
  }
  if (kind->text == "wheel") {
    if (key || code || down || vk || action || x || y || button || normalized || text) return false;
    if (!dx || !dy) return false;
    out.kind = EventKind::Wheel;
    if (!whole(dx->number, -kMaxWheelNotches, kMaxWheelNotches, out.dx) ||
        !whole(dy->number, -kMaxWheelNotches, kMaxWheelNotches, out.dy)) return false;
    return out.dx != 0 || out.dy != 0;
  }
  if (kind->text == "text") {
    if (key || code || down || vk || action || x || y || button || normalized || dx || dy) return false;
    if (!text || text->units.empty() || text->units.size() > kMaxTextUnits) return false;
    out.kind = EventKind::Text;
    for (uint16_t u : text->units) {
      if (u < 0x20 && u != 0x0a && u != 0x09) return false;
      if (u == 0x7f) return false;
    }
    out.text = text->units;
    return true;
  }
  return false;
}

namespace {
void put16(std::vector<uint8_t>& o, uint32_t v) { o.push_back(static_cast<uint8_t>(v)); o.push_back(static_cast<uint8_t>(v >> 8)); }
void put32(std::vector<uint8_t>& o, int32_t v) {
  const uint32_t u = static_cast<uint32_t>(v);
  for (int i = 0; i < 4; ++i) o.push_back(static_cast<uint8_t>(u >> (8 * i)));
}
int32_t get32(const uint8_t* p) {
  return static_cast<int32_t>(static_cast<uint32_t>(p[0]) | static_cast<uint32_t>(p[1]) << 8 |
                              static_cast<uint32_t>(p[2]) << 16 | static_cast<uint32_t>(p[3]) << 24);
}
}  // namespace

std::vector<uint8_t> encodeWorkerMessage(uint8_t level, uint8_t caps, const InputEvent& e) {
  if (e.kind == EventKind::Sas) return {};  // the worker is never told about it
  std::vector<uint8_t> body;
  body.push_back(level);
  body.push_back(caps);
  body.push_back(static_cast<uint8_t>(e.kind));
  body.push_back(e.down ? 1 : 0);
  body.push_back(e.extended ? 1 : 0);
  body.push_back(e.button);
  body.push_back(e.normalized ? 1 : 0);
  put16(body, e.vk);
  put32(body, e.x); put32(body, e.y); put32(body, e.dx); put32(body, e.dy);
  put32(body, static_cast<int32_t>(e.lock));
  put16(body, static_cast<uint32_t>(e.text.size()));
  for (uint16_t u : e.text) put16(body, u);
  std::vector<uint8_t> out;
  put16(out, static_cast<uint32_t>(body.size()));
  out.insert(out.end(), body.begin(), body.end());
  return out;
}

bool decodeWorkerBody(const uint8_t* d, size_t size, uint8_t& level, uint8_t& caps, InputEvent& e) {
  e = InputEvent{};
  if (!d || size < 31 || size > kMaxWorkerBody) return false;
  level = d[0];
  caps = d[1];
  d += 1;  // the offsets below are those of the fields after level and capabilities
  --size;
  if (level > 3 || d[1] > static_cast<uint8_t>(EventKind::Screen) ||
      d[1] == static_cast<uint8_t>(EventKind::Sas) || d[2] > 1 || d[3] > 1 || d[4] > 2 || d[5] > 1)
    return false;
  e.kind = static_cast<EventKind>(d[1]);
  e.down = d[2] != 0;
  e.extended = d[3] != 0;
  e.button = d[4];
  e.normalized = d[5] != 0;
  e.vk = static_cast<uint16_t>(d[6] | d[7] << 8);
  e.x = get32(d + 8); e.y = get32(d + 12); e.dx = get32(d + 16); e.dy = get32(d + 20);
  e.lock = static_cast<uint32_t>(get32(d + 24));
  const size_t count = static_cast<size_t>(d[28] | d[29] << 8);
  if (size != 30 + 2 * count || count > kMaxTextUnits) return false;
  if ((e.kind == EventKind::Text) != (count > 0)) return false;
  for (size_t i = 0; i < count; ++i) e.text.push_back(static_cast<uint16_t>(d[30 + 2 * i] | d[31 + 2 * i] << 8));
  if (e.kind == EventKind::Key && (e.vk == 0 || e.vk > 254)) return false;
  if (e.kind == EventKind::Wheel &&
      (e.dx < -kMaxWheelNotches || e.dx > kMaxWheelNotches || e.dy < -kMaxWheelNotches || e.dy > kMaxWheelNotches))
    return false;
  if (e.kind == EventKind::MouseMove || e.kind == EventKind::MouseDown || e.kind == EventKind::MouseUp) {
    const int32_t low = e.normalized ? 0 : -100000, high = e.normalized ? kNormalizedRange : 100000;
    if (e.x < low || e.x > high || e.y < low || e.y > high) return false;
  }
  return true;
}

}  // namespace amble::elevated
