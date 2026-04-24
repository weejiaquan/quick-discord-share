@echo off
cd /d "%~dp0"
echo.
where python >nul 2>nul
if %errorlevel%==0 (
    python "%~dp0dev-server.py"
    goto :eof
)
where py >nul 2>nul
if %errorlevel%==0 (
    py "%~dp0dev-server.py"
    goto :eof
)
where npx >nul 2>nul
if %errorlevel%==0 (
    echo [x2d] Python not found, falling back to npx http-server
    echo [x2d] http://127.0.0.1:8765/twitter-to-discord.user.js
    echo [x2d] No-cache. Ctrl+C to stop.
    npx --yes http-server -p 8765 -a 127.0.0.1 --cors -c-1
    goto :eof
)
echo No python or npx found on PATH. Install Python or Node.js.
pause
