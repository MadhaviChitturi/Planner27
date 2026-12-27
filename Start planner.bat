@echo off
title My planner - keep this window open
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo The planner needs Node.js. Get it from https://nodejs.org and try again.
  pause
  exit /b 1
)
node server.js --open
if errorlevel 1 pause
