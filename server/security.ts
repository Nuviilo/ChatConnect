import crypto from 'node:crypto';
import path from 'node:path';

const SESSION_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length >= 16
    ? process.env.SESSION_SECRET.trim()
    : crypto.randomBytes(32).toString('hex');

const WORDLIST = [
  'amber', 'anchor', 'apple', 'arch', 'arrow', 'aspen', 'atlas', 'autumn',
  'badge', 'bamboo', 'beacon', 'berry', 'birch', 'blade', 'bloom', 'breeze',
  'bridge', 'brook', 'canyon', 'carbon', 'cedar', 'chalk', 'cipher', 'citadel',
  'cloud', 'clover', 'cobalt', 'comet', 'compass', 'copper', 'coral', 'crane',
  'creek', 'crest', 'crown', 'crystal', 'cypress', 'dawn', 'delta', 'desert',
  'drift', 'dune', 'eagle', 'echo', 'ember', 'emerald', 'engine', 'falcon',
  'fern', 'field', 'fjord', 'flame', 'flint', 'flora', 'forest', 'forge',
  'fossil', 'frost', 'galaxy', 'garden', 'garnet', 'geyser', 'glacier', 'glen',
  'granite', 'grove', 'harbor', 'haven', 'hazel', 'hearth', 'helium', 'horizon',
  'indigo', 'island', 'ivory', 'jade', 'jasper', 'juniper', 'kayak', 'keel',
  'kestrel', 'lagoon', 'lantern', 'larch', 'laser', 'laurel', 'legend', 'lichen',
  'linden', 'lotus', 'lunar', 'lynx', 'magnet', 'maple', 'marble', 'meadow',
  'mesa', 'meteor', 'mint', 'mirror', 'mist', 'monarch', 'mosaic', 'moss',
  'nebula', 'nectar', 'nickel', 'nimbus', 'north', 'oak', 'oasis', 'obsidian',
  'ocean', 'olive', 'onyx', 'opal', 'orbit', 'orchid', 'oriole', 'osprey',
  'otter', 'oxide', 'palm', 'panther', 'pebble', 'pelican', 'pepper', 'petal',
  'phoenix', 'pine', 'pioneer', 'planet', 'plume', 'polar', 'poplar', 'prairie',
  'prism', 'pulse', 'quartz', 'quill', 'radar', 'rain', 'ranger', 'rapid',
  'raven', 'reef', 'ridge', 'ripple', 'river', 'robin', 'rocket', 'rowan',
  'ruby', 'runway', 'sable', 'safari', 'sage', 'salmon', 'sand', 'sapphire',
  'saturn', 'scarlet', 'scout', 'sequoia', 'shadow', 'shell', 'shield', 'shimmer',
  'sierra', 'signal', 'silver', 'skyline', 'slate', 'solace', 'solar', 'sonar',
  'sparrow', 'spire', 'spruce', 'starlight', 'steam', 'stone', 'storm', 'stream',
  'summit', 'sunbeam', 'swift', 'sycamore', 'talon', 'tangerine', 'temple', 'terra',
  'thistle', 'thunder', 'timber', 'topaz', 'torch', 'trail', 'trident', 'tundra',
  'turbine', 'umber', 'valley', 'vapor', 'velvet', 'verge', 'vertex', 'violet',
  'vista', 'voyage', 'walnut', 'wave', 'willow', 'wind', 'winter', 'wren',
  'zenith', 'zephyr', 'zinc', 'zircon',
];

export function hashSecret(raw: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(raw, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifySecret(raw: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  try {
    const derived = crypto.scryptSync(raw, salt, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function generateRecoveryPassphrase(): string {
  const words: string[] = [];
  for (let i = 0; i < 6; i++) {
    words.push(WORDLIST[crypto.randomInt(0, WORDLIST.length)]);
  }
  return words.join('-');
}

export function normalizePassphrase(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '-');
}

interface TokenPayload {
  uid: string;
  un: string;
  iat: number;
  exp: number;
}

export function signSessionToken(userId: string, username: string): string {
  const now = Date.now();
  const payload: TokenPayload = {
    uid: userId,
    un: username,
    iat: now,
    exp: now + 1000 * 60 * 60 * 24 * 30, // 30 days
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string): TokenPayload | null {
  if (!token || typeof token !== 'string') return null;
  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0) return null;
  const encoded = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);
  if (!encoded || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');

  const sigBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as TokenPayload;
    if (!parsed.uid || !parsed.exp || Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function isValidUsername(username: string): boolean {
  return typeof username === 'string' && /^[a-zA-Z0-9_]{3,24}$/.test(username.trim());
}

export function isValidId(id: string): boolean {
  return typeof id === 'string' && /^[a-zA-Z0-9_-]{3,80}$/.test(id);
}

export function dmConversationId(userIdA: string, userIdB: string): string {
  const sorted = [userIdA, userIdB].sort();
  return `dm_${sorted[0]}__${sorted[1]}`;
}

export function safeResolveInDir(baseDir: string, unsafeSegment: string): string | null {
  const cleanName = path.basename(unsafeSegment);
  if (!cleanName || cleanName !== unsafeSegment) return null;
  if (!/^[a-zA-Z0-9._-]+$/.test(cleanName)) return null;
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(resolvedBase, cleanName);
  if (!resolvedTarget.startsWith(resolvedBase + path.sep)) return null;
  return resolvedTarget;
}
