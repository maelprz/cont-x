!ifndef BUILD_UNINSTALLER
  !include "WinMessages.nsh"
  !include "LogicLib.nsh"
  !include "nsDialogs.nsh"
  !include "Win\COM.nsh"
  !include "Win\Propkey.nsh"
  !define MUI_CUSTOMFUNCTION_GUIINIT SetSetupWindowIcon

  !macro customWelcomePage
    Page custom ContxUpdatePage
  !macroend

  !macro customFinishPage
    !define MUI_PAGE_CUSTOMFUNCTION_PRE ContxShowRestartOptions
    !define MUI_FINISHPAGE_TEXT_REBOOT "Cont/x Desktop was installed successfully.$\r$\n$\r$\nPlease restart your computer before opening Cont/x Desktop."
    !define MUI_FINISHPAGE_TEXT_REBOOTNOW "Restart now"
    !define MUI_FINISHPAGE_TEXT_REBOOTLATER "Restart later"
    !define MUI_FINISHPAGE_REBOOTLATER_DEFAULT
    !insertmacro MUI_PAGE_FINISH
  !macroend

  !macro customHeader
  Function ContxShowRestartOptions
    SetRebootFlag true
  FunctionEnd

  Function ContxUpdatePage
    nsDialogs::Create 1018
    Pop $0
    ${If} $0 == error
      Abort
    ${EndIf}
    !insertmacro MUI_HEADER_TEXT "Contx Desktop Setup" "Install Contx Desktop or check for a newer version."
    ${NSD_CreateLabel} 0 4u 100% 24u "Click Next to continue with version ${VERSION} from this installer."
    Pop $0
    ${NSD_CreateButton} 0 36u 108u 16u "Check for Updates"
    Pop $0
    ${NSD_OnClick} $0 ContxCheckForUpdates
    nsDialogs::Show
  FunctionEnd

  Function ContxCheckForUpdates
    Pop $0 ; button handle
    ReadRegStr $1 HKCU "${UNINSTALL_REGISTRY_KEY}" "DisplayVersion"
    ${If} $1 == ""
      ReadRegStr $1 HKLM "${UNINSTALL_REGISTRY_KEY}" "DisplayVersion"
    ${EndIf}
    ${If} $1 == ""
      StrCpy $1 "0.0.0"
    ${EndIf}
    GetTempFileName $2
    ${If} $2 == ""
      MessageBox MB_OK|MB_ICONEXCLAMATION "Could not create a temporary folder for the update."
      Return
    ${EndIf}
    Delete "$2"
    CreateDirectory "$2"
    File /oname=$2\check-update.ps1 "${BUILD_RESOURCES_DIR}\check-update.ps1"
    System::Call 'kernel32::GetCurrentProcessId() i.r3'
    EnableWindow $0 0
    ${NSD_SetText} $0 "Checking for updates..."
    nsExec::Exec '"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "$2\check-update.ps1" -SetupVersion ${VERSION} -InstalledVersion "$1" -SetupProcessId $3'
    Pop $4
    ${If} $4 == 20
      ; Start the worker only after nsExec closes its download process and pipes.
      ClearErrors
      ExecShell "open" "$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" '-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "$2\check-update.ps1" -Install -SetupProcessId $3' SW_HIDE
      ${IfNot} ${Errors}
        Quit
      ${EndIf}
      MessageBox MB_OK|MB_ICONEXCLAMATION "The update was downloaded. Close this setup window, then run the saved installer at:$\r$\n$2\update.exe"
      StrCpy $4 0
    ${Else}
      Delete "$2\update.exe"
    ${EndIf}
    Delete "$2\update-version.txt"
    Delete "$2\check-update.ps1"
    RMDir "$2"
    ${NSD_SetText} $0 "Check for Updates"
    EnableWindow $0 1
    BringToFront
    ${If} $4 != 0
      MessageBox MB_OK|MB_ICONEXCLAMATION "The update check could not finish. You can still use this installer."
    ${EndIf}
  FunctionEnd
  !macroend

  ; Scope the taskbar identity and its white icon to the setup window.
  !macro ContxSetTaskbarProperty ID VALUE
    System::Call 'shlwapi::SHStrDupW(w "${VALUE}", *p.r4) i.r0'
    ${If} $0 = 0
      System::Call '*${SYSSTRUCT_PROPERTYKEY}("{9F4C2855-9F79-4B39-A8D0-E1D42DE1D5F3}", ${ID}) p.r2'
      System::Call '*${SYSSTRUCT_PROPVARIANT}(${VT_LPWSTR},,r4) p.r3'
      ${IPropertyStore::SetValue} $1 '($2,$3)'
      System::Call 'ole32::PropVariantClear(p r3)'
      System::Free $3
      System::Free $2
    ${EndIf}
  !macroend

  !macro customInstall
    !ifndef DO_NOT_CREATE_DESKTOP_SHORTCUT
      Push "$newDesktopLink"
      Call SetDesktopShortcutIcon
    !endif
  !macroend

  !ifndef DO_NOT_CREATE_DESKTOP_SHORTCUT
    Function SetDesktopShortcutIcon
      Exch $3
      ${If} ${FileExists} "$3"
        Push $0
        Push $1
        Push $2

        ; Edit the existing link to preserve its target and other properties.
        !insertmacro ComHlpr_CreateInProcInstance ${CLSID_ShellLink} ${IID_IShellLink} r0 ""
        ${If} $0 P<> 0
          ${IUnknown::QueryInterface} $0 '("${IID_IPersistFile}",.r1)'
          ${If} $1 P<> 0
            ${IPersistFile::Load} $1 '("$3",2).r2'
            ${If} $2 = 0
              ${IShellLink::SetIconLocation} $0 '("$INSTDIR\resources\contx-desktop-shortcut.ico",0).r2'
              ${If} $2 = 0
                ${IPersistFile::Save} $1 '("$3",1).r2'
                ${If} $2 = 0
                  System::Call 'shell32::SHChangeNotify(i 0x2000, i 5, w "$3", p 0)'
                ${EndIf}
              ${EndIf}
            ${EndIf}
            ${IUnknown::Release} $1 ""
          ${EndIf}
          ${IUnknown::Release} $0 ""
        ${EndIf}

        Pop $2
        Pop $1
        Pop $0
      ${EndIf}
      Pop $3
    FunctionEnd
  !endif

  Function SetSetupWindowIcon
    Push $0
    Push $1
    Push $2
    Push $3
    Push $4

    ; Keep the embedded navy Explorer icon and set the open window's icons separately.
    InitPluginsDir
    File /oname=$PLUGINSDIR\contx-setup-window.ico "${BUILD_RESOURCES_DIR}\contx.ico"
    File /oname=$PLUGINSDIR\contx-setup-caption.ico "${BUILD_RESOURCES_DIR}\contx-navy-setup.ico"

    ; IMAGE_ICON, LR_LOADFROMFILE | LR_DEFAULTSIZE
    System::Call 'user32::LoadImageW(p 0, w "$PLUGINSDIR\contx-setup-window.ico", i 1, i 0, i 0, i 0x50) p.r0'
    StrCmp $0 0 +2
    SendMessage $HWNDPARENT ${WM_SETICON} 1 $0

    ; SM_CXSMICON and SM_CYSMICON select the Windows small icon dimensions.
    System::Call 'user32::GetSystemMetrics(i 49) i.r1'
    System::Call 'user32::GetSystemMetrics(i 50) i.r2'
    System::Call 'user32::LoadImageW(p 0, w "$PLUGINSDIR\contx-setup-caption.ico", i 1, i r1, i r2, i 0x10) p.r0'
    StrCmp $0 0 +2
    SendMessage $HWNDPARENT ${WM_SETICON} 0 $0

    System::Call 'shell32::SHGetPropertyStoreForWindow(p $HWNDPARENT, g "${IID_IPropertyStore}", *p.r1) i.r0'
    ${If} $0 = 0
      !insertmacro ContxSetTaskbarProperty 2 '$\"$EXEPATH$\"'
      !insertmacro ContxSetTaskbarProperty 3 "$PLUGINSDIR\contx-setup-window.ico,0"
      !insertmacro ContxSetTaskbarProperty 4 "Contx Desktop Setup"
      !insertmacro ContxSetTaskbarProperty 5 "org.contx.student.setup"
      ${IUnknown::Release} $1 ""
    ${EndIf}

    Pop $4
    Pop $3
    Pop $2
    Pop $1
    Pop $0
  FunctionEnd
!else
  !undef MUI_HEADERIMAGE
  !undef MUI_HEADERIMAGE_RIGHT
  !undef MUI_HEADERIMAGE_BITMAP
!endif
