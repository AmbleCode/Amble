; A running desktop-managed daemon uses the installed Electron executable. The
; builder default force-kills it, which can interrupt active agents. Check the
; exact install directory and let the bundled CLI stop its own supervisor.
!define LYRE_UPGRADE_PREFLIGHT "${__FILEDIR__}\upgrade-preflight.ps1"
!include "${__FILEDIR__}\development-tools.nsh"
; The VDD service is admin-owned at a fixed Program Files path. Per-user
; installs retain setup-required; all-users setup delegates display creation
; to this interactive Windows account and starts the service automatically.
; Staging the unchanged package creates no global monitor or root device.
!macro customInstall
  Call LyreInstallDevelopmentTools
  ${If} $installMode == "all"
  ${AndIf} ${FileExists} "$INSTDIR\resources\native-vdd\lyre-vdd.exe"
    ExecWait '"$INSTDIR\resources\native-vdd\lyre-vdd.exe" --deploy' $R0
    ${If} $R0 == 0
      ExecWait '"$PROGRAMFILES64\LyreStudio\VirtualDisplay\lyre-vdd.exe" --install' $R0
    ${EndIf}
    ${If} $R0 != 0
      DetailPrint "Virtual display setup failed ($R0); ordinary Lyre desktop sharing remains available."
    ${EndIf}
  ${EndIf}
!macroend

!macro customUnInstall
  ; Upgrades preserve the service's configured Windows user. New deployment
  ; stops the verified service before copying its locked files. True uninstall
  ; removes the service; the shared Driver Store package remains untouched.
  ${If} $installMode == "all"
  ${AndIfNot} ${isUpdated}
  ${AndIf} ${FileExists} "$PROGRAMFILES64\LyreStudio\VirtualDisplay\lyre-vdd.exe"
    ExecWait '"$PROGRAMFILES64\LyreStudio\VirtualDisplay\lyre-vdd.exe" --uninstall' $R0
    ${If} $R0 != 0
      DetailPrint "Virtual display service removal failed ($R0). Lyre remains installed."
      SetErrorLevel 2
      Quit
    ${EndIf}
    DeleteRegKey HKLM "SOFTWARE\LyreStudio\VirtualDisplay"
    Delete "$PROGRAMFILES64\LyreStudio\VirtualDisplay\lyre-vdd.exe"
    Delete "$PROGRAMFILES64\LyreStudio\VirtualDisplay\driver\MttVDD.inf"
    Delete "$PROGRAMFILES64\LyreStudio\VirtualDisplay\driver\MttVDD.dll"
    Delete "$PROGRAMFILES64\LyreStudio\VirtualDisplay\driver\mttvdd.cat"
    Delete "$PROGRAMFILES64\LyreStudio\VirtualDisplay\VirtualDrivers-LICENSE.txt"
    Delete "$PROGRAMFILES64\LyreStudio\VirtualDisplay\Chromium-LICENSE.txt"
    Delete "$PROGRAMFILES64\LyreStudio\VirtualDisplay\SuperFastHash-LICENSE.txt"
    RMDir "$PROGRAMFILES64\LyreStudio\VirtualDisplay\driver"
    RMDir "$PROGRAMFILES64\LyreStudio\VirtualDisplay"
  ${EndIf}
!macroend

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
      DetailPrint "Lyre is still using the installation directory: $R1"
      SetErrorLevel 2
      Quit
    ${EndIf}
    MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "Close Lyre and its background host before uninstalling, then choose Retry. Cancel leaves Lyre installed." IDRETRY lyreUninstallCheckAgain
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

  lyreCheckAgain:
    nsExec::ExecToStack '"$PowerShellPath" -NoProfile -ExecutionPolicy Bypass -File "$PLUGINSDIR\lyre-upgrade-preflight.ps1" -InstallDir "$INSTDIR" -PreviousInstallDir "$R4" -PerUserInstallDir "$R5" -InstallerProcessId $LyreInstallerProcessId -InstallerPath "$EXEPATH" -Action inspect'
    Pop $R0
    Pop $R1
    ${If} $R0 == 0
      Goto lyreCheckDone
    ${EndIf}
    ${If} ${Silent}
      DetailPrint "Lyre is still using the installation directory: $R1"
      SetErrorLevel 2
      Quit
    ${EndIf}
    MessageBox MB_OKCANCEL|MB_ICONEXCLAMATION "Lyre needs to close to install this update.$\r$\n$\r$\nContinuing will stop running agents and the background host. Saved conversations, projects and connections will be kept.$\r$\n$\r$\nChoose OK to close Lyre and continue." IDOK lyreTryStop
    SetErrorLevel 2
    Quit

  lyreTryStop:
    nsExec::ExecToStack '"$PowerShellPath" -NoProfile -ExecutionPolicy Bypass -File "$PLUGINSDIR\lyre-upgrade-preflight.ps1" -InstallDir "$INSTDIR" -PreviousInstallDir "$R4" -PerUserInstallDir "$R5" -InstallerProcessId $LyreInstallerProcessId -InstallerPath "$EXEPATH" -Action stop'
    Pop $R0
    Pop $R1
    ${If} $R0 == 0
      Goto lyreCheckDone
    ${EndIf}
    DetailPrint "Lyre upgrade preflight: $R1"
    ${If} $R1 == "WINDOW_CLOSE_TIMEOUT"
      StrCpy $R2 "Lyre's windows did not close. Finish any open prompt or unsaved edit in Lyre."
    ${ElseIf} $R1 == "HOST_STOP_FAILED"
      StrCpy $R2 "Lyre's background host did not stop cleanly. Check its status in Lyre."
    ${ElseIf} $R1 == "HOST_STOP_TIMEOUT"
      StrCpy $R2 "Lyre's background host took too long to stop. Check its status in Lyre."
    ${ElseIf} $R1 == "HOST_STOP_CANCEL_FAILED"
      StrCpy $R2 "The timed-out host shutdown command could not be canceled. Check that Lyre has stopped before retrying."
    ${ElseIf} $R1 == "HOST_CLI_MISSING"
      StrCpy $R2 "This Lyre installation cannot stop its background host automatically. Stop it from Lyre."
    ${ElseIf} $R1 == "PROCESS_STILL_RUNNING"
      StrCpy $R2 "Another Lyre process is still using this installation. A custom-home host may need to be stopped separately."
    ${Else}
      StrCpy $R2 "The installer could not verify that Lyre has closed safely."
    ${EndIf}
    MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "Update paused.$\r$\n$\r$\n$R2$\r$\n$\r$\nChoose Retry after resolving this, or Cancel to keep the current installation." IDRETRY lyreCheckAgain
    SetErrorLevel 2
    Quit

  !endif
  lyreCheckDone:
!macroend
