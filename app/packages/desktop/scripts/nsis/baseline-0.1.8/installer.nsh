; A running desktop-managed daemon uses the installed Electron executable. The
; builder default force-kills it, which can interrupt active agents. Check the
; exact install directory and let the bundled CLI stop its own supervisor.
!define AMBLE_UPGRADE_PREFLIGHT "${__FILEDIR__}\upgrade-preflight.ps1"
!include "${__FILEDIR__}\development-tools.nsh"
; The VDD service is admin-owned at a fixed Program Files path. Per-user
; installs retain setup-required; all-users setup delegates display creation
; to this interactive Windows account and starts the service automatically.
; Staging the unchanged package creates no global monitor or root device.
!macro customInstall
  Call AmbleInstallDevelopmentTools
  ${If} $installMode == "all"
  ${AndIf} ${FileExists} "$INSTDIR\resources\native-vdd\amble-vdd.exe"
    ExecWait '"$INSTDIR\resources\native-vdd\amble-vdd.exe" --deploy' $R0
    ${If} $R0 == 0
      ExecWait '"$PROGRAMFILES64\LyreStudio\VirtualDisplay\amble-vdd.exe" --install' $R0
    ${EndIf}
    ${If} $R0 != 0
      DetailPrint "Virtual display setup failed ($R0); ordinary Amble desktop sharing remains available."
    ${EndIf}
  ${EndIf}
!macroend

!macro customUnInstall
  ; Upgrades preserve the service's configured Windows user. New deployment
  ; stops the verified service before copying its locked files. True uninstall
  ; removes the service; the shared Driver Store package remains untouched.
  ${If} $installMode == "all"
  ${AndIfNot} ${isUpdated}
  ${AndIf} ${FileExists} "$PROGRAMFILES64\LyreStudio\VirtualDisplay\amble-vdd.exe"
    ExecWait '"$PROGRAMFILES64\LyreStudio\VirtualDisplay\amble-vdd.exe" --uninstall' $R0
    ${If} $R0 != 0
      DetailPrint "Virtual display service removal failed ($R0). Amble remains installed."
      SetErrorLevel 2
      Quit
    ${EndIf}
    DeleteRegKey HKLM "SOFTWARE\LyreStudio\VirtualDisplay"
    Delete "$PROGRAMFILES64\LyreStudio\VirtualDisplay\amble-vdd.exe"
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
  Var /GLOBAL AmbleInstallerProcessId
  Push $0
  System::Call 'kernel32::GetCurrentProcessId() i .r0'
  StrCpy $AmbleInstallerProcessId $0
  Pop $0
  InitPluginsDir
  File /oname=$PLUGINSDIR\amble-upgrade-preflight.ps1 "${AMBLE_UPGRADE_PREFLIGHT}"

  !ifdef BUILD_UNINSTALLER
  ambleUninstallCheckAgain:
    nsExec::ExecToStack '"$PowerShellPath" -NoProfile -ExecutionPolicy Bypass -File "$PLUGINSDIR\amble-upgrade-preflight.ps1" -InstallDir "$INSTDIR" -InstallerProcessId $AmbleInstallerProcessId -InstallerPath "$EXEPATH" -Action inspect'
    Pop $R0
    Pop $R1
    ${If} $R0 == 0
      Goto ambleCheckDone
    ${EndIf}
    ${If} ${Silent}
      DetailPrint "Amble is still using the installation directory: $R1"
      SetErrorLevel 2
      Quit
    ${EndIf}
    MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "Close Amble and its background host before uninstalling, then choose Retry. Cancel leaves Amble installed." IDRETRY ambleUninstallCheckAgain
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

  ambleCheckAgain:
    nsExec::ExecToStack '"$PowerShellPath" -NoProfile -ExecutionPolicy Bypass -File "$PLUGINSDIR\amble-upgrade-preflight.ps1" -InstallDir "$INSTDIR" -PreviousInstallDir "$R4" -PerUserInstallDir "$R5" -InstallerProcessId $AmbleInstallerProcessId -InstallerPath "$EXEPATH" -Action inspect'
    Pop $R0
    Pop $R1
    ${If} $R0 == 0
      Goto ambleCheckDone
    ${EndIf}
    ${If} ${Silent}
      DetailPrint "Amble is still using the installation directory: $R1"
      SetErrorLevel 2
      Quit
    ${EndIf}
    MessageBox MB_OKCANCEL|MB_ICONEXCLAMATION "Amble needs to close to install this update.$\r$\n$\r$\nContinuing will stop running agents and the background host. Saved conversations, projects and connections will be kept.$\r$\n$\r$\nChoose OK to close Amble and continue." IDOK ambleTryStop
    SetErrorLevel 2
    Quit

  ambleTryStop:
    nsExec::ExecToStack '"$PowerShellPath" -NoProfile -ExecutionPolicy Bypass -File "$PLUGINSDIR\amble-upgrade-preflight.ps1" -InstallDir "$INSTDIR" -PreviousInstallDir "$R4" -PerUserInstallDir "$R5" -InstallerProcessId $AmbleInstallerProcessId -InstallerPath "$EXEPATH" -Action stop'
    Pop $R0
    Pop $R1
    ${If} $R0 == 0
      Goto ambleCheckDone
    ${EndIf}
    DetailPrint "Amble upgrade preflight: $R1"
    ${If} $R1 == "WINDOW_CLOSE_TIMEOUT"
      StrCpy $R2 "Amble's windows did not close. Finish any open prompt or unsaved edit in Amble."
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
    MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "Update paused.$\r$\n$\r$\n$R2$\r$\n$\r$\nChoose Retry after resolving this, or Cancel to keep the current installation." IDRETRY ambleCheckAgain
    SetErrorLevel 2
    Quit

  !endif
  ambleCheckDone:
!macroend
