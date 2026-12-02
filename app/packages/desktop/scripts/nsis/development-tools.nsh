!include nsDialogs.nsh
!define LYRE_DEVELOPMENT_TOOLS_SCRIPT "${__FILEDIR__}\development-tools.ps1"

!ifndef BUILD_UNINSTALLER
Var LyreToolsPage
Var LyreNodeCheckbox
Var LyreGitCheckbox
Var LyreNodeSelected
Var LyreGitSelected
Var LyreToolsSelectionConfirmed
Var LyreToolsPowerShell

; A new opt-in on each interactive run. Silent and updater installs never acquire
; consent from registry flags, command-line switches or a prior installation.
!macro customPageAfterChangeDir
  Page custom LyreDevelopmentToolsPage LyreDevelopmentToolsLeave
!macroend

!macro LyreInstallDevelopmentTool TOOL LABEL URL
  DetailPrint "Setting up ${LABEL}..."
  nsExec::ExecToStack '"$LyreToolsPowerShell" -NoProfile -ExecutionPolicy Bypass -File "$PLUGINSDIR\lyre-development-tools.ps1" -Tool ${TOOL}'
  Pop $R0
  Pop $R1
  ${If} $R0 == 0
    DetailPrint "${LABEL} is available."
  ${Else}
    DetailPrint "${LABEL}: setup needs attention ($R0, $R1). Amble installation will continue."
    ${If} $R0 == 14
      MessageBox MB_OK|MB_ICONINFORMATION "Amble is installed. Restart Windows to finish setting up ${LABEL}. Save your work before restarting."
    ${Else}
      MessageBox MB_YESNO|MB_ICONEXCLAMATION "Amble is installed, but ${LABEL} setup could not finish. Existing tools have been kept.$\r$\n$\r$\nCheck your connection and any Windows approval prompt. You can install this tool later.$\r$\n$\r$\nOpen the official download page now?" IDNO lyreToolDone_${TOOL}
      ${StdUtils.ExecShellAsUser} $0 "${URL}" "open" ""
    ${EndIf}
  ${EndIf}
  lyreToolDone_${TOOL}:
!macroend

; Compile functions after builder has registered its plugins and MUI headers.
!macro customHeader
Function LyreDevelopmentToolsPage
  ${If} ${Silent}
  ${OrIf} ${isUpdated}
    Abort
  ${EndIf}
  !insertmacro MUI_HEADER_TEXT "Build more with Amble" "Optional tools for creating apps on this computer"
  nsDialogs::Create 1018
  Pop $LyreToolsPage
  ${If} $LyreToolsPage == error
    Abort
  ${EndIf}
  ${NSD_CreateLabel} 0 0 100% 18u "Recommended for building apps with AI. Amble works without these tools, and you can install them later."
  Pop $0
  ${NSD_CreateCheckbox} 0 22u 100% 12u "Node.js LTS with npm (recommended)"
  Pop $LyreNodeCheckbox
  ${NSD_SetState} $LyreNodeCheckbox $LyreNodeSelected
  ${NSD_CreateLabel} 12u 36u 94% 16u "Runs app development tools and installs the packages your app needs."
  Pop $0
  ${NSD_CreateCheckbox} 0 56u 100% 12u "Git (recommended)"
  Pop $LyreGitCheckbox
  ${NSD_SetState} $LyreGitCheckbox $LyreGitSelected
  ; A custom page's leave callback runs on Next. Save edits on click as well so
  ; returning through Back cannot reset this run's choices.
  ${NSD_OnClick} $LyreNodeCheckbox LyreDevelopmentToolsChanged
  ${NSD_OnClick} $LyreGitCheckbox LyreDevelopmentToolsChanged
  ${NSD_CreateLabel} 12u 70u 94% 12u "Tracks project changes and downloads projects from GitHub."
  Pop $0
  ${NSD_CreateLabel} 0 84u 100% 40u "Selected tools install for this computer using Windows Package Manager after Amble is copied. Internet and administrator approval may be needed. Existing tools are kept. By selecting a tool and continuing, you accept its license and the package source terms."
  Pop $0
  ${NSD_CreateLink} 0 128u 30% 12u "Node.js license"
  Pop $0
  ${NSD_OnClick} $0 LyreNodeLicense
  ${NSD_CreateLink} 33% 128u 27% 12u "Git license"
  Pop $0
  ${NSD_OnClick} $0 LyreGitLicense
  ${NSD_CreateLink} 63% 128u 37% 12u "Package source terms"
  Pop $0
  ${NSD_OnClick} $0 LyreWingetTerms
  nsDialogs::Show
FunctionEnd

Function LyreDevelopmentToolsLeave
  Call LyreReadDevelopmentToolsSelection
  StrCpy $LyreToolsSelectionConfirmed "1"
FunctionEnd

Function LyreDevelopmentToolsChanged
  Pop $0
  Call LyreReadDevelopmentToolsSelection
FunctionEnd

Function LyreReadDevelopmentToolsSelection
  ${NSD_GetState} $LyreNodeCheckbox $LyreNodeSelected
  ${NSD_GetState} $LyreGitCheckbox $LyreGitSelected
FunctionEnd

Function LyreNodeLicense
  Pop $0
  ${StdUtils.ExecShellAsUser} $0 "https://github.com/nodejs/node/blob/main/LICENSE" "open" ""
FunctionEnd
Function LyreGitLicense
  Pop $0
  ${StdUtils.ExecShellAsUser} $0 "https://git-scm.com/about/free-and-open-source" "open" ""
FunctionEnd
Function LyreWingetTerms
  Pop $0
  ${StdUtils.ExecShellAsUser} $0 "https://aka.ms/winget-source-agreements" "open" ""
FunctionEnd



Function LyreInstallDevelopmentTools
  ${If} ${Silent}
  ${OrIf} ${isUpdated}
  ${OrIf} $LyreToolsSelectionConfirmed != "1"
    Return
  ${EndIf}
  InitPluginsDir
  StrCpy $LyreToolsPowerShell "$SYSDIR\WindowsPowerShell\v1.0\powershell.exe"
  IfFileExists "$WINDIR\Sysnative\WindowsPowerShell\v1.0\powershell.exe" 0 +2
    StrCpy $LyreToolsPowerShell "$WINDIR\Sysnative\WindowsPowerShell\v1.0\powershell.exe"
  File /oname=$PLUGINSDIR\lyre-development-tools.ps1 "${LYRE_DEVELOPMENT_TOOLS_SCRIPT}"
  ${If} $LyreNodeSelected == ${BST_CHECKED}
    !insertmacro LyreInstallDevelopmentTool node "Node.js and npm" "https://nodejs.org/en/download"
  ${EndIf}
  ${If} $LyreGitSelected == ${BST_CHECKED}
    !insertmacro LyreInstallDevelopmentTool git "Git" "https://git-scm.com/downloads/win"
  ${EndIf}
FunctionEnd
!macroend
!endif
