import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Check,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Save,
  Trash2,
  Wifi,
} from 'lucide-react';
import { apiFetch } from '../services/api';

export type FluxAuthHeaderMode = 'auto' | 'bearer' | 'x_api_key' | 'none';
export type FluxSamplerMode = 'euler' | 'dpmpp_2m' | 'heun' | 'ddim' | 'uni_pc';
export type FluxSchedulerMode = 'simple' | 'karras' | 'exponential' | 'sgm_uniform' | 'normal' | 'beta';

export interface PublicFluxConfig {
  url: string;
  hasApiKey: boolean;
  maskedKeyHint: string;
  authHeaderMode: FluxAuthHeaderMode;
  source: 'database' | 'env' | 'default';
  defaultWidthLandscape?: number;
  defaultHeightLandscape?: number;
  defaultWidthPortrait?: number;
  defaultHeightPortrait?: number;
  defaultSteps?: number;
  defaultCfg?: number;
  defaultSampler?: FluxSamplerMode;
  defaultScheduler?: FluxSchedulerMode;
  defaultStylePreset?: string;
}

const FLUX_RES_PRESETS = [
  { id: '1344x768', label: '1344×768 HD Crisp (Recommended)', lw: 1344, lh: 768, pw: 768, ph: 1344 },
  { id: '1280x720', label: '1280×720 Standard HD', lw: 1280, lh: 720, pw: 720, ph: 1280 },
  { id: '1408x792', label: '1408×792 Ultra Detailed', lw: 1408, lh: 792, pw: 792, ph: 1408 },
  { id: '1024x576', label: '1024×576 Fast Draft', lw: 1024, lh: 576, pw: 576, ph: 1024 },
] as const;

const FLUX_STYLE_PRESETS = [
  'Cinematic 35mm film',
  'Editorial fashion',
  'Hyperrealistic studio portrait',
  'Dark fantasy gothic',
  'Cyberpunk neon',
  'None (raw prompt)',
] as const;

export interface FluxProbeResult {
  reachable: boolean;
  ok: boolean;
  gradioVersion: string | null;
  apiPrefix: string;
  hasGenerateT2i: boolean;
  endpoints: string[];
  latencyMs: number;
  statusText: string;
  httpStatus: number | null;
}

interface FluxApiConfigPanelProps {
  compact?: boolean;
  showTestLabLink?: boolean;
  onProbeResult?: (probe: FluxProbeResult) => void;
  onNotice?: (kind: 'ok' | 'err', message: string) => void;
}

