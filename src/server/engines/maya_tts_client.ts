import { execFile } from 'child_process';
import fs from 'fs';
import path from 'path';
import { promisify } from 'util';
import { config } from '../config';
import { decryptCredentialPayload, encryptCredentialPayload } from '../core/crypto_vault';
import type { AppDb } from '../db/app_db';
import { isRetryableTtsError } from './mb_render_plan';

const execFileAsync = promisify(execFile);

export const DEFAULT_MAYA_TTS_URL = '';
export const DEFAULT_MAYA_TTS_VOICE = 'Ritvik';
export const MAX_GENERATE_CHUNK_CHARS = 2800;

export type CustomTtsApiMode = 'generate' | 'v1_tts';

export interface EffectiveCustomTtsConfig {
  url: string;
  apiKey: string;
  hasApiKey: boolean;
  maskedKeyHint: string;
  apiMode: CustomTtsApiMode;
  allowFallbackToDefault: boolean;
  source: 'database' | 'env' | 'default';
}

export interface CustomTtsHealthStatus {
  reachable: boolean;
  ok: boolean;
  serviceName: string;
  statusText: string;
  endpoint: string;
  httpStatus: number | null;
  voice?: string;
}

export interface CustomTtsRenderCheckResult {
  ok: boolean;
  required: boolean;
  fallbackAllowed: boolean;
  warning?: string;
  error?: string;
  health?: CustomTtsHealthStatus;
  config: EffectiveCustomTtsConfig;
}

export interface CustomTtsTestResult {
  ok: boolean;
  httpStatus: number | null;
  serviceName: string;
  contentType: string;
  error?: string;
  audioBytes?: number;
  wavPath?: string;
}

