@echo off
setlocal
cd /d "%~dp0" || exit /b 1
set "ATELIER_DB="
node server.cjs --launch
if not errorlevel 1 exit /b 0
if not "%ATELIER_NO_PAUSE%"=="1" pause
exit /b 1