export const FluxApiConfigPanel: React.FC<FluxApiConfigPanelProps> = ({
  compact = false,
  showTestLabLink = true,
  onProbeResult,
  onNotice,
}) => {
  const queryClient = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ['flux-test-config'],
    queryFn: () => apiFetch<{ config: PublicFluxConfig }>('/flux-test/config'),
    staleTime: 0,
    refetchOnMount: 'always',
  });

  const activeConfig = data?.config;
  const [urlInput, setUrlInput] = useState('');
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [showApiKey, setShowApiKey] = useState(false);
  const [authHeaderMode, setAuthHeaderMode] = useState<FluxAuthHeaderMode>('auto');
  const [resPresetId, setResPresetId] = useState<string>('1344x768');
  const [stepsInput, setStepsInput] = useState<number>(14);
  const [cfgInput, setCfgInput] = useState<number>(1.0);
  const [samplerInput, setSamplerInput] = useState<FluxSamplerMode>('euler');
  const [schedulerInput, setSchedulerInput] = useState<FluxSchedulerMode>('simple');
  const [stylePresetInput, setStylePresetInput] = useState<string>('Cinematic 35mm film');
  const [probeResult, setProbeResult] = useState<FluxProbeResult | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; message: string } | null>(null);

  useEffect(() => {
    if (activeConfig) {
      setUrlInput(activeConfig.url || '');
      setAuthHeaderMode(activeConfig.authHeaderMode || 'auto');
      const lw = activeConfig.defaultWidthLandscape || 1344;
      const lh = activeConfig.defaultHeightLandscape || 768;
      const matchedPreset = FLUX_RES_PRESETS.find((p) => p.lw === lw && p.lh === lh);
      setResPresetId(matchedPreset ? matchedPreset.id : '1344x768');
      setStepsInput(activeConfig.defaultSteps ?? 14);
      setCfgInput(activeConfig.defaultCfg ?? 1.0);
      setSamplerInput(activeConfig.defaultSampler || 'euler');
      setSchedulerInput(activeConfig.defaultScheduler || 'simple');
      setStylePresetInput(activeConfig.defaultStylePreset || 'Cinematic 35mm film');
    }
  }, [activeConfig]);

  const probeMut = useMutation({
    mutationFn: () =>
      apiFetch<{ probe: FluxProbeResult }>('/flux-test/probe', {
        method: 'POST',
        body: JSON.stringify({
          url: urlInput.trim() || undefined,
          apiKey: apiKeyInput.trim() || undefined,
          authHeaderMode,
        }),
      }),
    onSuccess: (res) => {
      setProbeResult(res.probe);
      const kind = res.probe.ok ? 'ok' : 'err';
      setFeedback({ kind, message: `${res.probe.statusText} (${res.probe.latencyMs} ms)` });
      onProbeResult?.(res.probe);
      onNotice?.(kind, res.probe.statusText);
    },
    onError: (err) => {
      const msg = err instanceof Error ? err.message : 'Connection test failed.';
      setFeedback({ kind: 'err', message: msg });
      onNotice?.('err', msg);
    },
  });

  const saveMut = useMutation({
    mutationFn: (clearKey: boolean) => {
      const chosenRes = FLUX_RES_PRESETS.find((p) => p.id === resPresetId) || FLUX_RES_PRESETS[0];
      return apiFetch<{ config: PublicFluxConfig }>('/flux-test/config', {
        method: 'PUT',
        body: JSON.stringify({
          ...(urlInput.trim() ? { url: urlInput.trim() } : {}),
          apiKey: clearKey ? undefined : apiKeyInput.trim() || undefined,
          clearApiKey: clearKey,
          authHeaderMode,
          defaultWidthLandscape: chosenRes.lw,
          defaultHeightLandscape: chosenRes.lh,
          defaultWidthPortrait: chosenRes.pw,
          defaultHeightPortrait: chosenRes.ph,
          defaultSteps: Math.max(1, Math.min(50, Math.round(Number(stepsInput) || 14))),
          defaultCfg: Math.max(0.5, Math.min(20, Number(cfgInput) || 1.0)),
          defaultSampler: samplerInput,
          defaultScheduler: schedulerInput,
          defaultStylePreset: stylePresetInput,
        }),
      });
    },
    onSuccess: (res, clearKey) => {
      setApiKeyInput('');
      queryClient.setQueryData(['flux-test-config'], res);
      queryClient.invalidateQueries({ queryKey: ['flux-test-config'] });
      const msg = clearKey
        ? 'Cleared saved image generation API key.'
        : `Saved FLUX.3 Klein API & HD Quality defaults (${res.config.defaultWidthLandscape}×${res.config.defaultHeightLandscape}, ${res.config.defaultSteps} steps).`;
      setFeedback({ kind: 'ok', message: msg });
      onNotice?.('ok', msg);
    },
    onError: (err) => {
      const msg = err instanceof Error ? err.message : 'Could not save image API settings.';
      setFeedback({ kind: 'err', message: msg });
      onNotice?.('err', msg);
    },
  });

  const hasUrl = Boolean(activeConfig?.url?.trim());
  const badgeTone = !hasUrl
    ? 'bg-red-50 border-red-300 text-red-800'
    : probeResult
      ? probeResult.ok
        ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
        : 'bg-red-50 border-red-300 text-red-800'
      : 'bg-amber-50 border-amber-300 text-amber-900';

  const badgeLabel = isLoading
    ? 'Checking...'
    : !hasUrl
      ? 'Missing URL'
      : probeResult
        ? probeResult.ok
          ? `Online · ${probeResult.latencyMs} ms`
          : 'Offline / Check API'
        : activeConfig?.hasApiKey
          ? 'Configured · Key Saved'
          : 'Configured · No Key';

  return (
    <div
      className={`rounded-lg bg-[#FFFBF2] border border-[#C6A45B]/50 ${compact ? 'p-3 space-y-2.5' : 'p-4 space-y-3'}`}
      data-testid="flux-api-config-panel"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="space-y-0.5">
          <div className="text-xs font-bold text-[#7A5615]">
            Image Generation API (<span className="font-mono">FLUX.3 Klein · Kaggle Gradio</span>)
          </div>
          <div className="text-[11px] text-[#6E6557]">
            {activeConfig?.source ? `Source: ${activeConfig.source}` : 'Enter your Gradio URL and optional API key below'}
            {activeConfig?.hasApiKey
              ? ` · API key saved (${activeConfig.maskedKeyHint})`
              : ' · API key not set (optional for open Gradio links)'}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className={`px-2 py-0.5 rounded text-[10px] font-semibold border ${badgeTone}`}>
            {badgeLabel}
          </span>
          <button
            type="button"
            disabled={probeMut.isPending || !urlInput.trim()}
            onClick={() => probeMut.mutate()}
            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-white border border-[#C6A45B]/40 text-[10px] font-semibold text-[#1C1915] hover:bg-[#EFE9DC] disabled:opacity-50"
          >
            {probeMut.isPending ? (
              <Loader2 className="h-3 w-3 animate-spin" />
            ) : (
              <Wifi className="h-3 w-3" />
            )}
            <span>Test Connection</span>
          </button>
          {showTestLabLink && (
            <Link
              to="/flux-test"
              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-white border border-[#C6A45B]/40 text-[10px] font-semibold text-[#7A5615] hover:bg-[#EFE9DC]"
            >
              <span>Image Test Lab</span>
              <ExternalLink className="h-3 w-3" />
            </Link>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
        <label className="space-y-1">
          <span className="text-[10px] font-semibold text-[#6E6557]">Gradio Public Endpoint URL</span>
          <input
            type="url"
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            placeholder="https://your-session.gradio.live"
            className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-[#C6A45B]/40 text-[11px] font-mono text-[#1C1915]"
          />
        </label>

        <label className="space-y-1">
          <span className="text-[10px] font-semibold text-[#6E6557] inline-flex items-center gap-1">
            <KeyRound className="h-3 w-3 text-[#7A5615]" />
            <span>API Key (Optional Server Secret)</span>
          </span>
          <div className="relative">
            <input
              type={showApiKey ? 'text' : 'password'}
              value={apiKeyInput}
              onChange={(e) => setApiKeyInput(e.target.value)}
              placeholder={
                activeConfig?.hasApiKey
                  ? `Saved (${activeConfig.maskedKeyHint}) — enter to replace`
                  : 'Enter Bearer / Gradio API key'
              }
              autoComplete="new-password"
              className="w-full pl-2.5 pr-8 py-1.5 rounded-lg bg-white border border-[#C6A45B]/40 text-[11px] font-mono text-[#1C1915]"
            />
            <button
              type="button"
              onClick={() => setShowApiKey((v) => !v)}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-[#6E6557] hover:text-[#1C1915]"
              aria-label={showApiKey ? 'Hide image API key' : 'Show image API key'}
            >
              {showApiKey ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
            </button>
          </div>
        </label>

        <label className="space-y-1">
          <span className="text-[10px] font-semibold text-[#6E6557]">Auth Header Format</span>
          <select
            value={authHeaderMode}
            onChange={(e) => setAuthHeaderMode(e.target.value as FluxAuthHeaderMode)}
            className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-[#C6A45B]/40 text-[11px] font-semibold text-[#1C1915]"
          >
            <option value="auto">Auto (Bearer + X-API-Key)</option>
            <option value="bearer">Authorization: Bearer</option>
            <option value="x_api_key">X-API-Key</option>
            <option value="none">No Auth Header</option>
          </select>
        </label>
      </div>

      {/* Default HD Quality Settings for All Story Batch & Thumbnail Generations */}
      <div className="pt-2 border-t border-[#C6A45B]/30 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#7A5615]">
            Default Scene Image Quality (Applied to Studio &amp; Batch Queue)
          </span>
          <span className="text-[10px] text-[#6E6557]">
            Higher steps (12–16) &amp; 1344×768 eliminate blurry low-detail renders
          </span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
          <label className="space-y-1 sm:col-span-2">
            <span className="text-[10px] font-semibold text-[#6E6557]">Resolution Preset</span>
            <select
              value={resPresetId}
              onChange={(e) => setResPresetId(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-[#C6A45B]/40 text-[11px] font-semibold text-[#1C1915]"
            >
              {FLUX_RES_PRESETS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1">
            <span className="text-[10px] font-semibold text-[#6E6557]">Steps (Rec: 14)</span>
            <input
              type="number"
              min={1}
              max={50}
              value={stepsInput}
              onChange={(e) => setStepsInput(Number(e.target.value))}
              className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-[#C6A45B]/40 text-[11px] font-mono text-[#1C1915] tabular-nums"
            />
          </label>

          <label className="space-y-1">
            <span className="text-[10px] font-semibold text-[#6E6557]">CFG (Rec: 1.0)</span>
            <input
              type="number"
              min={0.5}
              max={20}
              step={0.5}
              value={cfgInput}
              onChange={(e) => setCfgInput(Number(e.target.value))}
              className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-[#C6A45B]/40 text-[11px] font-mono text-[#1C1915] tabular-nums"
            />
          </label>

          <label className="space-y-1">
            <span className="text-[10px] font-semibold text-[#6E6557]">Sampler</span>
            <select
              value={samplerInput}
              onChange={(e) => setSamplerInput(e.target.value as FluxSamplerMode)}
              className="w-full px-2 py-1.5 rounded-lg bg-white border border-[#C6A45B]/40 text-[11px] font-semibold text-[#1C1915]"
            >
              <option value="euler">euler</option>
              <option value="dpmpp_2m">dpmpp_2m</option>
              <option value="heun">heun</option>
              <option value="uni_pc">uni_pc</option>
              <option value="ddim">ddim</option>
            </select>
          </label>

          <label className="space-y-1">
            <span className="text-[10px] font-semibold text-[#6E6557]">Style Preset</span>
            <select
              value={stylePresetInput}
              onChange={(e) => setStylePresetInput(e.target.value)}
              className="w-full px-2 py-1.5 rounded-lg bg-white border border-[#C6A45B]/40 text-[11px] font-semibold text-[#1C1915]"
            >
              {FLUX_STYLE_PRESETS.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
        <div className="text-[10px] text-[#6E6557]">
          Encrypted at rest on server. Also supports <span className="font-mono">FLUX_KLEIN_API_URL</span> &amp;{' '}
          <span className="font-mono">FLUX_KLEIN_API_KEY</span>.
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {activeConfig?.hasApiKey && (
            <button
              type="button"
              disabled={saveMut.isPending}
              onClick={() => saveMut.mutate(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-red-200 text-red-700 hover:bg-red-50 text-[11px] font-semibold disabled:opacity-50"
            >
              <Trash2 className="h-3 w-3" />
              <span>Clear Key</span>
            </button>
          )}
          <button
            type="button"
            disabled={saveMut.isPending}
            onClick={() => saveMut.mutate(false)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#D99B32] hover:bg-[#C6A45B] text-[#1C1915] text-[11px] font-bold disabled:opacity-50"
          >
            {saveMut.isPending ? <Loader2 className="h-3 w-3 animate-spin" /> : <Save className="h-3 w-3" />}
            <span>Save Image API &amp; Quality</span>
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`flex items-start gap-2 rounded-lg px-2.5 py-1.5 text-[11px] border ${
            feedback.kind === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          {feedback.kind === 'ok' ? (
            <Check className="h-3.5 w-3.5 shrink-0 mt-0.5 text-emerald-700" />
          ) : (
            <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5 text-red-700" />
          )}
          <span>{feedback.message}</span>
        </div>
      )}
    </div>
  );
};
