; Ask whether to delete user data when the app is uninstalled (never during an update).
!macro customUnInstall
  ${ifNot} ${isUpdated}
    MessageBox MB_YESNO|MB_ICONQUESTION "Also delete your ContextJelly data (memories, screenshots, settings)?" /SD IDNO IDNO +2
    RMDir /r "$APPDATA\ContextJelly"
  ${endIf}
!macroend
