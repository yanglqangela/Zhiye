@echo off
setlocal
cd /d "%~dp0" || exit /b 1
set "NODE_OPTIONS="
set "NODE_PATH="
node packaging/windows/desktop.cjs --stop
if errorlevel 1 pause
