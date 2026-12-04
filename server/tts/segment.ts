import type { LanguageSummary, ScriptLang, TextSegment, PauseLevel } from '../../shared/types.js';

/**
 * Intelligent mixed-language detection.
 *
 * Works on Unicode script ranges so Telugu and English can be separated inside
 * a single sentence without translating or altering a single character of the
 * user's text. Neutral characters (spaces, digits, punctuation) inherit the
 * language of the text around them so numbers are read in the right language.
 */

const TELUGU = /[\u0C00-\u0C7F]/;
const DEVANAGARI = /[\u0900-\u097F]/;
const TAMIL = /[\u0B80-\u0BFF]/;
const KANNADA = /[\u0C80-\u0CFF]/;
const MALAYALAM = /[\u0D00-\u0D7F]/;
const LATIN = /[A-Za-z\u00C0-\u024F]/;
const LETTER_OR_DIGIT = /[\p{L}\p{N}]/u;

export const LANGUAGE_LABELS: Record<ScriptLang, string> = {
  te: 'Telugu',
  en: 'English',
  hi: 'Hindi',
  ta: 'Tamil',
  kn: 'Kannada',
  ml: 'Malayalam',
  other: 'Other',
};

export function detectCharLang(ch: string): ScriptLang | 'neutral' {
  if (TELUGU.test(ch)) return 'te';
  if (DEVANAGARI.test(ch)) return 'hi';
  if (TAMIL.test(ch)) return 'ta';
  if (KANNADA.test(ch)) return 'kn';
  if (MALAYALAM.test(ch)) return 'ml';
  if (LATIN.test(ch)) return 'en';
  return 'neutral';
}

/**
 * Splits text into contiguous script runs. The concatenation of every
 * segment's text is always byte-identical to the input.
 */
export function segmentByScript(text: string): TextSegment[] {
  const segments: TextSegment[] = [];
  let current: TextSegment | null = null;
  let pendingNeutral = '';
  let pendingStart = 0;

  const push = (seg: TextSegment) => {
    if (!seg.text) return;
    const last = segments[segments.length - 1];
    if (last && last.lang === seg.lang && last.end === seg.start) {
      last.text += seg.text;
      last.end = seg.end;
    } else {
      segments.push(seg);
    }
  };

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    const lang = detectCharLang(ch);
    if (lang === 'neutral') {
      if (current) {
        current.text += ch;
        current.end = i + 1;
      } else {
        if (!pendingNeutral) pendingStart = i;
        pendingNeutral += ch;
      }
      continue;
    }
    if (!current) {
      current = { lang, text: pendingNeutral + ch, start: pendingStart, end: i + 1 };
      pendingNeutral = '';
    } else if (current.lang === lang) {
      current.text += ch;
      current.end = i + 1;
    } else {
      push(current);
      current = { lang, text: ch, start: i, end: i + 1 };
    }
  }
  if (current) {
    if (pendingNeutral) {
      current.text += pendingNeutral;
      current.end = text.length;
    }
    push(current);
  } else if (pendingNeutral.trim()) {
    push({ lang: 'en', text: pendingNeutral, start: pendingStart, end: text.length });
  }
  return segments;
}

export function detectLanguages(text: string): LanguageSummary {
  const counts: Record<string, number> = {};
  for (const ch of text) {
    if (!LETTER_OR_DIGIT.test(ch)) continue;
    const lang = detectCharLang(ch);
    const key = lang === 'neutral' ? 'other' : lang;
    counts[key] = (counts[key] || 0) + 1;
  }
  const languages = (Object.keys(counts) as ScriptLang[]).sort((a, b) => counts[b] - counts[a]);
  const scripted = languages.filter((l) => l !== 'other');
  return { languages, counts, mixed: scripted.length > 1 };
}

export function countWords(text: string): number {
  return text.trim().length === 0 ? 0 : text.trim().split(/\s+/u).filter(Boolean).length;
}

export function countSentences(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  const matches = trimmed.match(/[.!?।॥]+/gu);
  const endsWithoutStop = /[^.!?।॥\s]$/u.test(trimmed);
  return (matches?.length ?? 0) + (endsWithoutStop ? 1 : 0);
}

export interface SpeechUnit {
  text: string;
  lang: ScriptLang;
  /** Silence to insert after this unit, in milliseconds. */
  gapAfterMs: number;
  paragraphIndex: number;
  sentenceIndex: number;
}

const PAUSE_SCALE: Record<PauseLevel, number> = { short: 0.6, normal: 1, long: 1.7 };

function sentenceGapMs(pause: PauseLevel, sentenceText: string, isParagraphEnd: boolean): number {
  const scale = PAUSE_SCALE[pause];
  if (isParagraphEnd) return Math.round(620 * scale);
  if (/[,;:—-]\s*$/u.test(sentenceText)) return Math.round(170 * scale);
  return Math.round(300 * scale);
}

