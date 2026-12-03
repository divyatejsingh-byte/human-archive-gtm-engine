@echo off
cd /d "%~dp0"
echo.
echo ============================================================
echo   Human Archive GTM Engine — LinkedIn One-Click Connect
echo ============================================================
echo.
echo Opening Chrome to https://www.linkedin.com/login ...
echo Please sign into your LinkedIn account in that Chrome window.
echo It will save .linkedin-auth.json and close automatically once your feed loads.
echo.

call npm.cmd run linkedin:login
if errorlevel 1 (
  echo.
  echo [ERROR] LinkedIn login did not complete. Please check the message above and try again.
  pause
  exit /b 1
)

echo.
echo Verifying LinkedIn session against http://127.0.0.1:3000 ...
curl.exe -s -X POST http://127.0.0.1:3000/api/outreach/linkedin/auth -H "Content-Type: application/json" -d "{\"verifyOnly\":true}"
echo.
echo.
echo Done! If the JSON above shows "connected":true, return to Antigravity and say "done".
pause
