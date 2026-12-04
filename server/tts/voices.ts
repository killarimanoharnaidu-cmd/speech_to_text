import type { ProviderId, VoiceCategory, VoiceInfo } from '../../shared/types.js';
import { config, isProviderConfigured } from '../config.js';

/**
 * Voice library.
 *
 * Only voices that can really generate audio with the current configuration are
 * returned by listAvailableVoices(): the built-in engine is always present and
 * cloud voices appear only after their API credentials are configured.
 */

const builtinSupports = {
  speed: true,
  pitch: true,
  volume: true,
  style: true,
  mixedInOneUtterance: false,
};

function builtinVoice(
  id: string,
  name: string,
  providerVoiceId: string,
  language: string,
  languages: string[],
  gender: VoiceInfo['gender'],
  accent: string,
  category: VoiceCategory,
  pitchOffset: number,
  description: string,
): VoiceInfo {
  return {
    id,
    name,
    provider: 'builtin',
    providerLabel: 'Built-in engine',
    providerVoiceId,
    language,
    languages,
    gender,
    accent,
    tier: 'standard',
    category,
    description,
    supports: builtinSupports,
    pitchOffset,
  };
}

export const BUILTIN_VOICES: VoiceInfo[] = [
  builtinVoice('te-f1', 'Telugu Female 1', 'te', 'te-IN', ['te'], 'female', 'Telugu', 'telugu', 22,
    'Built-in Telugu voice with a brighter, higher register.'),
  builtinVoice('te-f2', 'Telugu Female 2', 'te', 'te-IN', ['te'], 'female', 'Telugu', 'telugu', 12,
    'Built-in Telugu voice with a softer, mid register.'),
  builtinVoice('te-m1', 'Telugu Male 1', 'te', 'te-IN', ['te'], 'male', 'Telugu', 'telugu', -12,
    'Built-in Telugu voice with a deeper register.'),
  builtinVoice('te-m2', 'Telugu Male 2', 'te', 'te-IN', ['te'], 'male', 'Telugu', 'telugu', -22,
    'Built-in Telugu voice with the deepest register.'),
  builtinVoice('te-narrator', 'Friendly Telugu Narrator', 'te', 'te-IN', ['te'], 'neutral', 'Telugu', 'telugu', 2,
    'Balanced built-in Telugu narrator for long reading sessions.'),

  builtinVoice('en-in-f', 'Indian English Female (built-in)', 'en-gb', 'en-IN', ['en'], 'female', 'Indian English', 'english', 14,
    'English voice with a British base model tuned for Indian English listening.'),
  builtinVoice('en-in-m', 'Indian English Male (built-in)', 'en-gb', 'en-IN', ['en'], 'male', 'Indian English', 'english', -14,
    'English voice with a British base model, deeper male register.'),
  builtinVoice('en-us-f', 'American English Female', 'en-us', 'en-US', ['en'], 'female', 'American', 'english', 16,
    'Built-in American English voice.'),
  builtinVoice('en-us-m', 'American English Male', 'en-us', 'en-US', ['en'], 'male', 'American', 'english', -16,
    'Built-in American English voice, deeper male register.'),
  builtinVoice('en-gb-f', 'British English Female', 'en-gb', 'en-GB', ['en'], 'female', 'British', 'english', 12,
    'Built-in British English voice.'),
  builtinVoice('en-gb-m', 'British English Male', 'en-gb', 'en-GB', ['en'], 'male', 'British', 'english', -12,
    'Built-in British English voice, deeper male register.'),

  builtinVoice('mix-f', 'Telugu-English Female', 'te', 'te-IN', ['te', 'en'], 'female', 'Bilingual', 'mixed', 18,
    'Switches between the Telugu and English engines automatically inside one sentence.'),
  builtinVoice('mix-m', 'Telugu-English Male', 'te', 'te-IN', ['te', 'en'], 'male', 'Bilingual', 'mixed', -14,
    'Bilingual male preset for mixed Telugu-English scripts.'),
  builtinVoice('mix-narrator', 'Natural Bilingual Narrator', 'te', 'te-IN', ['te', 'en'], 'neutral', 'Bilingual', 'mixed', 2,
    'Balanced bilingual preset that keeps a steady pace across both languages.'),

  builtinVoice('hi-f', 'Hindi Female', 'hi', 'hi-IN', ['hi'], 'female', 'Hindi', 'other', 14,
    'Built-in Hindi voice.'),
  builtinVoice('hi-m', 'Hindi Male', 'hi', 'hi-IN', ['hi'], 'male', 'Hindi', 'other', -12,
    'Built-in Hindi voice, male register.'),
  builtinVoice('ta-f', 'Tamil Female', 'ta', 'ta-IN', ['ta'], 'female', 'Tamil', 'other', 14,
    'Built-in Tamil voice.'),
  builtinVoice('ta-m', 'Tamil Male', 'ta', 'ta-IN', ['ta'], 'male', 'Tamil', 'other', -12,
    'Built-in Tamil voice, male register.'),
  builtinVoice('kn-f', 'Kannada Female', 'kn', 'kn-IN', ['kn'], 'female', 'Kannada', 'other', 14,
    'Built-in Kannada voice.'),
  builtinVoice('kn-m', 'Kannada Male', 'kn', 'kn-IN', ['kn'], 'male', 'Kannada', 'other', -12,
    'Built-in Kannada voice, male register.'),
  builtinVoice('ml-f', 'Malayalam Female', 'ml', 'ml-IN', ['ml'], 'female', 'Malayalam', 'other', 14,
    'Built-in Malayalam voice.'),
  builtinVoice('ml-m', 'Malayalam Male', 'ml', 'ml-IN', ['ml'], 'male', 'Malayalam', 'other', -12,
    'Built-in Malayalam voice, male register.'),
];

