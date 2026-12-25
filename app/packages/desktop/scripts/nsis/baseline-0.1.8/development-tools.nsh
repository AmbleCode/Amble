!include nsDialogs.nsh
!define AMBLE_DEVELOPMENT_TOOLS_SCRIPT "${__FILEDIR__}\development-tools.ps1"

!ifndef BUILD_UNINSTALLER
Var AmbleToolsPage
Var AmbleNodeCheckbox
Var AmbleGitCheckbox
Var AmbleNodeSelected
Var AmbleGitSelected
Var AmbleToolsSelectionConfirmed
Var AmbleToolsPowerShell

; A new opt-in on each interactive run. Silent and updater installs never acquire
; consent from registry flags, command-line switches or a prior installation.
!macro customPageAfterChangeDir
  Page custom AmbleDevelopmentToolsPage AmbleDevelopmentToolsLeave
!macroend

!macro AmbleInstallDevelopmentTool TOOL LABEL URL
  DetailPrint "Setting up ${LABEL}..."
  nsExec::ExecToStack '"$AmbleToolsPowerShell" -NoProfile -ExecutionPolicy Bypass -File "$PLUGINSDIR\amble-development-tools.ps1" -Tool ${TOOL}'
  Pop $R0
  Pop $R1
  ${If} $R0 == 0
    DetailPrint "${LABEL} is available."
  ${Else}
    DetailPrint "${LABEL}: setup needs attention ($R0, $R1). Amble installation will continue."
    ${If} $R0 == 14
      MessageBox MB_OK|MB_ICONINFORMATION "Amble is installed. Restart Windows to finish setting up ${LABEL}. Save your work before restarting."
    ${Else}
      MessageBox MB_YESNO|MB_ICONEXCLAMATION "Amble is installed, but ${LABEL} setup could not finish. Existing tools have been kept.$\r$\n$\r$\nCheck your connection and any Windows approval prompt. You can install this tool later.$\r$\n$\r$\nOpen the official download page now?" IDNO ambleToolDone_${TOOL}
      ${StdUtils.ExecShellAsUser} $0 "${URL}" "open" ""
    ${EndIf}
  ${EndIf}
  ambleToolDone_${TOOL}:
!macroend

; Compile functions after builder has registered its plugins and MUI headers.
!macro customHeader
Function AmbleDevelopmentToolsPage
  ${If} ${Silent}
  ${OrIf} ${isUpdated}
    Abort
  ${EndIf}
  !insertmacro MUI_HEADER_TEXT "Build more with Amble" "Optional tools for creating apps on this computer"
  nsDialogs::Create 1018
  Pop $AmbleToolsPage
  ${If} $AmbleToolsPage == error
    Abort
  ${EndIf}
  ${NSD_CreateLabel} 0 0 100% 28u "Recommended for building apps with AI. Amble works without these tools, and you can install them later."
  Pop $0
  ${NSD_CreateCheckbox} 0 34u 100% 12u "Node.js LTS with npm (recommended)"
  Pop $AmbleNodeCheckbox
  ${NSD_SetState} $AmbleNodeCheckbox $AmbleNodeSelected
  ${NSD_CreateLabel} 12u 49u 94% 24u "Runs app development tools and installs the packages your app needs."
  Pop $0
  ${NSD_CreateCheckbox} 0 78u 100% 12u "Git (recommended)"
  Pop $AmbleGitCheckbox
  ${NSD_SetState} $AmbleGitCheckbox $AmbleGitSelected
  ; A custom page's leave callback runs on Next. Save edits on click as well so
  ; returning through Back cannot reset this run's choices.
  ${NSD_OnClick} $AmbleNodeCheckbox AmbleDevelopmentToolsChanged
  ${NSD_OnClick} $AmbleGitCheckbox AmbleDevelopmentToolsChanged
  ${NSD_CreateLabel} 12u 93u 94% 24u "Tracks project changes and downloads projects from GitHub."
  Pop $0
  ${NSD_CreateLabel} 0 124u 100% 40u "Selected tools install for this computer using Windows Package Manager after Amble is copied. Internet and administrator approval may be needed. Existing tools are kept. By selecting a tool and continuing, you accept its license and the package source terms."
  Pop $0
  ${NSD_CreateLink} 0 169u 30% 12u "Node.js license"
  Pop $0
  ${NSD_OnClick} $0 AmbleNodeLicense
  ${NSD_CreateLink} 33% 169u 27% 12u "Git license"
  Pop $0
  ${NSD_OnClick} $0 AmbleGitLicense
  ${NSD_CreateLink} 63% 169u 37% 12u "Package source terms"
  Pop $0
  ${NSD_OnClick} $0 AmbleWingetTerms
  nsDialogs::Show
FunctionEnd

Function AmbleDevelopmentToolsLeave
  Call AmbleReadDevelopmentToolsSelection
  StrCpy $AmbleToolsSelectionConfirmed "1"
FunctionEnd

Function AmbleDevelopmentToolsChanged
  Pop $0
  Call AmbleReadDevelopmentToolsSelection
FunctionEnd

Function AmbleReadDevelopmentToolsSelection
  ${NSD_GetState} $AmbleNodeCheckbox $AmbleNodeSelected
  ${NSD_GetState} $AmbleGitCheckbox $AmbleGitSelected
FunctionEnd

Function AmbleNodeLicense
  Pop $0
  ${StdUtils.ExecShellAsUser} $0 "https://github.com/nodejs/node/blob/main/LICENSE" "open" ""
FunctionEnd
Function AmbleGitLicense
  Pop $0
  ${StdUtils.ExecShellAsUser} $0 "https://git-scm.com/about/free-and-open-source" "open" ""
FunctionEnd
Function AmbleWingetTerms
  Pop $0
  ${StdUtils.ExecShellAsUser} $0 "https://aka.ms/winget-source-agreements" "open" ""
FunctionEnd



Function AmbleInstallDevelopmentTools
  ${If} ${Silent}
  ${OrIf} ${isUpdated}
  ${OrIf} $AmbleToolsSelectionConfirmed != "1"
    Return
  ${EndIf}
  InitPluginsDir
  StrCpy $AmbleToolsPowerShell "$SYSDIR\WindowsPowerShell\v1.0\powershell.exe"
  IfFileExists "$WINDIR\Sysnative\WindowsPowerShell\v1.0\powershell.exe" 0 +2
    StrCpy $AmbleToolsPowerShell "$WINDIR\Sysnative\WindowsPowerShell\v1.0\powershell.exe"
  File /oname=$PLUGINSDIR\amble-development-tools.ps1 "${AMBLE_DEVELOPMENT_TOOLS_SCRIPT}"
  ${If} $AmbleNodeSelected == ${BST_CHECKED}
    !insertmacro AmbleInstallDevelopmentTool node "Node.js and npm" "https://nodejs.org/en/download"
  ${EndIf}
  ${If} $AmbleGitSelected == ${BST_CHECKED}
    !insertmacro AmbleInstallDevelopmentTool git "Git" "https://git-scm.com/downloads/win"
  ${EndIf}
FunctionEnd
!macroend
!endif
