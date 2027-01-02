// The service pipe's name and the exact rights a caller is given on it. The relay asks
// for these and no more: without FILE_APPEND_DATA it cannot create another instance.
#pragma once
#define WIN32_LEAN_AND_MEAN
#define NOMINMAX
#include <windows.h>

namespace amble::elevated {

constexpr wchar_t kServiceName[] = L"AmbleElevatedInput";
constexpr wchar_t kPipeName[] = L"\\\\.\\pipe\\amble-elevated-input";
constexpr DWORD kPipeClientRights = FILE_READ_DATA | FILE_WRITE_DATA | FILE_READ_ATTRIBUTES | FILE_READ_EA |
                                    READ_CONTROL | SYNCHRONIZE;

}  // namespace amble::elevated
