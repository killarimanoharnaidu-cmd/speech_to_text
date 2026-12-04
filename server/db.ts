import { Database } from 'node-sqlite3-wasm';
import crypto from 'node:crypto';
import { paths, log } from './config.js';

/**
 * SQLite (compiled to WebAssembly) keeps the app portable: no native build
 * step, so the same code runs in this sandbox and in the Alpine image.
 * The schema mirrors the PostgreSQL/Supabase layout documented in README.md
 * so it can be moved to Supabase without changing the application layer.
 */
export const db = new Database(paths.db);

const SCHEMA = `
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL DEFAULT '',
  name TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL DEFAULT 'user',
  google_id TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS profiles (
  id TEXT PRIMARY KEY,
  user_id TEXT UNIQUE NOT NULL,
  display_name TEXT,
  plan TEXT NOT NULL DEFAULT 'free',
  plan_status TEXT NOT NULL DEFAULT 'active',
  locale TEXT NOT NULL DEFAULT 'te-IN',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  title TEXT NOT NULL,
  folder TEXT,
  favorite INTEGER NOT NULL DEFAULT 0,
  voice_id TEXT,
  settings_json TEXT,
  languages TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_projects_user ON projects(user_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS text_documents (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  original_text TEXT NOT NULL,
  prepared_text TEXT NOT NULL,
  char_count INTEGER NOT NULL DEFAULT 0,
  word_count INTEGER NOT NULL DEFAULT 0,
  sentence_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_docs_project ON text_documents(project_id);

CREATE TABLE IF NOT EXISTS generated_audio (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  job_id TEXT,
  format TEXT NOT NULL DEFAULT 'mp3',
  duration_sec REAL NOT NULL DEFAULT 0,
  size_bytes INTEGER NOT NULL DEFAULT 0,
  sample_rate INTEGER NOT NULL DEFAULT 44100,
  wav_path TEXT,
  mp3_path TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_audio_project ON generated_audio(project_id);

CREATE TABLE IF NOT EXISTS voice_settings (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  voice_id TEXT NOT NULL,
  speed REAL NOT NULL DEFAULT 1,
  pitch TEXT NOT NULL DEFAULT 'normal',
  volume REAL NOT NULL DEFAULT 1,
  pause TEXT NOT NULL DEFAULT 'normal',
  style TEXT NOT NULL DEFAULT 'natural',
  normalize INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS generation_jobs (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  provider TEXT NOT NULL,
  voice_id TEXT NOT NULL,
  status TEXT NOT NULL,
  total_chunks INTEGER NOT NULL DEFAULT 0,
  completed_chunks INTEGER NOT NULL DEFAULT 0,
  failed_chunks INTEGER NOT NULL DEFAULT 0,
  chars INTEGER NOT NULL DEFAULT 0,
  error TEXT,
  warnings TEXT,
  created_at TEXT NOT NULL,
  finished_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_jobs_user ON generation_jobs(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS job_chunks (
  id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL,
  idx INTEGER NOT NULL,
  text TEXT NOT NULL,
  langs TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'pending',
  attempts INTEGER NOT NULL DEFAULT 0,
  error TEXT,
  path TEXT
);
CREATE INDEX IF NOT EXISTS idx_chunks_job ON job_chunks(job_id, idx);

CREATE TABLE IF NOT EXISTS subscriptions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  plan TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'inactive',
  started_at TEXT,
  renews_at TEXT,
  note TEXT
);

CREATE TABLE IF NOT EXISTS usage_records (
  id TEXT PRIMARY KEY,
  user_id TEXT,
  guest_id TEXT,
  kind TEXT NOT NULL,
  chars INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_usage_user ON usage_records(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS pronunciations (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  term TEXT NOT NULL,
  replacement TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_pron_user ON pronunciations(user_id);

CREATE TABLE IF NOT EXISTS folders (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS password_resets (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  token_hash TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  used INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS oauth_states (
  id TEXT PRIMARY KEY,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS announcements (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS error_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  level TEXT NOT NULL,
  message TEXT NOT NULL,
  meta TEXT,
  created_at TEXT NOT NULL
);
`;

export function initDb() {
  db.exec(SCHEMA);
  log('info', 'database ready', { path: paths.db });
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function newId(prefix = ''): string {
  return prefix + crypto.randomUUID();
}

type Param = string | number | null | Uint8Array;

export function get<T = any>(sql: string, params: Param[] = []): T | undefined {
  return db.get(sql, params) as T | undefined;
}

export function all<T = any>(sql: string, params: Param[] = []): T[] {
  return db.all(sql, params) as T[];
}

export function run(sql: string, params: Param[] = []): { changes: number; lastInsertRowid: number } {
  return db.run(sql, params) as { changes: number; lastInsertRowid: number };
}

export function tx<T>(fn: () => T): T {
  db.exec('BEGIN');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    try {
      db.exec('ROLLBACK');
    } catch {
      /* ignore */
    }
    throw error;
  }
}

export function logError(message: string, meta?: unknown, level = 'error') {
  try {
    run('INSERT INTO error_log (level, message, meta, created_at) VALUES (?, ?, ?, ?)', [
      level,
      message.slice(0, 1000),
      meta ? JSON.stringify(meta).slice(0, 2000) : null,
      nowIso(),
    ]);
  } catch {
    /* logging must never throw */
  }
  log(level === 'error' ? 'error' : 'warn', message, meta);
}
