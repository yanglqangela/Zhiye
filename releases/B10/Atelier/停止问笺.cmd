@echo off
setlocal
cd /d "%~dp0" || exit /b 1
node control.cjs
exit /b %errorlevel%
