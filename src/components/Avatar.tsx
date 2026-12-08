import React, { useState } from 'react';
import { getAuthenticatedMediaUrl } from '../services/api';

interface AvatarProps {
  name: string;
  avatarUrl?: string | null;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  online?: boolean;
  showOnline?: boolean;
  isGroup?: boolean;
}

const PALETTES = [
  'bg-teal-600 text-white',
  'bg-sky-600 text-white',
  'bg-emerald-600 text-white',
  'bg-amber-600 text-white',
  'bg-rose-600 text-white',
  'bg-cyan-700 text-white',
  'bg-slate-700 text-white',
];

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function getColorClass(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 31 + name.charCodeAt(i)) | 0;
  }
  return PALETTES[Math.abs(hash) % PALETTES.length];
}

export const Avatar: React.FC<AvatarProps> = ({
  name,
  avatarUrl,
  size = 'md',
  online = false,
  showOnline = false,
  isGroup = false,
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  const dims =
    size === 'sm'
      ? 'w-9 h-9 text-xs'
      : size === 'lg'
        ? 'w-12 h-12 text-base'
        : size === 'xl'
          ? 'w-20 h-20 text-xl'
          : 'w-11 h-11 text-sm';

  const dotSize = size === 'sm' ? 'w-2.5 h-2.5' : 'w-3 h-3';
  const resolvedUrl = !imgFailed ? getAuthenticatedMediaUrl(avatarUrl || null) : null;

  return (
    <div className={`relative shrink-0 inline-flex items-center justify-center rounded-full select-none ${dims}`}>
      {resolvedUrl ? (
        <img
          src={resolvedUrl}
          alt={name}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover rounded-full border border-slate-200 dark:border-slate-700"
        />
      ) : (
        <div
          className={`w-full h-full rounded-full flex items-center justify-center font-display font-semibold tracking-tight ${
            isGroup ? 'bg-slate-800 dark:bg-teal-700 text-white' : getColorClass(name)
          }`}
        >
          {getInitials(name)}
        </div>
      )}

      {showOnline && online && (
        <span
          title="Online"
          className={`absolute bottom-0 right-0 block rounded-full bg-emerald-500 ring-2 ring-white dark:ring-slate-900 ${dotSize}`}
        />
      )}
    </div>
  );
};
