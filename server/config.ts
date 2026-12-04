import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';

const root = process.cwd();
const dataDir = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(root, 'data');

export const paths = {
  root,
  data: dataDir,
  audio: path.join(dataDir, 'audio'),
  db: path.join(dataDir, 'voice-master.sqlite'),
  tmp: path.join(dataDir, 'tmp'),
  client: path.join(root, 'dist'),
};

for (const dir of [paths.data, paths.audio, paths.tmp]) {
  fs.mkdirSync(dir, { recursive: true });
}

/** Persistent session secret so logins survive restarts on ephemeral hosts. */
function loadSessionSecret(): string {
  if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16) {
    return process.env.SESSION_SECRET;
  }
  const secretFile = path.join(paths.data, 'session.secret');
  try {
    const existing = fs.readFileSync(secretFile, 'utf8').trim();
    if (existing.length >= 32) return existing;
  } catch {
    /* create below */
  }
  const generated = crypto.randomBytes(48).toString('hex');
  fs.writeFileSync(secretFile, generated, { mode: 0o600 });
  return generated;
}

export const config = {
  port: Number(process.env.PORT || 3000),
  host: '0.0.0.0',
  sessionSecret: loadSessionSecret(),
  sessionDays: 30,
  nodeEnv: process.env.NODE_ENV || 'production',
  isProduction: (process.env.NODE_ENV || 'production') !== 'development',

  /** Built-in engine. Works with no external credentials. */
  espeak: {
    bin: process.env.ESPEAK_BIN || 'espeak-ng',
    dataPath: process.env.ESPEAK_DATA_PATH || '',
    sampleRate: Number(process.env.ESPEAK_SAMPLE_RATE || 22050),
  },
  ffmpeg: process.env.FFMPEG_BIN || 'ffmpeg',
  ffprobe: process.env.FFPROBE_BIN || 'ffprobe',

  google: {
    apiKey: process.env.GOOGLE_TTS_API_KEY || '',
    endpoint: 'https://texttospeech.googleapis.com/v1/text:synthesize',
  },
  azure: {
    key: process.env.AZURE_SPEECH_KEY || '',
    region: process.env.AZURE_SPEECH_REGION || '',
  },
  elevenlabs: {
    apiKey: process.env.ELEVENLABS_API_KEY || '',
    modelId: process.env.ELEVENLABS_MODEL_ID || 'eleven_multilingual_v2',
  },
  openai: {
    apiKey: process.env.OPENAI_API_KEY || '',
    baseUrl: process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1',
    model: process.env.OPENAI_MODEL || 'gpt-4o-mini',
  },
  googleAuth: {
    clientId: process.env.GOOGLE_CLIENT_ID || '',
    clientSecret: process.env.GOOGLE_CLIENT_SECRET || '',
  },
  smtp: {
    url: process.env.SMTP_URL || '',
    from: process.env.MAIL_FROM || 'no-reply@voicemaster.ai',
  },
  payments: {
    provider: process.env.PAYMENT_PROVIDER || '',
    key: process.env.PAYMENT_API_KEY || '',
  },
  adminEmails: (process.env.ADMIN_EMAILS || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean),
  guest: {
    enabled: (process.env.GUEST_USAGE ?? 'true') !== 'false',
    maxChars: Number(process.env.GUEST_MAX_CHARS || 700),
    dailyGenerations: Number(process.env.GUEST_DAILY_GENERATIONS || 3),
  },
  maxTextLength: Number(process.env.MAX_TEXT_LENGTH || 20000),
};

export const quota = {
  free: {
    maxCharsPerGeneration: Number(process.env.FREE_MAX_CHARS || 1200),
    dailyGenerations: Number(process.env.FREE_DAILY_GENERATIONS || 8),
    dailyChars: Number(process.env.FREE_DAILY_CHARS || 8000),
  },
  premium: {
    maxCharsPerGeneration: Number(process.env.PREMIUM_MAX_CHARS || 20000),
    dailyGenerations: Number(process.env.PREMIUM_DAILY_GENERATIONS || 120),
    dailyChars: Number(process.env.PREMIUM_DAILY_CHARS || 200000),
  },
};

export function isProviderConfigured(id: string): boolean {
  switch (id) {
    case 'builtin':
      return true;
    case 'google':
      return Boolean(config.google.apiKey);
    case 'azure':
      return Boolean(config.azure.key && config.azure.region);
    case 'elevenlabs':
      return Boolean(config.elevenlabs.apiKey);
    default:
      return false;
  }
}

export function log(level: 'info' | 'warn' | 'error', message: string, meta?: unknown) {
  const line = `[${new Date().toISOString()}] ${level.toUpperCase()} ${message}${
    meta ? ' ' + safeJson(meta) : ''
  }`;
  if (level === 'error') console.error(line);
  else if (level === 'warn') console.warn(line);
  else console.log(line);
}

function safeJson(value: unknown): string {
  try {
    return JSON.stringify(value).slice(0, 2000);
  } catch {
    return String(value);
  }
}
