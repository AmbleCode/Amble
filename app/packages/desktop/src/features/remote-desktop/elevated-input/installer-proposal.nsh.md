# Installer proposal: elevated input ceiling (NOT included)

Status: a proposal only. `scripts/nsis/installer.nsh` and `electron-builder.yml`
are untouched. The native service is not packaged, and the owner rule is that a
checkbox that does nothing is never added. Nothing below runs, and nothing here
claims any level works.

Include it only in the change that packages the service, in the same pull
request, so the checkbox and the thing it enables arrive together.

## What it must do (ADR 0447)

- All-users installs only. A per-user install never shows the page and never
  writes the file.
- Off by default. The checkbox starts unchecked on every interactive run.
- The choice is a ceiling: the highest level any viewing device may ever be
  raised to. It is written to an admin-only file; the service reads it and
  refuses a grant above it. Raising a device still needs approval at the
  computer.
- Silent and update runs never raise it and never ask. An existing ceiling is
  left exactly as it was on upgrade; it is never lowered or raised by an update.
- A true uninstall removes the file and its folder. An upgrade does not.

## Where the ceiling lives

`%ProgramData%\AmbleCode\ElevatedInput\ceiling`, one ASCII byte: `1`, `2` or
`3` (security-prompts, administrator-windows, administrator-approval). No file
means off. The folder is created with inheritance removed and only
Administrators and SYSTEM granted, so a program running as the person cannot
read, write or replace it.

## Proposed macros

Sketch against the existing `customPageAfterChangeDir`, `customInstall` and
`customUnInstall` macros in `installer.nsh`. `!macro customHeader` holds the
page functions, as `development-tools.nsh` does.

```nsis
!ifndef BUILD_UNINSTALLER
Var LyreElevatedPage
Var LyreElevatedCheckbox
Var LyreElevatedCombo
Var LyreElevatedCeiling   ; "" (off) or 1, 2, 3 from this interactive run only

!macro lyreElevatedPage
  Page custom LyreElevatedInputPage LyreElevatedInputLeave
!macroend
!endif

!macro lyreElevatedFunctions
Function LyreElevatedInputPage
  ; Never for silent runs, updates or per-user installs.
  ${If} ${Silent}
  ${OrIf} ${isUpdated}
  ${OrIf} $installMode != "all"
    Abort
  ${EndIf}
  !insertmacro MUI_HEADER_TEXT "Windows prompts" "Optional. Off unless you turn it on."
  nsDialogs::Create 1018
  Pop $LyreElevatedPage
  ${If} $LyreElevatedPage == error
    Abort
  ${EndIf}
  ${NSD_CreateLabel} 0 0 100% 24u "Lets a device you approve answer Windows prompts on this computer. Each device still needs approval here, and you can lower or remove it at any time."
  Pop $0
  ${NSD_CreateCheckbox} 0 30u 100% 12u "Allow remote control of Windows prompts"
  Pop $LyreElevatedCheckbox
  ${NSD_SetState} $LyreElevatedCheckbox ${BST_UNCHECKED}
  ${NSD_CreateLabel} 0 48u 100% 10u "Highest level any device may be given:"
  Pop $0
  ${NSD_CreateDropList} 0 60u 100% 60u ""
  Pop $LyreElevatedCombo
  ${NSD_CB_AddString} $LyreElevatedCombo "Security prompts"
  ${NSD_CB_AddString} $LyreElevatedCombo "Admin windows"
  ${NSD_CB_AddString} $LyreElevatedCombo "Admin approval"
  ${NSD_CB_SelectString} $LyreElevatedCombo "Security prompts"
  nsDialogs::Show
FunctionEnd

Function LyreElevatedInputLeave
  StrCpy $LyreElevatedCeiling ""
  ${NSD_GetState} $LyreElevatedCheckbox $0
  ${If} $0 == ${BST_CHECKED}
    SendMessage $LyreElevatedCombo ${CB_GETCURSEL} 0 0 $1
    IntOp $1 $1 + 1            ; 0..2 -> 1..3
    StrCpy $LyreElevatedCeiling $1
  ${EndIf}
FunctionEnd
!macroend

; In customInstall, after the service files are in place. Never on silent or
; update runs, so the ceiling cannot be raised without a person choosing it.
!macro lyreElevatedInstall
  ${If} $installMode == "all"
  ${AndIfNot} ${Silent}
  ${AndIfNot} ${isUpdated}
  ${AndIf} $LyreElevatedCeiling != ""
    CreateDirectory "$COMMONPROGRAMDATA\AmbleCode\ElevatedInput"
    ; Administrators and SYSTEM only, no inherited access.
    nsExec::Exec 'icacls "$COMMONPROGRAMDATA\AmbleCode\ElevatedInput" /inheritance:r /grant:r *S-1-5-32-544:(OI)(CI)F *S-1-5-18:(OI)(CI)F'
    Pop $0
    ${If} $0 == 0
      FileOpen $1 "$COMMONPROGRAMDATA\AmbleCode\ElevatedInput\ceiling" w
      FileWrite $1 $LyreElevatedCeiling
      FileClose $1
    ${Else}
      ; Locking the folder failed: write nothing, leave the feature off.
      DetailPrint "Windows prompts: could not restrict the folder ($0). Left off."
      RMDir "$COMMONPROGRAMDATA\AmbleCode\ElevatedInput"
    ${EndIf}
  ${EndIf}
!macroend

; In customUnInstall, inside the existing `${IfNot} ${isUpdated}` block.
!macro lyreElevatedUninstall
  ${If} $installMode == "all"
    Delete "$COMMONPROGRAMDATA\AmbleCode\ElevatedInput\ceiling"
    RMDir "$COMMONPROGRAMDATA\AmbleCode\ElevatedInput"
    RMDir "$COMMONPROGRAMDATA\AmbleCode"
  ${EndIf}
!macroend
```

## Wiring, when the service ships

1. `customPageAfterChangeDir`: add `!insertmacro lyreElevatedPage` after the
   development tools page.
2. `customHeader`: add `!insertmacro lyreElevatedFunctions`.
3. `customInstall`: call `!insertmacro lyreElevatedInstall` after the service is
   installed and its own start succeeds.
4. `customUnInstall`: call `!insertmacro lyreElevatedUninstall` in the
   not-updated block, after the service is stopped and removed.
5. Add an installer test beside `upgrade-installer.windows.test.mjs`: silent
   install writes nothing; update leaves an existing ceiling byte unchanged;
   uninstall removes it; the folder's ACL has no entry for Users.

## Open points

- The service must treat a missing, empty or unreadable ceiling as "off" and a
  value above `3` as "off", not as the highest level.
- Whether a repair or reinstall of the same version counts as an update for the
  "never raises" rule follows `${isUpdated}`; confirm on a real upgrade.
- The ceiling file is a policy limit, not a secret. The service key and grant
  list are separate admin-only files owned by the service.
