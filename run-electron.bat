@echo off
setlocal
cd /d %~dp0
start "Shoutout Player Dev" cmd /c "npm run dev"
timeout /t 2 >nul
cd /d %~dp0\shell
npm run start
