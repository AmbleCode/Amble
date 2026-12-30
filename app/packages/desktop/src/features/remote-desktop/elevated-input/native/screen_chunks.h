// One captured screen picture, cut into sealed-frame plaintexts. Pure and bounded.
// Mirrors packages/protocol/src/desktop-elevated-screen.ts.
//
//   [0] 1 (screen chunk)  [1] 0
//   u32 BE picture number, u16 BE chunk index, u16 BE chunk count,
//   u16 BE width, u16 BE height, then JPEG bytes.
//
// A count of 0 means "no picture": the request was understood and nothing can be shown.
#pragma once
#include <algorithm>
#include "crypto.h"

namespace amble::elevated {

constexpr size_t kScreenHeader = 14;
constexpr size_t kScreenChunkData = kMaxPlaintext - kScreenHeader;
constexpr size_t kMaxScreenBytes = 768 * 1024;
constexpr int kMaxScreenWidth = 1600;
constexpr int kMaxScreenHeight = 1600;

inline Bytes screenChunkHeader(uint32_t picture, uint16_t index, uint16_t count, uint16_t width,
                               uint16_t height) {
  Bytes out{1, 0};
  for (int shift = 24; shift >= 0; shift -= 8) out.push_back(static_cast<uint8_t>(picture >> shift));
  for (uint16_t v : {index, count, width, height}) {
    out.push_back(static_cast<uint8_t>(v >> 8));
    out.push_back(static_cast<uint8_t>(v));
  }
  return out;
}

inline std::vector<Bytes> screenChunks(uint32_t picture, uint16_t width, uint16_t height, const Bytes& jpeg) {
  if (jpeg.empty() || jpeg.size() > kMaxScreenBytes || width == 0 || height == 0)
    return {screenChunkHeader(picture, 0, 0, 0, 0)};
  const uint16_t count = static_cast<uint16_t>((jpeg.size() + kScreenChunkData - 1) / kScreenChunkData);
  std::vector<Bytes> out;
  for (uint16_t i = 0; i < count; ++i) {
    Bytes chunk = screenChunkHeader(picture, i, count, width, height);
    const size_t at = static_cast<size_t>(i) * kScreenChunkData;
    const size_t take = std::min(kScreenChunkData, jpeg.size() - at);
    chunk.insert(chunk.end(), jpeg.begin() + at, jpeg.begin() + at + take);
    out.push_back(std::move(chunk));
  }
  return out;
}

}  // namespace amble::elevated
