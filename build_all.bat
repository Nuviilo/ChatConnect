@echo off
setlocal

echo ============================================================
echo   ChatConnect - Cross-Platform Build (Windows + Android)
echo ============================================================
echo.

call build_windows.bat
if errorlevel 1 (
    echo.
    echo [FAILED] Windows build failed. Aborting build_all.
    exit /b 1
)

echo.
call build_android.bat
if errorlevel 1 (
    echo.
    echo [FAILED] Android build failed.
    exit /b 1
)

echo.
echo ============================================================
echo   ALL PLATFORMS BUILT SUCCESSFULLY!
echo   Windows Installer: release\windows\
echo   Android APK:       release\android\
echo ============================================================
exit /b 0