const cloudSupports = {
  speed: true,
  pitch: true,
  volume: true,
  style: false,
  mixedInOneUtterance: false,
};

function googleVoice(
  id: string,
  name: string,
  providerVoiceId: string,
  language: string,
  gender: VoiceInfo['gender'],
  accent: string,
  category: VoiceCategory,
  tier: 'standard' | 'neural',
  description: string,
): VoiceInfo {
  return {
    id,
    name,
    provider: 'google',
    providerLabel: 'Google Cloud TTS',
    providerVoiceId,
    language,
    languages: [language],
    gender,
    accent,
    tier,
    category,
    description,
    supports: { ...cloudSupports, style: tier === 'neural' },
  };
}

export const GOOGLE_VOICES: VoiceInfo[] = [
  googleVoice('g-te-a', 'Telugu Neural Female', 'te-IN-Standard-A', 'te-IN', 'female', 'Telugu', 'telugu', 'neural',
    'Google Cloud Telugu voice with neural-quality pronunciation.'),
  googleVoice('g-te-b', 'Telugu Neural Male', 'te-IN-Standard-B', 'te-IN', 'male', 'Telugu', 'telugu', 'neural',
    'Google Cloud Telugu voice, male register.'),
  googleVoice('g-en-in-a', 'Indian English Neural Female', 'en-IN-Wavenet-A', 'en-IN', 'female', 'Indian English', 'english', 'neural',
    'Google Cloud Indian English WaveNet voice.'),
  googleVoice('g-en-in-b', 'Indian English Neural Male', 'en-IN-Wavenet-B', 'en-IN', 'male', 'Indian English', 'english', 'neural',
    'Google Cloud Indian English WaveNet voice, male register.'),
  googleVoice('g-en-us-c', 'American English Neural Female', 'en-US-Neural2-F', 'en-US', 'female', 'American', 'english', 'neural',
    'Google Cloud American English Neural2 voice.'),
  googleVoice('g-en-us-d', 'American English Neural Male', 'en-US-Neural2-D', 'en-US', 'male', 'American', 'english', 'neural',
    'Google Cloud American English Neural2 voice, male register.'),
  googleVoice('g-en-gb-a', 'British English Neural Female', 'en-GB-Neural2-A', 'en-GB', 'female', 'British', 'english', 'neural',
    'Google Cloud British English Neural2 voice.'),
  googleVoice('g-en-gb-b', 'British English Neural Male', 'en-GB-Neural2-B', 'en-GB', 'male', 'British', 'english', 'neural',
    'Google Cloud British English Neural2 voice, male register.'),
];

