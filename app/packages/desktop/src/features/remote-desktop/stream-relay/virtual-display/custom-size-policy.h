// Amble-owned resource bounds, shared by the native macOS and Windows helpers.
#pragma once
#include <stdint.h>
static inline int ambleCustomDisplaySize(uint32_t width, uint32_t height) {
  return width >= 320 && width <= 7680 && height >= 200 && height <= 7680 &&
    (uint64_t)width * (uint64_t)height <= 16777216;
}
static inline int ambleCustomDisplayRefresh(uint32_t refreshHz) {
  return refreshHz >= 30 && refreshHz <= 240;
}
