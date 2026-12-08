import React, { useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Moon,
  Server,
  ShieldCheck,
  Sun,
  UserPlus,
} from 'lucide-react';
import appLogo from '../assets/images/chatconnect_logo_1796723248181.jpg';
import { DownloadModal } from './DownloadModal';
import { PWAInstallButton } from './PWAInstallButton';
import {
  appConfig,
  getBackendBaseUrl,
  getSavedBackendUrl,
  isPackagedDesktopOrMobile,
  setSavedBackendUrl,
} from '../config/appConfig';
import { api, setAuthToken } from '../services/api';
import type { PublicUser } from '../types/chat';
import type { ThemeMode } from '../hooks/useTheme';

interface AuthScreenProps {
  theme: ThemeMode;
  onToggleTheme: () => void;
  onAuthenticated: (payload: { token: string; user: PublicUser; blockedIds: string[] }) => void;
}

type AuthTab = 'login' | 'register' | 'recover';

export const AuthScreen: React.FC<AuthScreenProps> = ({
  theme,
  onToggleTheme,
  onAuthenticated,
}) => {
  const [tab, setTab] = useState<AuthTab>('login');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [recoveryInput, setRecoveryInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Post-registration / post-recovery passphrase confirmation step
  const [pendingSession, setPendingSession] = useState<{
    token: string;
    user: PublicUser;
    blockedIds: string[];
    passphrase: string;
    isRecovery?: boolean;
  } | null>(null);
  const [copied, setCopied] = useState(false);
  const [savedChecked, setSavedChecked] = useState(false);

  // Server URL config (for Windows .exe and Android .apk)
  const [showServerConfig, setShowServerConfig] = useState(isPackagedDesktopOrMobile());
  const [serverUrlInput, setServerUrlInput] = useState(getSavedBackendUrl() || getBackendBaseUrl());
  const [serverSavedMsg, setServerSavedMsg] = useState('');
  const [showDownloadModal, setShowDownloadModal] = useState(false);

  const handleSaveServerUrl = () => {
    setSavedBackendUrl(serverUrlInput);
    setServerSavedMsg('Backend server URL updated.');
    setTimeout(() => setServerSavedMsg(''), 2500);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      if (tab === 'login') {
        const res = await api.login(username.trim(), password);
        setAuthToken(res.token);
        onAuthenticated(res);
      } else if (tab === 'register') {
        const res = await api.register(username.trim(), displayName.trim(), password);
        setPendingSession({
          token: res.token,
          user: res.user,
          blockedIds: res.blockedIds,
          passphrase: res.recoveryPassphrase,
        });
      } else {
        const res = await api.recoverAccount(username.trim(), recoveryInput.trim(), password);
        setPendingSession({
          token: res.token,
          user: res.user,
          blockedIds: res.blockedIds,
          passphrase: res.newRecoveryPassphrase,
          isRecovery: true,
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleCopyPassphrase = async () => {
    if (!pendingSession) return;
    try {
      await navigator.clipboard.writeText(pendingSession.passphrase);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback ignored
    }
  };

  const handleContinueToApp = () => {
    if (!pendingSession || !savedChecked) return;
    setAuthToken(pendingSession.token);
    onAuthenticated({
      token: pendingSession.token,
      user: pendingSession.user,
      blockedIds: pendingSession.blockedIds,
    });
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#0B1117] text-slate-900 dark:text-slate-100 flex flex-col justify-between transition-colors">
      <header className="w-full max-w-6xl mx-auto px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <img
            src={appLogo}
            alt={appConfig.appName}
            referrerPolicy="no-referrer"
            className="w-9 h-9 rounded-xl object-cover border border-slate-200 dark:border-slate-800"
          />
          <span className="font-display text-lg font-bold tracking-tight whitespace-nowrap">
            {appConfig.appName}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <PWAInstallButton />
          {!isPackagedDesktopOrMobile() && (
            <button
              type="button"
              onClick={() => setShowDownloadModal(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-teal-600 hover:bg-teal-700 text-white transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download .exe / .apk</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowServerConfig((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111923] text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
          >
            <Server className="w-3.5 h-3.5" />
            <span>Server</span>
          </button>
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label="Toggle theme"
            className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111923] text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-8">
        <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          {/* Left Intro Column */}
          <div className="lg:col-span-6 space-y-6">
            <h1 className="font-display text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-slate-900 dark:text-white leading-tight [text-wrap:balance]">
              Private messaging across Windows and Android.
            </h1>
            <p className="text-base text-slate-600 dark:text-slate-400 max-w-lg leading-relaxed">
              Sign up with just a unique username, display name, and password. No phone number or
              email required—every account receives a cryptographic recovery passphrase.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 text-sm text-slate-600 dark:text-slate-400">
              <div className="p-4 rounded-xl bg-white dark:bg-[#111923] border border-slate-200 dark:border-slate-800">
                <p className="font-semibold text-slate-900 dark:text-slate-100 mb-1">
                  Real-Time Messaging & Voice
                </p>
                <p className="text-xs leading-relaxed">
                  Instant delivery receipts, typing indicators, downloadable voice notes, and group chats.
                </p>
              </div>
              <div className="p-4 rounded-xl bg-white dark:bg-[#111923] border border-slate-200 dark:border-slate-800">
                <p className="font-semibold text-slate-900 dark:text-slate-100 mb-1">
                  WebRTC Voice & Video Calls
                </p>
                <p className="text-xs leading-relaxed">
                  Peer-to-peer encrypted 1-on-1 video calls and multi-member group voice rooms.
                </p>
              </div>
            </div>
          </div>

          {/* Right Auth Card */}
          <div className="lg:col-span-6">
            <div className="bg-white dark:bg-[#111923] border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-8 shadow-sm">
              {showServerConfig && (
                <div className="mb-6 p-3.5 rounded-xl bg-slate-50 dark:bg-[#0B1117] border border-slate-200 dark:border-slate-800 space-y-2">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Backend Server URL
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="url"
                      value={serverUrlInput}
                      onChange={(e) => setServerUrlInput(e.target.value)}
                      placeholder="https://your-server.example.com"
                      className="flex-1 min-w-0 px-3 py-2 text-xs font-mono-tabular rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111923] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500"
                    />
                    <button
                      type="button"
                      onClick={handleSaveServerUrl}
                      className="px-3 py-2 text-xs font-medium rounded-lg bg-slate-900 dark:bg-teal-600 text-white hover:opacity-90 transition-opacity whitespace-nowrap"
                    >
                      Save
                    </button>
                  </div>
                  {serverSavedMsg && (
                    <p className="text-xs text-teal-600 dark:text-teal-400">{serverSavedMsg}</p>
                  )}
                </div>
              )}

              {pendingSession ? (
                <div className="space-y-5">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-teal-600/10 text-teal-600 dark:text-teal-400 flex items-center justify-center">
                      <ShieldCheck className="w-5 h-5" />
                    </div>
                    <div>
                      <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                        {pendingSession.isRecovery
                          ? 'New Recovery Passphrase Generated'
                          : 'Save Your Secret Recovery Passphrase'}
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Account @{pendingSession.user.username}
                      </p>
                    </div>
                  </div>

                  <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                    This 6-word passphrase is shown once and hashed on the server. It is the only
                    way to recover your account if you forget your password.
                  </p>

                  <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#0B1117] border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
                    <code className="font-mono-tabular text-sm sm:text-base font-semibold text-teal-700 dark:text-teal-300 break-all">
                      {pendingSession.passphrase}
                    </code>
                    <button
                      type="button"
                      onClick={handleCopyPassphrase}
                      className="shrink-0 inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#17212D] hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                    >
                      {copied ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-500" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Copy</span>
                        </>
                      )}
                    </button>
                  </div>

                  <label className="flex items-start gap-2.5 cursor-pointer text-sm text-slate-700 dark:text-slate-300 select-none">
                    <input
                      type="checkbox"
                      checked={savedChecked}
                      onChange={(e) => setSavedChecked(e.target.checked)}
                      className="mt-1 rounded border-slate-300 text-teal-600 focus:ring-teal-500"
                    />
                    <span>I have securely stored my recovery passphrase.</span>
                  </label>

                  <button
                    type="button"
                    disabled={!savedChecked}
                    onClick={handleContinueToApp}
                    className="w-full py-2.5 px-4 rounded-xl font-medium text-sm text-white bg-teal-600 hover:bg-teal-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                  >
                    Enter {appConfig.appName}
                  </button>
                </div>
              ) : (
                <>
                  {/* Tabs */}
                  <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-[#0B1117] mb-6">
                    <button
                      type="button"
                      onClick={() => {
                        setTab('login');
                        setError('');
                      }}
                      className={`py-2 px-3 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                        tab === 'login'
                          ? 'bg-white dark:bg-[#17212D] text-slate-900 dark:text-white shadow-sm'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      Sign In
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setTab('register');
                        setError('');
                      }}
                      className={`py-2 px-3 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                        tab === 'register'
                          ? 'bg-white dark:bg-[#17212D] text-slate-900 dark:text-white shadow-sm'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      Register
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setTab('recover');
                        setError('');
                      }}
                      className={`py-2 px-3 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                        tab === 'recover'
                          ? 'bg-white dark:bg-[#17212D] text-slate-900 dark:text-white shadow-sm'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      Recover
                    </button>
                  </div>

                  <form onSubmit={handleSubmit} className="space-y-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                        Unique Username
                      </label>
                      <input
                        type="text"
                        required
                        autoComplete="username"
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        placeholder="e.g. alex_mercer"
                        className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1117] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500"
                      />
                    </div>

                    {tab === 'register' && (
                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                          Display Name
                        </label>
                        <input
                          type="text"
                          required
                          value={displayName}
                          onChange={(e) => setDisplayName(e.target.value)}
                          placeholder="How friends see your name"
                          className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1117] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500"
                        />
                      </div>
                    )}

                    {tab === 'recover' && (
                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                          Secret Recovery Passphrase
                        </label>
                        <input
                          type="text"
                          required
                          value={recoveryInput}
                          onChange={(e) => setRecoveryInput(e.target.value)}
                          placeholder="six-word-secret-recovery-passphrase"
                          className="w-full px-3.5 py-2.5 text-sm font-mono-tabular rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1117] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500"
                        />
                      </div>
                    )}

                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                        {tab === 'recover' ? 'New Password' : 'Password'}
                      </label>
                      <div className="relative">
                        <input
                          type={showPassword ? 'text' : 'password'}
                          required
                          minLength={8}
                          autoComplete={tab === 'login' ? 'current-password' : 'new-password'}
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="Minimum 8 characters"
                          className="w-full pl-3.5 pr-11 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1117] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((v) => !v)}
                          aria-label={showPassword ? 'Hide password' : 'Show password'}
                          className="absolute right-2 top-1/2 -translate-y-1/2 p-2 text-slate-500 hover:text-slate-700 dark:hover:text-slate-300"
                        >
                          {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>

                    {error && (
                      <div
                        role="alert"
                        className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300"
                      >
                        {error}
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={loading}
                      className="w-full py-2.5 px-4 rounded-xl font-medium text-sm text-white bg-teal-600 hover:bg-teal-700 disabled:opacity-50 transition-colors inline-flex items-center justify-center gap-2"
                    >
                      {tab === 'login' && <Lock className="w-4 h-4" />}
                      {tab === 'register' && <UserPlus className="w-4 h-4" />}
                      {tab === 'recover' && <KeyRound className="w-4 h-4" />}
                      <span>
                        {loading
                          ? 'Please wait...'
                          : tab === 'login'
                            ? `Sign In to ${appConfig.appName}`
                            : tab === 'register'
                              ? 'Create Account & Generate Passphrase'
                              : 'Reset Password'}
                      </span>
                    </button>
                  </form>
                </>
              )}
            </div>
          </div>
        </div>
      </main>

      <footer className="w-full max-w-6xl mx-auto px-6 py-4 text-xs text-slate-500 dark:text-slate-500 flex flex-wrap items-center justify-between gap-2">
        <span>
          {appConfig.appName} · Version {appConfig.version}
        </span>
        <span>Cross-Platform Messaging for Windows & Android</span>
      </footer>

      {showDownloadModal && <DownloadModal onClose={() => setShowDownloadModal(false)} />}
    </div>
  );
};
