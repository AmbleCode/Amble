@echo off
setlocal

set "SCRIPT_DIR=%~dp0"
set "RESOURCES_DIR=%SCRIPT_DIR%.."
rem Amble.exe replaces Amble.exe and Amble Foundation.exe in place; an upgraded install may still hold
rem an older name. Accept all three, newest first, until at least 2027-10-27.
set "APP_EXECUTABLE=%RESOURCES_DIR%\..\Amble.exe"
if not exist "%APP_EXECUTABLE%" set "APP_EXECUTABLE=%RESOURCES_DIR%\..\Amble.exe"
if not exist "%APP_EXECUTABLE%" set "APP_EXECUTABLE=%RESOURCES_DIR%\..\Amble Foundation.exe"
if not exist "%APP_EXECUTABLE%" (
  echo Bundled Amble executable not found at %RESOURCES_DIR%\..\Amble.exe 1>&2
  exit /b 1
)

set "ELECTRON_RUN_AS_NODE=1"
set "AMBLE_NODE_ENV=production"
set "AMBLE_CLI=%~f0"
"%APP_EXECUTABLE%" --disable-warning=DEP0040 "%RESOURCES_DIR%\app.asar.unpacked\dist\daemon\node-entrypoint-runner.js" node-script "%RESOURCES_DIR%\app.asar\node_modules\@amble\cli\dist\index.js" %*
exit /b %errorlevel%
