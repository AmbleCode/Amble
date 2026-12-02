// Adds a bounded requested mode to the existing protected VDD catalog.
// No driver restart, monitor-count change, remote paths or signed-package mutation.
#pragma once
#include "custom-size-policy.h"
#include "windows-package-trust.h"
#include <xmllite.h>
#include <shlwapi.h>
#include <wrl/client.h>
#include <set>
#include <string>
#include <vector>
#pragma comment(lib, "xmllite.lib")
#pragma comment(lib, "shlwapi.lib")

namespace ambleVddCustom {
constexpr size_t maxBytes = 65536;
constexpr size_t maxModes = 64;
struct Resolution { unsigned long width = 0, height = 0; std::set<double> rates; };
struct Catalog { std::vector<Resolution> resolutions; std::set<double> globalRates; };

inline bool hasCapacity(const Catalog& catalog, bool customRefresh = false) {
  size_t count = 0;
  for (const auto& resolution : catalog.resolutions) {
    auto rates = resolution.rates;
    rates.insert(catalog.globalRates.begin(), catalog.globalRates.end());
    count += rates.size();
  }
  if (customRefresh) return count + catalog.globalRates.size() + 1 <= maxModes;
  auto added = catalog.globalRates; added.insert(60);
  return count + added.size() <= maxModes;
}

inline bool decimal(const std::wstring& text, double& result) {
  if (text.empty() || text.size() > 16) return false;
  bool point = false, digit = false;
  for (wchar_t c : text) {
    if (c >= L'0' && c <= L'9') { digit = true; continue; }
    if (c == L'.' && !point) { point = true; continue; }
    return false;
  }
  if (!digit) return false;
  wchar_t* end = nullptr; result = wcstod(text.c_str(), &end);
  return end && !*end && result > 0 && result <= 32768;
}

inline bool parse(const std::string& bytes, Catalog& catalog) {
  if (bytes.empty() || bytes.size() > maxBytes || bytes.find('\0') != std::string::npos) return false;
  Microsoft::WRL::ComPtr<IStream> stream;
  stream.Attach(SHCreateMemStream(reinterpret_cast<const BYTE*>(bytes.data()), static_cast<UINT>(bytes.size())));
  Microsoft::WRL::ComPtr<IXmlReader> reader;
  if (!stream || FAILED(CreateXmlReader(__uuidof(IXmlReader), reinterpret_cast<void**>(reader.GetAddressOf()), nullptr)) ||
      FAILED(reader->SetProperty(XmlReaderProperty_DtdProcessing, DtdProcessing_Prohibit)) ||
      FAILED(reader->SetProperty(XmlReaderProperty_XmlResolver, 0)) || FAILED(reader->SetInput(stream.Get()))) return false;
  catalog = {};
  std::vector<std::wstring> stack;
  Resolution current;
  std::wstring field;
  unsigned int roots = 0, containers = 0, globals = 0;
  bool haveWidth = false, haveHeight = false;
  XmlNodeType type; HRESULT result;
  while ((result = reader->Read(&type)) == S_OK) {
    UINT depth = 0;
    if (FAILED(reader->GetDepth(&depth)) || depth > 16) return false;
    // XmlLite reports an end element before decrementing its open-element depth.
    if (type == XmlNodeType_EndElement && depth > 0) --depth;
    if (type == XmlNodeType_Element) {
      const wchar_t* name = nullptr; const wchar_t* space = nullptr; UINT length = 0, spaceLength = 0;
      if (FAILED(reader->GetLocalName(&name, &length)) || FAILED(reader->GetNamespaceUri(&space, &spaceLength))) return false;
      if (depth <= 3 && spaceLength) return false;
      stack.resize(depth + 1); stack[depth].assign(name, length); field.clear();
      if (!depth && (stack[0] != L"vdd_settings" || ++roots != 1)) return false;
      if (depth == 1 && stack[1] == L"resolutions" && ++containers != 1) return false;
      if (depth == 1 && stack[1] == L"global" && ++globals != 1) return false;
      if (depth == 2 && stack[1] == L"resolutions") {
        if (stack[2] != L"resolution" || reader->IsEmptyElement()) return false;
        current = {}; haveWidth = false; haveHeight = false;
      }
      if (depth == 3 && stack[1] == L"resolutions" && stack[2] == L"resolution" &&
          stack[3] != L"width" && stack[3] != L"height" && stack[3] != L"refresh_rate") return false;
      continue;
    }
    if (type == XmlNodeType_Text || type == XmlNodeType_CDATA) {
      if (stack.size() < 3) continue;
      const bool dimension = stack.size() == 4 && stack[1] == L"resolutions";
      const bool rate = stack.size() == 3 && stack[1] == L"global" && stack[2] == L"g_refresh_rate";
      if (!dimension && !rate) continue;
      const wchar_t* value = nullptr; UINT length = 0;
      if (FAILED(reader->GetValue(&value, &length)) || field.size() + length > 16) return false;
      field.append(value, length); continue;
    }
    if (type != XmlNodeType_EndElement) continue;
    if ((depth == 3 && stack.size() == 4 && stack[1] == L"resolutions") ||
        (depth == 2 && stack.size() == 3 && stack[1] == L"global" && stack[2] == L"g_refresh_rate")) {
      double value = 0;
      if (!decimal(field, value)) return false;
      const auto& name = stack[depth];
      if (name == L"width" || name == L"height") {
        if (value != static_cast<unsigned long>(value)) return false;
        if (name == L"width") { if (haveWidth) return false; current.width = static_cast<unsigned long>(value); haveWidth = true; }
        else { if (haveHeight) return false; current.height = static_cast<unsigned long>(value); haveHeight = true; }
      } else if (name == L"refresh_rate") current.rates.insert(value);
      else catalog.globalRates.insert(value);
    }
    if (depth == 2 && stack.size() >= 3 && stack[1] == L"resolutions" && stack[2] == L"resolution") {
      if (!haveWidth || !haveHeight || catalog.resolutions.size() >= maxModes) return false;
      catalog.resolutions.push_back(current);
    }
    stack.resize(depth); field.clear();
  }
  return result == S_FALSE && roots == 1 && containers == 1 && !catalog.resolutions.empty();
}

inline bool prepare(const std::string& before, DWORD width, DWORD height, std::string& after, DWORD refreshHz = 60) {
  if (!ambleCustomDisplaySize(width, height) || !ambleCustomDisplayRefresh(refreshHz)) return false;
  Catalog catalog;
  if (!parse(before, catalog)) return false;
  size_t count = 0;
  bool exists = false;
  for (const auto& resolution : catalog.resolutions) {
    auto rates = resolution.rates;
    rates.insert(catalog.globalRates.begin(), catalog.globalRates.end());
    count += rates.size();
    if (resolution.width == width && resolution.height == height && rates.count(refreshHz)) exists = true;
  }
  if (count > maxModes) return false;
  after = before;
  if (exists) return true;
  auto rates = catalog.globalRates; rates.insert(refreshHz);
  if (count + rates.size() > maxModes) return false;
  const auto end = before.find("</resolutions>");
  if (end == std::string::npos || end != before.rfind("</resolutions>")) return false;
  const std::string entry = "<resolution><width>" + std::to_string(width) + "</width><height>" +
    std::to_string(height) + "</height><refresh_rate>" + std::to_string(refreshHz) + "</refresh_rate></resolution>\n";
  after.insert(end, entry);
  return after.size() <= maxBytes;
}

inline std::wstring path() {
  HKEY key = nullptr;
  const LONG opened = RegOpenKeyExW(HKEY_LOCAL_MACHINE, L"SOFTWARE\\MikeTheTech\\VirtualDisplayDriver", 0, KEY_READ | KEY_WOW64_64KEY, &key);
  wchar_t windows[MAX_PATH] = {};
  if (!GetWindowsDirectoryW(windows, MAX_PATH)) return {};
  const std::wstring fallback = std::wstring(windows, 3) + L"VirtualDisplayDriver\\vdd_settings.xml";
  if (opened == ERROR_FILE_NOT_FOUND) return fallback;
  if (opened != ERROR_SUCCESS) return {};
  DWORD descriptorSize = 0;
  RegGetKeySecurity(key, OWNER_SECURITY_INFORMATION | DACL_SECURITY_INFORMATION, nullptr, &descriptorSize);
  if (!descriptorSize || descriptorSize > maxBytes) { RegCloseKey(key); return {}; }
  std::vector<BYTE> descriptor(descriptorSize);
  bool trusted =
    RegGetKeySecurity(key, OWNER_SECURITY_INFORMATION | DACL_SECURITY_INFORMATION, descriptor.data(), &descriptorSize) == ERROR_SUCCESS &&
    amblePackageTrust::protectedDescriptor(descriptor.data());
  PACL acl = nullptr; BOOL present = FALSE, defaulted = FALSE;
  if (trusted && !GetSecurityDescriptorDacl(descriptor.data(), &present, &acl, &defaulted)) trusted = false;
  for (DWORD i = 0; trusted && acl && i < acl->AceCount; ++i) {
    void* raw = nullptr;
    if (!GetAce(acl, i, &raw)) { trusted = false; break; }
    auto* header = static_cast<ACE_HEADER*>(raw);
    if (header->AceType == ACCESS_ALLOWED_ACE_TYPE && !(header->AceFlags & INHERIT_ONLY_ACE)) {
      auto* ace = static_cast<ACCESS_ALLOWED_ACE*>(raw);
      if ((ace->Mask & KEY_CREATE_LINK) && !amblePackageTrust::privilegedSid(&ace->SidStart)) trusted = false;
    }
  }
  wchar_t directory[1024] = {}; DWORD type = 0, size = sizeof(directory);
  const LONG read = trusted ? RegQueryValueExW(key, L"VDDPATH", nullptr, &type, reinterpret_cast<BYTE*>(directory), &size) : ERROR_ACCESS_DENIED;
  RegCloseKey(key);
  if (!trusted) return {};
  if (read == ERROR_FILE_NOT_FOUND) return fallback;
  if (read != ERROR_SUCCESS || type != REG_SZ || size < sizeof(wchar_t) || size > sizeof(directory) || size % sizeof(wchar_t) || directory[size / sizeof(wchar_t) - 1]) return {};
  std::wstring value(directory);
  if ((value.size() + 1) * sizeof(wchar_t) != size) return {};
  while (value.size() > 3 && value.back() == L'\\') value.pop_back();
  return value + L"\\vdd_settings.xml";
}

inline bool readProtected(const std::wstring& file, amblePackageTrust::Locks& locks, std::string& bytes) {
  const auto root = file.substr(0, file.find_last_of(L'\\'));
  if (!amblePackageTrust::protectedFile(file, root, locks)) return false;
  HANDLE held = locks.handles.back(); LARGE_INTEGER size = {};
  if (!GetFileSizeEx(held, &size) || size.QuadPart <= 0 || size.QuadPart > static_cast<LONGLONG>(maxBytes)) return false;
  bytes.resize(static_cast<size_t>(size.QuadPart)); DWORD read = 0;
  return ReadFile(held, bytes.data(), static_cast<DWORD>(bytes.size()), &read, nullptr) && read == bytes.size();
}

inline bool ready(bool customRefresh = false) {
  const auto file = path();
  if (file.empty()) return false;
  amblePackageTrust::Locks locks; std::string before; Catalog catalog;
  return readProtected(file, locks, before) && parse(before, catalog) && hasCapacity(catalog, customRefresh);
}

// SYSTEM worker only. The existing single-worker service serializes catalog changes.
// The protected directory excludes unprivileged writes/reparse replacement.
inline bool ensure(DWORD width, DWORD height, DWORD refreshHz = 60) {
  const auto file = path();
  if (file.empty()) return false;
  std::string before, after;
  {
    amblePackageTrust::Locks locks;
    if (!readProtected(file, locks, before) || !prepare(before, width, height, after, refreshHz)) return false;
  }
  if (after == before) return true;
  GUID id = {}; wchar_t token[40] = {};
  if (CoCreateGuid(&id) != S_OK || !StringFromGUID2(id, token, 40)) return false;
  const std::wstring temporary = file + L".amble-" + token;
  amblePackageTrust::Locks parents;
  std::string current;
  if (!readProtected(file, parents, current) || current != before) return false;
  HANDLE output = CreateFileW(temporary.c_str(), GENERIC_WRITE | READ_CONTROL, 0, nullptr, CREATE_NEW, FILE_FLAG_OPEN_REPARSE_POINT, nullptr);
  if (output == INVALID_HANDLE_VALUE) return false;
  BY_HANDLE_FILE_INFORMATION info = {}; DWORD written = 0;
  bool valid = GetFileInformationByHandle(output, &info) && info.nNumberOfLinks == 1 &&
    !(info.dwFileAttributes & (FILE_ATTRIBUTE_DIRECTORY | FILE_ATTRIBUTE_REPARSE_POINT)) && amblePackageTrust::protectedAcl(output) &&
    WriteFile(output, after.data(), static_cast<DWORD>(after.size()), &written, nullptr) && written == after.size() && FlushFileBuffers(output);
  CloseHandle(output);
  // Keep directory locks; release only the old file's non-delete-shared handle.
  CloseHandle(parents.handles.back()); parents.handles.pop_back();
  if (valid) valid = ReplaceFileW(file.c_str(), temporary.c_str(), nullptr, 0, nullptr, nullptr) != FALSE;
  if (!valid) DeleteFileW(temporary.c_str());
  return valid;
}
} // namespace ambleVddCustom
