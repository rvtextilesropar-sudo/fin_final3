import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Image as ImageIcon,
  Loader2,
  Lock,
  RefreshCw,
  Send,
  ShieldCheck,
  X,
  Youtube,
} from 'lucide-react';
import { apiFetch, getAccessToken } from '../services/api';
import { MbThumbnailHistoryModal } from './MbThumbnailHistoryModal';

type PublishPlatform = 'youtube' | 'instagram' | 'facebook';

interface RenderedChapterEntry {
  index: number;
  startSec: number;
  endSec: number;
  timestamp: string;
  title: string;
  line: string;
}

interface PlatformPreview {
  platform: PublishPlatform;
  readyForDryRun: boolean;
  readyForLive: boolean;
  blockers: string[];
  warnings: string[];
  credentials: {
    configured: boolean;
    enabled: boolean;
    source: 'profile' | 'database' | 'environment' | 'none';
    accountId: number | null;
    accountLabel: string;
    handle: string;
    maskedHint: string;
    tosComplianceAck: boolean;
    postsLast24h: number;
    dailyCap: number;
    minIntervalMinutes: number;
  };
  media: {
    mp4Exists: boolean;
    mp4FileName: string;
    mp4SizeBytes: number;
    mp4SizeLabel: string;
    durationSec: number | null;
    resolution: string | null;
    videoCodec: string | null;
    audioCodec: string | null;
    integratedLufs: number | null;
    voiceProviderUsed: string | null;
    thumbnailExists: boolean;
    thumbnailFileName: string | null;
    thumbnailSizeBytes: number;
    thumbnailWithinYtLimit: boolean;
    thumbnailUrl: string | null;
    requiresPublicHttpsUrl: boolean;
    publicHttpsReady: boolean;
    publicVideoUrlNote: string;
  };
  payload: {
    apiEndpoint: string;
    title: string;
    titleChars: number;
    titleMaxChars: number | null;
    rawBodyWithoutFooters: string;
    formattedDescriptionOrCaption: string;
    descriptionChars: number;
    descriptionMaxChars: number;
    chaptersIncluded: string[];
    chaptersSource: 'rendered_actual' | 'blueprint_estimate' | 'none';
    chaptersYoutubeValid: boolean;
    chaptersValidationNote: string;
    hashtagsUsed: string[];
    hashtagsMax: number;
    youtubeTags: string[];
    youtubeTagsCharTotal: number;
    youtubeCategoryId: string | null;
    youtubeCategoryLabel: string | null;
    defaultLanguage: string | null;
    defaultAudioLanguage: string | null;
    privacyStatus: string | null;
    selfDeclaredMadeForKids: boolean | null;
    containsSyntheticMedia: true;
    syntheticMediaLockedReason: string;
    alteredOrSyntheticLabel: string;
    disclaimerApplied: string;
    aiDisclosureApplied: string;
  };
}

interface PublishPreviewResponse {
  scriptId: number;
  renderJobId: string | null;
  title: string;
  format: 'vertical' | 'landscape';
  aspectRatio: '9:16' | '16:9';
  language: 'hi' | 'hinglish';
  defaultLanguage: 'hi' | 'en';
  sourceRef: string;
  syntheticMediaDisclosure: true;
  syntheticMediaLockedReason: string;
  chapters: {
    chapters: RenderedChapterEntry[];
    lines: string[];
    source: 'rendered_actual' | 'blueprint_estimate' | 'none';
    youtubeValid: boolean;
    validationNote: string;
  };
  appUrl: string;
  publicHttpsReady: boolean;
  previews: PlatformPreview[];
}

interface PublishActionResult {
  platform: PublishPlatform;
  ok: boolean;
  mode: 'dry_run' | 'queue' | 'publish_now';
  status: string;
  message: string;
  remotePostId?: string | null;
  remoteUrl?: string | null;
  chaptersSource?: 'rendered_actual' | 'blueprint_estimate' | 'none';
  chaptersYoutubeValid?: boolean;
  chaptersValidationNote?: string;
  containsSyntheticMedia?: boolean;
  thumbnailIncluded?: boolean;
  privacyStatus?: string | null;
}

