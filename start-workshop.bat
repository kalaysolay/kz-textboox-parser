@echo off
setlocal
cd /d "%~dp0lesson-studio"
if not defined LESSON_STUDIO_PORT set "LESSON_STUDIO_PORT=4317"

powershell -NoProfile -Command "try { $c = [Net.Sockets.TcpClient]::new('127.0.0.1', [int]$env:LESSON_STUDIO_PORT); $c.Dispose(); exit 0 } catch { exit 1 }" >nul 2>&1
if not errorlevel 1 (
    echo Port %LESSON_STUDIO_PORT% is already in use. Open http://127.0.0.1:%LESSON_STUDIO_PORT%
    exit /b 0
)

set "WORKSHOP_NODE=node"
where node >nul 2>&1
if errorlevel 1 (
    set "WORKSHOP_NODE=%USERPROFILE%\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe"
)
"%WORKSHOP_NODE%" --version >nul 2>&1
if errorlevel 1 (
    echo Node.js 20 or newer is required. Install Node.js and run this file again.
    pause
    exit /b 1
)
if not exist "node_modules\katex\package.json" (
    echo Dependencies are missing. Run pnpm install in lesson-studio first.
    pause
    exit /b 1
)

if not exist ".local" mkdir ".local"
echo Workshop: http://127.0.0.1:%LESSON_STUDIO_PORT%
echo Server log: %CD%\.local\server.log
"%WORKSHOP_NODE%" server.mjs >> ".local\server.log" 2>&1
set "WORKSHOP_EXIT=%ERRORLEVEL%"
if not "%WORKSHOP_EXIT%"=="0" (
    echo Server stopped with error %WORKSHOP_EXIT%. See .local\server.log
    pause
)
exit /b %WORKSHOP_EXIT%
