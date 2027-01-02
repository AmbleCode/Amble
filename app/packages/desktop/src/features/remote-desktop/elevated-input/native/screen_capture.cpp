// Screen capture with GDI, following the method of WebRTC's ScreenCapturerWinGdi (the
// capturer used by Chromium's Chrome Remote Desktop host): BitBlt of the virtual screen
// with CAPTUREBLT on the thread's current (input) desktop. JPEG encoding uses the Windows
// Imaging Component. Notice for the WebRTC source: ./NOTICE.md.
#define WIN32_LEAN_AND_MEAN
#define NOMINMAX
#include <windows.h>
#include <objbase.h>
#include <objidl.h>
#include <propidl.h>
#include <wincodec.h>
#include <algorithm>
#include "screen_capture.h"
#include "screen_chunks.h"

#pragma comment(lib, "gdi32.lib")
#pragma comment(lib, "ole32.lib")
#pragma comment(lib, "oleaut32.lib")
#pragma comment(lib, "windowscodecs.lib")

namespace amble::elevated {

namespace {

template <typename T>
struct Com {
  T* p = nullptr;
  ~Com() { if (p) p->Release(); }
};

bool encodeJpeg(IWICImagingFactory* factory, HBITMAP bitmap, float quality, Bytes& out) {
  Com<IWICBitmap> source;
  if (FAILED(factory->CreateBitmapFromHBITMAP(bitmap, nullptr, WICBitmapIgnoreAlpha, &source.p))) return false;
  Com<IStream> stream;
  if (FAILED(CreateStreamOnHGlobal(nullptr, TRUE, &stream.p))) return false;
  Com<IWICBitmapEncoder> encoder;
  if (FAILED(factory->CreateEncoder(GUID_ContainerFormatJpeg, nullptr, &encoder.p)) ||
      FAILED(encoder.p->Initialize(stream.p, WICBitmapEncoderNoCache)))
    return false;
  Com<IWICBitmapFrameEncode> frame;
  Com<IPropertyBag2> options;
  if (FAILED(encoder.p->CreateNewFrame(&frame.p, &options.p))) return false;
  PROPBAG2 name = {};
  wchar_t property[] = L"ImageQuality";
  name.pstrName = property;
  VARIANT value = {};
  value.vt = VT_R4;
  value.fltVal = quality;
  if (FAILED(options.p->Write(1, &name, &value)) || FAILED(frame.p->Initialize(options.p)) ||
      FAILED(frame.p->WriteSource(source.p, nullptr)) || FAILED(frame.p->Commit()) || FAILED(encoder.p->Commit()))
    return false;
  STATSTG stat = {};
  if (FAILED(stream.p->Stat(&stat, STATFLAG_NONAME)) || stat.cbSize.QuadPart == 0 ||
      stat.cbSize.QuadPart > kMaxScreenBytes)
    return false;
  const LARGE_INTEGER start = {};
  if (FAILED(stream.p->Seek(start, STREAM_SEEK_SET, nullptr))) return false;
  out.resize(static_cast<size_t>(stat.cbSize.QuadPart));
  ULONG read = 0;
  return SUCCEEDED(stream.p->Read(out.data(), static_cast<ULONG>(out.size()), &read)) && read == out.size();
}

}  // namespace

bool captureScreenJpeg(Bytes& jpeg, uint16_t& width, uint16_t& height) {
  jpeg.clear();
  const int left = GetSystemMetrics(SM_XVIRTUALSCREEN), top = GetSystemMetrics(SM_YVIRTUALSCREEN);
  const int sourceWidth = GetSystemMetrics(SM_CXVIRTUALSCREEN), sourceHeight = GetSystemMetrics(SM_CYVIRTUALSCREEN);
  if (sourceWidth <= 0 || sourceHeight <= 0) return false;
  // Scale down to fit, keeping the shape, so the viewer's fractions still map to the screen.
  const double scale = std::min({1.0, static_cast<double>(kMaxScreenWidth) / sourceWidth,
                                 static_cast<double>(kMaxScreenHeight) / sourceHeight});
  const int targetWidth = std::max(1, static_cast<int>(sourceWidth * scale));
  const int targetHeight = std::max(1, static_cast<int>(sourceHeight * scale));

  const HDC screen = GetDC(nullptr);
  if (!screen) return false;
  const HDC memory = CreateCompatibleDC(screen);
  const HBITMAP bitmap = memory ? CreateCompatibleBitmap(screen, targetWidth, targetHeight) : nullptr;
  bool copied = false;
  if (bitmap) {
    const HGDIOBJ previous = SelectObject(memory, bitmap);
    SetStretchBltMode(memory, HALFTONE);
    SetBrushOrgEx(memory, 0, 0, nullptr);
    copied = StretchBlt(memory, 0, 0, targetWidth, targetHeight, screen, left, top, sourceWidth, sourceHeight,
                        SRCCOPY | CAPTUREBLT) != FALSE;
    SelectObject(memory, previous);
  }
  bool encoded = false;
  if (copied) {
    Com<IWICImagingFactory> factory;
    if (SUCCEEDED(CoCreateInstance(CLSID_WICImagingFactory, nullptr, CLSCTX_INPROC_SERVER,
                                   IID_PPV_ARGS(&factory.p)))) {
      // A busy screen that does not fit is sent again at a lower quality, once.
      for (const float quality : {0.6f, 0.3f}) {
        encoded = encodeJpeg(factory.p, bitmap, quality, jpeg);
        if (encoded) break;
      }
    }
  }
  if (bitmap) DeleteObject(bitmap);
  if (memory) DeleteDC(memory);
  ReleaseDC(nullptr, screen);
  if (!encoded) { jpeg.clear(); return false; }
  width = static_cast<uint16_t>(targetWidth);
  height = static_cast<uint16_t>(targetHeight);
  return true;
}

}  // namespace amble::elevated
