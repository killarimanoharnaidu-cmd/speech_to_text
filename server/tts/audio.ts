import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { config, log, paths } from '../config.js';

export const CANONICAL_SAMPLE_RATE = 44100;
export const CANONICAL_CHANNELS = 1;

export interface RunResult {
  code: number;
  stdout: string;
  stderr: string;
}

export function runCommand(bin: string, args: string[], timeoutMs = 120000): Promise<RunResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      reject(new Error(`${bin} timed out after ${timeoutMs}ms`));
    }, timeoutMs);
    child.stdout.on('data', (d) => {
      stdout += d.toString();
      if (stdout.length > 200000) stdout = stdout.slice(-100000);
    });
    child.stderr.on('data', (d) => {
      stderr += d.toString();
      if (stderr.length > 200000) stderr = stderr.slice(-100000);
    });
    child.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code: code ?? -1, stdout, stderr });
    });
  });
}

const silenceCache = new Map<string, string>();

/** Creates (or reuses) a silent WAV of the requested length for natural pauses. */
export async function silenceFile(ms: number, sampleRate = CANONICAL_SAMPLE_RATE): Promise<string> {
  const rounded = Math.max(60, Math.round(ms / 10) * 10);
  const key = `${rounded}-${sampleRate}`;
  const cached = silenceCache.get(key);
  if (cached && fs.existsSync(cached)) return cached;
  const file = path.join(paths.tmp, `silence-${key}.wav`);
  if (!fs.existsSync(file)) {
    const result = await runCommand(config.ffmpeg, [
      '-hide_banner',
      '-loglevel',
      'error',
      '-y',
      '-f',
      'lavfi',
      '-i',
      `anullsrc=r=${sampleRate}:cl=mono`,
      '-t',
      (rounded / 1000).toFixed(3),
      '-c:a',
      'pcm_s16le',
      file,
    ]);
    if (result.code !== 0) throw new Error(`silence generation failed: ${result.stderr.slice(0, 300)}`);
  }
  silenceCache.set(key, file);
  return file;
}

/** Normalises any provider output to 44.1 kHz mono 16-bit PCM WAV. */
export async function toCanonicalWav(input: string, output: string): Promise<void> {
  const result = await runCommand(config.ffmpeg, [
    '-hide_banner',
    '-loglevel',
    'error',
    '-y',
    '-i',
    input,
    '-ac',
    String(CANONICAL_CHANNELS),
    '-ar',
    String(CANONICAL_SAMPLE_RATE),
    '-c:a',
    'pcm_s16le',
    output,
  ]);
  if (result.code !== 0) throw new Error(`audio normalisation failed: ${result.stderr.slice(0, 400)}`);
}

export interface AssembleOptions {
  normalize: boolean;
  volume: number;
  /** Extra tempo change for providers without native speed control. */
  tempo?: number;
}

/**
 * Joins per-unit audio with explicit gaps. This is what keeps bilingual output
 * continuous: language switches inside a sentence have a 0 ms gap.
 */
export async function assembleAudio(
  parts: { path: string; gapAfterMs: number }[],
  output: string,
  options: AssembleOptions,
): Promise<void> {
  if (parts.length === 0) throw new Error('no audio parts to assemble');

  const listFile = path.join(paths.tmp, `concat-${Date.now()}-${Math.random().toString(36).slice(2)}.txt`);
  const lines: string[] = [];
  const canonicalParts: string[] = [];

  for (let i = 0; i < parts.length; i += 1) {
    const canonical = path.join(
      paths.tmp,
      `part-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 8)}.wav`,
    );
    await toCanonicalWav(parts[i].path, canonical);
    canonicalParts.push(canonical);
    lines.push(`file '${canonical.replace(/'/g, "'\\''")}'`);
    if (parts[i].gapAfterMs > 0 && i < parts.length - 1) {
      const silence = await silenceFile(parts[i].gapAfterMs);
      lines.push(`file '${silence.replace(/'/g, "'\\''")}'`);
    }
  }

  fs.writeFileSync(listFile, lines.join('\n'), 'utf8');

  const filters: string[] = [];
  const tempo = options.tempo ?? 1;
  if (Math.abs(tempo - 1) > 0.01) {
    // ffmpeg atempo accepts 0.5 - 2.0 per instance; chain for extremes.
    let remaining = Math.min(2, Math.max(0.5, tempo));
    filters.push(`atempo=${remaining.toFixed(3)}`);
  }
  if (options.volume !== 1) filters.push(`volume=${options.volume.toFixed(2)}`);
  if (options.normalize) filters.push('loudnorm=I=-16:TP=-1.5:LRA=11');

  const args = [
    '-hide_banner',
    '-loglevel',
    'error',
    '-y',
    '-f',
    'concat',
    '-safe',
    '0',
    '-i',
    listFile,
  ];
  if (filters.length > 0) args.push('-af', filters.join(','));
  args.push('-ac', '1', '-ar', String(CANONICAL_SAMPLE_RATE), '-c:a', 'pcm_s16le', output);

  const result = await runCommand(config.ffmpeg, args, 300000);
  for (const file of canonicalParts) fs.promises.unlink(file).catch(() => {});
  fs.promises.unlink(listFile).catch(() => {});
  if (result.code !== 0) throw new Error(`audio assembly failed: ${result.stderr.slice(0, 400)}`);
  if (!fs.existsSync(output) || fs.statSync(output).size < 1024) {
    throw new Error('audio assembly produced an empty file');
  }
}

export async function probeDuration(file: string): Promise<number> {
  const result = await runCommand(config.ffprobe, [
    '-v',
    'error',
    '-show_entries',
    'format=duration',
    '-of',
    'default=noprint_wrappers=1:nokey=1',
    file,
  ]);
  if (result.code !== 0) return 0;
  const value = Number(result.stdout.trim());
  return Number.isFinite(value) ? Math.round(value * 100) / 100 : 0;
}

export interface EncodeResult {
  path: string;
  bytes: number;
  durationSec: number;
}

/** Encodes the master WAV into the requested downloadable format. */
export async function encodeFormat(
  masterWav: string,
  format: 'mp3' | 'wav' | 'm4a',
  output: string,
): Promise<EncodeResult> {
  if (format === 'wav') {
    if (path.resolve(masterWav) !== path.resolve(output)) fs.copyFileSync(masterWav, output);
    const durationSec = await probeDuration(output);
    return { path: output, bytes: fs.statSync(output).size, durationSec };
  }
  const codecArgs =
    format === 'mp3'
      ? ['-c:a', 'libmp3lame', '-b:a', '192k', '-ar', '44100', '-ac', '1']
      : ['-c:a', 'aac', '-b:a', '160k', '-ar', '44100', '-ac', '1', '-movflags', '+faststart'];
  const result = await runCommand(config.ffmpeg, [
    '-hide_banner',
    '-loglevel',
    'error',
    '-y',
    '-i',
    masterWav,
    ...codecArgs,
    output,
  ]);
  if (result.code !== 0) throw new Error(`${format} encoding failed: ${result.stderr.slice(0, 400)}`);
  const durationSec = await probeDuration(output);
  return { path: output, bytes: fs.statSync(output).size, durationSec };
}

export async function ensureFfmpeg(): Promise<boolean> {
  try {
    const result = await runCommand(config.ffmpeg, ['-version'], 10000);
    if (result.code !== 0) {
      log('error', 'ffmpeg not available', { stderr: result.stderr.slice(0, 200) });
      return false;
    }
    return true;
  } catch (error) {
    log('error', 'ffmpeg not available', { error: String(error) });
    return false;
  }
}
