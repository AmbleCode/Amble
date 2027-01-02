// Pipe framing: u32 LE length (type byte + payload, at most kMaxFrame), u8 type, payload.
// The length is checked before any buffer is sized, so a hostile peer cannot make the
// service allocate more than the largest frame the current state accepts.
#pragma once
#include "crypto.h"

namespace amble::elevated {

constexpr uint32_t kMaxFrame = 8192;

enum FrameType : uint8_t {
  kHelloDevice = 1,   // deviceKey65 deviceEph65
  kHelloService = 2,  // serviceKey65 serviceEph65 challenge32 serviceSig64
  kDeviceProof = 3,   // deviceSig64
  kReady = 4,         // level byte
  kRefused = 5,       // code byte
  kSealedInput = 6,   // counter u64 BE, ciphertext || tag; also service to device (screen)
  kEnrollPending = 7, // serviceKey65: unknown device recorded for --enroll; connection then closes
  kForget = 8,        // deviceKey65: the pairing was removed; drop its grant, then close
};

enum RefusalCode : uint8_t {
  kUnknownDevice = 1,
  kBadSignature = 2,
  kNotGranted = 3,
  kMalformed = 4,
  kBusy = 5,
};

constexpr size_t kHelloDeviceSize = 2 * kPoint;
constexpr size_t kHelloServiceSize = 2 * kPoint + kChallenge + kSignature;
constexpr size_t kSealedHeader = 8;

struct Frame {
  uint8_t type = 0;
  Bytes payload;
};

enum class DecodeStatus { Ok, Truncated, TooLarge, Empty, Trailing };

// Reads and validates the 4-byte length prefix. `limit` is the largest length the caller
// will accept now. Returns false for zero or oversized lengths.
inline bool parseLength(const uint8_t header[4], uint32_t limit, uint32_t& length) {
  length = static_cast<uint32_t>(header[0]) | static_cast<uint32_t>(header[1]) << 8 |
           static_cast<uint32_t>(header[2]) << 16 | static_cast<uint32_t>(header[3]) << 24;
  if (limit > kMaxFrame) limit = kMaxFrame;
  return length >= 1 && length <= limit;
}

inline Bytes encodeFrame(uint8_t type, const Bytes& payload) {
  const uint32_t length = static_cast<uint32_t>(payload.size() + 1);
  Bytes out = {static_cast<uint8_t>(length), static_cast<uint8_t>(length >> 8),
               static_cast<uint8_t>(length >> 16), static_cast<uint8_t>(length >> 24), type};
  out.insert(out.end(), payload.begin(), payload.end());
  return out;
}

// Decodes one complete frame held in memory (tests and the in-memory transport).
inline DecodeStatus decodeFrame(const uint8_t* data, size_t size, uint32_t limit, Frame& frame) {
  if (size < 4) return DecodeStatus::Truncated;
  const uint32_t declared = static_cast<uint32_t>(data[0]) | static_cast<uint32_t>(data[1]) << 8 |
                            static_cast<uint32_t>(data[2]) << 16 | static_cast<uint32_t>(data[3]) << 24;
  if (declared == 0) return DecodeStatus::Empty;
  if (declared > kMaxFrame || declared > limit) return DecodeStatus::TooLarge;
  if (size - 4 < declared) return DecodeStatus::Truncated;
  if (size - 4 > declared) return DecodeStatus::Trailing;
  frame.type = data[4];
  frame.payload.assign(data + 5, data + 4 + declared);
  return DecodeStatus::Ok;
}

}  // namespace amble::elevated
