/**
 * Types shared between the React client and the Node server.
 */

export type ProviderId = 'builtin' | 'google' | 'azure' | 'elevenlabs';

export type VoiceCategory = 'telugu' | 'english' | 'mixed' | 'other';

export type VoiceTier = 'standard' | 'neural';

export type Gender = 'female' | 'male' | 'neutral' | 'unknown';

export type VoiceStyle =
  | 'natural'
  | 'conversational'
  | 'professional'
  | 'storytelling'
  | 'educational'
  | 'news';

export type PitchLevel = 'low' | 'normal' | 'high';

export type PauseLevel = 'short' | 'normal' | 'long';

export type AudioFormat = 'mp3' | 'wav' | 'm4a';

/** A voice that can really generate audio with the current configuration. */
export interface VoiceInfo {
  id: string;
  name: string;
  provider: ProviderId;
  providerLabel: string;
  providerVoiceId: string;
  language: string;
  languages: string[];
  gender: Gender;
  accent: string;
  tier: VoiceTier;
  category: VoiceCategory;
  description: string;
  supports: {
    speed: boolean;
    pitch: boolean;
    volume: boolean;
    style: boolean;
    mixedInOneUtterance: boolean;
  };
  /** Fixed pitch offset in the provider's own units, used for built-in variants. */
  pitchOffset?: number;
}

export interface AudioSettings {
  voiceId: string;
  speed: number;
  pitch: PitchLevel;
  volume: number;
  pause: PauseLevel;
  style: VoiceStyle;
  normalize: boolean;
  format: AudioFormat;
}

export type ScriptLang = 'te' | 'en' | 'hi' | 'ta' | 'kn' | 'ml' | 'other';

export interface TextSegment {
  text: string;
  lang: ScriptLang;
  start: number;
  end: number;
}

export interface LanguageSummary {
  languages: ScriptLang[];
  mixed: boolean;
  counts: Record<string, number>;
}

export interface JobChunk {
  index: number;
  text: string;
  langs: ScriptLang[];
  status: 'pending' | 'running' | 'done' | 'failed';
  attempts: number;
  error?: string;
}

export type JobStatus = 'queued' | 'running' | 'completed' | 'failed' | 'partial';

export interface GenerationJobView {
  id: string;
  projectId: string;
  status: JobStatus;
  provider: ProviderId;
  voiceId: string;
  voiceName: string;
  totalChunks: number;
  completedChunks: number;
  failedChunks: number;
  chars: number;
  chunks: JobChunk[];
  audio?: AudioAssetView;
  error?: string;
  warnings: string[];
  createdAt: string;
  finishedAt?: string;
}

export interface AudioAssetView {
  id: string;
  projectId: string;
  format: AudioFormat;
  durationSec: number;
  sizeBytes: number;
  sampleRate: number;
  createdAt: string;
}

export interface ProjectView {
  id: string;
  title: string;
  folder: string | null;
  favorite: boolean;
  createdAt: string;
  updatedAt: string;
  charCount: number;
  wordCount: number;
  voiceId: string | null;
  voiceName: string | null;
  audio: AudioAssetView | null;
}

export interface ProjectDetail extends ProjectView {
  originalText: string;
  preparedText: string;
  languages: ScriptLang[];
  settings: AudioSettings | null;
}

export interface UserView {
  id: string;
  email: string;
  name: string;
  role: 'user' | 'admin';
  plan: 'free' | 'premium';
  createdAt: string;
  usage: {
    generationsToday: number;
    charsToday: number;
    dailyGenerations: number;
    dailyChars: number;
    maxCharsPerGeneration: number;
  };
}

export interface ProviderStatus {
  id: ProviderId;
  label: string;
  configured: boolean;
  requires: string[];
  notes: string;
  quality: 'standard' | 'neural';
  voiceCount: number;
}

export interface Capabilities {
  providers: ProviderStatus[];
  aiTools: { configured: boolean; requires: string[] };
  payments: { configured: boolean; requires: string[] };
  googleAuth: { configured: boolean; requires: string[] };
  email: { configured: boolean; requires: string[] };
  guestUsage: { enabled: boolean; maxChars: number; dailyGenerations: number };
  database: { engine: string; note: string };
}

export interface PronunciationRule {
  term: string;
  replacement: string;
  enabled: boolean;
}

export interface AdminStats {
  users: number;
  projects: number;
  jobs: number;
  failedJobs: number;
  audioMinutes: number;
  charsGenerated: number;
  recentErrors: { id: number; level: string; message: string; createdAt: string }[];
  recentJobs: {
    id: string;
    user: string;
    voiceId: string;
    status: string;
    chars: number;
    createdAt: string;
    error: string | null;
  }[];
}

export interface Announcement {
  id: number;
  title: string;
  body: string;
  active: boolean;
  createdAt: string;
}
