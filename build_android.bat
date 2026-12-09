@echo off
setlocal enabledelayedexpansion

echo ============================================================
echo   ChatConnect - Android Release APK Builder
echo ============================================================
echo.

REM 1. Verify Node.js & npm
where node >nul 2>nul
if errorlevel 1 (
    echo [ERROR] Node.js is not installed or not in PATH.
    echo Install Node.js LTS from https://nodejs.org/.
    exit /b 1
)

where npm >nul 2>nul
if errorlevel 1 (
    echo [ERROR] npm was not found in PATH.
    exit /b 1
)

REM 2. Verify Java JDK (JDK 17+ required by Capacitor Android Gradle)
where java >nul 2>nul
if errorlevel 1 (
    echo [ERROR] Java JDK is not installed or JAVA_HOME/PATH is not configured.
    echo Install JDK 17 or JDK 21 (e.g., Eclipse Temurin) and add bin\ to PATH.
    exit /b 1
)
echo [OK] Java JDK detected.

REM 3. Verify Android SDK
if "%ANDROID_HOME%"=="" (
    if not "%ANDROID_SDK_ROOT%"=="" (
        set "ANDROID_HOME=%ANDROID_SDK_ROOT%"
    ) else if exist "%LOCALAPPDATA%\Android\Sdk" (
        set "ANDROID_HOME=%LOCALAPPDATA%\Android\Sdk"
    )
)

if "%ANDROID_HOME%"=="" (
    echo [ERROR] Android SDK not found.
    echo Set ANDROID_HOME or install Android Studio / Android Command Line Tools.
    exit /b 1
)
if not exist "%ANDROID_HOME%" (
    echo [ERROR] ANDROID_HOME points to missing directory: %ANDROID_HOME%
    exit /b 1
)
echo [OK] Android SDK detected at %ANDROID_HOME%

REM 4. Install npm dependencies
echo.
echo [1/6] Installing Node dependencies...
call npm install --legacy-peer-deps
if errorlevel 1 (
    echo [ERROR] npm install failed.
    exit /b 1
)

REM 5. Ensure Capacitor packages are available
node -e "require.resolve('@capacitor/core')" >nul 2>nul
if errorlevel 1 (
    echo [2/6] Installing @capacitor/core, @capacitor/cli, and @capacitor/android...
    call npm install --no-save --legacy-peer-deps @capacitor/core @capacitor/cli @capacitor/android
    if errorlevel 1 (
        echo [ERROR] Failed to install Capacitor packages.
        exit /b 1
    )
) else (
    echo [2/6] Capacitor packages already available.
)

REM 6. Build web bundle
echo.
echo [3/6] Building production web bundle...
call npm run build
if errorlevel 1 (
    echo [ERROR] Vite build failed.
    exit /b 1
)

REM 7. Initialize Android platform if missing, then sync
echo.
echo [4/6] Preparing Capacitor Android project...
if not exist "android\app\build.gradle" (
    if exist "android" rmdir /s /q "android"
    call npx cap add android
    if errorlevel 1 (
        echo [ERROR] Failed to initialize Android platform with Capacitor.
        exit /b 1
    )
)

call npx cap sync android
if errorlevel 1 (
    echo [ERROR] Capacitor sync failed.
    exit /b 1
)

node scripts\configure-android-manifest.mjs
if errorlevel 1 (
    echo [ERROR] Failed to configure Android manifest and signing settings.
    exit /b 1
)

REM 8. Build Release APK
echo.
echo [5/6] Building Android Release APK with Gradle...
if not exist "android\keystore.properties" (
    echo [WARNING] android\keystore.properties not found.
    echo Building unsigned release APK. See README.md to configure your release signing key.
)

pushd android
call gradlew.bat assembleRelease
set GRADLE_EXIT=%errorlevel%
popd

if not "%GRADLE_EXIT%"=="0" (
    echo [ERROR] Gradle assembleRelease failed. Check Java/Android SDK versions above.
    exit /b %GRADLE_EXIT%
)

REM 9. Copy output APK to release\android\
echo.
echo [6/6] Collecting APK artifact...
if not exist "release\android" mkdir "release\android"

if exist "android\app\build\outputs\apk\release\app-release.apk" (
    copy /Y "android\app\build\outputs\apk\release\app-release.apk" "release\android\ChatConnect-release.apk" >nul
    echo ============================================================
    echo   SUCCESS: Signed Release APK generated!
    echo   Output: release\android\ChatConnect-release.apk
    echo ============================================================
    exit /b 0
)

if exist "android\app\build\outputs\apk\release\app-release-unsigned.apk" (
    copy /Y "android\app\build\outputs\apk\release\app-release-unsigned.apk" "release\android\ChatConnect-release-unsigned.apk" >nul
    echo ============================================================
    echo   SUCCESS: Release-ready APK generated (unsigned).
    echo   Output: release\android\ChatConnect-release-unsigned.apk
    echo   Configure android\keystore.properties to produce a signed APK.
    echo ============================================================
    exit /b 0
)

echo [ERROR] Build completed but APK file was not found in android\app\build\outputs\apk\release\.
exit /b 1
