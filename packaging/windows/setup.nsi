Unicode true
RequestExecutionLevel user
ManifestDPIAware true
!ifdef LITE
  SetCompressor /FINAL /SOLID lzma
  SetCompressorDictSize 8
  !define FLAVOR "Lite"
  !define EDITION "轻量版"
  !define WELCOME "现在可以离线记录、搜索和查看星图。首次使用本机自动关联时，可以选择下载约 215 MB 的模型。"
!else
  SetCompressor /FINAL zlib
  !define FLAVOR "Offline"
  !define EDITION "完整离线版"
  !define WELCOME "三个语义模型已装好，可在设置里开启本机自动关联。"
!endif
!include MUI2.nsh
!include LogicLib.nsh
!include x64.nsh
!include WinVer.nsh
!include FileFunc.nsh
!include Win\COM.nsh
Var Portable
!include "${WORK}\size.nsh"
!define KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\Zhiye"
!define VERSION "0.7.0"
Name "线索 ${EDITION}"
OutFile "${WORK}\Xiansuo-${FLAVOR}-${VERSION}-x64.exe"
InstallDir "$LOCALAPPDATA\Zhiye"
BrandingText "线索   XIANSUO   /   ${VERSION}"
VIProductVersion "${VERSION}.0"
VIAddVersionKey "ProductName" "线索"
VIAddVersionKey "FileDescription" "线索 ${EDITION} · Windows 安装程序"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "ProductVersion" "${VERSION}"
VIAddVersionKey "LegalCopyright" "线索"
!define MUI_ICON "${WORK}\Xiansuo.ico"
!define MUI_UNICON "${WORK}\Xiansuo.ico"
!define MUI_FINISHPAGE_RUN "$INSTDIR\app\Xiansuo.exe"
!define MUI_FINISHPAGE_RUN_TEXT "打开线索"
!define MUI_FINISHPAGE_TITLE "线索${EDITION}已安装"
!define MUI_FINISHPAGE_TEXT "从桌面或开始菜单打开线索，直接输入就能开始。停笔后自动保存草稿，按 Ctrl + Enter 保存记录。$\r$\n$\r$\n${WELCOME}"
!define MUI_INSTFILESPAGE_FINISHHEADER_TEXT "准备就绪"
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!define MUI_UNCONFIRMPAGE_TEXT_TOP "卸载将移除线索和内置模型。你的笔记和备份将保留在 $INSTDIR\data。"
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "SimpChinese"

!macro Fail message
  MessageBox MB_ICONSTOP|MB_OK "${message}" /SD IDOK
  SetErrorLevel 1
  Abort
!macroend

!macro StopInstalled
  ; Both generations use the same local service and single-instance mutex.
  StrCpy $1 "$INSTDIR\app\Xiansuo.exe"
  ${IfNot} ${FileExists} "$1"
    StrCpy $1 "$INSTDIR\app\Zhiye.exe"
  ${EndIf}
  IfFileExists "$1" 0 stopped
  ClearErrors
  ExecWait '"$1" --stop' $0
  ${If} ${Errors}
  ${OrIf} $0 != 0
    !insertmacro Fail "请保存编辑内容并关闭线索窗口，然后重试。"
  ${EndIf}
  Sleep 450
  stopped:
!macroend

; Inspect the stored target without launching or resolving a user shortcut.
; Never remove an unrelated link just because it has the same display name.
!macro RemoveOwnedLink FILE EXE
  ${If} ${FileExists} "${FILE}"
    !insertmacro ComHlpr_CreateInProcInstance ${CLSID_ShellLink} ${IID_IShellLink} r0 ""
    ${If} $0 P<> 0
      ${IUnknown::QueryInterface} $0 '("${IID_IPersistFile}",.r1)'
      ${If} $1 P<> 0
        ${IPersistFile::Load} $1 '("${FILE}",${STGM_READ}).r2'
        ${If} $2 = 0
          ${IShellLink::GetPath} $0 '(.r3,${NSIS_MAX_STRLEN},0,4).r2'
          ${If} $2 = 0
          ${AndIf} $3 == "$INSTDIR\app\${EXE}"
            Delete "${FILE}"
          ${EndIf}
        ${EndIf}
        ${IUnknown::Release} $1 ""
      ${EndIf}
      ${IUnknown::Release} $0 ""
    ${EndIf}
  ${EndIf}
!macroend

!macro WriteAppLink DIR
  !insertmacro RemoveOwnedLink "${DIR}\线索.lnk" "Xiansuo.exe"
  StrCpy $4 "${DIR}\线索.lnk"
  ${If} ${FileExists} "$4"
    StrCpy $4 "${DIR}\线索 (Xiansuo).lnk"
    !insertmacro RemoveOwnedLink "${DIR}\线索 (Xiansuo).lnk" "Xiansuo.exe"
  ${EndIf}
  ${IfNot} ${FileExists} "$4"
    CreateShortcut "$4" "$INSTDIR\app\Xiansuo.exe"
  ${EndIf}
  !insertmacro RemoveOwnedLink "${DIR}\织页.lnk" "Zhiye.exe"