const PLATFORM_LABELS: Record<PublishPlatform, { label: string; short: string }> = {
  youtube: { label: 'YouTube', short: 'YT' },
  instagram: { label: 'Instagram Reels', short: 'IG' },
  facebook: { label: 'Facebook Page', short: 'FB' },
};

function formatKb(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const MbTestPublishModal: React.FC<{
  open: boolean;
  scriptId: number | null;
  onClose: () => void;
}> = ({ open, scriptId, onClose }) => {
  const [platform, setPlatform] = useState<PublishPlatform>('youtube');
  const [data, setData] = useState<PublishPreviewResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [coverBlobUrl, setCoverBlobUrl] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [actionBusy, setActionBusy] = useState<'dry_run' | 'publish_now' | null>(null);
  const [confirmLive, setConfirmLive] = useState(false);
  const [lastResults, setLastResults] = useState<Partial<Record<PublishPlatform, PublishActionResult>>>({});
  const [actionError, setActionError] = useState<string | null>(null);
  const [thumbModalOpen, setThumbModalOpen] = useState(false);
  const [coverRevision, setCoverRevision] = useState(0);

  const fetchPreview = async (targetScriptId: number) => {
    setLoading(true);
    setLoadError(null);
    setActionError(null);
    try {
      const res = await apiFetch<PublishPreviewResponse>(
        `/mb/scripts/${targetScriptId}/publish-preview?platforms=youtube,instagram,facebook`
      );
      setData(res);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Failed to load publish metadata preview.');
      setData(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!open || !scriptId) {
      setData(null);
      setConfirmLive(false);
      setLastResults({});
      setActionError(null);
      setLoadError(null);
      return;
    }
    setPlatform('youtube');
    setConfirmLive(false);
    setLastResults({});
    void fetchPreview(scriptId);
  }, [open, scriptId]);

  useEffect(() => {
    if (!open || !data?.renderJobId) {
      setCoverBlobUrl(null);
      return;
    }
    let revoked = false;
    let localUrl: string | null = null;
    const token = getAccessToken();
    const headers: HeadersInit = { 'X-Requested-With': 'DashamargStudio' };
    if (token) headers.Authorization = `Bearer ${token}`;

    fetch(`/api/v1/mb/render-jobs/${encodeURIComponent(data.renderJobId)}/cover.jpg?t=${coverRevision}`, {
      credentials: 'include',
      headers,
      cache: 'no-store',
    })
      .then((r) => (r.ok ? r.blob() : null))
      .then((blob) => {
        if (!blob || revoked) return;
        localUrl = URL.createObjectURL(blob);
        setCoverBlobUrl(localUrl);
      })
      .catch(() => {
        if (!revoked) setCoverBlobUrl(null);
      });

    return () => {
      revoked = true;
      if (localUrl) URL.revokeObjectURL(localUrl);
    };
  }, [open, data?.renderJobId, coverRevision]);

  if (!open || !scriptId) return null;

  const activePreview = data?.previews.find((p) => p.platform === platform) || null;
  const activeResult = lastResults[platform] || null;

  const copyText = (key: string, text: string) => {
    void navigator.clipboard?.writeText(text).then(() => {
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1600);
    });
  };

  const runPublishAction = async (mode: 'dry_run' | 'publish_now') => {
    if (!scriptId) return;
    setActionBusy(mode);
    setActionError(null);
    setConfirmLive(false);
    try {
      const resp = await apiFetch<{
        results: PublishActionResult[];
      }>(`/mb/scripts/${scriptId}/publish`, {
        method: 'POST',
        body: JSON.stringify({
          platforms: [platform],
          mode,
        }),
      });
      const r = resp.results?.[0];
      if (r) {
        setLastResults((prev) => ({ ...prev, [platform]: r }));
      }
      if (mode === 'publish_now') {
        void fetchPreview(scriptId);
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Publish test failed.');
    } finally {
      setActionBusy(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Test Publish and Metadata Inspector"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl max-h-[90vh] bg-white rounded-xl border border-[#E2E6EC] shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-[#E2E6EC] bg-[#F6F7F9] flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Send className="h-4 w-4 text-[#B8862D]" />
              <h2 className="text-sm font-bold text-[#0F172A] truncate">
                Test Publish &amp; Exact Metadata Inspector
              </h2>
            </div>
            <p className="text-[11px] text-[#64748B] truncate mt-0.5">
              {data ? `${data.title} · ${data.aspectRatio} · ${data.language === 'hinglish' ? 'Hinglish (en)' : 'Hindi (hi)'}` : `Script #${scriptId}`}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void fetchPreview(scriptId)}
              disabled={loading}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-[#E2E6EC] hover:bg-[#F6F7F9] text-[11px] font-medium text-[#0F172A] disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close modal"
              className="p-1.5 rounded-lg hover:bg-slate-200/70 text-[#475569]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Platform tabs */}
        <div className="px-5 pt-3 border-b border-[#E2E6EC] bg-white flex flex-wrap items-center gap-2">
          {(['youtube', 'instagram', 'facebook'] as PublishPlatform[]).map((p) => {
            const pData = data?.previews.find((x) => x.platform === p);
            const active = platform === p;
            return (
              <button
                key={p}
                type="button"
                onClick={() => {
                  setPlatform(p);
                  setConfirmLive(false);
                  setActionError(null);
                }}
                className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold border-b-2 transition-colors ${
                  active
                    ? 'border-[#B8862D] text-[#0F172A]'
                    : 'border-transparent text-[#64748B] hover:text-[#0F172A]'
                }`}
              >
                {p === 'youtube' && <Youtube className="h-3.5 w-3.5 text-red-600" />}
                <span>{PLATFORM_LABELS[p].label}</span>
                {pData && (
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                      pData.readyForLive
                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        : 'bg-amber-50 text-amber-800 border border-amber-200'
                    }`}
                  >
                    {pData.readyForLive ? 'Ready' : 'Setup Needed'}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4 bg-[#F6F7F9]">
          {loading && !data && (
            <div className="py-12 flex items-center justify-center gap-2 text-xs text-[#64748B]">
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Resolving exact rendered metadata…</span>
            </div>
          )}

          {loadError && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800 flex items-start gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{loadError}</span>
            </div>
          )}

          {activePreview && (
            <>
              {/* Policy lock banner */}
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/80 px-3.5 py-2.5 flex items-start gap-2.5">
                <Lock className="h-4 w-4 text-emerald-700 shrink-0 mt-0.5" />
                <div className="text-[11px] text-emerald-950 space-y-0.5">
                  <div className="font-semibold">
                    containsSyntheticMedia: true (Policy-Locked ON)
                  </div>
                  <div className="text-emerald-900/90">
                    {activePreview.payload.syntheticMediaLockedReason}
                  </div>
                </div>
              </div>

              {/* Blockers / Warnings */}
              {(activePreview.blockers.length > 0 || activePreview.warnings.length > 0) && (
                <div className="grid gap-2 md:grid-cols-2">
                  {activePreview.blockers.length > 0 && (
                    <div className="rounded-xl border border-red-200 bg-red-50 p-3 space-y-1">
                      <div className="text-[11px] font-bold text-red-800 flex items-center gap-1.5">
                        <AlertTriangle className="h-3.5 w-3.5" />
                        <span>Live Publish Blockers ({activePreview.blockers.length})</span>
                      </div>
                      <ul className="list-disc pl-4 space-y-0.5 text-[11px] text-red-800">
                        {activePreview.blockers.map((b, i) => (
                          <li key={i}>{b}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {activePreview.warnings.length > 0 && (
                    <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 space-y-1">
                      <div className="text-[11px] font-bold text-amber-900 flex items-center gap-1.5">
                        <ShieldCheck className="h-3.5 w-3.5" />
                        <span>Compliance &amp; Quality Notes ({activePreview.warnings.length})</span>
                      </div>
                      <ul className="list-disc pl-4 space-y-0.5 text-[11px] text-amber-900">
                        {activePreview.warnings.map((w, i) => (
                          <li key={i}>{w}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}

              {/* Account + Media specs */}
              <div className="grid gap-3 md:grid-cols-2">
                <div className="bg-white rounded-xl border border-[#E2E6EC] p-3.5 space-y-2">
                  <div className="text-[11px] font-bold text-[#0F172A] uppercase tracking-wider">
                    Destination Account &amp; Quota
                  </div>
                  <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11px]">
                    <dt className="text-[#64748B]">Account</dt>
                    <dd className="font-semibold text-[#0F172A] truncate">{activePreview.credentials.accountLabel}</dd>
                    <dt className="text-[#64748B]">Source</dt>
                    <dd className="font-medium text-[#0F172A]">{activePreview.credentials.source}</dd>
                    <dt className="text-[#64748B]">Handle / Hint</dt>
                    <dd className="font-medium text-[#0F172A] truncate">
                      {activePreview.credentials.handle || activePreview.credentials.maskedHint || 'Not configured'}
                    </dd>
                    <dt className="text-[#64748B]">24h Usage</dt>
                    <dd className="font-medium text-[#0F172A]">
                      {activePreview.credentials.postsLast24h} / {activePreview.credentials.dailyCap} posts
                    </dd>
                    <dt className="text-[#64748B]">Cooldown</dt>
                    <dd className="font-medium text-[#0F172A]">{activePreview.credentials.minIntervalMinutes} min</dd>
                    <dt className="text-[#64748B]">ToS Acknowledged</dt>
                    <dd className="font-semibold text-[#0F172A]">
                      {activePreview.credentials.tosComplianceAck ? 'Yes' : 'No'}
                    </dd>
                  </dl>
                </div>

                <div className="bg-white rounded-xl border border-[#E2E6EC] p-3.5 space-y-2">
                  <div className="text-[11px] font-bold text-[#0F172A] uppercase tracking-wider">
                    Media &amp; Thumbnail Specs
                  </div>
                  <div className="flex gap-3">
                    <div className="w-24 aspect-video rounded-md overflow-hidden border border-[#E2E6EC] bg-[#F6F7F9] shrink-0 flex items-center justify-center">
                      {coverBlobUrl ? (
                        <img src={coverBlobUrl} alt="Cover thumbnail" className="w-full h-full object-cover" />
                      ) : (
                        <ImageIcon className="h-5 w-5 text-[#94A3B8]" />
                      )}
                    </div>
                    <dl className="grid grid-cols-2 gap-x-2 gap-y-1 text-[11px] flex-1 min-w-0">
                      <dt className="text-[#64748B]">MP4</dt>
                      <dd className="font-medium text-[#0F172A] truncate" title={activePreview.media.mp4FileName}>
                        {activePreview.media.mp4Exists ? activePreview.media.mp4SizeLabel : 'Missing'}
                      </dd>
                      <dt className="text-[#64748B]">Duration</dt>
                      <dd className="font-medium text-[#0F172A]">
                        {activePreview.media.durationSec ? `${activePreview.media.durationSec.toFixed(1)}s` : '—'}
                      </dd>
                      <dt className="text-[#64748B]">Video</dt>
                      <dd className="font-medium text-[#0F172A] truncate">
                        {[activePreview.media.resolution, activePreview.media.videoCodec].filter(Boolean).join(' · ') || '—'}
                      </dd>
                      <dt className="text-[#64748B]">Audio</dt>
                      <dd className="font-medium text-[#0F172A] truncate">
                        {activePreview.media.audioCodec || '—'}
                        {activePreview.media.integratedLufs !== null ? ` · ${activePreview.media.integratedLufs.toFixed(1)} LUFS` : ''}
                      </dd>
                      <dt className="text-[#64748B]">Cover JPG</dt>
                      <dd className={`font-medium ${activePreview.media.thumbnailWithinYtLimit ? 'text-emerald-700' : 'text-amber-700'}`}>
                        {activePreview.media.thumbnailExists
                          ? `${formatKb(activePreview.media.thumbnailSizeBytes)}${activePreview.media.thumbnailWithinYtLimit ? ' (OK)' : ' (>2MB)'}`
                          : 'Missing'}
                      </dd>
                      <dt className="text-[#64748B]">TTS</dt>
                      <dd className="font-medium text-[#0F172A] truncate">{activePreview.media.voiceProviderUsed || '—'}</dd>
                    </dl>
                  </div>
                  <div className="text-[10px] text-[#64748B] pt-1 border-t border-[#EEF1F5] break-all">
                    <span className="font-semibold text-[#475569]">Upload Mode:</span> {activePreview.media.publicVideoUrlNote}
                  </div>
                </div>
              </div>

              {/* Exact Payload Details */}
              <div className="bg-white rounded-xl border border-[#E2E6EC] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-[11px] font-bold text-[#0F172A] uppercase tracking-wider">
                    Exact Wire Payload ({PLATFORM_LABELS[platform].label})
                  </div>
                  <span className="text-[10px] font-mono text-[#64748B] break-all">
                    {activePreview.payload.apiEndpoint}
                  </span>
                </div>

                {/* Title */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-[#475569]">
                      Title ({activePreview.payload.titleChars}
                      {activePreview.payload.titleMaxChars ? ` / ${activePreview.payload.titleMaxChars}` : ''} chars)
                    </span>
                    <button
                      type="button"
                      onClick={() => copyText('title', activePreview.payload.title)}
                      className="inline-flex items-center gap-1 text-[10px] font-medium text-[#475569] hover:text-[#0F172A]"
                    >
                      {copiedKey === 'title' ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
                      <span>Copy</span>
                    </button>
                  </div>
                  <div className="rounded-lg border border-[#E2E6EC] bg-[#F6F7F9] px-3 py-2 text-xs font-semibold text-[#0F172A]">
                    {activePreview.payload.title}
                  </div>
                </div>

                {/* Platform-specific structured fields */}
                {platform === 'youtube' && (
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2">
                    <div className="rounded-lg border border-[#E2E6EC] bg-[#F6F7F9] px-2.5 py-2">
                      <div className="text-[10px] text-[#64748B]">Category</div>
                      <div className="text-[11px] font-semibold text-[#0F172A]">{activePreview.payload.youtubeCategoryLabel}</div>
                    </div>
                    <div className="rounded-lg border border-[#E2E6EC] bg-[#F6F7F9] px-2.5 py-2">
                      <div className="text-[10px] text-[#64748B]">Language</div>
                      <div className="text-[11px] font-semibold text-[#0F172A]">
                        {activePreview.payload.defaultLanguage} / audio: {activePreview.payload.defaultAudioLanguage}
                      </div>
                    </div>
                    <div className="rounded-lg border border-[#E2E6EC] bg-[#F6F7F9] px-2.5 py-2">
                      <div className="text-[10px] text-[#64748B]">Privacy Status</div>
                      <div className="text-[11px] font-semibold text-[#0F172A] uppercase">
                        {activePreview.payload.privacyStatus}
                      </div>
                    </div>
                    <div className="rounded-lg border border-[#E2E6EC] bg-[#F6F7F9] px-2.5 py-2">
                      <div className="text-[10px] text-[#64748B]">Made For Kids</div>
                      <div className="text-[11px] font-semibold text-[#0F172A]">
                        {String(activePreview.payload.selfDeclaredMadeForKids)}
                      </div>
                    </div>
                    <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-2">
                      <div className="text-[10px] text-emerald-800">Synthetic Media</div>
                      <div className="text-[11px] font-bold text-emerald-900">true (LOCKED)</div>
                    </div>
                  </div>
                )}

                {/* Chapters (YouTube) */}
                {platform === 'youtube' && (
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-[#475569]">
                        Synced Chapters ({activePreview.payload.chaptersIncluded.length})
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-semibold border ${
                          activePreview.payload.chaptersSource === 'rendered_actual'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : activePreview.payload.chaptersSource === 'blueprint_estimate'
                              ? 'bg-amber-50 text-amber-800 border-amber-200'
                              : 'bg-slate-100 text-slate-600 border-slate-200'
                        }`}
                      >
                        {activePreview.payload.chaptersSource === 'rendered_actual'
                          ? 'Synced to Actual Rendered Audio'
                          : activePreview.payload.chaptersSource === 'blueprint_estimate'
                            ? 'Blueprint Estimate (Re-render for Exact Timing)'
                            : 'None'}
                      </span>
                    </div>
                    <div className="text-[10px] text-[#64748B]">
                      {activePreview.payload.chaptersValidationNote}
                    </div>
                    {activePreview.payload.chaptersIncluded.length > 0 && (
                      <div className="rounded-lg border border-[#E2E6EC] bg-[#F6F7F9] px-3 py-2 font-mono text-[11px] text-[#0F172A] whitespace-pre-wrap">
                        {activePreview.payload.chaptersIncluded.join('\n')}
                      </div>
                    )}
                  </div>
                )}

                {/* Full formatted description / caption */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-[#475569]">
                      Full {platform === 'instagram' ? 'Caption' : 'Description'} ({activePreview.payload.descriptionChars} / {activePreview.payload.descriptionMaxChars} chars)
                    </span>
                    <button
                      type="button"
                      onClick={() => copyText('desc', activePreview.payload.formattedDescriptionOrCaption)}
                      className="inline-flex items-center gap-1 text-[10px] font-medium text-[#475569] hover:text-[#0F172A]"
                    >
                      {copiedKey === 'desc' ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
                      <span>Copy</span>
                    </button>
                  </div>
                  <pre className="rounded-lg border border-[#E2E6EC] bg-[#F6F7F9] p-3 text-[11px] text-[#0F172A] whitespace-pre-wrap font-sans max-h-56 overflow-y-auto leading-relaxed">
                    {activePreview.payload.formattedDescriptionOrCaption}
                  </pre>
                </div>

                {/* Hashtags & YouTube Tags */}
                <div className="grid gap-3 md:grid-cols-2">
                  <div className="space-y-1">
                    <div className="text-[11px] font-semibold text-[#475569]">
                      Hashtags ({activePreview.payload.hashtagsUsed.length} / {activePreview.payload.hashtagsMax})
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {activePreview.payload.hashtagsUsed.length > 0 ? (
                        activePreview.payload.hashtagsUsed.map((tag, i) => (
                          <span
                            key={i}
                            className="px-2 py-0.5 rounded bg-[#F6F7F9] border border-[#E2E6EC] text-[10px] font-medium text-[#0F172A]"
                          >
                            {tag}
                          </span>
                        ))
                      ) : (
                        <span className="text-[11px] text-[#64748B]">None</span>
                      )}
                    </div>
                  </div>
                  {platform === 'youtube' && (
                    <div className="space-y-1">
                      <div className="text-[11px] font-semibold text-[#475569]">
                        YouTube Snippet Tags ({activePreview.payload.youtubeTags.length} · {activePreview.payload.youtubeTagsCharTotal}/450 chars)
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {activePreview.payload.youtubeTags.length > 0 ? (
                          activePreview.payload.youtubeTags.map((tag, i) => (
                            <span
                              key={i}
                              className="px-2 py-0.5 rounded bg-[#F6F7F9] border border-[#E2E6EC] text-[10px] font-medium text-[#475569]"
                            >
                              {tag}
                            </span>
                          ))
                        ) : (
                          <span className="text-[11px] text-[#64748B]">None</span>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* Compliance Footer Strings */}
                <div className="grid gap-2 md:grid-cols-2 pt-2 border-t border-[#EEF1F5] text-[10px]">
                  <div className="space-y-0.5">
                    <div className="font-semibold text-[#475569]">Disclaimer Appended</div>
                    <div className="text-[#64748B]">{activePreview.payload.disclaimerApplied}</div>
                  </div>
                  <div className="space-y-0.5">
                    <div className="font-semibold text-[#475569]">AI Disclosure Label</div>
                    <div className="text-[#64748B]">{activePreview.payload.aiDisclosureApplied}</div>
                  </div>
                </div>
              </div>

              {/* Action Result Banner */}
              {actionError && (
                <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800 flex items-start gap-2">
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{actionError}</span>
                </div>
              )}
              {activeResult && (
                <div
                  className={`rounded-xl border p-3 text-xs flex items-start justify-between gap-3 ${
                    activeResult.ok
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                      : 'border-amber-200 bg-amber-50 text-amber-950'
                  }`}
                >
                  <div className="space-y-0.5">
                    <div className="font-bold flex items-center gap-1.5">
                      {activeResult.ok ? (
                        <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                      ) : (
                        <AlertTriangle className="h-4 w-4 text-amber-600" />
                      )}
                      <span>
                        {PLATFORM_LABELS[platform].label} · {activeResult.mode === 'dry_run' ? 'Dry-Run Test' : 'Live Publish'} · {activeResult.status}
                      </span>
                    </div>
                    <div className="text-[11px]">{activeResult.message}</div>
                  </div>
                  {activeResult.remoteUrl && (
                    <a
                      href={activeResult.remoteUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white border border-emerald-300 text-[11px] font-semibold text-emerald-800 shrink-0"
                    >
                      <span>Open Post</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer actions */}
        <div className="px-5 py-3.5 border-t border-[#E2E6EC] bg-white flex flex-wrap items-center justify-between gap-2">
          <div className="text-[11px] text-[#64748B]">
            Source ref:{' '}
            <span className="font-medium text-[#0F172A]">
              {data?.sourceRef?.trim() || 'Missing (add filing/report citation before live publish)'}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setThumbModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white hover:bg-slate-50 border border-[#E2E6EC] text-xs font-semibold text-[#0F172A]"
            >
              <ImageIcon className="h-3.5 w-3.5 text-[#B8862D]" />
              <span>52-Style Thumbnail</span>
            </button>
            <button
              type="button"
              disabled={!activePreview || Boolean(actionBusy)}
              onClick={() => void runPublishAction('dry_run')}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#F6F7F9] hover:bg-slate-200/70 border border-[#E2E6EC] text-xs font-semibold text-[#0F172A] disabled:opacity-50"
            >
              {actionBusy === 'dry_run' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-700" />
              )}
              <span>Run Dry-Run Test</span>
            </button>

            {confirmLive ? (
              <div className="inline-flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={!activePreview?.readyForLive || Boolean(actionBusy)}
                  onClick={() => void runPublishAction('publish_now')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#0F172A] hover:bg-slate-800 text-white text-xs font-semibold disabled:opacity-50"
                >
                  {actionBusy === 'publish_now' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Send className="h-3.5 w-3.5" />
                  )}
                  <span>Confirm Publish to {PLATFORM_LABELS[platform].short}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmLive(false)}
                  className="px-2.5 py-2 rounded-lg bg-white border border-[#E2E6EC] text-xs font-medium text-[#475569]"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={!activePreview?.readyForLive || Boolean(actionBusy)}
                onClick={() => setConfirmLive(true)}
                title={
                  activePreview?.readyForLive
                    ? `Publish rendered video to ${PLATFORM_LABELS[platform].label}`
                    : activePreview?.blockers[0] || 'Resolve blockers before live publish'
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#B8862D] hover:bg-[#a07323] text-white text-xs font-semibold disabled:opacity-45 disabled:cursor-not-allowed"
              >
                <Send className="h-3.5 w-3.5" />
                <span>Test Publish to {PLATFORM_LABELS[platform].short}</span>
              </button>
            )}
          </div>
        </div>
      </div>
      <MbThumbnailHistoryModal
        open={thumbModalOpen}
        scriptId={scriptId}
        currentCoverUrl={
          data?.renderJobId
            ? `/api/v1/mb/render-jobs/${encodeURIComponent(data.renderJobId)}/cover.jpg?t=${coverRevision}`
            : null
        }
        onClose={() => setThumbModalOpen(false)}
        onUpdated={() => {
          setCoverRevision((n) => n + 1);
          if (scriptId) void fetchPreview(scriptId);
        }}
      />
    </div>
  );
};
