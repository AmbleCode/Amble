; A running desktop-managed daemon uses the installed Electron executable. The
; builder default force-kills it, which can interrupt active agents. Check the
; exact install directory and let the bundled CLI stop its own supervisor.
!define LYRE_UPGRADE_PREFLIGHT "${__FILEDIR__}\upgrade-preflight.ps1"
!define LYRE_RETARGET_SHORTCUTS "${__FILEDIR__}\retarget-shortcuts.ps1"
!define LYRE_MIGRATE_FIREWALL "${__FILEDIR__}\migrate-firewall.ps1"
!define LYRE_CHECK_FIREWALL "${__FILEDIR__}\check-firewall.ps1"
!include "${__FILEDIR__}\development-tools.nsh"

; ADR-0092 and the 2026-11-06 Amble rename: the executable moved from "Lyre Foundation.exe"
; to "Lyre.exe" and then to "Amble.exe" under an unchanged appId, so an upgrade replaces an
; install whose files, shortcuts, taskbar pins and firewall rule all name an older
; executable. Both older names are handled; see
; docs/implementation/windows-executable-amble-20261106.md. electron-builder 26.18.0 decides
; whether the old uninstaller keeps shortcuts by testing for $appExe (the NEW name), which is
; absent during an upgrade; that would delete the shortcuts and the AUMID registration.
; The handoff below keeps $appExe pointing at the old executable until the old install
; has been removed, then restores it before the registry and shortcut records are written.
; Template internals: scripts/nsis/identity-migration.test.mjs fails if they change.
!define LYRE_LEGACY_EXECUTABLE "Lyre Foundation.exe"
!define LYRE_LEGACY_PRODUCT_FILENAME "Lyre Foundation"
!define LYRE_PREVIOUS_EXECUTABLE "Lyre.exe"
!define LYRE_PREVIOUS_PRODUCT_FILENAME "Lyre"
!ifndef BUILD_UNINSTALLER
Var /GLOBAL LyreLegacyInstall
Var /GLOBAL LyreOldExe
Var /GLOBAL LyreDesktopLinkExisted
!endif
; The VDD service is admin-owned at a fixed Program Files path. Per-user
; installs retain setup-required; all-users setup delegates display creation
; to this interactive Windows account and starts the service automatically.
; Staging the unchanged package creates no global monitor or root device.
; ISS-006: one inbound allow rule for the installed executable, private and domain networks only.
; Its name carries the path, so each install location has its own. The installer only ever adds
; it, with netsh: no rule is changed or removed, and nothing elevated runs from a script file.
; All-users installs are already elevated. An interactive per-user install says why, then asks for
; UAC once, and only when no rule for private networks allows or blocks the program. Silent and
; auto-update runs never prompt. Without the rule Amble listens as before and Windows may ask.
!define LYRE_FIREWALL_RULE "Amble private network ($INSTDIR\${APP_EXECUTABLE_FILENAME})"
!define LYRE_FIREWALL_ADD 'advfirewall firewall add rule name="${LYRE_FIREWALL_RULE}" dir=in action=allow program="$INSTDIR\${APP_EXECUTABLE_FILENAME}" profile=private,domain'
!macro lyreAddFirewallRule
  Push $R0
  Push $R1
  ${If} $installMode == "all"
    ; A rule that is already there stays as a person or admin left it, disabled included.
    nsExec::Exec '"$SYSDIR\netsh.exe" advfirewall firewall show rule name="${LYRE_FIREWALL_RULE}"'
    Pop $R0
    ${If} $R0 != 0
      nsExec::Exec '"$SYSDIR\netsh.exe" ${LYRE_FIREWALL_ADD}'
      Pop $R0
      DetailPrint "Amble firewall rule add: $R0"
    ${EndIf}
  ${ElseIfNot} ${Silent}
  ${AndIfNot} ${isUpdated}
    File /oname=$PLUGINSDIR\lyre-check-firewall.ps1 "${LYRE_CHECK_FIREWALL}"
    nsExec::ExecToStack '"$PowerShellPath" -NoProfile -ExecutionPolicy Bypass -File "$PLUGINSDIR\lyre-check-firewall.ps1" -Exe "$INSTDIR\${APP_EXECUTABLE_FILENAME}"'
    Pop $R0
    Pop $R1
    StrCpy $R1 $R1 8
    ${If} $R1 == "needed=1"
      MessageBox MB_YESNO|MB_ICONQUESTION "Let your phone and other devices on your private network connect to Amble?$\r$\n$\r$\nWindows asks for permission once. Public networks are not included." IDNO lyreFirewallDone
      ExecShellWait "runas" "$SYSDIR\netsh.exe" '${LYRE_FIREWALL_ADD}' SW_HIDE
      DetailPrint "Amble firewall rule add: elevated request sent"
      lyreFirewallDone:
    ${EndIf}
  ${EndIf}
  Pop $R1
  Pop $R0