!macroend

!macro RemoveAppLinks DIR
  !insertmacro RemoveOwnedLink "${DIR}\线索.lnk" "Xiansuo.exe"
  !insertmacro RemoveOwnedLink "${DIR}\线索 (Xiansuo).lnk" "Xiansuo.exe"
  !insertmacro RemoveOwnedLink "${DIR}\织页.lnk" "Zhiye.exe"
!macroend

Function .onInit
  ${IfNot} ${RunningX64}
  ${OrIfNot} ${AtLeastWin10}
    !insertmacro Fail "线索需要 Windows 10 或更新版本的 64 位系统。"
  ${EndIf}
  SetShellVarContext current
  SetRegView 64
  System::Call 'kernel32::CreateMutexW(p 0,i 0,w "Local\ZhiyeSetup")p.r0 ?e'
  Pop $1
  ${If} $1 = 183
    !insertmacro Fail "线索安装程序已在运行。"
  ${EndIf}
  StrCpy $Portable 0
  ${GetParameters} $R0
  ClearErrors
  ${GetOptions} $R0 "/PORTABLE" $R1
  ${IfNot} ${Errors}
    StrCpy $Portable 1
    ${If} $INSTDIR == "$LOCALAPPDATA\Zhiye"
      !insertmacro Fail "便携安装需要使用 /D 指定单独的目标文件夹。"
    ${EndIf}
    IfFileExists "$INSTDIR\Zhiye.portable" normal
    StrCpy $0 ""
  ${Else}
    ReadRegStr $0 HKCU "${KEY}" "InstallLocation"
  ${EndIf}
  ${If} $0 != ""
    StrCpy $INSTDIR $0
  ${Else}
    IfFileExists "$INSTDIR\app\*.*" 0 +2
    Goto conflict
    IfFileExists "$INSTDIR\Uninstall.exe" conflict normal
    conflict:
      !insertmacro Fail "目标文件夹中已有其他程序。请先备份并移开 $INSTDIR\app 后重试。"
    normal:
  ${EndIf}
  System::Call 'kernel32::SetEnvironmentVariableW(w "NODE_OPTIONS",p 0)'
  System::Call 'kernel32::SetEnvironmentVariableW(w "NODE_PATH",p 0)'
FunctionEnd

