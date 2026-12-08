const { app, BrowserWindow, shell, session } = require('electron');
const path = require('path');
const fs = require('fs');

function loadAppConfig() {
  try {
    const configPath = path.join(__dirname, '..', 'app.config.json');
    return JSON.parse(fs.readFileSync(configPath, 'utf8'));
  } catch {
    return { appName: 'ChatConnect', appId: 'com.chatconnect.app' };
  }
}

const config = loadAppConfig();
app.setName(config.appName || 'ChatConnect');

if (process.platform === 'win32') {
  app.setAppUserModelId(config.appId || 'com.chatconnect.app');
}

function createMainWindow() {
  const iconPath = path.join(
    __dirname,
    '..',
    'src',
    'assets',
    'images',
    'chatconnect_logo_1796723248181.jpg'
  );

  const win = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 900,
    minHeight: 640,
    title: config.appName || 'ChatConnect',
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  // Grant microphone, camera, and notification permissions for WebRTC & voice notes
  session.defaultSession.setPermissionRequestHandler((_webContents, permission, callback) => {
    const allowed = ['media', 'audioCapture', 'videoCapture', 'notifications'];
    callback(allowed.includes(permission));
  });

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://') || url.startsWith('http://')) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  const devUrl = process.env.ELECTRON_START_URL;
  if (devUrl) {
    win.loadURL(devUrl);
  } else {
    win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }
}

app.whenReady().then(() => {
  createMainWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