/** Splits on sentence terminators for Telugu (। ॥ . ! ?) and English. */
export function splitSentences(paragraph: string): string[] {
  const out: string[] = [];
  let buffer = '';
  for (const ch of paragraph) {
    buffer += ch;
    if (/[.!?।॥]/u.test(ch)) {
      const trimmed = buffer.trim();
      if (trimmed) out.push(trimmed);
      buffer = '';
    }
  }
  if (buffer.trim()) out.push(buffer.trim());
  return out;
}

function splitLongText(text: string, maxChars: number): string[] {
  if (text.length <= maxChars) return [text];
  const pieces: string[] = [];
  let rest = text;
  while (rest.length > maxChars) {
    let cut = rest.lastIndexOf(' ', maxChars);
    if (cut < maxChars * 0.4) cut = rest.lastIndexOf(',', maxChars);
    if (cut < maxChars * 0.4) cut = maxChars;
    pieces.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) pieces.push(rest);
  return pieces.filter(Boolean);
}

export interface BuildUnitsOptions {
  pause: PauseLevel;
  /** Hard cap for a single unit; guarantees provider request limits. */
  maxUnitChars?: number;
}

/**
 * Builds an ordered list of speech units. Language changes inside a sentence
 * get gap 0 so bilingual speech flows without an unnatural pause, while
 * sentence and paragraph boundaries keep their natural pauses.
 */
export function buildUnits(text: string, options: BuildUnitsOptions): SpeechUnit[] {
  const maxUnitChars = options.maxUnitChars ?? 900;
  const paragraphs = text.replace(/\r\n?/g, '\n').split(/\n+/);
  const units: SpeechUnit[] = [];
  let sentenceIndex = 0;

  paragraphs.forEach((paragraph, paragraphIndex) => {
    const trimmed = paragraph.trim();
    if (!trimmed) return;
    const sentences = splitSentences(trimmed);
    sentences.forEach((sentence, i) => {
      const isParagraphEnd = i === sentences.length - 1;
      const gap = sentenceGapMs(options.pause, sentence, isParagraphEnd);
      const parts = segmentByScript(sentence);
      const sentenceUnits: SpeechUnit[] = [];
      for (const part of parts) {
        const cleaned = part.text.replace(/\s+/gu, ' ').trim();
        if (!cleaned) continue;
        for (const piece of splitLongText(cleaned, maxUnitChars)) {
          sentenceUnits.push({
            text: piece,
            lang: part.lang,
            gapAfterMs: 0,
            paragraphIndex,
            sentenceIndex,
          });
        }
      }
      if (sentenceUnits.length === 0) return;
      sentenceUnits[sentenceUnits.length - 1].gapAfterMs = gap;
      units.push(...sentenceUnits);
      sentenceIndex += 1;
    });
  });

  return units;
}

export interface UnitChunk {
  units: SpeechUnit[];
  chars: number;
  text: string;
  langs: ScriptLang[];
}

/** Groups ordered units into provider-safe chunks without reordering or dropping text. */
export function chunkUnits(units: SpeechUnit[], maxChars: number, maxChunks = 400): UnitChunk[] {
  const chunks: UnitChunk[] = [];
  let current: SpeechUnit[] = [];
  let currentChars = 0;

  const flush = () => {
    if (current.length === 0) return;
    const langs = Array.from(new Set(current.map((u) => u.lang)));
    chunks.push({
      units: current,
      chars: currentChars,
      text: current.map((u) => u.text).join(' '),
      langs,
    });
    current = [];
    currentChars = 0;
  };

  for (const unit of units) {
    const size = unit.text.length + 1;
    if (current.length > 0 && currentChars + size > maxChars) flush();
    current.push(unit);
    currentChars += size;
    if (chunks.length >= maxChunks) break;
  }
  flush();
  return chunks;
}

/** Applies the user's pronunciation dictionary without touching stored text. */
export function applyPronunciations(
  text: string,
  rules: { term: string; replacement: string; enabled: boolean }[],
): { text: string; applied: string[] } {
  let output = text;
  const applied: string[] = [];
  const active = rules
    .filter((r) => r.enabled && r.term.trim() && r.replacement.trim())
    .sort((a, b) => b.term.length - a.term.length);
  for (const rule of active) {
    const escaped = rule.term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const isLatin = /^[\x20-\x7E]+$/.test(rule.term);
    const re = new RegExp(isLatin ? `\\b${escaped}\\b` : escaped, isLatin ? 'giu' : 'gu');
    if (re.test(output)) {
      output = output.replace(re, rule.replacement);
      applied.push(rule.term);
    }
  }
  return { text: output, applied };
}

export function normalizeWhitespace(text: string): string {
  return text.replace(/\r\n?/g, '\n').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
}
