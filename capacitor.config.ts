import fs from 'node:fs';
import path from 'node:path';

let appCfg = {
  appId: 'com.chatconnect.app',
  appName: 'ChatConnect',
};

try {
  const raw = fs.readFileSync(path.resolve(process.cwd(), 'app.config.json'), 'utf8');
  appCfg = { ...appCfg, ...JSON.parse(raw) };
} catch {
  // Use defaults
}

const config = {
  appId: appCfg.appId,
  appName: process.env.VITE_APP_NAME || appCfg.appName,
  webDir: 'dist',
  server: {
    androidScheme: 'https',
    cleartext: true,
  },
  android: {
    allowMixedContent: true,
    captureInput: true,
  },
};

export default config;
