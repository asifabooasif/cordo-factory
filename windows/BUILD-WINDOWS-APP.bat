@echo off
title Lanka Factory ERP - build the Windows app
cd /d "%~dp0"
echo.
echo  Lanka Factory ERP - building the Windows desktop app
echo  ----------------------------------------------------
where node >nul 2>nul
if errorlevel 1 (
  echo  Node.js is not installed. Download the LTS version from https://nodejs.org
  echo  install it ^(Next, Next, Finish^), then double-click this file again.
  start https://nodejs.org
  pause
  exit /b 1
)
echo  1/2  Downloading the build tools ^(first time only, a few minutes^)...
call npm install
if errorlevel 1 ( echo  Download failed - check the internet connection. & pause & exit /b 1 )
echo  2/2  Building the installer...
call npm run dist
if errorlevel 1 ( echo  Build failed - see the messages above. & pause & exit /b 1 )
echo.
echo  Done. The installer and the portable app are in the "dist" folder:
echo    Lanka Factory ERP Setup x.x.x.exe   - installs with a desktop icon
echo    Lanka Factory ERP x.x.x.exe         - portable, runs without installing
start "" "%~dp0dist"
pause
