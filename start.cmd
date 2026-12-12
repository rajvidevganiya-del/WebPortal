@echo off
rem Candidate entry portal - https://localhost:4443  (http://localhost:4050 redirects)
cd /d "%~dp0"
if not exist node_modules (
  echo Installing dependencies...
  call npm install --no-audit --no-fund
)
node server.js
pause
