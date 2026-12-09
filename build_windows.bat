@echo off
setlocal enabledelayedexpansion

echo ============================================================
echo   ChatConnect - Windows Desktop Installer Builder (.exe)
echo ============================================================
echo.

REM 1. Verify Node.js
where node >nul 2>nul
if errorlevel 1 (
    echo [ERROR] Node.js is not installed or not in PATH.
    echo Please install Node.js LTS from https://nodejs.org/ and try again.
    exit /b 1
)

REM 2. Verify npm
where npm >nul 2>nul
if errorlevel 1 (
    echo [ERROR] npm was not found in PATH.
    echo Please reinstall Node.js LTS from https://nodejs.org/.
    exit /b 1
)

for /f "delims=" %%v in ('node -v') do set NODE_VER=%%v
echo [OK] Detected Node.js %NODE_VER%

REM 3. Install project dependencies
echo.
echo [1/4] Installing project dependencies...
call npm install --legacy-peer-deps
if errorlevel 1 (
    echo [ERROR] npm install failed. Check your network connection and package.json.
    exit /b 1
)

REM 4. Ensure Electron and electron-builder are available
node -e "require.resolve('electron')" >nul 2>nul
if errorlevel 1 (
    echo [2/4] Installing Electron and electron-builder...
    call npm install --no-save --legacy-peer-deps electron electron-builder
    if errorlevel 1 (
        echo [ERROR] Failed to install Electron and electron-builder.
        exit /b 1
    )
) else (
    node -e "require.resolve('electron-builder')" >nul 2>nul
    if errorlevel 1 (
        echo [2/4] Installing electron-builder...
        call npm install --no-save --legacy-peer-deps electron-builder
        if errorlevel 1 (
            echo [ERROR] Failed to install electron-builder.
            exit /b 1
        )
    ) else (
        echo [2/4] Electron and electron-builder already available.
    )
)

REM 5. Build Vite frontend bundle
echo.
echo [3/4] Building production web bundle...
call npm run build
if errorlevel 1 (
    echo [ERROR] Frontend build failed. Fix TypeScript/Vite errors and retry.
    exit /b 1
)

REM 6. Package Windows NSIS .exe installer
echo.
echo [4/4] Packaging Windows .exe installer via electron-builder...
call npx electron-builder --config electron-builder.yml --win nsis
if errorlevel 1 (
    echo [ERROR] electron-builder failed to create the Windows installer.
    exit /b 1
)

echo.
echo ============================================================
echo   SUCCESS: Windows installer generated!
echo   Output folder: release\windows\
echo ============================================================
dir /b release\windows\*.exe 2>nul
exit /b 0
