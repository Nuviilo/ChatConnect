import React, { useState } from 'react';
import { Cloud, Download, Monitor, Smartphone, Terminal, X } from 'lucide-react';
import { apiUrl, appConfig, getBackendBaseUrl } from '../config/appConfig';
import { PWAInstallButton } from './PWAInstallButton';

interface DownloadModalProps {
  onClose: () => void;
}

export const DownloadModal: React.FC<DownloadModalProps> = ({ onClose }) => {
  const [tab, setTab] = useState<'cloud' | 'windows' | 'android'>('cloud');
  const [backendUrl, setBackendUrl] = useState(() => getBackendBaseUrl());

  const downloadHref = apiUrl(
    `/api/download/kit?backendUrl=${encodeURIComponent(backendUrl.trim())}`
  );

  return (
    <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white dark:bg-[#111923] border border-slate-200 dark:border-slate-800 shadow-2xl p-6 space-y-5 text-slate-900 dark:text-slate-100">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-bold">
              Install {appConfig.appName} or Build .EXE / .APK
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Zero-install mobile/desktop app or cloud-compiled .exe & .apk installers
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close download modal"
            className="w-9 h-9 rounded-lg flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Instant Zero-SDK Phone / Desktop Install */}
        <div className="p-4 rounded-xl bg-teal-50/70 dark:bg-teal-950/30 border border-teal-200 dark:border-teal-900/60 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-teal-900 dark:text-teal-200">
              Fastest Option: Install Directly on Your Phone or PC (No SDK Needed)
            </p>
            <p className="text-[11px] text-teal-800/80 dark:text-teal-300/80 mt-0.5 leading-relaxed">
              Open this page in Chrome on Android (or Edge/Chrome on Windows) and tap Install App
              (or browser menu → Add to Home screen / Install).
            </p>
          </div>
          <PWAInstallButton />
        </div>

        {/* Backend URL embedded into the downloaded app.config.json */}
        <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#0B1117] border border-slate-200 dark:border-slate-800 space-y-2.5">
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
            Shared Backend URL (pre-configured into your .exe & .apk)
          </label>
          <input
            type="url"
            value={backendUrl}
            onChange={(e) => setBackendUrl(e.target.value)}
            placeholder="https://your-server.example.com"
            className="w-full px-3.5 py-2 text-xs font-mono-tabular rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111923] focus:outline-none focus:ring-2 focus:ring-teal-500"
          />
          <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
            Keep this set to your live server URL so your Windows and Android apps connect to the
            same backend automatically.
          </p>
        </div>

        <a
          href={downloadHref}
          download={`${appConfig.appName}-BuildKit.zip`}
          className="w-full py-3 px-4 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors shadow-sm"
        >
          <Download className="w-4 h-4" />
          <span>Download Complete Project & Cloud Build Kit (.zip)</span>
        </a>

        {/* Platform Tabs */}
        <div className="space-y-3 pt-1">
          <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-[#0B1117]">
            <button
              type="button"
              onClick={() => setTab('cloud')}
              className={`py-2 px-2 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                tab === 'cloud'
                  ? 'bg-white dark:bg-[#17212D] text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <Cloud className="w-3.5 h-3.5" />
              <span>Zero-Install Cloud</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('windows')}
              className={`py-2 px-2 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                tab === 'windows'
                  ? 'bg-white dark:bg-[#17212D] text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <Monitor className="w-3.5 h-3.5" />
              <span>Local .exe</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('android')}
              className={`py-2 px-2 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                tab === 'android'
                  ? 'bg-white dark:bg-[#17212D] text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <Smartphone className="w-3.5 h-3.5" />
              <span>Local .apk</span>
            </button>
          </div>

          {tab === 'cloud' ? (
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#0B1117] border border-slate-200 dark:border-slate-800 space-y-2.5 text-xs leading-relaxed">
              <p className="font-semibold text-slate-900 dark:text-white">
                Build Signed .APK & Windows .EXE in the Cloud (Zero Local Installs!):
              </p>
              <ol className="list-decimal list-inside space-y-1.5 text-slate-600 dark:text-slate-300">
                <li>
                  Download and extract <code className="font-mono-tabular">ChatConnect-BuildKit.zip</code>.
                  It already includes <code className="font-mono-tabular">.github/workflows/build-release.yml</code>.
                </li>
                <li>
                  Upload the extracted files to a free GitHub repository (using GitHub&apos;s web
                  &ldquo;Upload files&rdquo; button or <code className="font-mono-tabular">git push</code>).
                </li>
                <li>
                  Open the repository&apos;s <strong>Actions</strong> tab on GitHub—it automatically
                  compiles both <strong>ChatConnect-Windows-Installer (.exe)</strong> and a signed{' '}
                  <strong>ChatConnect-Android-APK (.apk)</strong> in ~3 minutes.
                </li>
                <li>
                  Click the completed workflow run and download the ready-to-install{' '}
                  <code className="font-mono-tabular">.apk</code> and{' '}
                  <code className="font-mono-tabular">.exe</code> from <strong>Artifacts</strong>.
                </li>
              </ol>
            </div>
          ) : tab === 'windows' ? (
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#0B1117] border border-slate-200 dark:border-slate-800 space-y-2.5 text-xs leading-relaxed">
              <p className="font-semibold text-slate-900 dark:text-white">
                How to generate the Windows .exe installer locally:
              </p>
              <ol className="list-decimal list-inside space-y-1.5 text-slate-600 dark:text-slate-300">
                <li>
                  Install <strong>Node.js 20+ LTS</strong> on your Windows PC.
                </li>
                <li>
                  Extract the downloaded <code className="font-mono-tabular">.zip</code> folder.
                </li>
                <li>
                  Double-click or run <code className="font-mono-tabular">build_windows.bat</code>{' '}
                  in Command Prompt.
                </li>
                <li>
                  Your distributable installer will be created at{' '}
                  <code className="font-mono-tabular">release\windows\ChatConnect-Setup-1.0.0.exe</code>.
                </li>
              </ol>
              <div className="mt-2 p-2.5 rounded-lg bg-slate-900 text-slate-100 font-mono-tabular text-[11px] flex items-center gap-2">
                <Terminal className="w-3.5 h-3.5 text-teal-400 shrink-0" />
                <span>build_windows.bat</span>
              </div>
            </div>
          ) : (
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#0B1117] border border-slate-200 dark:border-slate-800 space-y-2.5 text-xs leading-relaxed">
              <p className="font-semibold text-slate-900 dark:text-white">
                How to generate the signed Android .apk locally:
              </p>
              <ol className="list-decimal list-inside space-y-1.5 text-slate-600 dark:text-slate-300">
                <li>
                  Install <strong>Node.js 20+</strong>, <strong>Java JDK 17/21</strong>, and{' '}
                  <strong>Android Studio / SDK</strong> (<code className="font-mono-tabular">ANDROID_HOME</code>).
                </li>
                <li>
                  Extract the downloaded <code className="font-mono-tabular">.zip</code> folder.
                </li>
                <li>
                  Copy <code className="font-mono-tabular">android\keystore.properties.example</code> to{' '}
                  <code className="font-mono-tabular">android\keystore.properties</code> with your signing key.
                </li>
                <li>
                  Run <code className="font-mono-tabular">build_android.bat</code> to output{' '}
                  <code className="font-mono-tabular">release\android\ChatConnect-release.apk</code>.
                </li>
              </ol>
              <div className="mt-2 p-2.5 rounded-lg bg-slate-900 text-slate-100 font-mono-tabular text-[11px] flex items-center gap-2">
                <Terminal className="w-3.5 h-3.5 text-teal-400 shrink-0" />
                <span>build_android.bat</span>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
