# ChatConnect

Modern, secure cross-platform messaging application for **Windows PC** and **Android** (plus web preview) sharing a unified React + TypeScript codebase and a real-time Node.js + WebSocket + WebRTC backend.

## Features

- **Username-Only Identity & Security**: Register and log in using only a unique username, display name, password, and an app-generated 6-word secret recovery passphrase (never stored in plain text; passwords and passphrases are salted and hashed with `scrypt`).
- **Real-Time Messaging**: Instant 1-to-1 and group text messaging with live online/offline presence, typing indicators, delivery checkmarks, and read receipts.
- **Voice Messages**: Record voice notes directly from your microphone, play them inline with interactive scrubbing, and download audio files.
- **WebRTC Voice & Video Calling**: Peer-to-peer encrypted 1-on-1 voice/video calls and multi-member group voice calls.
- **Contacts & Safety**: Search users by `@username`, send/accept/decline friend requests, create group chats, upload profile pictures, block users, and submit reports.
- **Themes & Notifications**: Light and Dark themes with responsive desktop and touch-first mobile layouts plus native notifications.

---

## Configuration (App Name & Shared Backend)

### 1. Configurable App Name
Update `app.config.json` in the project root (or set `VITE_APP_NAME` in `.env`):

```json
{
  "appName": "ChatConnect",
  "appId": "com.chatconnect.app",
  "productName": "ChatConnect",
  "version": "1.0.0",
  "defaultBackendUrl": ""
}
```

`electron-builder.yml`, `electron/main.cjs`, `capacitor.config.ts`, `scripts/configure-android-manifest.mjs`, and the React frontend all read from `app.config.json` / `VITE_APP_NAME`.

### 2. Connecting Windows & Android to the Same Backend
1. Start the shared backend server on your host machine or cloud server:
   ```bash
   npm install
   npm run dev
   ```
   For production:
   ```bash
   npm run build
   NODE_ENV=production npm start
   ```
2. Set `VITE_BACKEND_URL` in `.env` (or `defaultBackendUrl` in `app.config.json`) before running the build scripts—for example:
   ```env
   VITE_BACKEND_URL="https://chat.yourdomain.com"
   ```
   Or on a local LAN:
   ```env
   VITE_BACKEND_URL="http://192.168.1.50:3000"
   ```
3. Users can also change the **Backend Server URL** directly inside the app on the Login screen (`Server` button) or in **Profile & Settings**.

---

## Building for Windows PC (`.exe` Installer)

### Prerequisites
- **Windows 10 / 11 (x64)**
- **Node.js 20+ LTS** (`https://nodejs.org/`)

### Build Steps
Double-click or run in Command Prompt / PowerShell:
```bat
build_windows.bat
```

The script automatically:
1. Checks that `node` and `npm` are installed.
2. Installs project dependencies and `electron` + `electron-builder`.
3. Builds the production frontend bundle (`dist/`).
4. Generates a distributable Windows NSIS `.exe` installer inside `release\windows\`.

---

## Building for Android (Signed Release `.apk`)

### Prerequisites
- **Node.js 20+ LTS** (`https://nodejs.org/`)
- **Java JDK 17 or 21** (e.g., Eclipse Temurin) with `java` on `PATH`
- **Android Studio / Android SDK** with `ANDROID_HOME` (or `%LOCALAPPDATA%\Android\Sdk`) configured

### Configuring Your Release Signing Key
To generate a signed release APK ready for distribution:

1. Create a release keystore using `keytool` (included with JDK):
   ```bat
   keytool -genkey -v -keystore android\chatconnect-release.jks -keyalg RSA -keysize 2048 -validity 10000 -alias chatconnect
   ```
2. Copy `android\keystore.properties.example` to `android\keystore.properties`:
   ```properties
   storeFile=chatconnect-release.jks
   storePassword=YOUR_STORE_PASSWORD
   keyAlias=chatconnect
   keyPassword=YOUR_KEY_PASSWORD
   ```
   *(Keep `android\keystore.properties` and `*.jks` out of source control.)*

### Build Steps
Run:
```bat
build_android.bat
```

The script automatically:
1. Checks `node`, `npm`, `java`, and `ANDROID_HOME`.
2. Installs dependencies and Capacitor Android packages.
3. Builds `dist/`, initializes/syncs the `android/` project, injects camera/microphone/internet/notification permissions into `AndroidManifest.xml`, and wires release signing in `android/app/build.gradle`.
4. Runs `gradlew.bat assembleRelease` and outputs the APK to `release\android\ChatConnect-release.apk`.

---

## Build Both Platforms

Run:
```bat
build_all.bat
```

This runs `build_windows.bat` followed by `build_android.bat`.

---

## Environment Variables (`.env`)

| Variable | Description |
| :--- | :--- |
| `PORT` | Backend server port (default `3000`) |
| `APP_URL` | Public URL of the backend server (used for CORS allowlist) |
| `SESSION_SECRET` | Random secret key for signing session tokens (`>= 16` chars) |
| `VITE_APP_NAME` | Configurable display name (default `ChatConnect`) |
| `VITE_BACKEND_URL` | Default backend URL baked into Windows/Android client builds |