export function normalizeCustomTtsBaseUrl(rawUrl: string): string | null {
  const trimmed = rawUrl.trim().replace(/^(['"])(.*)\1$/, '$2').trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.origin + parsed.pathname.replace(/\/+$/, '');
  } catch {
    return null;
  }
}

export function resolveCustomTtsEndpoint(
  baseUrl: string,
  apiMode: CustomTtsApiMode = 'v1_tts'
): string | null {
  const normalized = normalizeCustomTtsBaseUrl(baseUrl);
  if (!normalized) return null;
  if (apiMode === 'generate') {
    if (/\/generate$/i.test(normalized)) return normalized;
    const base = normalized.replace(/\/(v1\/tts|v1|tts)$/i, '');
    return `${base}/generate`;
  }
  if (/\/v1\/tts$/i.test(normalized)) return normalized;
  if (/\/v1$/i.test(normalized)) return `${normalized}/tts`;
  if (/\/tts$/i.test(normalized)) return `${normalized.replace(/\/tts$/i, '')}/v1/tts`;
  if (/\/generate$/i.test(normalized)) return normalized;
  return `${normalized}/v1/tts`;
}

export function resolveCustomTtsHealthBaseUrl(baseUrl: string): string | null {
  const normalized = normalizeCustomTtsBaseUrl(baseUrl);
  if (!normalized) return null;
  return normalized.replace(/\/(v1\/tts|v1|tts|generate)$/i, '');
}

export function maskSecretHint(secret: string): string {
  const trimmed = secret.trim();
  if (!trimmed) return '';
  if (trimmed.length <= 6) return '••••••';
  return `${trimmed.slice(0, 3)}••••${trimmed.slice(-3)}`;
}

export function buildCustomTtsHeaders(
  apiKey: string,
  apiMode: CustomTtsApiMode = 'v1_tts'
): Record<string, string> {
  const headers: Record<string, string> = {
    accept: '*/*',
    'Content-Type': 'application/json',
  };
  const key = apiKey.trim();
  if (key) {
    if (apiMode === 'generate') {
      headers['Authorization'] = `Bearer ${key}`;
    } else {
      headers['X-API-Key'] = key;
    }
  }
  return headers;
}

export function buildCustomTtsRequestBody(params: {
  text: string;
  lang?: string;
  voice?: string;
  normalize?: boolean;
  apiMode?: CustomTtsApiMode;
}): { text: string; lang?: string; voice?: string; normalize?: boolean } {
  if (params.apiMode === 'generate') {
    return {
      text: params.text.trim(),
    };
  }
  return {
    text: params.text.trim(),
    lang: (params.lang || 'hi').trim() || 'hi',
    voice: (params.voice || '').trim() || DEFAULT_MAYA_TTS_VOICE,
    normalize: params.normalize ?? true,
  };
}

export function splitTextIntoTtsChunks(text: string, maxChars = MAX_GENERATE_CHUNK_CHARS): string[] {
  const clean = text.trim();
  if (!clean) return [];
  if (clean.length <= maxChars) return [clean];

  const sentences = clean
    .split(/(?<=[।.?!\n])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const chunks: string[] = [];
  let current = '';

  const pushOversized = (segment: string) => {
    const words = segment.split(/\s+/).filter(Boolean);
    let line = '';
    for (const w of words) {
      if (w.length > maxChars) {
        if (line) {
          chunks.push(line);
          line = '';
        }
        for (let i = 0; i < w.length; i += maxChars) {
          chunks.push(w.slice(i, i + maxChars));
        }
      } else if (!line) {
        line = w;
      } else if (line.length + 1 + w.length <= maxChars) {
        line = `${line} ${w}`;
      } else {
        chunks.push(line);
        line = w;
      }
    }
    if (line) chunks.push(line);
  };

  for (const s of sentences) {
    if (s.length > maxChars) {
      if (current) {
        chunks.push(current);
        current = '';
      }
      pushOversized(s);
    } else if (!current) {
      current = s;
    } else if (current.length + 1 + s.length <= maxChars) {
      current = `${current} ${s}`;
    } else {
      chunks.push(current);
      current = s;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

/**
 * Normalizes currency symbols, percentage ranges, and dashes into natural spoken Hindi
 * so single-voice Hindi TTS models (e.g. my_hindi_voice) do not reverse "$7 बिलियन"
 * into "सात डॉलर बिलियन" or skip "से" in "10–12%".
 */
export function normalizeHindiTextForTts(text: string): string {
  let out = text.replace(/\s+/g, ' ').trim();
  if (!out) return out;

  // "$7 बिलियन" / "$64.8 billion" -> "7 बिलियन डॉलर"
  out = out.replace(
    /\$\s*(\d+(?:[.,]\d+)?)\s*(बिलियन|मिलियन|ट्रिलियन|करोड़|लाख|billion|million|trillion)(?![\p{L}\p{N}])/giu,
    (_m, num: string, unit: string) => {
      const unitMap: Record<string, string> = {
        billion: 'बिलियन',
        million: 'मिलियन',
        trillion: 'ट्रिलियन',
      };
      const hiUnit = unitMap[unit.toLowerCase()] || unit;
      return `${num} ${hiUnit} डॉलर`;
    }
  );
  // Standalone "$500" -> "500 डॉलर"
  out = out.replace(/\$\s*(\d+(?:[.,]\d+)?)/g, '$1 डॉलर');

  // "₹10,000 करोड़" -> "10,000 करोड़ रुपये"
  out = out.replace(
    /₹\s*(\d+(?:[.,]\d+)?)\s*(करोड़|लाख|हज़ार|हजार|अरब|बिलियन|मिलियन|crore|lakh|thousand)(?![\p{L}\p{N}])/giu,
    (_m, num: string, unit: string) => {
      const unitMap: Record<string, string> = {
        crore: 'करोड़',
        lakh: 'लाख',
        thousand: 'हज़ार',
      };
      const hiUnit = unitMap[unit.toLowerCase()] || unit;
      return `${num} ${hiUnit} रुपये`;
    }
  );
  // Standalone "₹10,000" -> "10,000 रुपये"
  out = out.replace(/₹\s*(\d+(?:[.,]\d+)?)/g, '$1 रुपये');

  // Percentage range "10–12%" / "10 - 12%" -> "10 से 12 प्रतिशत"
  out = out.replace(/(\d+(?:\.\d+)?)\s*[–—-]\s*(\d+(?:\.\d+)?)\s*%/g, '$1 से $2 प्रतिशत');
  // Single percentage "12%" -> "12 प्रतिशत"
  out = out.replace(/(\d+(?:\.\d+)?)\s*%/g, '$1 प्रतिशत');

  // Numeric range between Hindi years or numbers "1990–2008" -> "1990 से 2008"
  out = out.replace(/(\d{4})\s*[–—-]\s*(\d{4})/g, '$1 से $2');

  // Replace spaced em/en dashes with a clean pause comma
  out = out.replace(/\s+[–—]\s+/g, ', ');

  return out.replace(/\s+,/g, ',').replace(/,\s*,+/g, ', ').replace(/\s+/g, ' ').trim();
}

export function parseCustomTtsHealthPayload(
  rawBody: unknown,
  fallbackUrl: string
): { ok: boolean; serviceName: string; statusText: string; voice?: string } {
  if (!rawBody || typeof rawBody !== 'object') {
    return { ok: false, serviceName: 'Custom TTS API', statusText: `Unexpected response from ${fallbackUrl}` };
  }
  const obj = rawBody as Record<string, unknown>;
  const voice = typeof obj.voice === 'string' && obj.voice.trim() ? obj.voice.trim() : undefined;
  const serviceName =
    (typeof obj.service === 'string' && obj.service.trim()) ||
    (typeof obj.model === 'string' && obj.model.trim()) ||
    (voice ? `Hindi Voice API (${voice})` : 'Custom TTS API');
  const rawStatus = typeof obj.status === 'string' ? obj.status.trim().toLowerCase() : '';
  const hasLoadedFlag = typeof obj.loaded === 'boolean' || typeof obj.model_loaded === 'boolean';
  const loadedOk = obj.loaded !== false && obj.model_loaded !== false;
  const statusOk = ['online', 'ok', 'healthy', 'ready', 'running'].includes(rawStatus);
  const ok = obj.modelDirExists !== false && loadedOk && (statusOk || hasLoadedFlag || obj.modelDirExists === true);
  const statusText = ok
    ? `${serviceName} is ${rawStatus || 'online'}`
    : `${serviceName} reported status: ${rawStatus || 'unavailable'}`;
  return { ok, serviceName, statusText, voice };
}

export function isWavAudioBuffer(buf: Buffer): boolean {
  return (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WAVE'
  );
}

export function detectCustomAudioExtension(buf: Buffer, contentType: string): string {
  if (isWavAudioBuffer(buf)) return '.wav';
  const ct = contentType.toLowerCase();
  if (buf.length >= 3 && buf.subarray(0, 3).toString('ascii') === 'ID3') return '.mp3';
  if (buf.length >= 2 && buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0) return '.mp3';
  if (ct.includes('mpeg') || ct.includes('mp3')) return '.mp3';
  if (buf.length >= 4 && buf.subarray(0, 4).toString('ascii') === 'OggS') return '.ogg';
  if (ct.includes('ogg')) return '.ogg';
  if (buf.length >= 4 && buf.subarray(0, 4).toString('ascii') === 'fLaC') return '.flac';
  if (ct.includes('flac')) return '.flac';
  if (buf.length >= 8 && buf.subarray(4, 8).toString('ascii') === 'ftyp') return '.m4a';
  if (ct.includes('mp4') || ct.includes('m4a') || ct.includes('aac')) return '.m4a';
  return '.audio';
}

export function extractAudioPayloadFromJson(
  payload: Record<string, unknown>,
  contentTypeHint = ''
): { buffer?: Buffer; remoteAudioPath?: string; contentType: string } {
  if (typeof payload.error === 'string' && payload.error.trim()) {
    throw new Error(`TTS API error: ${payload.error.trim()}`);
  }
  if (typeof payload.detail === 'string' && payload.detail.trim() && !payload.audio && !payload.data) {
    throw new Error(`TTS API error: ${payload.detail.trim()}`);
  }

  const candidateFields = [
    payload.audio,
    payload.audio_base64,
    payload.audioBase64,
    payload.wav_base64,
    payload.wavBase64,
    payload.wav,
    payload.file,
    payload.data,
  ];
  const rawStr = candidateFields.find((v): v is string => typeof v === 'string' && v.trim().length > 0);
  if (rawStr) {
    const trimmed = rawStr.trim();
    const dataUrlMatch = /^data:([^;,]+);base64,(.+)$/i.exec(trimmed);
    if (dataUrlMatch) {
      return {
        buffer: Buffer.from(dataUrlMatch[2], 'base64'),
        contentType: dataUrlMatch[1].toLowerCase(),
      };
    }
    return {
      buffer: Buffer.from(trimmed, 'base64'),
      contentType: contentTypeHint,
    };
  }

  const remotePath = [payload.audio_url, payload.audioUrl, payload.url, payload.download_url].find(
    (v): v is string => typeof v === 'string' && v.trim().length > 0
  );
  if (remotePath) {
    return { remoteAudioPath: remotePath.trim(), contentType: contentTypeHint };
  }

  throw new Error('TTS API JSON response did not include audio data or an audio URL.');
}

function readEnvClean(key: string): string {
  return (process.env[key] || '').trim().replace(/^(['"])(.*)\1$/, '$2').trim();
}

export async function getEffectiveCustomTtsConfig(db?: AppDb | null): Promise<EffectiveCustomTtsConfig> {
  const envUrl =
    normalizeCustomTtsBaseUrl(readEnvClean('MAYA_TTS_URL')) ||
    normalizeCustomTtsBaseUrl(readEnvClean('MITHI_TTS_URL')) ||
    '';
  const envKey = readEnvClean('MAYA_TTS_API_KEY') || readEnvClean('MITHI_TTS_API_KEY') || '';
  const envModeRaw = readEnvClean('MAYA_TTS_API_MODE').toLowerCase();
  const envMode: CustomTtsApiMode = envModeRaw === 'v1_tts' ? 'v1_tts' : 'generate';
  const envFallbackRaw = readEnvClean('MAYA_TTS_ALLOW_FALLBACK').toLowerCase();
  const envFallback = envFallbackRaw === 'true' || envFallbackRaw === '1';

  let dbUrl = '';
  let dbKey = '';
  let dbApiMode: CustomTtsApiMode | undefined;
  let dbAllowFallback: boolean | undefined;

  if (db) {
    try {
      const row = await db.get<{ value: string }>(`SELECT value FROM app_settings WHERE key = 'voice' LIMIT 1`);
      if (row?.value) {
        const parsed = JSON.parse(row.value) as Record<string, unknown>;
        if (typeof parsed.customTtsUrl === 'string') {
          dbUrl = normalizeCustomTtsBaseUrl(parsed.customTtsUrl) || '';
        }
        if (parsed.customTtsApiMode === 'generate' || parsed.customTtsApiMode === 'v1_tts') {
          dbApiMode = parsed.customTtsApiMode;
        }
        if (typeof parsed.allowFallbackToDefault === 'boolean') {
          dbAllowFallback = parsed.allowFallbackToDefault;
        }
        if (typeof parsed.customTtsApiKeyEncrypted === 'string' && parsed.customTtsApiKeyEncrypted.trim()) {
          try {
            const dec = decryptCredentialPayload(parsed.customTtsApiKeyEncrypted);
            if (typeof dec.apiKey === 'string') dbKey = dec.apiKey.trim();
          } catch {
            // Ephemeral key rotated across server restarts — ignore stale ciphertext
          }
        }
      }
    } catch {
      // Ignore DB lookup issues and fall back cleanly
    }
  }

  const resolvedUrl = dbUrl || envUrl || DEFAULT_MAYA_TTS_URL;
  const resolvedKey = dbKey || envKey;
  const resolvedMode: CustomTtsApiMode =
    dbApiMode || (resolvedUrl && /\/v1\/tts$/i.test(resolvedUrl) ? 'v1_tts' : envMode);
  const resolvedFallback = dbAllowFallback ?? envFallback;
  const source: EffectiveCustomTtsConfig['source'] =
    dbUrl || dbKey || dbApiMode !== undefined || dbAllowFallback !== undefined
      ? 'database'
      : envUrl || envKey
        ? 'env'
        : 'default';

  return {
    url: resolvedUrl,
    apiKey: resolvedKey,
    hasApiKey: Boolean(resolvedKey),
    maskedKeyHint: maskSecretHint(resolvedKey),
    apiMode: resolvedMode,
    allowFallbackToDefault: resolvedFallback,
    source,
  };
}

export async function saveCustomTtsConfig(
  db: AppDb,
  params: {
    url?: string;
    apiKey?: string;
    clearApiKey?: boolean;
    apiMode?: CustomTtsApiMode;
    allowFallbackToDefault?: boolean;
  }
): Promise<EffectiveCustomTtsConfig> {
  const row = await db.get<{ value: string }>(`SELECT value FROM app_settings WHERE key = 'voice' LIMIT 1`);
  let existing: Record<string, unknown> = {};
  if (row?.value) {
    try {
      existing = JSON.parse(row.value) as Record<string, unknown>;
    } catch {
      existing = {};
    }
  }

  const nextSettings: Record<string, unknown> = {
    ...existing,
  };

  if (typeof params.url === 'string') {
    const trimmedUrl = params.url.trim();
    if (!trimmedUrl) {
      nextSettings.customTtsUrl = '';
    } else {
      const rawNormalizedUrl = normalizeCustomTtsBaseUrl(trimmedUrl);
      if (!rawNormalizedUrl) {
        throw new Error('Invalid TTS API URL. Must start with http:// or https://');
      }
      nextSettings.customTtsUrl = rawNormalizedUrl.replace(/\/(v1\/tts|v1|tts|generate)$/i, '');
    }
  }

  if (params.apiMode === 'generate' || params.apiMode === 'v1_tts') {
    nextSettings.customTtsApiMode = params.apiMode;
  }

  if (typeof params.allowFallbackToDefault === 'boolean') {
    nextSettings.allowFallbackToDefault = params.allowFallbackToDefault;
  }

  if (params.clearApiKey) {
    delete nextSettings.customTtsApiKeyEncrypted;
  } else if (typeof params.apiKey === 'string' && params.apiKey.trim().length > 0) {
    nextSettings.customTtsApiKeyEncrypted = encryptCredentialPayload({ apiKey: params.apiKey.trim() });
  }

  await db.run(
    `INSERT INTO app_settings (key, value, updated_at) VALUES ('voice', ?, NOW())
     ON CONFLICT(key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
    JSON.stringify(nextSettings)
  );

  return getEffectiveCustomTtsConfig(db);
}

export async function probeCustomTtsHealth(
  baseUrl: string,
  apiKey = '',
  timeoutMs = 5000,
  apiMode: CustomTtsApiMode = 'generate'
): Promise<CustomTtsHealthStatus> {
  if (!baseUrl || !baseUrl.trim()) {
    return {
      reachable: false,
      ok: false,
      serviceName: 'Custom TTS API',
      statusText: 'TTS API URL is not configured yet.',
      endpoint: '',
      httpStatus: null,
    };
  }

  const cleanUrl = resolveCustomTtsHealthBaseUrl(baseUrl);
  if (!cleanUrl) {
    return {
      reachable: false,
      ok: false,
      serviceName: 'Custom TTS API',
      statusText: 'Invalid URL',
      endpoint: baseUrl,
      httpStatus: null,
    };
  }

  const headers: Record<string, string> = { accept: '*/*' };
  const trimmedKey = apiKey.trim();
  if (trimmedKey) {
    if (apiMode === 'generate') {
      headers['Authorization'] = `Bearer ${trimmedKey}`;
    } else {
      headers['X-API-Key'] = trimmedKey;
    }
  }

  let lastHttpStatus: number | null = null;
  for (const probePath of ['/health', '/']) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(`${cleanUrl}${probePath}`, { headers, signal: controller.signal });
      lastHttpStatus = res.status;
      if (res.ok) {
        const ct = (res.headers.get('content-type') || '').toLowerCase();
        if (ct.includes('application/json')) {
          const json = await res.json().catch(() => null);
          const parsed = parseCustomTtsHealthPayload(json, cleanUrl);
          return {
            reachable: true,
            ok: parsed.ok,
            serviceName: parsed.serviceName,
            statusText: parsed.statusText,
            endpoint: `${cleanUrl}${probePath}`,
            httpStatus: res.status,
            voice: parsed.voice,
          };
        }
        return {
          reachable: true,
          ok: true,
          serviceName: 'Custom TTS API',
          statusText: `Reachable at ${cleanUrl}${probePath} (HTTP ${res.status})`,
          endpoint: `${cleanUrl}${probePath}`,
          httpStatus: res.status,
        };
      }
    } catch {
      // Try next probe path
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    reachable: lastHttpStatus !== null,
    ok: false,
    serviceName: 'Custom TTS API',
    statusText:
      lastHttpStatus !== null
        ? `Health check failed at ${cleanUrl}/health (HTTP ${lastHttpStatus})`
        : `Could not reach ${cleanUrl}/health or ${cleanUrl}/`,
    endpoint: `${cleanUrl}/health`,
    httpStatus: lastHttpStatus,
  };
}

export async function verifyCustomTtsReadyForRender(
  db: AppDb | null,
  preferredProvider: string | undefined
): Promise<CustomTtsRenderCheckResult> {
  const cfg = await getEffectiveCustomTtsConfig(db);
  const required = preferredProvider === 'maya2_tts' || preferredProvider === 'mithi_v2_flash';
  if (!required) {
    return { ok: true, required: false, fallbackAllowed: cfg.allowFallbackToDefault, config: cfg };
  }

  if (!cfg.url) {
    const baseMsg = 'Hindi TTS API URL is not configured in Settings → Voice.';
    return {
      ok: false,
      required: true,
      fallbackAllowed: cfg.allowFallbackToDefault,
      error: cfg.allowFallbackToDefault
        ? undefined
        : `${baseMsg} Stopped because fallback to default voice is disabled.`,
      warning: cfg.allowFallbackToDefault
        ? `${baseMsg} Fallback to default free Hindi TTS is enabled.`
        : undefined,
      config: cfg,
    };
  }

  if (cfg.apiMode === 'generate' && !cfg.apiKey) {
    const baseMsg = 'Hindi TTS API key is not configured in Settings → Voice.';
    return {
      ok: false,
      required: true,
      fallbackAllowed: cfg.allowFallbackToDefault,
      error: cfg.allowFallbackToDefault
        ? undefined
        : `${baseMsg} Stopped because fallback to default voice is disabled.`,
      warning: cfg.allowFallbackToDefault
        ? `${baseMsg} Fallback to default free Hindi TTS is enabled.`
        : undefined,
      config: cfg,
    };
  }

  const health = await probeCustomTtsHealth(cfg.url, cfg.apiKey, 6000, cfg.apiMode);
  if (!health.ok) {
    const baseMsg = `Hindi TTS API health check failed (${health.statusText}).`;
    return {
      ok: false,
      required: true,
      fallbackAllowed: cfg.allowFallbackToDefault,
      error: cfg.allowFallbackToDefault
        ? undefined
        : `${baseMsg} Video render stopped because fallback to default voice is disabled in Settings → Voice.`,
      warning: cfg.allowFallbackToDefault
        ? `${baseMsg} Falling back to default free Hindi TTS because fallback is enabled.`
        : undefined,
      health,
      config: cfg,
    };
  }

  return {
    ok: true,
    required: true,
    fallbackAllowed: cfg.allowFallbackToDefault,
    health,
    config: cfg,
  };
}

async function synthesizeSingleCustomTtsRequest(params: {
  ttsEndpoint: string;
  healthBaseUrl: string;
  headers: Record<string, string>;
  reqBody: { text: string; lang?: string; voice?: string; normalize?: boolean };
  apiKey: string;
  apiMode: CustomTtsApiMode;
  outWavPath: string;
  timeoutMs: number;
}): Promise<{ serviceName: string; byteLength: number; voiceUsed: string; endpoint: string }> {
  const maxAttempts = 3;
  let lastErr: Error | null = null;
  const serviceLabel = params.apiMode === 'generate' ? 'Custom Hindi TTS API' : 'Maya2 Hindi TTS API';

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), params.timeoutMs);
    let tmpInputPath: string | null = null;
    let httpStatus: number | null = null;

    try {
      const response = await fetch(params.ttsEndpoint, {
        method: 'POST',
        headers: params.headers,
        body: JSON.stringify(params.reqBody),
        signal: controller.signal,
      });
      httpStatus = response.status;

      if (response.status === 401 || response.status === 403) {
        const err = new Error(
          params.apiKey
            ? `${serviceLabel} (${params.ttsEndpoint}) returned ${response.status} Unauthorized — check your API key in Settings → Voice.`
            : `${serviceLabel} (${params.ttsEndpoint}) returned ${response.status} Unauthorized — enter your API key in Settings → Voice.`
        );
        (err as Error & { statusCode?: number }).statusCode = response.status;
        throw err;
      }

      if (!response.ok) {
        const errText = await response.text().catch(() => '');
        const err = new Error(
          `${serviceLabel} (${params.ttsEndpoint}) returned HTTP ${response.status}${errText ? `: ${errText.slice(0, 200)}` : ''}`
        );
        (err as Error & { statusCode?: number }).statusCode = response.status >= 500 ? 424 : response.status;
        throw err;
      }

      const contentType = (response.headers.get('content-type') || '').toLowerCase();
      let audioBuf: Buffer;
      let hintedContentType = contentType;

      if (contentType.includes('application/json')) {
        const json = (await response.json().catch(() => null)) as Record<string, unknown> | null;
        if (!json) {
          throw new Error('Custom TTS API returned invalid JSON.');
        }
        const extracted = extractAudioPayloadFromJson(json, contentType);
        hintedContentType = extracted.contentType;
        if (extracted.buffer) {
          audioBuf = extracted.buffer;
        } else if (extracted.remoteAudioPath) {
          const target = extracted.remoteAudioPath.startsWith('http')
            ? new URL(extracted.remoteAudioPath)
            : new URL(extracted.remoteAudioPath, `${params.healthBaseUrl}/`);
          if (target.origin !== new URL(params.ttsEndpoint).origin) {
            throw new Error('Refusing off-origin audio URL returned by TTS API.');
          }
          const dlRes = await fetch(target.toString(), { headers: params.headers, signal: controller.signal });
          if (!dlRes.ok) {
            const dlErr = new Error(`Failed downloading TTS audio (${dlRes.status}) from ${target.pathname}`);
            (dlErr as Error & { statusCode?: number }).statusCode = dlRes.status >= 500 ? 424 : dlRes.status;
            throw dlErr;
          }
          hintedContentType = (dlRes.headers.get('content-type') || '').toLowerCase();
          audioBuf = Buffer.from(await dlRes.arrayBuffer());
        } else {
          throw new Error('Custom TTS API returned neither inline audio nor audio URL.');
        }
      } else {
        audioBuf = Buffer.from(await response.arrayBuffer());
      }

      if (audioBuf.length < 256) {
        const err = new Error('Custom TTS API returned an empty or truncated audio payload.');
        (err as Error & { statusCode?: number }).statusCode = 424;
        throw err;
      }

      if (isWavAudioBuffer(audioBuf)) {
        fs.writeFileSync(params.outWavPath, audioBuf);
      } else {
        const ext = detectCustomAudioExtension(audioBuf, hintedContentType);
        tmpInputPath = `${params.outWavPath}.custom_in${ext}`;
        fs.writeFileSync(tmpInputPath, audioBuf);
        await execFileAsync('ffmpeg', ['-y', '-v', 'error', '-i', tmpInputPath, '-ar', '48000', '-ac', '2', params.outWavPath]);
      }

      return {
        serviceName: serviceLabel,
        byteLength: audioBuf.length,
        voiceUsed: params.reqBody.voice || 'custom_hindi_voice',
        endpoint: params.ttsEndpoint,
      };
    } catch (err) {
      let wrapped: Error & { statusCode?: number };
      if (err instanceof Error && err.name === 'AbortError') {
        wrapped = new Error(`${serviceLabel} request to ${params.ttsEndpoint} timed out after ${params.timeoutMs}ms.`);
        wrapped.statusCode = 424;
      } else if (err instanceof Error) {
        wrapped = err as Error & { statusCode?: number };
        if (!wrapped.statusCode && isRetryableTtsError(wrapped, httpStatus)) {
          wrapped.statusCode = 424;
        }
      } else {
        wrapped = new Error(String(err));
      }
      lastErr = wrapped;

      if (attempt < maxAttempts && isRetryableTtsError(wrapped, httpStatus)) {
        await new Promise((resolve) => setTimeout(resolve, 600 * attempt));
        continue;
      }
      throw wrapped;
    } finally {
      clearTimeout(timer);
      if (tmpInputPath && fs.existsSync(tmpInputPath)) {
        try {
          fs.unlinkSync(tmpInputPath);
        } catch {
          // ignore cleanup
        }
      }
    }
  }

  throw lastErr || new Error(`${serviceLabel} request failed.`);
}

export async function synthesizeViaCustomTtsApi(params: {
  baseUrl: string;
  apiKey?: string;
  apiMode?: CustomTtsApiMode;
  text: string;
  lang?: string;
  voice?: string;
  normalize?: boolean;
  outWavPath: string;
  timeoutMs?: number;
}): Promise<{ serviceName: string; byteLength: number; voiceUsed: string; endpoint: string }> {
  const effectiveMode: CustomTtsApiMode =
    params.apiMode || (/\/v1\/tts$/i.test(params.baseUrl.trim()) ? 'v1_tts' : 'generate');
  const ttsEndpoint = resolveCustomTtsEndpoint(params.baseUrl, effectiveMode);
  const healthBaseUrl = resolveCustomTtsHealthBaseUrl(params.baseUrl);
  if (!ttsEndpoint || !healthBaseUrl) {
    const err = new Error('Custom TTS API URL is missing or invalid. Configure it in Settings → Voice.');
    (err as Error & { statusCode?: number }).statusCode = 424;
    throw err;
  }

  const rawTrimmedText = params.text.trim();
  if (!rawTrimmedText) {
    throw new Error('Cannot synthesize empty text.');
  }
  const effectiveLang = params.lang || 'hi';
  const shouldNormalizeHindi =
    (params.normalize ?? true) &&
    (effectiveLang.toLowerCase().startsWith('hi') || /[\u0900-\u097F]/.test(rawTrimmedText));
  const trimmedText = shouldNormalizeHindi ? normalizeHindiTextForTts(rawTrimmedText) : rawTrimmedText;

  const apiKey = (params.apiKey || '').trim();
  if (effectiveMode === 'generate' && !apiKey) {
    const err = new Error('Custom Hindi TTS API key is missing. Add your API key in Settings → Voice.');
    (err as Error & { statusCode?: number }).statusCode = 401;
    throw err;
  }

  const timeoutMs = Math.max(4000, Math.min(120_000, params.timeoutMs ?? config.mithiTtsTimeoutMs ?? 45_000));
  const headers = buildCustomTtsHeaders(apiKey, effectiveMode);

  const chunks =
    effectiveMode === 'generate' && trimmedText.length > MAX_GENERATE_CHUNK_CHARS
      ? splitTextIntoTtsChunks(trimmedText, MAX_GENERATE_CHUNK_CHARS)
      : [trimmedText];

  if (chunks.length === 1) {
    const reqBody = buildCustomTtsRequestBody({
      text: chunks[0],
      lang: params.lang || 'hi',
      voice: params.voice,
      normalize: params.normalize ?? true,
      apiMode: effectiveMode,
    });
    return synthesizeSingleCustomTtsRequest({
      ttsEndpoint,
      healthBaseUrl,
      headers,
      reqBody,
      apiKey,
      apiMode: effectiveMode,
      outWavPath: params.outWavPath,
      timeoutMs,
    });
  }

  // Long script chunking for FastAPI /generate (3000-char limit per request)
  const chunkFiles: string[] = [];
  const concatListPath = `${params.outWavPath}.chunks.txt`;
  let totalBytes = 0;
  let lastServiceName = 'Custom Hindi TTS API';
  let lastVoiceUsed = 'custom_hindi_voice';
  try {
    for (let i = 0; i < chunks.length; i++) {
      const rawChunk = `${params.outWavPath}.chunk_${i}.raw.wav`;
      const normChunk = `${params.outWavPath}.chunk_${i}.norm.wav`;
      const chunkRes = await synthesizeSingleCustomTtsRequest({
        ttsEndpoint,
        healthBaseUrl,
        headers,
        reqBody: buildCustomTtsRequestBody({
          text: chunks[i],
          lang: params.lang || 'hi',
          voice: params.voice,
          normalize: params.normalize ?? true,
          apiMode: effectiveMode,
        }),
        apiKey,
        apiMode: effectiveMode,
        outWavPath: rawChunk,
        timeoutMs,
      });
      await execFileAsync('ffmpeg', ['-y', '-v', 'error', '-i', rawChunk, '-ar', '48000', '-ac', '2', normChunk]);
      try { fs.unlinkSync(rawChunk); } catch { /* ignore */ }
      chunkFiles.push(normChunk);
      totalBytes += chunkRes.byteLength;
      lastServiceName = chunkRes.serviceName;
      lastVoiceUsed = chunkRes.voiceUsed;
    }

    fs.writeFileSync(
      concatListPath,
      chunkFiles.map((f) => `file '${f.replace(/'/g, "'\\''")}'`).join('\n'),
      'utf-8'
    );
    await execFileAsync('ffmpeg', [
      '-y',
      '-v',
      'error',
      '-f',
      'concat',
      '-safe',
      '0',
      '-i',
      concatListPath,
      '-c',
      'copy',
      params.outWavPath,
    ]);

    return {
      serviceName: lastServiceName,
      byteLength: totalBytes,
      voiceUsed: lastVoiceUsed,
      endpoint: ttsEndpoint,
    };
  } finally {
    for (const f of chunkFiles) {
      try { if (fs.existsSync(f)) fs.unlinkSync(f); } catch { /* ignore */ }
    }
    try { if (fs.existsSync(concatListPath)) fs.unlinkSync(concatListPath); } catch { /* ignore */ }
  }
}
