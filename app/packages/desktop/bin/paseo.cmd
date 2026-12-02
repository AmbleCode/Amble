@echo off
setlocal

set "SCRIPT_DIR=%~dp0"
set "RESOURCES_DIR=%SCRIPT_DIR%.."
rem Amble.exe replaces Lyre.exe and Lyre Foundation.exe in place; an upgraded install may still hold
rem an older name. Accept all three, newest first, until at least 2027-10-27.
set "APP_EXECUTABLE=%RESOURCES_DIR%\..\Amble.exe"
if not exist "%APP_EXECUTABLE%" set "APP_EXECUTABLE=%RESOURCES_DIR%\..\Lyre.exe"
if not exist "%APP_EXECUTABLE%" set "APP_EXECUTABLE=%RESOURCES_DIR%\..\Lyre Foundation.exe"
if not exist "%APP_EXECUTABLE%" (
  echo Bundled Amble executable not found at %RESOURCES_DIR%\..\Amble.exe 1>&2
  exit /b 1
)

set "ELECTRON_RUN_AS_NODE=1"
set "PASEO_NODE_ENV=production"
set "PASEO_CLI=%~f0"
"%APP_EXECUTABLE%" --disable-warning=DEP0040 "%RESOURCES_DIR%\app.asar.unpacked\dist\daemon\node-entrypoint-runner.js" node-script "%RESOURCES_DIR%\app.asar\node_modules\@getpaseo\cli\dist\index.js" %*
exit /b %errorlevel%
