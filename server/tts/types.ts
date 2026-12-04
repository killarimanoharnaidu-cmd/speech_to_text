import type { AudioSettings, ScriptLang, VoiceInfo, ProviderId } from '../../shared/types.js';

export interface SynthesizeRequest {
  text: string;
  lang: ScriptLang;
  voice: VoiceInfo;
  settings: AudioSettings;
  /** Absolute path the adapter must write an audio file to. */
  outPath: string;
}

export interface SynthesizeResult {
  path: string;
  /** True when the adapter honoured settings.speed itself. */
  speedApplied: boolean;
}

export interface ProviderAdapter {
  id: ProviderId;
  label: string;
  /** Maximum characters accepted in one request. */
  maxChunkChars: number;
  quality: 'standard' | 'neural';
  isConfigured(): boolean;
  synthesize(request: SynthesizeRequest): Promise<SynthesizeResult>;
  /** Voices fetched live from the provider API (optional). */
  listRemoteVoices?(): Promise<VoiceInfo[]>;
}

export class ProviderError extends Error {
  readonly status: number;
  readonly retryable: boolean;
  constructor(message: string, status = 502, retryable = true) {
    super(message);
    this.name = 'ProviderError';
    this.status = status;
    this.retryable = retryable;
  }
}

export const STYLE_RATE: Record<string, number> = {
  natural: 1,
  conversational: 1.04,
  professional: 1,
  storytelling: 0.9,
  educational: 0.94,
  news: 1.1,
};

export const STYLE_PITCH: Record<string, number> = {
  natural: 0,
  conversational: 2,
  professional: 0,
  storytelling: -2,
  educational: 0,
  news: 1,
};
