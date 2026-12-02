// Read-only acceptance snapshot. Reuse the controller's exact Electron ID hash.
#define wmain ambleControllerEntryPoint
#include "windows-helper.cpp"
#undef wmain

int wmain(int argc, wchar_t** argv) {
  if (argc == 2 && wcscmp(argv[1], L"--standard-user-check") == 0) {
    BYTE storage[SECURITY_MAX_SID_SIZE] = {};
    DWORD bytes = sizeof(storage);
    BOOL administrator = TRUE;
    if (!CreateWellKnownSid(WinBuiltinAdministratorsSid, nullptr, storage, &bytes) ||
        !CheckTokenMembership(nullptr, storage, &administrator)) return 5;
    return administrator ? 5 : 0;
  }
  if (argc != 1) return 2;
  UINT32 pathCount = 0, modeCount = 0;
  if (GetDisplayConfigBufferSizes(QDC_ONLY_ACTIVE_PATHS, &pathCount, &modeCount) != ERROR_SUCCESS ||
      pathCount > 128 || modeCount > 512) return 2;
  std::vector<DISPLAYCONFIG_PATH_INFO> paths(pathCount);
  std::vector<DISPLAYCONFIG_MODE_INFO> modes(modeCount);
  if (QueryDisplayConfig(QDC_ONLY_ACTIVE_PATHS, &pathCount, paths.data(),
      &modeCount, modes.data(), nullptr) != ERROR_SUCCESS) return 3;
  // Validate everything before emitting JSON; a topology race is a failed
  // snapshot, not a fabricated empty desktop or a partially usable snapshot.
  for (UINT32 i = 0; i < pathCount; ++i) {
    const auto index = paths[i].sourceInfo.modeInfoIdx;
    if (index >= modeCount || modes[index].infoType != DISPLAYCONFIG_MODE_INFO_TYPE_SOURCE)
      return 4;
  }
  puts("[");
  for (UINT32 i = 0; i < pathCount; ++i) {
    const auto& target = paths[i].targetInfo;
    const auto& mode = modes[paths[i].sourceInfo.modeInfoIdx].sourceMode;
    printf("%s{\"key\":\"%lu/%li/%u\",\"screenId\":\"%u\","
      "\"x\":%li,\"y\":%li,\"width\":%u,\"height\":%u}",
      i ? "," : "", target.adapterId.LowPart, target.adapterId.HighPart, target.id,
      electronId(paths[i]), mode.position.x, mode.position.y, mode.width, mode.height);
  }
  puts("\n]");
  return 0;
}