!macroend

; electron-builder registers `protocols` on macOS and Linux only, so the installer does it for
; Windows. Without this a pairing or invitation link opens nothing.
!macro lyreRegisterLink SCHEME
  WriteRegStr SHCTX "Software\Classes\${SCHEME}" "" "URL:Amble link"
  WriteRegStr SHCTX "Software\Classes\${SCHEME}" "URL Protocol" ""
  WriteRegStr SHCTX "Software\Classes\${SCHEME}\shell\open\command" "" '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" "%1"'
!macroend

; Removes a scheme only while it still starts this installation.
!macro lyreRemoveLink SCHEME
  ReadRegStr $R0 SHCTX "Software\Classes\${SCHEME}\shell\open\command" ""
  ${If} $R0 == '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" "%1"'
    DeleteRegKey SHCTX "Software\Classes\${SCHEME}"
  ${EndIf}
!macroend

!macro customInstall
  !insertmacro lyreRegisterLink "amble"
  !insertmacro lyreRegisterLink "amble-foundation"
  !insertmacro lyreRegisterLink "lyre"
  !insertmacro lyreRegisterLink "lyre-foundation"
  Call LyreInstallDevelopmentTools
  !insertmacro lyreAddFirewallRule
  ; Shortcuts and pins that survived the upgrade still name the old executable. Retarget
  ; them in place (only ones that already exist), re-apply the AppUserModelID, and carry
  ; an existing firewall allow rule over to the new program path. Failures never block
  ; the install: the app still starts from the Start menu entry.
  ${If} $LyreLegacyInstall == "true"
    Push $R0
    Push $R1
    File /oname=$PLUGINSDIR\lyre-retarget-shortcuts.ps1 "${LYRE_RETARGET_SHORTCUTS}"
    ; Shortcuts can still name either older executable (a pin made on Lyre Foundation.exe that
    ; survived the Lyre.exe upgrade, or one made on Lyre.exe). Retarget both; each pass only
    ; touches links whose target is exactly that old executable.
    nsExec::ExecToStack '"$PowerShellPath" -NoProfile -ExecutionPolicy Bypass -File "$PLUGINSDIR\lyre-retarget-shortcuts.ps1" -OldExe "$INSTDIR\${LYRE_PREVIOUS_EXECUTABLE}" -NewExe "$INSTDIR\${APP_EXECUTABLE_FILENAME}"'
    Pop $R0
    Pop $R1
    DetailPrint "Amble shortcut migration from ${LYRE_PREVIOUS_EXECUTABLE} ($R0): $R1"
    nsExec::ExecToStack '"$PowerShellPath" -NoProfile -ExecutionPolicy Bypass -File "$PLUGINSDIR\lyre-retarget-shortcuts.ps1" -OldExe "$INSTDIR\${LYRE_LEGACY_EXECUTABLE}" -NewExe "$INSTDIR\${APP_EXECUTABLE_FILENAME}"'
    Pop $R0
    Pop $R1
    DetailPrint "Amble shortcut migration from ${LYRE_LEGACY_EXECUTABLE} ($R0): $R1"
    ${If} ${FileExists} "$newStartMenuLink"
      WinShell::SetLnkAUMI "$newStartMenuLink" "${APP_ID}"
    ${EndIf}
    ${If} ${FileExists} "$newDesktopLink"
      WinShell::SetLnkAUMI "$newDesktopLink" "${APP_ID}"
    ${EndIf}
    File /oname=$PLUGINSDIR\lyre-migrate-firewall.ps1 "${LYRE_MIGRATE_FIREWALL}"
    nsExec::ExecToStack '"$PowerShellPath" -NoProfile -ExecutionPolicy Bypass -File "$PLUGINSDIR\lyre-migrate-firewall.ps1" -OldExe "$INSTDIR\${LYRE_PREVIOUS_EXECUTABLE}" -NewExe "$INSTDIR\${APP_EXECUTABLE_FILENAME}"'
    Pop $R0
    Pop $R1
    DetailPrint "Amble firewall migration from ${LYRE_PREVIOUS_EXECUTABLE} ($R0): $R1"
    nsExec::ExecToStack '"$PowerShellPath" -NoProfile -ExecutionPolicy Bypass -File "$PLUGINSDIR\lyre-migrate-firewall.ps1" -OldExe "$INSTDIR\${LYRE_LEGACY_EXECUTABLE}" -NewExe "$INSTDIR\${APP_EXECUTABLE_FILENAME}"'
    Pop $R0
    Pop $R1
    DetailPrint "Amble firewall migration from ${LYRE_LEGACY_EXECUTABLE} ($R0): $R1"
    Pop $R1
    Pop $R0
    ; The template recreates the Desktop shortcut on any non-update install. Someone who had
    ; deleted theirs before upgrading keeps it deleted.
    ${If} $LyreDesktopLinkExisted == "false"
    ${AndIf} ${FileExists} "$newDesktopLink"
      Delete "$newDesktopLink"
      DetailPrint "Amble Desktop shortcut was deleted before the upgrade; not recreated."
    ${EndIf}
    ; An older uninstaller (0.1.8 "Uninstall Lyre Foundation.exe", a Lyre build's
    ; "Uninstall Lyre.exe") is not removed once the registered uninstaller has the new name;
    ; leaving it shows a second, dead uninstall entry point.
    Delete "$INSTDIR\Uninstall ${LYRE_LEGACY_PRODUCT_FILENAME}.exe"
    Delete "$INSTDIR\Uninstall ${LYRE_PREVIOUS_PRODUCT_FILENAME}.exe"
  ${EndIf}
  ${If} $installMode == "all"
  ${AndIf} ${FileExists} "$INSTDIR\resources\native-vdd\amble-vdd.exe"
    ExecWait '"$INSTDIR\resources\native-vdd\amble-vdd.exe" --deploy' $R0
    ${If} $R0 == 0
      ExecWait '"$PROGRAMFILES64\AmbleCode\VirtualDisplay\amble-vdd.exe" --install' $R0
    ${EndIf}
    ${If} $R0 != 0
      DetailPrint "Virtual display setup failed ($R0); ordinary Amble desktop sharing remains available."
    ${EndIf}
  ${EndIf}
  ; Lock screen access is set up only from Settings. An update replaces the service's copy
  ; where that was done, and changes nothing anywhere else.
  ${If} $installMode == "all"
  ${AndIf} ${FileExists} "$INSTDIR\resources\native-elevated-input\amble-elevated-input.exe"
    ExecWait '"$INSTDIR\resources\native-elevated-input\amble-elevated-input.exe" --upgrade' $R0
    ${If} $R0 != 0
      DetailPrint "Lock screen access could not be updated ($R0). Set it up again from Settings."
    ${EndIf}
  ${EndIf}
