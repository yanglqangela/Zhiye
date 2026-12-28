@echo off
setlocal
cd /d "%~dp0" || exit /b 1
set "NODE_OPTIONS="
set "NODE_PATH="
set "ATELIER_NO_BROWSER="
node packaging/windows/desktop.cjs
if errorlevel 1 pause
