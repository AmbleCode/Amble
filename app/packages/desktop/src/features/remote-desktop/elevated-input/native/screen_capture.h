// A JPEG of the whole virtual screen of the calling thread's desktop. Windows only; used by
// the worker after it has joined the input desktop. The thread must own no windows.
#pragma once
#include "crypto.h"

namespace amble::elevated {

// False when nothing could be captured or the picture would not fit kMaxScreenBytes.
bool captureScreenJpeg(Bytes& jpeg, uint16_t& width, uint16_t& height);

}  // namespace amble::elevated
