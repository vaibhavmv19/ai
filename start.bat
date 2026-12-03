@echo off
setlocal EnableExtensions
cd /d "%~dp0"

echo.
echo  ============================================================
echo    BEHAVIORAL AI  -  multi-participant study
echo  ============================================================
echo.

where python >nul 2>nul
if errorlevel 1 goto :missing_python
where node >nul 2>nul
if errorlevel 1 goto :missing_node
where npm >nul 2>nul
if errorlevel 1 goto :missing_npm

for /f "delims=" %%v in ('python -c "import sys; print(sys.version_info[0]*100+sys.version_info[1])"') do set PY_VER=%%v
if not defined PY_VER goto :missing_python
if %PY_VER% LSS 310 goto :old_python

for /f "delims=" %%v in ('node -p "process.versions.node.split('.')[0]"') do set NODE_MAJOR=%%v
if not defined NODE_MAJOR goto :missing_node
if %NODE_MAJOR% LSS 18 goto :old_node

if not exist ".venv\Scripts\python.exe" (
  echo  [1/6] Creating the Python virtual environment...
  python -m venv .venv
  if errorlevel 1 goto :venv_error
) else (
  echo  [1/6] Python virtual environment found.
)

echo  [2/6] Installing backend dependencies...
".venv\Scripts\python.exe" -m pip install --disable-pip-version-check -q -r backend\requirements.txt
if errorlevel 1 goto :pip_error

if not exist "videos\cat.mp4" (
  echo  [3/6] Generating local placeholder clips with FFmpeg...
  ".venv\Scripts\python.exe" scripts\generate_demo_videos.py
  if errorlevel 1 (
    echo.
    echo  WARNING: placeholder generation did not complete.
    echo  Add your own MP4 files to the videos folder and restart.
    echo.
  )
) else (
  echo  [3/6] Local video folder found.
)

if not exist "data" mkdir data

echo  [4/6] Initialising the SQLite catalogue...
".venv\Scripts\python.exe" -c "from backend.config import Settings; from backend.database import create_engine_for, create_session_factory, init_db; from backend.video_discovery import seed_videos; s=Settings.from_env(); e=create_engine_for(s.db_path); init_db(e); db=create_session_factory(e)(); seed_videos(db, s.videos_dir); db.close()"
if errorlevel 1 goto :db_error

if not exist "frontend\node_modules" (
  echo  [5/6] Installing frontend dependencies...
  pushd frontend
  call npm install
  if errorlevel 1 (
    popd
    goto :npm_error
  )
  popd
) else (
  echo  [5/6] Frontend dependencies found.
)

if not exist "frontend\dist\index.html" (
  echo  [6/6] Building the frontend...
  pushd frontend
  call npm run build
  if errorlevel 1 (
    popd
    goto :build_error
  )
  popd
) else (
  echo  [6/6] Frontend build found.
)

set "LAN_IP="
for /f "delims=" %%i in ('powershell -NoProfile -Command "Get-NetIPConfiguration -ErrorAction SilentlyContinue ^| Where-Object { $_.IPv4DefaultGateway -ne $null -and $_.NetAdapter.Status -eq 'Up' } ^| ForEach-Object { $_.IPv4Address.IPAddress } ^| Select-Object -First 1"') do set "LAN_IP=%%i"

if defined LAN_IP (
  set "STUDY_URL=http://%LAN_IP%:8000/admin"
) else (
  set "STUDY_URL=http://127.0.0.1:8000/admin"
)

echo.
echo  ------------------------------------------------------------
echo   Organizer console: %STUDY_URL%
echo   Participants scan the QR shown in the console.
echo   Press Ctrl+C in this window to stop the server.
echo  ------------------------------------------------------------
echo.

start "" powershell -NoProfile -WindowStyle Hidden -Command "Start-Sleep -Seconds 3; Start-Process '%STUDY_URL%'"
".venv\Scripts\python.exe" -m uvicorn backend.main:app --host 0.0.0.0 --port 8000
goto :eof

:missing_python
echo  [ERROR] Python was not found on PATH.
echo          Install Python 3.10 or newer from https://python.org and tick
echo          "Add python.exe to PATH", then run start.bat again.
goto :failed

:old_python
echo  [ERROR] Python 3.10 or newer is required. Found version code %PY_VER%.
goto :failed

:missing_node
echo  [ERROR] Node.js was not found on PATH.
echo          Install Node.js 18 or newer from https://nodejs.org, then run
echo          start.bat again.
goto :failed

:old_node
echo  [ERROR] Node.js 18 or newer is required. Found major version %NODE_MAJOR%.
goto :failed

:missing_npm
echo  [ERROR] npm was not found on PATH. Reinstall Node.js with npm included.
goto :failed

:venv_error
echo  [ERROR] The Python virtual environment could not be created.
goto :failed

:pip_error
echo  [ERROR] Backend dependency installation failed. Check the messages above.
goto :failed

:db_error
echo  [ERROR] The SQLite database could not be initialised.
goto :failed

:npm_error
echo  [ERROR] Frontend dependency installation failed. Check the messages above.
goto :failed

:build_error
echo  [ERROR] The frontend build failed. Check the messages above.
goto :failed

:failed
echo.
pause
exit /b 1
