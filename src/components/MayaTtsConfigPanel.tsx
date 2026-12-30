import React, { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Check, Loader2, RefreshCw, Save, ShieldAlert, Trash2, Volume2 } from 'lucide-react';
import { apiFetch, getAccessToken } from '../services/api';

type CustomTtsApiMode = 'generate' | 'v1_tts';

interface MayaTtsConfigResponse {
  url: string;
  hasApiKey: boolean;
  maskedKeyHint: string;
  apiMode: CustomTtsApiMode;
  allowFallbackToDefault: boolean;
  source: 'database' | 'env' | 'default';
  health: {
    reachable: boolean;
    ok: boolean;
    serviceName: string;
    statusText: string;
    endpoint: string;
    httpStatus: number | null;
    voice?: string;
  };
}

interface MayaTtsConfigPanelProps {
  defaultTestText?: string;
  compact?: boolean;
}

export const MayaTtsConfigPanel: React.FC<MayaTtsConfigPanelProps> = ({
  defaultTestText = 'नमस्ते, आज हम एक महत्वपूर्ण वित्तीय कहानी समझेंगे।',
  compact = false,
}) => {
  const queryClient = useQueryClient();
  const { data, isLoading, refetch, isFetching } = useQuery({
    queryKey: ['mb-tts-config'],
    queryFn: () => apiFetch<MayaTtsConfigResponse>('/mb/tts-config'),
    staleTime: 0,
    refetchOnMount: 'always',
  });

  const [urlInput, setUrlInput] = useState('');
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [apiMode, setApiMode] = useState<CustomTtsApiMode>('generate');
  const [allowFallbackToDefault, setAllowFallbackToDefault] = useState(false);
  const [voiceInput, setVoiceInput] = useState('Ritvik');
  const [testText, setTestText] = useState(defaultTestText);
  const [saving, setSaving] = useState(false);
  const [togglingFallback, setTogglingFallback] = useState(false);
  const [testing, setTesting] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; message: string } | null>(null);
  const [testAudioUrl, setTestAudioUrl] = useState<string | null>(null);
  const [testAudioMeta, setTestAudioMeta] = useState<string | null>(null);

  useEffect(() => {
    if (data) {
      setUrlInput(data.url || '');
      if (data.apiMode === 'generate' || data.apiMode === 'v1_tts') {
        setApiMode(data.apiMode);
      }
      setAllowFallbackToDefault(Boolean(data.allowFallbackToDefault));
    }
  }, [data?.url, data?.apiMode, data?.allowFallbackToDefault]);

  useEffect(() => {
    if (defaultTestText && defaultTestText.trim()) {
      setTestText(defaultTestText.trim());
    }
  }, [defaultTestText]);

  useEffect(() => {
    return () => {
      if (testAudioUrl) URL.revokeObjectURL(testAudioUrl);
    };
  }, [testAudioUrl]);

  const invalidateRelated = (updated: MayaTtsConfigResponse) => {
    queryClient.setQueryData(['mb-tts-config'], updated);
    queryClient.invalidateQueries({ queryKey: ['voice-health'] });
    queryClient.invalidateQueries({ queryKey: ['voice-profiles'] });
    queryClient.invalidateQueries({ queryKey: ['mb-overview'] });
  };

  const handleSave = async (clearKey = false) => {
    setSaving(true);
    setFeedback(null);
    try {
      const updated = await apiFetch<MayaTtsConfigResponse>('/mb/tts-config', {
        method: 'PATCH',
        body: JSON.stringify({
          url: urlInput.trim(),
          apiMode,
          allowFallbackToDefault,
          apiKey: !clearKey && apiKeyInput.trim() ? apiKeyInput.trim() : undefined,
          clearApiKey: clearKey || undefined,
        }),
      });
      setApiKeyInput('');
      invalidateRelated(updated);
      setFeedback({
        kind: updated.health.ok ? 'ok' : 'err',
        message: clearKey
          ? `Cleared stored API key. ${updated.health.statusText}`
          : `Saved TTS settings (${updated.apiMode === 'generate' ? '/generate' : '/v1/tts'}, fallback ${
              updated.allowFallbackToDefault ? 'enabled' : 'disabled'
            }). ${updated.health.statusText}`,
      });
    } catch (err) {
      setFeedback({
        kind: 'err',
        message: err instanceof Error ? err.message : 'Failed to save Hindi TTS settings.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleToggleFallback = async (nextVal: boolean) => {
    const prev = allowFallbackToDefault;
    setAllowFallbackToDefault(nextVal);
    setTogglingFallback(true);
    setFeedback(null);
    try {
      const updated = await apiFetch<MayaTtsConfigResponse>('/mb/tts-config', {
        method: 'PATCH',
        body: JSON.stringify({ allowFallbackToDefault: nextVal }),
      });
      invalidateRelated(updated);
      setFeedback({
        kind: 'ok',
        message: nextVal
          ? 'Fallback enabled: If the custom TTS API fails, default free Hindi TTS will be used.'
          : 'Strict mode enabled: Voiceover generation and video rendering will stop with an error if the TTS API fails.',
      });
    } catch (err) {
      setAllowFallbackToDefault(prev);
      setFeedback({
        kind: 'err',
        message: err instanceof Error ? err.message : 'Failed to update fallback setting.',
      });
    } finally {
      setTogglingFallback(false);
    }
  };

  const handleTestRequest = async () => {
    setTesting(true);
    setFeedback(null);
    try {
      const token = getAccessToken();
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'X-Requested-With': 'DashamargStudio',
      };
      if (token) headers.Authorization = `Bearer ${token}`;

      const res = await fetch('/api/v1/mb/tts-config/test', {
        method: 'POST',
        credentials: 'include',
        headers,
        body: JSON.stringify(
          apiMode === 'generate'
            ? {
                text: testText.trim() || 'नमस्ते, आज हम एक महत्वपूर्ण वित्तीय कहानी समझेंगे।',
                url: urlInput.trim(),
                apiMode,
                allowFallback: allowFallbackToDefault,
                apiKey: apiKeyInput.trim() || undefined,
              }
            : {
                text: testText.trim() || 'नमस्ते, आज हम एक महत्वपूर्ण वित्तीय कहानी समझेंगे।',
                lang: 'hi',
                voice: voiceInput.trim() || 'Ritvik',
                normalize: true,
                url: urlInput.trim(),
                apiMode,
                allowFallback: allowFallbackToDefault,
                apiKey: apiKeyInput.trim() || undefined,
              }
        ),
      });

      if (!res.ok) {
        if (testAudioUrl) {
          URL.revokeObjectURL(testAudioUrl);
          setTestAudioUrl(null);
          setTestAudioMeta(null);
        }
        const errPayload = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(errPayload?.error || `TTS API test failed with HTTP ${res.status}.`);
      }

      const voiceName = res.headers.get('X-Voice-Name') || 'Custom Hindi TTS API';
      const upstreamBytes = res.headers.get('X-Upstream-Bytes');
      const endpointPath = apiMode === 'generate' ? '/generate' : '/v1/tts';
      const endpointUsed = res.headers.get('X-Voice-Endpoint') || `${urlInput.trim().replace(/\/+$/, '')}${endpointPath}`;
      const fallbackUsed = res.headers.get('X-Voice-Fallback') === '1';
      const fallbackWarning = res.headers.get('X-Voice-Warning') || '';
      const blob = await res.blob();
      if (testAudioUrl) URL.revokeObjectURL(testAudioUrl);
      const blobUrl = URL.createObjectURL(blob);
      setTestAudioUrl(blobUrl);
      setTestAudioMeta(
        `${voiceName}${fallbackUsed ? ' (Default Fallback)' : ''} · ${(blob.size / 1024).toFixed(1)} KB mastered WAV${
          upstreamBytes ? ` (${(Number(upstreamBytes) / 1024).toFixed(1)} KB raw)` : ''
        }`
      );
      setFeedback({
        kind: fallbackUsed ? 'err' : 'ok',
        message: fallbackUsed
          ? `Custom TTS API unavailable${fallbackWarning ? ` (${fallbackWarning})` : ''} — fell back to default free Hindi TTS (${voiceName}).`
          : `Live Hindi audio generated from ${endpointUsed} — ready to play below.`,
      });
    } catch (err) {
      setFeedback({
        kind: 'err',
        message: err instanceof Error ? err.message : 'Hindi TTS API test request failed.',
      });
    } finally {
      setTesting(false);
    }
  };

  const hasUrl = Boolean(data?.url?.trim());
  const hasKey = Boolean(data?.hasApiKey);
  const keyRequired = (data?.apiMode || apiMode) === 'generate';
  const isConfigured = hasUrl && (!keyRequired || hasKey);
  const healthOk = isConfigured && Boolean(data?.health?.ok);
  const badgeLabel = !hasUrl
    ? 'Missing URL'
    : keyRequired && !hasKey
      ? 'Missing API Key'
      : healthOk
        ? `Online · ${data?.health.voice || data?.health.serviceName}`
        : 'Offline / Check API';
  const endpointLabel = apiMode === 'generate' ? 'POST /generate' : 'POST /v1/tts';
  const authLabel = apiMode === 'generate' ? 'Authorization: Bearer' : 'X-API-Key';

  return (
    <div
      className={`rounded-lg bg-[#FFFBF2] border border-[#C6A45B]/50 ${compact ? 'p-3 space-y-2.5' : 'p-4 space-y-3'}`}
      data-testid="maya-tts-config-panel"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="space-y-0.5">
          <div className="text-xs font-bold text-[#7A5615]">
            Custom Hindi TTS API (<span className="font-mono">{endpointLabel}</span>)
          </div>
          <div className="text-[11px] text-[#6E6557]">
            {isLoading
              ? 'Checking Hindi TTS API health...'
              : data?.health?.statusText || 'Enter your Hindi TTS API URL and key below'}
            {data?.hasApiKey ? ` · API key saved (${data.maskedKeyHint})` : ' · API key not set yet'}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span
            className={`px-2 py-0.5 rounded text-[10px] font-semibold border ${
              healthOk
                ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                : 'bg-red-50 border-red-300 text-red-800'
            }`}
          >
            {badgeLabel}
          </span>
          <button
            type="button"
            onClick={() => refetch()}
            disabled={isFetching}
            aria-label="Check Hindi TTS API health"
            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-white border border-[#C6A45B]/40 text-[10px] font-semibold text-[#1C1915] hover:bg-[#EFE9DC] disabled:opacity-50"
          >
            <RefreshCw className={`h-3 w-3 ${isFetching ? 'animate-spin' : ''}`} />
            <span>Check Health</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
        <label className="space-y-1">
          <span className="text-[10px] font-semibold text-[#6E6557]">TTS API Base URL</span>
          <input
            type="url"
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            placeholder="https://your-tunnel.trycloudflare.com"
            className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-[#C6A45B]/40 text-[11px] font-mono text-[#1C1915]"
          />
        </label>

        <label className="space-y-1">
          <span className="text-[10px] font-semibold text-[#6E6557]">
            API Key (sent via {authLabel})
          </span>
          <input
            type="password"
            value={apiKeyInput}
            onChange={(e) => setApiKeyInput(e.target.value)}
            placeholder={
              data?.hasApiKey
                ? `Saved (${data.maskedKeyHint}) — enter new key to replace`
                : 'Enter API key for your TTS server'
            }
            className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-[#C6A45B]/40 text-[11px] text-[#1C1915]"
          />
        </label>

        <label className="space-y-1">
          <span className="text-[10px] font-semibold text-[#6E6557]">API Endpoint Mode</span>
          <select
            value={apiMode}
            onChange={(e) => setApiMode(e.target.value === 'v1_tts' ? 'v1_tts' : 'generate')}
            className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-[#C6A45B]/40 text-[11px] font-semibold text-[#1C1915]"
          >
            <option value="generate">/generate (Bearer Token — Hindi Voice API)</option>
            <option value="v1_tts">/v1/tts (X-API-Key — Legacy Maya2 API)</option>
          </select>
        </label>
      </div>

      {apiMode === 'v1_tts' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
          <label className="space-y-1">
            <span className="text-[10px] font-semibold text-[#6E6557]">Legacy Voice Name (normalize: true)</span>
            <input
              type="text"
              value={voiceInput}
              onChange={(e) => setVoiceInput(e.target.value)}
              placeholder="Ritvik"
              className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-[#C6A45B]/40 text-[11px] text-[#1C1915]"
            />
          </label>
        </div>
      )}

      {/* Fallback policy toggle */}
      <div
        className={`flex flex-wrap items-start justify-between gap-3 rounded-lg border px-3 py-2.5 ${
          allowFallbackToDefault
            ? 'bg-amber-50/70 border-amber-300/80'
            : 'bg-white border-red-200'
        }`}
      >
        <label className="flex items-start gap-2.5 cursor-pointer flex-1 min-w-[240px]">
          <input
            type="checkbox"
            checked={allowFallbackToDefault}
            disabled={togglingFallback}
            onChange={(e) => handleToggleFallback(e.target.checked)}
            className="mt-0.5 h-4 w-4 rounded border-[#C6A45B] text-[#7A5615] accent-[#7A5615]"
          />
          <div className="space-y-0.5">
            <div className="text-[11px] font-bold text-[#1C1915] flex items-center gap-1.5">
              {allowFallbackToDefault ? (
                <AlertTriangle className="h-3.5 w-3.5 text-amber-700" />
              ) : (
                <ShieldAlert className="h-3.5 w-3.5 text-red-700" />
              )}
              <span>Allow fallback to default free Hindi TTS if API fails</span>
            </div>
            <div className="text-[10px] text-[#6E6557]">
              {allowFallbackToDefault
                ? 'Fallback Mode: If your custom TTS API is unreachable or errors, Edge/Google free Hindi TTS will be used automatically.'
                : 'Strict Mode (Recommended): Stops voiceover generation and blocks video rendering if the TTS API health check or request fails.'}
            </div>
          </div>
        </label>
        <span
          className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
            allowFallbackToDefault
              ? 'bg-amber-100 border-amber-300 text-amber-900'
              : 'bg-red-50 border-red-300 text-red-800'
          }`}
        >
          {togglingFallback ? 'Saving...' : allowFallbackToDefault ? 'Fallback ON' : 'Strict · No Fallback'}
        </span>
      </div>

      <div className="flex flex-wrap items-end gap-2">
        <label className="flex-1 min-w-[220px] space-y-1">
          <span className="text-[10px] font-semibold text-[#6E6557]">Test Hindi Text for {endpointLabel}</span>
          <input
            type="text"
            value={testText}
            onChange={(e) => setTestText(e.target.value)}
            placeholder="हिंदी (देवनागरी) वाक्य लिखें..."
            className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-[#C6A45B]/40 text-[11px] text-[#1C1915]"
          />
        </label>

        <button
          type="button"
          disabled={saving || !urlInput.trim()}
          onClick={() => handleSave(false)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#D99B32] hover:bg-[#C6A45B] text-[#1C1915] text-[11px] font-bold disabled:opacity-50"
        >
          {saving ? <Loader2 className="h-3 w-3 animate-spin" /> : <Save className="h-3 w-3" />}
          <span>Save Settings</span>
        </button>

        {data?.hasApiKey && (
          <button
            type="button"
            disabled={saving}
            onClick={() => handleSave(true)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-red-200 text-red-700 hover:bg-red-50 text-[11px] font-semibold disabled:opacity-50"
          >
            <Trash2 className="h-3 w-3" />
            <span>Clear Key</span>
          </button>
        )}

        <button
          type="button"
          disabled={testing || !urlInput.trim() || !testText.trim()}
          onClick={handleTestRequest}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1C1915] hover:bg-[#332B21] text-[#FCD34D] text-[11px] font-semibold disabled:opacity-50"
        >
          {testing ? <Loader2 className="h-3 w-3 animate-spin" /> : <Volume2 className="h-3 w-3" />}
          <span>{testing ? `Calling ${endpointLabel}...` : 'Test Hindi Voice'}</span>
        </button>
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

      {testAudioUrl && (
        <div className="flex flex-wrap items-center gap-3 pt-0.5">
          <audio controls src={testAudioUrl} className="h-8 flex-1 min-w-[200px]" />
          {testAudioMeta && <span className="text-[10px] font-semibold text-[#6E6557]">{testAudioMeta}</span>}
        </div>
      )}
    </div>
  );
};