Section "线索"
  ; Check in a disposable directory before stopping the current app or changing its files.
  DetailPrint "正在检查 Microsoft Edge WebView2 运行时…"
  InitPluginsDir
  SetOutPath "$PLUGINSDIR"
  File "${PAYLOAD}\Xiansuo.exe"
  File "${PAYLOAD}\Microsoft.Web.WebView2.Core.dll"
  File "${PAYLOAD}\Microsoft.Web.WebView2.WinForms.dll"
  File "${PAYLOAD}\WebView2Loader.dll"
  ClearErrors
  ExecWait '"$PLUGINSDIR\Xiansuo.exe" --check-runtime' $0
  ${If} ${Errors}
    !insertmacro Fail "无法检查运行环境。请确认安装包完整后再试。"
  ${ElseIf} $0 != 0
    MessageBox MB_ICONEXCLAMATION|MB_YESNO "线索需要 Microsoft Edge WebView2 运行时。是否打开微软官方下载页？$\r$\n$\r$\n安装常青版运行时后，请重新打开线索安装包。现有程序和笔记未更改。" /SD IDNO IDNO +2
    ExecShell "open" "https://developer.microsoft.com/microsoft-edge/webview2/"
    SetErrorLevel 1
    Abort
  ${EndIf}
  ${If} ${FileExists} "$INSTDIR\data\studio.sqlite"
  ${AndIfNot} ${FileExists} "$INSTDIR\app\WebView2Loader.dll"
    MessageBox MB_ICONINFORMATION|MB_OKCANCEL "桌面版与原浏览器分开登录。若你之前仅靠浏览器打开笔记，请先取消升级，在原浏览器中设置本机口令。升级后选择「打开已有空间」即可登录。安装会保留资料库。" /SD IDOK IDOK +2
    Abort
  ${EndIf}
  !insertmacro StopInstalled
  SetOutPath "$INSTDIR\app"
  SetOverwrite on
  ; Retire only superseded, installer-owned UI and renderer files.
  Delete "$INSTDIR\app\public\relations.html"
  Delete "$INSTDIR\app\public\relations.css"
  Delete "$INSTDIR\app\public\relations.js"
  Delete "$INSTDIR\app\public\planets.js"
  Delete "$INSTDIR\app\public\vendor\3d-force-graph.min.js"
  !ifdef LITE
    File /r /x "*.onnx" "${PAYLOAD}\*"
    ClearErrors
    FileOpen $0 "$INSTDIR\app\models\lite" w
    ${If} ${Errors}
      !insertmacro Fail "无法写入轻量版标记，请检查安装目录权限。"
    ${EndIf}
    FileWrite $0 "lite"
    FileClose $0
  !else
    File /r "${PAYLOAD}\*"
    Delete "$INSTDIR\app\models\lite"
    Delete "$INSTDIR\app\models\encoder.onnx.part"
    Delete "$INSTDIR\app\models\judgment.onnx.part"
    Delete "$INSTDIR\app\models\entailment.onnx.part"
  !endif
  SetOutPath "$INSTDIR\app"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  ${If} $Portable = 1
    FileOpen $0 "$INSTDIR\Zhiye.portable" w
    FileWrite $0 "Zhiye portable installation"
    FileClose $0
  ${Else}
  WriteRegStr HKCU "${KEY}" "DisplayName" "线索 · ${EDITION}"
  WriteRegStr HKCU "${KEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${KEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${KEY}" "DisplayIcon" "$INSTDIR\app\Xiansuo.exe,0"
  WriteRegStr HKCU "${KEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegStr HKCU "${KEY}" "QuietUninstallString" '"$INSTDIR\Uninstall.exe" /S'
  WriteRegStr HKCU "${KEY}" "URLInfoAbout" "https://github.com/yanglqangela/Zhiye"
  WriteRegDWORD HKCU "${KEY}" "EstimatedSize" ${APP_KB}
  WriteRegDWORD HKCU "${KEY}" "NoModify" 1
  WriteRegDWORD HKCU "${KEY}" "NoRepair" 1
  ${EndIf}
  DetailPrint "正在检查本机运行库和模型…"
  nsExec::ExecToLog /TIMEOUT=60000 '"$INSTDIR\app\runtime\node.exe" native-check.cjs'
  Pop $0
  ${If} $0 != 0
    ${If} $Portable = 1
      !insertmacro Fail "便携模式无法加载运行库或模型，未更改系统设置。"
    ${EndIf}
    DetailPrint "正在准备 Microsoft Visual C++ 运行库…"
    InitPluginsDir
    File "/oname=$PLUGINSDIR\vc_redist.x64.exe" "${WORK}\vc_redist.x64.exe"
    ClearErrors
    ExecShellWait "runas" "$PLUGINSDIR\vc_redist.x64.exe" "/install /passive /norestart" SW_SHOWNORMAL $1
    ${If} ${Errors}
      !insertmacro Fail "未能启动 Microsoft 运行库安装。请重试。"
    ${EndIf}
    ${If} $1 = 3010
      SetRebootFlag true
    ${EndIf}
    nsExec::ExecToLog /TIMEOUT=60000 '"$INSTDIR\app\runtime\node.exe" native-check.cjs'
    Pop $0
    ${If} $0 != 0
      !insertmacro Fail "运行库或模型检查失败。请检查磁盘空间，重新启动 Windows 后再次安装。"
    ${EndIf}
  ${EndIf}
  ${If} $Portable = 1
    !insertmacro WriteAppLink "$INSTDIR"
  ${Else}
    !insertmacro WriteAppLink "$SMPROGRAMS"
    !insertmacro WriteAppLink "$DESKTOP"
  ${EndIf}
  Delete "$INSTDIR\app\Zhiye.exe"
SectionEnd

Section "Uninstall"
  SetShellVarContext current
  SetRegView 64
  ${If} ${FileExists} "$INSTDIR\Zhiye.portable"
    StrCpy $Portable 1
  ${Else}
    StrCpy $Portable 0
    ReadRegStr $0 HKCU "${KEY}" "InstallLocation"
    ${If} $0 != $INSTDIR
      !insertmacro Fail "安装位置与记录不一致，已停止卸载。"
    ${EndIf}
  ${EndIf}
  !insertmacro StopInstalled
  ${If} $Portable = 1
    !insertmacro RemoveAppLinks "$INSTDIR"
    Delete "$INSTDIR\Zhiye.portable"
  ${Else}
    !insertmacro RemoveAppLinks "$SMPROGRAMS"
    !insertmacro RemoveAppLinks "$DESKTOP"
    DeleteRegKey HKCU "${KEY}"
  ${EndIf}
  Delete "$INSTDIR\app\models\lite"
  Delete "$INSTDIR\app\models\encoder.onnx.part"
  Delete "$INSTDIR\app\models\judgment.onnx.part"
  Delete "$INSTDIR\app\models\entailment.onnx.part"
  !include "${WORK}\remove.nsh"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
SectionEnd