function azureVoice(
  id: string,
  name: string,
  providerVoiceId: string,
  language: string,
  gender: VoiceInfo['gender'],
  accent: string,
  category: VoiceCategory,
  description: string,
): VoiceInfo {
  return {
    id,
    name,
    provider: 'azure',
    providerLabel: 'Azure AI Speech',
    providerVoiceId,
    language,
    languages: [language],
    gender,
    accent,
    tier: 'neural',
    category,
    description,
    supports: { ...cloudSupports, style: true },
  };
}

export const AZURE_VOICES: VoiceInfo[] = [
  azureVoice('a-te-f', 'Telugu Neural Female', 'te-IN-ShrutiNeural', 'te-IN', 'female', 'Telugu', 'telugu',
    'Azure neural Telugu voice with expressive, clear pronunciation.'),
  azureVoice('a-te-m', 'Telugu Neural Male', 'te-IN-MohanNeural', 'te-IN', 'male', 'Telugu', 'telugu',
    'Azure neural Telugu voice, male register.'),
  azureVoice('a-en-in-f', 'Indian English Neural Female', 'en-IN-NeerjaNeural', 'en-IN', 'female', 'Indian English', 'english',
    'Azure neural Indian English voice.'),
  azureVoice('a-en-in-m', 'Indian English Neural Male', 'en-IN-PrabhatNeural', 'en-IN', 'male', 'Indian English', 'english',
    'Azure neural Indian English voice, male register.'),
  azureVoice('a-en-us-f', 'American English Neural Female', 'en-US-AvaMultilingualNeural', 'en-US', 'female', 'American', 'english',
    'Azure multilingual neural voice, natural American English.'),
  azureVoice('a-en-gb-f', 'British English Neural Female', 'en-GB-SoniaNeural', 'en-GB', 'female', 'British', 'english',
    'Azure neural British English voice.'),
];

export const PROVIDER_LABELS: Record<ProviderId, string> = {
  builtin: 'Built-in engine',
  google: 'Google Cloud TTS',
  azure: 'Azure AI Speech',
  elevenlabs: 'ElevenLabs',
};

/** Voices fetched from ElevenLabs for the account (cached). */
let elevenCache: { at: number; voices: VoiceInfo[] } | null = null;

export async function elevenLabsVoices(): Promise<VoiceInfo[]> {
  if (!isProviderConfigured('elevenlabs')) return [];
  if (elevenCache && Date.now() - elevenCache.at < 10 * 60 * 1000) return elevenCache.voices;
  try {
    const response = await fetch('https://api.elevenlabs.io/v1/voices', {
      headers: { 'xi-api-key': config.elevenlabs.apiKey },
    });
    if (!response.ok) throw new Error(`ElevenLabs voice list failed (${response.status})`);
    const payload = (await response.json()) as {
      voices?: { voice_id: string; name: string; labels?: Record<string, string> }[];
    };
    const multilingual = config.elevenlabs.modelId.startsWith('eleven_v3');
    const voices: VoiceInfo[] = (payload.voices ?? []).map((v) => ({
      id: `el-${v.voice_id}`,
      name: v.name,
      provider: 'elevenlabs' as const,
      providerLabel: 'ElevenLabs',
      providerVoiceId: v.voice_id,
      language: 'te-IN',
      languages: ['te', 'en'],
      gender: (v.labels?.gender as VoiceInfo['gender']) || 'unknown',
      accent: v.labels?.accent || 'Multilingual',
      tier: 'neural' as const,
      category: 'mixed' as VoiceCategory,
      description: `${v.labels?.description || 'ElevenLabs voice'} — ${config.elevenlabs.modelId}.`,
      supports: {
        speed: false,
        pitch: false,
        volume: true,
        style: true,
        mixedInOneUtterance: multilingual,
      },
    }));
    elevenCache = { at: Date.now(), voices };
    return voices;
  } catch {
    return [];
  }
}

export async function listAvailableVoices(): Promise<VoiceInfo[]> {
  const voices = [...BUILTIN_VOICES];
  if (isProviderConfigured('google')) voices.push(...GOOGLE_VOICES);
  if (isProviderConfigured('azure')) voices.push(...AZURE_VOICES);
  if (isProviderConfigured('elevenlabs')) voices.push(...(await elevenLabsVoices()));
  return voices;
}

export async function findVoice(voiceId: string): Promise<VoiceInfo | undefined> {
  const voices = await listAvailableVoices();
  return voices.find((v) => v.id === voiceId);
}

export function builtinVoices() {
  return BUILTIN_VOICES;
}