!macroend

!ifndef BUILD_UNINSTALLER
; Runs right after the old uninstaller returns. Restore the new executable path first
; (registryAddInstallInfo writes DisplayIcon from it), then repeat the template's own
; result handling, which defining this macro replaces (installUtil.nsh handleUninstallResult).
!macro customUnInstallCheck
  ${If} $LyreLegacyInstall == "true"
    StrCpy $appExe "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
  ${EndIf}
  IfErrors 0 +3
  DetailPrint `Uninstall was not successful. Not able to launch uninstaller!`
  Return

  ${If} $R0 != 0
    MessageBox MB_OK|MB_ICONEXCLAMATION "$(uninstallFailed): $R0"
    DetailPrint `Uninstall was not successful. Uninstaller error code: $R0.`
    SetErrorLevel 2
    Quit
  ${EndIf}
!macroend
!endif

!macro customUnInstall
  ; A true uninstall (not an upgrade) leaves nothing that starts or allows the removed app:
  ; the Run value Electron wrote (under this and earlier product names), Task Manager's
  ; approval record and the firewall rules: every rule for the executable in an all-users
  ; uninstall, the installer's own in a per-user one (one UAC prompt).
  ${IfNot} ${isUpdated}
    !insertmacro lyreRemoveLink "amble"
    !insertmacro lyreRemoveLink "amble-foundation"
    !insertmacro lyreRemoveLink "lyre"
    !insertmacro lyreRemoveLink "lyre-foundation"
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "electron.app.Amble"
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "electron.app.Lyre"
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "electron.app.Lyre Studio"
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "electron.app.Lyre Foundation"
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run" "electron.app.Amble"
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run" "electron.app.Lyre"
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run" "electron.app.Lyre Studio"
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run" "electron.app.Lyre Foundation"
    ${If} $installMode == "all"
      nsExec::Exec 'netsh advfirewall firewall delete rule name=all program="$INSTDIR\${APP_EXECUTABLE_FILENAME}"'
      Pop $R0
      nsExec::Exec 'netsh advfirewall firewall delete rule name=all program="$INSTDIR\${LYRE_PREVIOUS_EXECUTABLE}"'
      Pop $R0
      nsExec::Exec 'netsh advfirewall firewall delete rule name=all program="$INSTDIR\${LYRE_LEGACY_EXECUTABLE}"'
      Pop $R0
    ${ElseIfNot} ${Silent}
      ; Only the rule this installer added; asks for UAC once, and declining leaves it.
      nsExec::Exec '"$SYSDIR\netsh.exe" advfirewall firewall show rule name="${LYRE_FIREWALL_RULE}"'
      Pop $R0
      ${If} $R0 == 0
        ExecShellWait "runas" "$SYSDIR\netsh.exe" 'advfirewall firewall delete rule name="${LYRE_FIREWALL_RULE}"' SW_HIDE
      ${EndIf}
    ${EndIf}
  ${EndIf}
  ; A true uninstall removes the lock screen service and restores the password reveal button.
  ${If} $installMode == "all"
  ${AndIfNot} ${isUpdated}
  ${AndIf} ${FileExists} "$INSTDIR\resources\native-elevated-input\amble-elevated-input.exe"
    ExecWait '"$INSTDIR\resources\native-elevated-input\amble-elevated-input.exe" --remove-all' $R0
    ${If} $R0 != 0
      DetailPrint "Lock screen access removal failed ($R0). Amble remains installed."
      SetErrorLevel 2
      Quit
    ${EndIf}
  ${EndIf}
  ; Upgrades preserve the service's configured Windows user. New deployment
  ; stops the verified service before copying its locked files. True uninstall
  ; removes the service; the shared Driver Store package remains untouched.
  ${If} $installMode == "all"
  ${AndIfNot} ${isUpdated}
  ${AndIf} ${FileExists} "$PROGRAMFILES64\AmbleCode\VirtualDisplay\amble-vdd.exe"
    ExecWait '"$PROGRAMFILES64\AmbleCode\VirtualDisplay\amble-vdd.exe" --uninstall' $R0
    ${If} $R0 != 0
      DetailPrint "Virtual display service removal failed ($R0). Amble remains installed."
      SetErrorLevel 2
      Quit
    ${EndIf}
    DeleteRegKey HKLM "SOFTWARE\AmbleCode\VirtualDisplay"
    Delete "$PROGRAMFILES64\AmbleCode\VirtualDisplay\amble-vdd.exe"
    Delete "$PROGRAMFILES64\AmbleCode\VirtualDisplay\driver\MttVDD.inf"
    Delete "$PROGRAMFILES64\AmbleCode\VirtualDisplay\driver\MttVDD.dll"
    Delete "$PROGRAMFILES64\AmbleCode\VirtualDisplay\driver\mttvdd.cat"
    Delete "$PROGRAMFILES64\AmbleCode\VirtualDisplay\VirtualDrivers-LICENSE.txt"
    Delete "$PROGRAMFILES64\AmbleCode\VirtualDisplay\Chromium-LICENSE.txt"
    Delete "$PROGRAMFILES64\AmbleCode\VirtualDisplay\SuperFastHash-LICENSE.txt"
    RMDir "$PROGRAMFILES64\AmbleCode\VirtualDisplay\driver"
    RMDir "$PROGRAMFILES64\AmbleCode\VirtualDisplay"
  ${EndIf}
