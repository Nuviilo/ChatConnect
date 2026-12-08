import React, { useState } from 'react';
import {
  Ban,
  Bell,
  Camera,
  Flag,
  LogOut,
  Moon,
  Server,
  Sun,
  UserMinus,
  Users,
  X,
} from 'lucide-react';
import {
  getBackendBaseUrl,
  getSavedBackendUrl,
  setSavedBackendUrl,
} from '../config/appConfig';
import { api } from '../services/api';
import type { PublicUser } from '../types/chat';
import type { ThemeMode } from '../hooks/useTheme';
import { Avatar } from './Avatar';

interface SettingsModalProps {
  user: PublicUser;
  blockedUsers: PublicUser[];
  theme: ThemeMode;
  notificationsEnabled: boolean;
  onToggleNotifications: () => void;
  onToggleTheme: () => void;
  onUserUpdated: (user: PublicUser) => void;
  onUnblock: (userId: string) => void;
  onLogout: () => void;
  onClose: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  user,
  blockedUsers,
  theme,
  notificationsEnabled,
  onToggleNotifications,
  onToggleTheme,
  onUserUpdated,
  onUnblock,
  onLogout,
  onClose,
}) => {
  const [displayName, setDisplayName] = useState(user.displayName);
  const [statusMessage, setStatusMessage] = useState(user.statusMessage);
  const [bio, setBio] = useState(user.bio);
  const [backendUrl, setBackendUrl] = useState(getSavedBackendUrl() || getBackendBaseUrl());
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState('');

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback('');
    try {
      const res = await api.updateProfile(displayName, bio, statusMessage);
      onUserUpdated(res.user);
      setSavedBackendUrl(backendUrl);
      setFeedback('Profile & preferences saved.');
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Failed to save.');
    } finally {
      setSaving(false);
    }
  };

  const handleAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSaving(true);
    setFeedback('');
    try {
      const res = await api.uploadAvatar(file);
      onUserUpdated(res.user);
      setFeedback('Profile picture updated.');
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Failed to upload image.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl bg-white dark:bg-[#111923] border border-slate-200 dark:border-slate-800 shadow-2xl p-6 space-y-6">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
            Profile & Settings
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="w-9 h-9 rounded-lg flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex items-center gap-4">
          <Avatar name={user.displayName} avatarUrl={user.avatarUrl} size="xl" />
          <div className="space-y-1.5">
            <p className="font-semibold text-slate-900 dark:text-white">{user.displayName}</p>
            <p className="text-xs font-mono-tabular text-slate-500 dark:text-slate-400">
              @{user.username}
            </p>
            <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer transition-colors">
              <Camera className="w-3.5 h-3.5" />
              <span>Change Picture</span>
              <input type="file" accept="image/*" onChange={handleAvatarChange} className="hidden" />
            </label>
          </div>
        </div>

        <form onSubmit={handleSaveProfile} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Display Name
            </label>
            <input
              type="text"
              required
              maxLength={48}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1117]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Status Message
            </label>
            <input
              type="text"
              maxLength={60}
              value={statusMessage}
              onChange={(e) => setStatusMessage(e.target.value)}
              className="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1117]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Bio
            </label>
            <textarea
              rows={2}
              maxLength={160}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              className="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1117]"
            />
          </div>

          <div>
            <label className="flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              <Server className="w-3.5 h-3.5" />
              <span>Backend Server URL (Desktop/Mobile)</span>
            </label>
            <input
              type="url"
              value={backendUrl}
              onChange={(e) => setBackendUrl(e.target.value)}
              className="w-full px-3.5 py-2 text-xs font-mono-tabular rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1117]"
            />
          </div>

          {feedback && (
            <p className="text-xs text-teal-600 dark:text-teal-400 font-medium">{feedback}</p>
          )}

          <button
            type="submit"
            disabled={saving}
            className="w-full py-2.5 px-4 rounded-xl text-sm font-medium bg-teal-600 hover:bg-teal-700 text-white transition-colors"
          >
            {saving ? 'Saving...' : 'Save Changes'}
          </button>
        </form>

        <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium">Appearance</span>
            <button
              type="button"
              onClick={onToggleTheme}
              className="inline-flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-medium border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              <span>{theme === 'dark' ? 'Switch to Light' : 'Switch to Dark'}</span>
            </button>
          </div>

          <div className="flex items-center justify-between">
            <span className="text-sm font-medium">Desktop & Push Notifications</span>
            <button
              type="button"
              onClick={onToggleNotifications}
              className={`inline-flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-medium border transition-colors ${
                notificationsEnabled
                  ? 'border-teal-600 bg-teal-600/10 text-teal-700 dark:text-teal-300'
                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
              }`}
            >
              <Bell className="w-4 h-4" />
              <span>{notificationsEnabled ? 'Enabled' : 'Enable'}</span>
            </button>
          </div>
        </div>

        {blockedUsers.length > 0 && (
          <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2">
            <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              Blocked Users
            </p>
            <div className="space-y-2">
              {blockedUsers.map((bu) => (
                <div
                  key={bu.id}
                  className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 dark:bg-[#0B1117] border border-slate-200 dark:border-slate-800"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Avatar name={bu.displayName} avatarUrl={bu.avatarUrl} size="sm" />
                    <div className="min-w-0">
                      <p className="text-sm font-medium truncate">{bu.displayName}</p>
                      <p className="text-xs text-slate-500 font-mono-tabular">@{bu.username}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onUnblock(bu.id)}
                    className="px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-800"
                  >
                    Unblock
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={onLogout}
            className="w-full py-2.5 px-4 rounded-xl text-sm font-medium text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-900/60 hover:bg-rose-50 dark:hover:bg-rose-950/40 inline-flex items-center justify-center gap-2 transition-colors"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>
    </div>
  );
};

interface NewGroupModalProps {
  friends: PublicUser[];
  onCreated: () => void;
  onClose: () => void;
}

export const NewGroupModal: React.FC<NewGroupModalProps> = ({
  friends,
  onCreated,
  onClose,
}) => {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const toggleMember = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await api.createGroup(name.trim(), description.trim(), selectedIds);
      onCreated();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create group.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#111923] border border-slate-200 dark:border-slate-800 shadow-2xl p-6 space-y-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Users className="w-5 h-5 text-teal-600 dark:text-teal-400" />
            <h2 className="font-display text-lg font-bold">Create Group</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-9 h-9 rounded-lg flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Group Name
            </label>
            <input
              type="text"
              required
              minLength={2}
              maxLength={50}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Engineering Team"
              className="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1117]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Description (Optional)
            </label>
            <input
              type="text"
              maxLength={160}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Topic or team purpose"
              className="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1117]"
            />
          </div>

          <div>
            <p className="text-xs font-medium text-slate-700 dark:text-slate-300 mb-2">
              Add Friends ({selectedIds.length} selected)
            </p>
            <div className="max-h-44 overflow-y-auto space-y-1.5 border border-slate-200 dark:border-slate-800 rounded-xl p-2 bg-slate-50 dark:bg-[#0B1117]">
              {friends.length === 0 ? (
                <p className="text-xs text-slate-500 p-2 text-center">
                  Add friends first to invite them here, or create the group now and add members later.
                </p>
              ) : (
                friends.map((f) => {
                  const checked = selectedIds.includes(f.id);
                  return (
                    <label
                      key={f.id}
                      className="flex items-center gap-3 p-2 rounded-lg hover:bg-white dark:hover:bg-[#17212D] cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleMember(f.id)}
                        className="rounded text-teal-600 focus:ring-teal-500"
                      />
                      <Avatar name={f.displayName} avatarUrl={f.avatarUrl} size="sm" />
                      <div className="min-w-0">
                        <p className="text-sm font-medium truncate">{f.displayName}</p>
                        <p className="text-xs text-slate-500 font-mono-tabular">@{f.username}</p>
                      </div>
                    </label>
                  );
                })
              )}
            </div>
          </div>

          {error && <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>}

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 px-4 rounded-xl text-sm font-medium bg-teal-600 hover:bg-teal-700 text-white transition-colors"
          >
            {loading ? 'Creating...' : 'Create Group'}
          </button>
        </form>
      </div>
    </div>
  );
};

interface PeerActionsModalProps {
  peer: PublicUser;
  isFriend: boolean;
  onRemoveFriend: (userId: string) => void;
  onBlock: (userId: string) => void;
  onReportSubmitted: () => void;
  onClose: () => void;
}

export const PeerActionsModal: React.FC<PeerActionsModalProps> = ({
  peer,
  isFriend,
  onRemoveFriend,
  onBlock,
  onReportSubmitted,
  onClose,
}) => {
  const [reporting, setReporting] = useState(false);
  const [reason, setReason] = useState('Spam or unwanted contact');
  const [details, setDetails] = useState('');
  const [statusMsg, setStatusMsg] = useState('');

  const handleReport = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.reportUser(peer.id, reason, details);
      setStatusMsg('Report submitted safely.');
      setReporting(false);
      onReportSubmitted();
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Failed to submit report.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#111923] border border-slate-200 dark:border-slate-800 shadow-2xl p-6 space-y-5">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-bold">Contact Info</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-9 h-9 rounded-lg flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex items-center gap-4">
          <Avatar name={peer.displayName} avatarUrl={peer.avatarUrl} size="xl" online={peer.online} showOnline />
          <div className="min-w-0">
            <h3 className="font-display text-lg font-bold truncate">{peer.displayName}</h3>
            <p className="text-xs font-mono-tabular text-slate-500">@{peer.username}</p>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
              {peer.statusMessage || 'Available'}
            </p>
          </div>
        </div>

        {peer.bio && (
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#0B1117] border border-slate-200 dark:border-slate-800 text-sm text-slate-600 dark:text-slate-300">
            {peer.bio}
          </div>
        )}

        {statusMsg && (
          <p className="text-xs font-medium text-teal-600 dark:text-teal-400">{statusMsg}</p>
        )}

        {reporting ? (
          <form onSubmit={handleReport} className="space-y-3 pt-2 border-t border-slate-200 dark:border-slate-800">
            <label className="block text-xs font-medium">Reason for report</label>
            <select
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1117]"
            >
              <option>Spam or unwanted contact</option>
              <option>Harassment or abuse</option>
              <option>Impersonation</option>
              <option>Suspicious activity</option>
            </select>
            <textarea
              rows={2}
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              placeholder="Optional details..."
              className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1117]"
            />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setReporting(false)}
                className="flex-1 py-2 rounded-xl text-xs font-medium border border-slate-200 dark:border-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="flex-1 py-2 rounded-xl text-xs font-medium bg-rose-600 text-white hover:bg-rose-700"
              >
                Submit Report
              </button>
            </div>
          </form>
        ) : (
          <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            {isFriend && (
              <button
                type="button"
                onClick={() => {
                  onRemoveFriend(peer.id);
                  onClose();
                }}
                className="w-full py-2.5 px-4 rounded-xl text-sm font-medium border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center justify-center gap-2"
              >
                <UserMinus className="w-4 h-4" />
                <span>Remove Friend</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                onBlock(peer.id);
                onClose();
              }}
              className="w-full py-2.5 px-4 rounded-xl text-sm font-medium text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-900/60 hover:bg-rose-50 dark:hover:bg-rose-950/40 inline-flex items-center justify-center gap-2"
            >
              <Ban className="w-4 h-4" />
              <span>Block User</span>
            </button>
            <button
              type="button"
              onClick={() => setReporting(true)}
              className="w-full py-2.5 px-4 rounded-xl text-sm font-medium text-amber-600 dark:text-amber-400 border border-amber-200 dark:border-amber-900/60 hover:bg-amber-50 dark:hover:bg-amber-950/40 inline-flex items-center justify-center gap-2"
            >
              <Flag className="w-4 h-4" />
              <span>Report User</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
