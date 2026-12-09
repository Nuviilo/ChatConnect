import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const appConfigPath = path.join(root, 'app.config.json');
const manifestPath = path.join(root, 'android', 'app', 'src', 'main', 'AndroidManifest.xml');
const buildGradlePath = path.join(root, 'android', 'app', 'build.gradle');
const stringsXmlPath = path.join(root, 'android', 'app', 'src', 'main', 'res', 'values', 'strings.xml');

let appCfg = { appName: 'ChatConnect', appId: 'com.chatconnect.app' };
if (fs.existsSync(appConfigPath)) {
  appCfg = { ...appCfg, ...JSON.parse(fs.readFileSync(appConfigPath, 'utf8')) };
}

// 1. Ensure AndroidManifest.xml has WebRTC, Audio, Camera, Network, and Notification permissions
if (fs.existsSync(manifestPath)) {
  let manifest = fs.readFileSync(manifestPath, 'utf8');
  const requiredPermissions = [
    '<uses-permission android:name="android.permission.INTERNET" />',
    '<uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />',
    '<uses-permission android:name="android.permission.RECORD_AUDIO" />',
    '<uses-permission android:name="android.permission.CAMERA" />',
    '<uses-permission android:name="android.permission.MODIFY_AUDIO_SETTINGS" />',
    '<uses-permission android:name="android.permission.POST_NOTIFICATIONS" />',
  ];

  for (const perm of requiredPermissions) {
    const permName = perm.match(/android:name="([^"]+)"/)?.[1];
    if (permName && !manifest.includes(permName)) {
      manifest = manifest.replace('<application', `    ${perm}\n    <application`);
    }
  }

  if (!manifest.includes('android:usesCleartextTraffic')) {
    manifest = manifest.replace('<application', '<application android:usesCleartextTraffic="true"');
  }

  fs.writeFileSync(manifestPath, manifest, 'utf8');
  console.log('Updated AndroidManifest.xml with WebRTC, Audio, Camera, and Notification permissions.');
}

// 2. Sync configurable app name into Android strings.xml
if (fs.existsSync(stringsXmlPath)) {
  let stringsXml = fs.readFileSync(stringsXmlPath, 'utf8');
  stringsXml = stringsXml
    .replace(/<string name="app_name">[^<]*<\/string>/, `<string name="app_name">${appCfg.appName}</string>`)
    .replace(/<string name="title_activity_main">[^<]*<\/string>/, `<string name="title_activity_main">${appCfg.appName}</string>`);
  fs.writeFileSync(stringsXmlPath, stringsXml, 'utf8');
}

// 3. Inject keystore.properties release signing configuration into android/app/build.gradle
if (fs.existsSync(buildGradlePath)) {
  let gradle = fs.readFileSync(buildGradlePath, 'utf8');
  if (!gradle.includes('keystore.properties')) {
    const signingBlock = `
def keystorePropertiesFile = rootProject.file("keystore.properties")
def keystoreProperties = new Properties()
if (keystorePropertiesFile.exists()) {
    keystoreProperties.load(new FileInputStream(keystorePropertiesFile))
}
`;
    gradle = signingBlock + gradle;

    if (!gradle.includes('signingConfigs')) {
      gradle = gradle.replace(
        /buildTypes\s*\{/,
        `signingConfigs {
        release {
            if (keystorePropertiesFile.exists()) {
                storeFile rootProject.file(keystoreProperties['storeFile'])
                storePassword keystoreProperties['storePassword']
                keyAlias keystoreProperties['keyAlias']
                keyPassword keystoreProperties['keyPassword']
            }
        }
    }
    buildTypes {`
      );
    }

    gradle = gradle.replace(
      /(buildTypes\s*\{[\s\S]*?release\s*\{)/,
      `$1
            if (keystorePropertiesFile.exists()) {
                signingConfig signingConfigs.release
            }`
    );

    fs.writeFileSync(buildGradlePath, gradle, 'utf8');
    console.log('Configured release signing in android/app/build.gradle.');
  }
}