!macroend

!ifndef BUILD_UNINSTALLER
; uninstallOldVersion copies the old uninstaller to $PLUGINSDIR\old-uninstaller.exe
; and runs the copy with _?=. The installed 0.1.8 uninstaller's own preflight
; compares that path with the process image path, which Windows reports in long
; form. An 8.3 TEMP (any user name longer than eight characters) makes the two
; differ, so it exits 2 on every retry and the upgrade stops with "Failed to
; uninstall old application files". That uninstaller cannot be changed and
; $PLUGINSDIR cannot be reassigned. Leave a directory at the copy's path: the
; copy then lands inside it, launching it fails, and the builder's own
; "try in place" fallback runs the registered uninstaller from its install
; directory, whose path is already in long form.
!macro customInit
  Push $0
  Push $1
  InitPluginsDir
  System::Call 'kernel32::GetLongPathName(t "$PLUGINSDIR", t .r1, i ${NSIS_MAX_STRLEN}) i .r0'
  ${If} $0 > 0
  ${AndIf} $1 != $PLUGINSDIR
    CreateDirectory "$PLUGINSDIR\old-uninstaller.exe"
  ${EndIf}
  Pop $1
  Pop $0
!macroend
!endif

!macro customCheckAppRunning
  Var /GLOBAL LyreInstallerProcessId
  Push $0
  System::Call 'kernel32::GetCurrentProcessId() i .r0'
  StrCpy $LyreInstallerProcessId $0
  Pop $0
  InitPluginsDir
  File /oname=$PLUGINSDIR\lyre-upgrade-preflight.ps1 "${LYRE_UPGRADE_PREFLIGHT}"

  !ifdef BUILD_UNINSTALLER
  lyreUninstallCheckAgain:
    nsExec::ExecToStack '"$PowerShellPath" -NoProfile -ExecutionPolicy Bypass -File "$PLUGINSDIR\lyre-upgrade-preflight.ps1" -InstallDir "$INSTDIR" -InstallerProcessId $LyreInstallerProcessId -InstallerPath "$EXEPATH" -Action inspect'
    Pop $R0
    Pop $R1
    ${If} $R0 == 0
      Goto lyreCheckDone
    ${EndIf}
    ${If} ${Silent}
      DetailPrint "Amble is still using the installation directory: $R1"
      SetErrorLevel 2
      Quit
    ${EndIf}
    MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "Quit Amble (also from its tray icon) and stop its background host before uninstalling, then choose Retry. Cancel leaves Amble installed." IDRETRY lyreUninstallCheckAgain
    SetErrorLevel 2
    Quit
  !else

  ; uninstallOldVersion reads these same installation records after this check.
  ; A chosen /D path can differ from the old path whose files it will remove.
  StrCpy $R4 ""
  ReadRegStr $R0 SHELL_CONTEXT "${UNINSTALL_REGISTRY_KEY}" UninstallString
  !ifdef UNINSTALL_REGISTRY_KEY_2
  ${If} $R0 == ""
    ReadRegStr $R0 SHELL_CONTEXT "${UNINSTALL_REGISTRY_KEY_2}" UninstallString
  ${EndIf}
  !endif
  ${If} $R0 != ""
    ReadRegStr $R4 SHELL_CONTEXT "${INSTALL_REGISTRY_KEY}" InstallLocation
    ${If} $R4 == ""
      !insertmacro GetInQuotes $R4 "$R0"
      ${If} $R4 != ""
        Push $R4
        Call GetFileParent
        Pop $R4
      ${EndIf}
    ${EndIf}
  ${EndIf}
  StrCpy $R5 ""
  ${If} $installMode == "all"
    ReadRegStr $R0 HKEY_CURRENT_USER "${UNINSTALL_REGISTRY_KEY}" UninstallString
    !ifdef UNINSTALL_REGISTRY_KEY_2
    ${If} $R0 == ""
      ReadRegStr $R0 HKEY_CURRENT_USER "${UNINSTALL_REGISTRY_KEY_2}" UninstallString
    ${EndIf}
    !endif
    ${If} $R0 != ""
      ReadRegStr $R5 HKEY_CURRENT_USER "${INSTALL_REGISTRY_KEY}" InstallLocation
      ${If} $R5 == ""
        !insertmacro GetInQuotes $R5 "$R0"
        ${If} $R5 != ""
          Push $R5
          Call GetFileParent
          Pop $R5
        ${EndIf}
      ${EndIf}
    ${EndIf}
  ${EndIf}

  ; A silent update is started by Amble itself, just before it quits, and quitting can take
  ; minutes on a slow computer. Any other silent run over a running app refuses at once.
  StrCpy $R3 "0"
  ${If} ${Silent}
  ${AndIf} ${isUpdated}
    StrCpy $R3 "180000"
  ${EndIf}

  lyreCheckAgain:
    nsExec::ExecToStack '"$PowerShellPath" -NoProfile -ExecutionPolicy Bypass -File "$PLUGINSDIR\lyre-upgrade-preflight.ps1" -InstallDir "$INSTDIR" -PreviousInstallDir "$R4" -PerUserInstallDir "$R5" -InstallerProcessId $LyreInstallerProcessId -InstallerPath "$EXEPATH" -ExitWaitMs $R3 -BlockedReportPath "$LOCALAPPDATA\Amble\update-blocked.log" -Action inspect'
    Pop $R0
    Pop $R1
    ${If} $R0 == 0
      Goto lyreCheckDone
    ${EndIf}
    ${If} ${Silent}
      DetailPrint "Amble is still using the installation directory: $R1"
      ; The update asked to reopen Amble. Reopen the installed version rather than
      ; leave the computer without it, and unreachable from other devices.
      ${If} ${isForceRun}
        ${If} ${FileExists} "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
          ${StdUtils.ExecShellAsUser} $0 "$INSTDIR\${APP_EXECUTABLE_FILENAME}" "open" "--updated"
        ${ElseIf} ${FileExists} "$INSTDIR\${LYRE_PREVIOUS_EXECUTABLE}"
          ${StdUtils.ExecShellAsUser} $0 "$INSTDIR\${LYRE_PREVIOUS_EXECUTABLE}" "open" "--updated"
        ${ElseIf} ${FileExists} "$INSTDIR\${LYRE_LEGACY_EXECUTABLE}"
          ${StdUtils.ExecShellAsUser} $0 "$INSTDIR\${LYRE_LEGACY_EXECUTABLE}" "open" "--updated"
        ${EndIf}
      ${EndIf}
      SetErrorLevel 2
      Quit
    ${EndIf}
    MessageBox MB_OKCANCEL|MB_ICONEXCLAMATION "Amble needs to close to install this update.$\r$\n$\r$\nContinuing will stop running agents and the background host. Saved conversations, projects and connections will be kept.$\r$\n$\r$\nChoose OK to close Amble and continue." IDOK lyreTryStop
    SetErrorLevel 2
    Quit

  lyreTryStop:
    nsExec::ExecToStack '"$PowerShellPath" -NoProfile -ExecutionPolicy Bypass -File "$PLUGINSDIR\lyre-upgrade-preflight.ps1" -InstallDir "$INSTDIR" -PreviousInstallDir "$R4" -PerUserInstallDir "$R5" -InstallerProcessId $LyreInstallerProcessId -InstallerPath "$EXEPATH" -Action stop'
    Pop $R0
    Pop $R1
    ${If} $R0 == 0
      Goto lyreCheckDone
    ${EndIf}
    DetailPrint "Amble upgrade preflight: $R1"
    ${If} $R1 == "WINDOW_CLOSE_TIMEOUT"
      StrCpy $R2 "Amble's windows did not close. Finish any open prompt or unsaved edit in Amble, or quit Amble from its tray icon."
    ${ElseIf} $R1 == "HOST_STOP_FAILED"
      StrCpy $R2 "Amble's background host did not stop cleanly. Check its status in Amble."
    ${ElseIf} $R1 == "HOST_STOP_TIMEOUT"
      StrCpy $R2 "Amble's background host took too long to stop. Check its status in Amble."
    ${ElseIf} $R1 == "HOST_STOP_CANCEL_FAILED"
      StrCpy $R2 "The timed-out host shutdown command could not be canceled. Check that Amble has stopped before retrying."
    ${ElseIf} $R1 == "HOST_CLI_MISSING"
      StrCpy $R2 "This Amble installation cannot stop its background host automatically. Stop it from Amble."
    ${ElseIf} $R1 == "PROCESS_STILL_RUNNING"
      StrCpy $R2 "Another Amble process is still using this installation. A custom-home host may need to be stopped separately."
    ${Else}
      StrCpy $R2 "The installer could not verify that Amble has closed safely."
    ${EndIf}
    MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "Update paused.$\r$\n$\r$\n$R2$\r$\n$\r$\nChoose Retry after resolving this, or Cancel to keep the current installation." IDRETRY lyreCheckAgain
    SetErrorLevel 2
    Quit

  !endif
  lyreCheckDone:

  !ifndef BUILD_UNINSTALLER
  ; Runs after the preflight and before the template decides whether the old uninstaller
  ; keeps shortcuts. See the note at the top of this file.
  StrCpy $LyreLegacyInstall "false"
  ; The installed executable is Lyre.exe (a Lyre build) or Lyre Foundation.exe (0.1.9 and
  ; earlier); the newest one present decides which path the old uninstaller keeps.
  StrCpy $LyreOldExe ""
  ${If} ${FileExists} "$INSTDIR\${LYRE_PREVIOUS_EXECUTABLE}"
    StrCpy $LyreOldExe "$INSTDIR\${LYRE_PREVIOUS_EXECUTABLE}"
  ${ElseIf} ${FileExists} "$INSTDIR\${LYRE_LEGACY_EXECUTABLE}"
    StrCpy $LyreOldExe "$INSTDIR\${LYRE_LEGACY_EXECUTABLE}"
  ${EndIf}
  ${If} $LyreOldExe != ""
  ${AndIfNot} ${FileExists} "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
    StrCpy $LyreLegacyInstall "true"
    StrCpy $appExe "$LyreOldExe"
    ; Remember whether the person still has a Desktop shortcut before the old uninstall runs.
    Push $R6
    ReadRegStr $R6 SHELL_CONTEXT "${INSTALL_REGISTRY_KEY}" ShortcutName
    ${If} $R6 == ""
      StrCpy $R6 "${PRODUCT_FILENAME}"
    ${EndIf}
    StrCpy $LyreDesktopLinkExisted "false"
    ${If} ${FileExists} "$DESKTOP\$R6.lnk"
      StrCpy $LyreDesktopLinkExisted "true"
    ${EndIf}
    Pop $R6
  ${EndIf}
  !endif
!macroend
