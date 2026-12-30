import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Film,
  FolderOpen,
  Image as ImageIcon,
  Layers,
  Loader2,
  Play,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  Sparkles,
  Trash2,
  Upload,
  Wifi,
  WifiOff,
  X,
  XCircle,
} from 'lucide-react';
import { apiFetch } from '../services/api';
import { MbImportJsonCsvModal } from '../components/MbImportJsonCsvModal';
import {
  MB_EPIC_LABELS,
  type MBScriptRecord,
  type MBVisualAssetRecord,
} from '../shared/mbRahasyaTypes';
import {
  evaluateScriptImageReadiness,
  type StoryImageReadinessReport,
} from '../shared/storyImageReadiness';

type JobStatus = 'QUEUED' | 'RUNNING' | 'COMPLETED' | 'PARTIAL' | 'FAILED' | 'CANCELLED';

interface MbImageGenJob {
  jobId: string;
  scriptId: number;
  storyId: number | null;
  title: string;
  status: JobStatus;
  totalImages: number;
  completedImages: number;
  failedImages: number;
  skippedImages: number;
  currentScene: number | null;
  currentSlot: 'A' | 'B' | 'THUMB' | null;
  folderPath: string;
  options?: {
    overwriteExisting?: boolean;
    includeThumbnail?: boolean;
    aspectRatio?: '16:9' | '9:16';
    steps?: number;
    cfg?: number;
    stylePreset?: string;
    negativePrompt?: string;
  };
  errors: string[];
  createdAt: string;
  startedAt: string | null;
  completedAt: string | null;
  updatedAt: string;
}

interface FluxConfigResp {
  config: {
    url: string;
    hasApiKey: boolean;
    maskedKeyHint: string;
    authHeaderMode: string;
    source: string;
    defaultWidthLandscape?: number;
    defaultHeightLandscape?: number;
    defaultWidthPortrait?: number;
    defaultHeightPortrait?: number;
    defaultSteps?: number;
    defaultCfg?: number;
    defaultSampler?: 'euler' | 'dpmpp_2m' | 'heun' | 'ddim' | 'uni_pc';
    defaultScheduler?: 'simple' | 'karras' | 'exponential' | 'sgm_uniform' | 'normal' | 'beta';
    defaultStylePreset?: string;
  };
}

interface FluxProbeResp {
  probe: {
    reachable: boolean;
    ok: boolean;
    gradioVersion: string | null;
    hasGenerateT2i: boolean;
    latencyMs: number;
    statusText: string;
    httpStatus: number | null;
  };
}

const STYLE_PRESETS = [
  'Cinematic 35mm film',
  'Editorial fashion',
  'Hyperrealistic studio portrait',
  'Dark fantasy gothic',
  'Cyberpunk neon',
  'None (raw prompt)',
];

const RESOLUTION_PRESETS = [
  { id: '1344x768', label: '1344×768 HD Crisp (16:9)', lw: 1344, lh: 768, pw: 768, ph: 1344 },
  { id: '1280x720', label: '1280×720 Standard HD (16:9)', lw: 1280, lh: 720, pw: 720, ph: 1280 },
  { id: '1408x792', label: '1408×792 Ultra (16:9)', lw: 1408, lh: 792, pw: 792, ph: 1408 },
  { id: '1024x576', label: '1024×576 Fast Draft (16:9)', lw: 1024, lh: 576, pw: 576, ph: 1024 },
] as const;

const STATUS_BADGE: Record<JobStatus, { label: string; cls: string }> = {
  QUEUED: { label: 'Queued', cls: 'bg-slate-100 text-slate-700 border-slate-300' },
  RUNNING: { label: 'Processing', cls: 'bg-[#FFFDF7] text-[#8A6114] border-[#D4A754]' },
  COMPLETED: { label: 'Completed', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  PARTIAL: { label: 'Partial', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  FAILED: { label: 'Failed', cls: 'bg-red-50 text-red-800 border-red-200' },
  CANCELLED: { label: 'Cancelled', cls: 'bg-slate-100 text-slate-600 border-slate-200' },
};

function formatTimeShort(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function getScriptImageStats(sc: MBScriptRecord, assetKeySet?: Set<string>): {
  sceneCount: number;
  targetImages: number;
  promptCount: number;
  generatedCount: number;
  hasThumbnailPrompt: boolean;
  hasThumbnailGenerated: boolean;
  readiness: 'ready' | 'partial' | 'pending';
  report: StoryImageReadinessReport;
} {
  const report = sc.imageReadiness || evaluateScriptImageReadiness(sc.script, assetKeySet);
  const scenes = sc.script.scenes || [];
  const sceneCount = scenes.length;
  const thumb = sc.script.thumbnailConcept;
  const hasThumbnailPrompt = Boolean((thumb?.imagePrompt || thumb?.visualScene || '').trim());
  const hasThumbnailGenerated = Boolean(thumb?.imageAssetKey && !thumb.imageAssetKey.startsWith('fin_builtin_'));
  let promptCount = hasThumbnailPrompt ? 1 : 0;
  for (const s of scenes) {
    if ((s.imagePrompt || s.visualCue || '').trim()) promptCount += 1;
    if ((s.secondaryImagePrompt || '').trim()) promptCount += 1;
  }
  const generatedCount = report.readyShots + (hasThumbnailGenerated ? 1 : 0);
  const targetImages = report.totalShots + 1;
  const readiness: 'ready' | 'partial' | 'pending' =
    report.status === 'ready'
      ? 'ready'
      : report.readyShots > 0 || hasThumbnailGenerated
        ? 'partial'
        : 'pending';
  return {
    sceneCount,
    targetImages,
    promptCount,
    generatedCount,
    hasThumbnailPrompt,
    hasThumbnailGenerated,
    readiness,
    report,
  };
}

export const ImageQueuePage: React.FC = () => {
  const queryClient = useQueryClient();
  const [notice, setNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [showImportModal, setShowImportModal] = useState(false);

  // Batch launcher controls (synced once from Settings -> Flux quality defaults)
  const [selectedScriptIds, setSelectedScriptIds] = useState<number[]>([]);
  const [storyFilter, setStoryFilter] = useState<'all' | 'pending' | 'partial' | 'ready'>('all');
  const [storySearch, setStorySearch] = useState('');
  const [aspectOverride, setAspectOverride] = useState<'auto' | '16:9' | '9:16'>('auto');
  const [resPresetId, setResPresetId] = useState<string>('1344x768');
  const [stylePreset, setStylePreset] = useState(STYLE_PRESETS[0]);
  const [steps, setSteps] = useState(14);
  const [cfg, setCfg] = useState(1.0);
  const [sampler, setSampler] = useState<'euler' | 'dpmpp_2m' | 'heun' | 'ddim' | 'uni_pc'>('euler');
  const [overwriteExisting, setOverwriteExisting] = useState(false);
  const [includeThumbnail, setIncludeThumbnail] = useState(true);
  const defaultsSyncedRef = useRef(false);

  // Queue controls
  const [jobFilter, setJobFilter] = useState<'all' | 'active' | 'completed' | 'attention'>('all');
  const [expandedGalleryJobId, setExpandedGalleryJobId] = useState<string | null>(null);
  const [expandedErrorsJobId, setExpandedErrorsJobId] = useState<string | null>(null);
  const [probeResult, setProbeResult] = useState<FluxProbeResp['probe'] | null>(null);

  const flash = (kind: 'ok' | 'err', text: string) => {
    setNotice({ kind, text });
    window.setTimeout(() => {
      setNotice((prev) => (prev?.text === text ? null : prev));
    }, 6000);
  };

  // Queries
  const { data: scriptsData, isLoading: scriptsLoading } = useQuery({
    queryKey: ['mb-scripts'],
    queryFn: () => apiFetch<{ scripts: MBScriptRecord[] }>('/mb/scripts'),
  });

  const { data: assetsData } = useQuery({
    queryKey: ['mb-assets'],
    queryFn: () => apiFetch<{ assets: MBVisualAssetRecord[] }>('/mb/assets'),
  });

  const { data: jobsData, isFetching: jobsFetching } = useQuery({
    queryKey: ['mb-image-gen-jobs'],
    queryFn: () => apiFetch<{ jobs: MbImageGenJob[] }>('/mb/image-gen-jobs?limit=80'),
    refetchInterval: (query) => {
      const list = query.state.data?.jobs || [];
      return list.some((j) => j.status === 'QUEUED' || j.status === 'RUNNING') ? 2000 : 8000;
    },
  });

  const { data: fluxCfgData } = useQuery({
    queryKey: ['flux-test-config'],
    queryFn: () => apiFetch<FluxConfigResp>('/flux-test/config'),
  });

  const scripts = scriptsData?.scripts || [];
  const assets = assetsData?.assets || [];
  const jobs = jobsData?.jobs || [];
  const assetKeySet = useMemo(() => new Set(assets.map((a) => a.assetKey)), [assets]);

  useEffect(() => {
    const c = fluxCfgData?.config;
    if (!c || defaultsSyncedRef.current) return;
    defaultsSyncedRef.current = true;
    const matched = RESOLUTION_PRESETS.find(
      (p) => p.lw === (c.defaultWidthLandscape || 1344) && p.lh === (c.defaultHeightLandscape || 768)
    );
    if (matched) setResPresetId(matched.id);
    if (typeof c.defaultSteps === 'number') setSteps(c.defaultSteps);
    if (typeof c.defaultCfg === 'number') setCfg(c.defaultCfg);
    if (c.defaultSampler) setSampler(c.defaultSampler);
    if (c.defaultStylePreset) setStylePreset(c.defaultStylePreset);
  }, [fluxCfgData?.config]);

  // Auto-refresh script & asset lists whenever active job progress changes
  const prevSigRef = useRef('');
  useEffect(() => {
    const sig = jobs.map((j) => `${j.jobId}:${j.status}:${j.completedImages}:${j.failedImages}`).join('|');
    if (prevSigRef.current && prevSigRef.current !== sig) {
      queryClient.invalidateQueries({ queryKey: ['mb-scripts'] });
      queryClient.invalidateQueries({ queryKey: ['mb-assets'] });
    }
    prevSigRef.current = sig;
  }, [jobs, queryClient]);

  const latestJobByScriptId = useMemo(() => {
    const map = new Map<number, MbImageGenJob>();
    for (const j of jobs) {
      if (!map.has(j.scriptId)) map.set(j.scriptId, j);
    }
    return map;
  }, [jobs]);

  const assetsByScriptId = useMemo(() => {
    const map = new Map<number, MBVisualAssetRecord[]>();
    for (const a of assets) {
      if (!a.scriptId) continue;
      const list = map.get(a.scriptId) || [];
      list.push(a);
      map.set(a.scriptId, list);
    }
    for (const list of map.values()) {
      list.sort((a, b) => (a.sceneIndex || 0) - (b.sceneIndex || 0) || String(a.imageSlot || '').localeCompare(String(b.imageSlot || '')));
    }
    return map;
  }, [assets]);

  const kpis = useMemo(() => {
    const activeJobs = jobs.filter((j) => j.status === 'QUEUED' || j.status === 'RUNNING').length;
    const attentionJobs = jobs.filter((j) => j.status === 'FAILED' || j.status === 'PARTIAL').length;
    const generatedAssetsInDb = assets.filter((a) => a.scriptId != null || a.assetKey.startsWith('fin_gen_')).length;
    const readyScripts = scripts.filter((s) => getScriptImageStats(s, assetKeySet).readiness === 'ready').length;
    return { activeJobs, attentionJobs, generatedAssetsInDb, readyScripts };
  }, [jobs, assets, scripts, assetKeySet]);

  const filteredScripts = useMemo(() => {
    const q = storySearch.trim().toLowerCase();
    return scripts.filter((sc) => {
      const stats = getScriptImageStats(sc, assetKeySet);
      if (storyFilter !== 'all' && stats.readiness !== storyFilter) return false;
      if (q && !`${sc.title} #${sc.id} ${sc.epic}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [scripts, storyFilter, storySearch, assetKeySet]);

  const filteredJobs = useMemo(() => {
    return jobs.filter((j) => {
      if (jobFilter === 'active') return j.status === 'QUEUED' || j.status === 'RUNNING';
      if (jobFilter === 'completed') return j.status === 'COMPLETED';
      if (jobFilter === 'attention') return j.status === 'FAILED' || j.status === 'PARTIAL' || j.status === 'CANCELLED';
      return true;
    });
  }, [jobs, jobFilter]);

  const buildGenPayload = () => {
    const chosenRes = RESOLUTION_PRESETS.find((p) => p.id === resPresetId) || RESOLUTION_PRESETS[0];
    return {
      ...(aspectOverride !== 'auto' ? { aspectRatio: aspectOverride } : {}),
      ...(aspectOverride === '9:16'
        ? { width: chosenRes.pw, height: chosenRes.ph }
        : aspectOverride === '16:9'
          ? { width: chosenRes.lw, height: chosenRes.lh }
          : {}),
      stylePreset,
      steps: Math.max(1, Math.min(50, Math.round(Number(steps) || 14))),
      cfg: Math.max(0.5, Math.min(20, Number(cfg) || 1.0)),
      sampler,
      overwriteExisting,
      includeThumbnail,
    };
  };

  // Mutations
  const probeMut = useMutation({
    mutationFn: () => apiFetch<FluxProbeResp>('/flux-test/probe', { method: 'POST', body: JSON.stringify({}) }),
    onSuccess: (res) => {
      setProbeResult(res.probe);
      if (res.probe.ok) {
        flash('ok', `Kaggle GPU API connected (${res.probe.latencyMs}ms).`);
      } else {
        flash('err', res.probe.statusText || 'Kaggle GPU API is unreachable.');
      }
    },
    onError: (err) => flash('err', err instanceof Error ? err.message : 'Connection test failed.'),
  });

  const queueSingleMut = useMutation({
    mutationFn: (scriptId: number) =>
      apiFetch<{ job: MbImageGenJob }>(`/mb/scripts/${scriptId}/generate-images`, {
        method: 'POST',
        body: JSON.stringify(buildGenPayload()),
      }),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['mb-image-gen-jobs'] });
      flash('ok', `Queued "${res.job.title}" (${res.job.totalImages} scene images -> ${res.job.folderPath}).`);
    },
    onError: (err) => flash('err', err instanceof Error ? err.message : 'Could not queue script.'),
  });

  const queueBulkMut = useMutation({
    mutationFn: (scriptIds: number[]) =>
      apiFetch<{ queuedCount: number; jobs: MbImageGenJob[] }>('/mb/scripts/bulk-generate-images', {
        method: 'POST',
        body: JSON.stringify({ scriptIds, ...buildGenPayload() }),
      }),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['mb-image-gen-jobs'] });
      setSelectedScriptIds([]);
      flash('ok', `Queued ${res.queuedCount} story batch job(s) for sequential Kaggle GPU processing.`);
    },
    onError: (err) => flash('err', err instanceof Error ? err.message : 'Could not queue selected stories.'),
  });

  const cancelJobMut = useMutation({
    mutationFn: (jobId: string) =>
      apiFetch<{ job: MbImageGenJob }>(`/mb/image-gen-jobs/${encodeURIComponent(jobId)}/cancel`, { method: 'POST' }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['mb-image-gen-jobs'] });
      flash('ok', 'Job cancellation requested.');
    },
    onError: (err) => flash('err', err instanceof Error ? err.message : 'Could not cancel job.'),
  });

  const retryJobMut = useMutation({
    mutationFn: (jobId: string) =>
      apiFetch<{ job: MbImageGenJob }>(`/mb/image-gen-jobs/${encodeURIComponent(jobId)}/retry`, { method: 'POST' }),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['mb-image-gen-jobs'] });
      flash('ok', `Re-queued "${res.job.title}" (reusing already saved images).`);
    },
    onError: (err) => flash('err', err instanceof Error ? err.message : 'Could not retry job.'),
  });

  const removeJobMut = useMutation({
    mutationFn: (jobId: string) =>
      apiFetch<{ deleted: boolean }>(`/mb/image-gen-jobs/${encodeURIComponent(jobId)}`, { method: 'DELETE' }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['mb-image-gen-jobs'] });
    },
    onError: (err) => flash('err', err instanceof Error ? err.message : 'Could not remove job.'),
  });

  const cancelAllMut = useMutation({
    mutationFn: () => apiFetch<{ cancelledCount: number }>('/mb/image-gen-jobs/cancel-all', { method: 'POST' }),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['mb-image-gen-jobs'] });
      flash('ok', `Cancelled ${res.cancelledCount} active/queued job(s).`);
    },
  });

  const clearFinishedMut = useMutation({
    mutationFn: () => apiFetch<{ removedCount: number }>('/mb/image-gen-jobs/clear-finished', { method: 'POST' }),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['mb-image-gen-jobs'] });
      flash('ok', `Cleared ${res.removedCount} finished job record(s).`);
    },
  });

  const apiUrl = fluxCfgData?.config?.url || '';
  const hasActiveJobs = kpis.activeJobs > 0;
  const hasFinishedJobs = jobs.some((j) => j.status !== 'QUEUED' && j.status !== 'RUNNING');

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="rounded-2xl bg-[#090D16] text-white border border-slate-800 p-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
        <div className="space-y-2 max-w-2xl">
          <div className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-[#D4A754]">
            <Layers className="h-3.5 w-3.5" />
            <span>Pre-Render Visual Pipeline</span>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-white">
            Batch Image Queue
          </h1>
          <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
            Queue uploaded stories to generate Shot A, Shot B, and the story thumbnail sequentially via your Kaggle GPU API before video rendering. Files save directly into each story folder and link automatically in the database.
          </p>

          <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px]">
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border ${
                probeResult?.ok
                  ? 'bg-emerald-950/70 border-emerald-700/70 text-emerald-200'
                  : probeResult && !probeResult.ok
                    ? 'bg-red-950/70 border-red-700/70 text-red-200'
                    : 'bg-slate-900 border-slate-700 text-slate-300'
              }`}
            >
              {probeResult?.ok ? (
                <Wifi className="h-3 w-3 text-emerald-400" />
              ) : probeResult && !probeResult.ok ? (
                <WifiOff className="h-3 w-3 text-red-400" />
              ) : (
                <Sparkles className="h-3 w-3 text-[#D4A754]" />
              )}
              <span className="truncate max-w-[260px]">
                {probeResult
                  ? probeResult.ok
                    ? `Kaggle GPU Connected · ${probeResult.latencyMs}ms`
                    : 'Kaggle GPU Offline / Unreachable'
                  : apiUrl
                    ? `Endpoint: ${apiUrl.replace(/^https?:\/\//, '')}`
                    : 'Endpoint not configured'}
              </span>
            </span>

            <button
              type="button"
              disabled={probeMut.isPending}
              onClick={() => probeMut.mutate()}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-100 font-medium disabled:opacity-60"
            >
              {probeMut.isPending ? <Loader2 className="h-3 w-3 animate-spin" /> : <Wifi className="h-3 w-3 text-[#D4A754]" />}
              <span>Test Kaggle API</span>
            </button>

            <Link
              to="/settings?tab=voice"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[#D4A754] font-medium"
            >
              <Settings className="h-3 w-3" />
              <span>Configure API Keys</span>
            </Link>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowImportModal(true)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#B8862D] hover:bg-[#D4A754] text-[#090D16] text-xs font-bold transition-colors"
          >
            <Upload className="h-3.5 w-3.5" />
            <span>Upload JSON / CSV Stories</span>
          </button>
          <button
            type="button"
            onClick={() => {
              queryClient.invalidateQueries({ queryKey: ['mb-image-gen-jobs'] });
              queryClient.invalidateQueries({ queryKey: ['mb-scripts'] });
              queryClient.invalidateQueries({ queryKey: ['mb-assets'] });
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white text-xs font-medium"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${jobsFetching ? 'animate-spin text-[#D4A754]' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Toast Notice */}
      {notice && (
        <div
          className={`rounded-xl border px-4 py-3 text-xs font-medium flex items-center justify-between gap-3 ${
            notice.kind === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          <span className="flex items-center gap-2">
            {notice.kind === 'ok' ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0" />
            ) : (
              <AlertTriangle className="h-4 w-4 text-red-700 shrink-0" />
            )}
            <span>{notice.text}</span>
          </span>
          <button type="button" onClick={() => setNotice(null)} aria-label="Dismiss notice">
            <X className="h-3.5 w-3.5 opacity-70 hover:opacity-100" />
          </button>
        </div>
      )}

      {/* Summary KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white rounded-xl border border-[#E2E6EC] p-4 space-y-1">
          <div className="text-[11px] font-medium text-[#64748B]">Active / Queued Jobs</div>
          <div className="text-2xl font-bold text-[#0F172A] tabular-nums flex items-center gap-2">
            <span>{kpis.activeJobs}</span>
            {kpis.activeJobs > 0 && <Loader2 className="h-4 w-4 animate-spin text-[#B8862D]" />}
          </div>
          <div className="text-[11px] text-[#64748B]">Sequential GPU processing</div>
        </div>

        <div className="bg-white rounded-xl border border-[#E2E6EC] p-4 space-y-1">
          <div className="text-[11px] font-medium text-[#64748B]">Generated Scene Images</div>
          <div className="text-2xl font-bold text-[#0F172A] tabular-nums">{kpis.generatedAssetsInDb}</div>
          <div className="text-[11px] text-[#64748B]">Saved in story folders &amp; DB</div>
        </div>

        <div className="bg-white rounded-xl border border-[#E2E6EC] p-4 space-y-1">
          <div className="text-[11px] font-medium text-[#64748B]">Stories Fully Ready</div>
          <div className="text-2xl font-bold text-emerald-700 tabular-nums">
            {kpis.readyScripts} <span className="text-sm font-medium text-[#64748B]">/ {scripts.length}</span>
          </div>
          <div className="text-[11px] text-[#64748B]">Shot A, B &amp; thumbnail linked</div>
        </div>

        <div className="bg-white rounded-xl border border-[#E2E6EC] p-4 space-y-1">
          <div className="text-[11px] font-medium text-[#64748B]">Jobs Needing Attention</div>
          <div className={`text-2xl font-bold tabular-nums ${kpis.attentionJobs > 0 ? 'text-amber-700' : 'text-[#0F172A]'}`}>
            {kpis.attentionJobs}
          </div>
          <div className="text-[11px] text-[#64748B]">Failed or partial batches</div>
        </div>
      </div>

      {/* SECTION 1: Live Processing Queue */}
      <section className="bg-white rounded-2xl border border-[#E2E6EC] overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E2E6EC] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-[#0F172A]">Active &amp; Recent Queue Jobs</h2>
            <p className="text-[11px] text-[#64748B]">
              Jobs run one image at a time to protect your Kaggle GPU session. Partial progress is saved immediately after every image.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-[#E2E6EC] bg-[#F6F7F9] p-0.5 text-[11px]">
              {(
                [
                  { id: 'all', label: `All (${jobs.length})` },
                  { id: 'active', label: `Active (${kpis.activeJobs})` },
                  { id: 'completed', label: 'Completed' },
                  { id: 'attention', label: `Attention (${kpis.attentionJobs})` },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setJobFilter(f.id)}
                  className={`px-2.5 py-1 rounded-md font-semibold transition-colors ${
                    jobFilter === f.id ? 'bg-[#0F172A] text-white' : 'text-[#475569] hover:text-[#0F172A]'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            {hasActiveJobs && (
              <button
                type="button"
                disabled={cancelAllMut.isPending}
                onClick={() => cancelAllMut.mutate()}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-red-50 hover:bg-red-100 border border-red-200 text-[11px] font-semibold text-red-800"
              >
                <XCircle className="h-3.5 w-3.5" />
                <span>Cancel All</span>
              </button>
            )}
            {hasFinishedJobs && (
              <button
                type="button"
                disabled={clearFinishedMut.isPending}
                onClick={() => clearFinishedMut.mutate()}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#F6F7F9] hover:bg-[#EEF1F5] border border-[#E2E6EC] text-[11px] font-semibold text-[#475569]"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Clear Finished</span>
              </button>
            )}
          </div>
        </div>

        {filteredJobs.length === 0 ? (
          <div className="p-10 text-center space-y-2 text-xs text-[#64748B]">
            <Layers className="h-7 w-7 text-slate-300 mx-auto" />
            <div className="font-semibold text-[#0F172A]">
              {jobs.length === 0 ? 'Queue is empty' : 'No jobs match this filter'}
            </div>
            <p>
              {jobs.length === 0
                ? 'Select stories below and click "Queue Selected Stories" or upload a JSON/CSV file to start generating scene images.'
                : 'Switch the filter above to see other jobs.'}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[#EEF1F5]">
            {filteredJobs.map((job) => {
              const badge = STATUS_BADGE[job.status];
              const isActive = job.status === 'QUEUED' || job.status === 'RUNNING';
              const pct =
                job.totalImages > 0
                  ? Math.min(100, Math.round((job.completedImages / job.totalImages) * 100))
                  : 0;
              const jobAssets = assetsByScriptId.get(job.scriptId) || [];
              const galleryOpen = expandedGalleryJobId === job.jobId;
              const errorsOpen = expandedErrorsJobId === job.jobId;

              return (
                <div key={job.jobId} className="p-4 sm:p-5 space-y-3">
                  <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[10px] font-bold uppercase tracking-wider ${badge.cls}`}>
                          {job.status === 'RUNNING' && <Loader2 className="h-3 w-3 animate-spin" />}
                          <span>{badge.label}</span>
                        </span>
                        <span className="text-[11px] font-mono text-[#64748B]">Story #{job.scriptId}</span>
                        <span className="text-[11px] text-[#64748B] inline-flex items-center gap-1">
                          <Clock className="h-3 w-3" />
                          <span>{formatTimeShort(job.startedAt || job.createdAt)}</span>
                        </span>
                      </div>
                      <div className="text-sm font-semibold text-[#0F172A] truncate">{job.title}</div>
                      <div className="text-[11px] text-[#64748B] font-mono inline-flex items-center gap-1.5 truncate">
                        <FolderOpen className="h-3 w-3 text-[#B8862D] shrink-0" />
                        <span className="truncate">{job.folderPath}</span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {jobAssets.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setExpandedGalleryJobId(galleryOpen ? null : job.jobId)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#F6F7F9] hover:bg-[#EEF1F5] border border-[#E2E6EC] text-[11px] font-semibold text-[#0F172A]"
                        >
                          <ImageIcon className="h-3.5 w-3.5 text-[#B8862D]" />
                          <span>Preview ({jobAssets.length})</span>
                          {galleryOpen ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                        </button>
                      )}
                      {isActive && (
                        <button
                          type="button"
                          disabled={cancelJobMut.isPending}
                          onClick={() => cancelJobMut.mutate(job.jobId)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-red-50 hover:bg-red-100 border border-red-200 text-[11px] font-semibold text-red-800"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          <span>Cancel</span>
                        </button>
                      )}
                      {(job.status === 'FAILED' || job.status === 'PARTIAL' || job.status === 'CANCELLED') && (
                        <button
                          type="button"
                          disabled={retryJobMut.isPending}
                          onClick={() => retryJobMut.mutate(job.jobId)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#FFFDF7] hover:bg-[#FEF9E7] border border-[#D4A754]/70 text-[11px] font-bold text-[#8A6114]"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          <span>Retry Missing</span>
                        </button>
                      )}
                      {(job.status === 'COMPLETED' || job.status === 'PARTIAL') && (
                        <Link
                          to="/mb-rahasya?tab=studio"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#0F172A] hover:bg-[#1E293B] text-white text-[11px] font-semibold"
                        >
                          <Film className="h-3.5 w-3.5 text-[#D4A754]" />
                          <span>Render Studio</span>
                        </Link>
                      )}
                      {!isActive && (
                        <button
                          type="button"
                          onClick={() => removeJobMut.mutate(job.jobId)}
                          className="p-1.5 rounded-lg hover:bg-red-50 text-[#64748B] hover:text-red-700"
                          aria-label="Remove job from history"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Progress Bar */}
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#475569] tabular-nums">
                      <span>
                        <strong className="text-[#0F172A]">{job.completedImages}</strong> / {job.totalImages} images saved
                        {job.skippedImages > 0 ? ` · ${job.skippedImages} reused` : ''}
                        {job.failedImages > 0 ? ` · ${job.failedImages} failed` : ''}
                      </span>
                      <span>
                        {job.currentSlot === 'THUMB'
                          ? `Thumbnail (${pct}%)`
                          : job.currentScene
                            ? `Scene ${job.currentScene} · Shot ${job.currentSlot || 'A'} (${pct}%)`
                            : `${pct}%`}
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-100 overflow-hidden border border-slate-200/70">
                      <div
                        className={`h-full transition-all duration-300 ${
                          job.status === 'FAILED'
                            ? 'bg-red-500'
                            : job.status === 'COMPLETED'
                              ? 'bg-emerald-600'
                              : 'bg-[#B8862D]'
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>

                  {/* Error Drawer */}
                  {job.errors.length > 0 && (
                    <div className="rounded-lg bg-red-50/70 border border-red-200/80 px-3 py-2 text-[11px] text-red-900">
                      <button
                        type="button"
                        onClick={() => setExpandedErrorsJobId(errorsOpen ? null : job.jobId)}
                        className="w-full flex items-center justify-between gap-2 font-semibold text-left"
                      >
                        <span className="truncate">
                          {job.errors[job.errors.length - 1]}
                        </span>
                        <span className="shrink-0 text-[10px] underline">
                          {errorsOpen ? 'Hide log' : `${job.errors.length} error(s)`}
                        </span>
                      </button>
                      {errorsOpen && (
                        <ul className="mt-2 pt-2 border-t border-red-200/80 space-y-1 font-mono text-[10px]">
                          {job.errors.map((er, ei) => (
                            <li key={ei}>{er}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}

                  {/* Generated Thumbnails Preview Drawer */}
                  {galleryOpen && jobAssets.length > 0 && (
                    <div className="pt-2 border-t border-[#EEF1F5]">
                      <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-2.5">
                        {jobAssets.map((a) => (
                          <div
                            key={a.id}
                            title={a.promptText || a.title}
                            className="rounded-lg overflow-hidden border border-[#E2E6EC] bg-[#0F172A]"
                          >
                            <img
                              src={a.imageUrl}
                              alt={a.title}
                              className="w-full h-20 object-cover"
                            />
                            <div className="px-2 py-1 bg-white text-[10px] font-semibold text-[#0F172A] truncate">
                              {a.imageSlot === 'THUMB' ? 'Thumbnail Cover' : `Scene ${a.sceneIndex || '?'} · Shot ${a.imageSlot || '?'}`}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* SECTION 2: Queue Builder (All Stories & Scene Readiness) */}
      <section className="bg-white rounded-2xl border border-[#E2E6EC] overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E2E6EC] space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-[#0F172A]">Queue Stories for Batch Image Generation</h2>
              <p className="text-[11px] text-[#64748B]">
                Choose one or more stories below. Existing generated images are reused automatically unless Overwrite is checked.
              </p>
            </div>
            <button
              type="button"
              disabled={selectedScriptIds.length === 0 || queueBulkMut.isPending}
              onClick={() => queueBulkMut.mutate(selectedScriptIds)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0F172A] hover:bg-[#1E293B] text-white text-xs font-bold disabled:opacity-50"
            >
              {queueBulkMut.isPending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#D4A754]" />
              ) : (
                <Play className="h-3.5 w-3.5 text-[#D4A754]" />
              )}
              <span>Queue Selected Stories ({selectedScriptIds.length})</span>
            </button>
          </div>

          {/* Generation Options Row */}
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5 bg-[#F8FAFC] border border-[#E2E6EC] rounded-xl p-3">
            <label className="space-y-1">
              <span className="text-[10px] font-semibold text-[#475569]">Image Ratio</span>
              <select
                value={aspectOverride}
                onChange={(e) => setAspectOverride(e.target.value as 'auto' | '16:9' | '9:16')}
                className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-[#E2E6EC] text-xs text-[#0F172A]"
              >
                <option value="auto">Auto (From Story)</option>
                <option value="16:9">16:9 Landscape</option>
                <option value="9:16">9:16 Portrait</option>
              </select>
            </label>

            <label className="space-y-1">
              <span className="text-[10px] font-semibold text-[#475569]">Resolution</span>
              <select
                value={resPresetId}
                onChange={(e) => setResPresetId(e.target.value)}
                className="w-full px-2 py-1.5 rounded-lg bg-white border border-[#E2E6EC] text-xs text-[#0F172A]"
              >
                {RESOLUTION_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.id}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1 lg:col-span-2">
              <span className="text-[10px] font-semibold text-[#475569]">Style Preset</span>
              <select
                value={stylePreset}
                onChange={(e) => setStylePreset(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-[#E2E6EC] text-xs text-[#0F172A]"
              >
                {STYLE_PRESETS.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1">
              <span className="text-[10px] font-semibold text-[#475569]">Steps (Rec: 14)</span>
              <input
                type="number"
                min={1}
                max={50}
                value={steps}
                onChange={(e) => setSteps(Number(e.target.value))}
                className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-[#E2E6EC] text-xs text-[#0F172A] tabular-nums"
              />
            </label>

            <label className="space-y-1">
              <span className="text-[10px] font-semibold text-[#475569]">CFG Guidance</span>
              <input
                type="number"
                min={0.5}
                max={20}
                step={0.5}
                value={cfg}
                onChange={(e) => setCfg(Number(e.target.value))}
                className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-[#E2E6EC] text-xs text-[#0F172A] tabular-nums"
              />
            </label>

            <label className="space-y-1">
              <span className="text-[10px] font-semibold text-[#475569]">Sampler</span>
              <select
                value={sampler}
                onChange={(e) => setSampler(e.target.value as 'euler' | 'dpmpp_2m' | 'heun' | 'ddim' | 'uni_pc')}
                className="w-full px-2 py-1.5 rounded-lg bg-white border border-[#E2E6EC] text-xs text-[#0F172A]"
              >
                <option value="euler">euler</option>
                <option value="dpmpp_2m">dpmpp_2m</option>
                <option value="heun">heun</option>
                <option value="uni_pc">uni_pc</option>
                <option value="ddim">ddim</option>
              </select>
            </label>

            <div className="flex flex-col justify-center gap-1.5 pt-2 text-xs">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeThumbnail}
                  onChange={(e) => setIncludeThumbnail(e.target.checked)}
                  className="rounded border-[#CBD5E1]"
                />
                <span className="font-medium text-[#0F172A]">Include thumb</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={overwriteExisting}
                  onChange={(e) => setOverwriteExisting(e.target.checked)}
                  className="rounded border-[#CBD5E1]"
                />
                <span className="font-medium text-[#0F172A]">Overwrite</span>
              </label>
            </div>
          </div>

          {/* Search & Filter Row */}
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="h-3.5 w-3.5 text-[#94A3B8] absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={storySearch}
                  onChange={(e) => setStorySearch(e.target.value)}
                  placeholder="Search stories..."
                  className="pl-8 pr-3 py-1.5 rounded-lg bg-[#F6F7F9] border border-[#E2E6EC] text-xs text-[#0F172A] w-56"
                />
              </div>

              <div className="inline-flex rounded-lg border border-[#E2E6EC] bg-[#F6F7F9] p-0.5 text-[11px]">
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'pending', label: 'Needs Images' },
                    { id: 'partial', label: 'Partial' },
                    { id: 'ready', label: 'Ready' },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setStoryFilter(f.id)}
                    className={`px-2.5 py-1 rounded-md font-semibold ${
                      storyFilter === f.id ? 'bg-[#0F172A] text-white' : 'text-[#475569]'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-2 text-[11px]">
              <button
                type="button"
                onClick={() => {
                  const missingIds = filteredScripts
                    .filter((s) => getScriptImageStats(s, assetKeySet).readiness !== 'ready')
                    .map((s) => s.id);
                  setSelectedScriptIds(missingIds);
                }}
                className="font-semibold text-[#8A6114] hover:underline"
              >
                Select Missing
              </button>
              {selectedScriptIds.length > 0 && (
                <>
                  <span className="text-[#CBD5E1]">|</span>
                  <button
                    type="button"
                    onClick={() => setSelectedScriptIds([])}
                    className="font-semibold text-[#64748B] hover:text-[#0F172A]"
                  >
                    Clear ({selectedScriptIds.length})
                  </button>
                </>
              )}
            </div>
          </div>
        </div>

        {scriptsLoading ? (
          <div className="p-10 text-center text-xs text-[#64748B] flex items-center justify-center gap-2">
            <Loader2 className="h-4 w-4 animate-spin text-[#B8862D]" />
            <span>Loading stories...</span>
          </div>
        ) : filteredScripts.length === 0 ? (
          <div className="p-10 text-center space-y-3 text-xs text-[#64748B]">
            <div>
              {scripts.length === 0
                ? 'No story scripts uploaded yet. Upload a JSON or CSV file to start generating scene images.'
                : 'No stories match your current filter.'}
            </div>
            {scripts.length === 0 && (
              <button
                type="button"
                onClick={() => setShowImportModal(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#B8862D] text-[#090D16] font-bold"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>Upload Stories (JSON / CSV)</span>
              </button>
            )}
          </div>
        ) : (
          <div className="divide-y divide-[#EEF1F5]">
            {filteredScripts.map((sc) => {
              const stats = getScriptImageStats(sc, assetKeySet);
              const checked = selectedScriptIds.includes(sc.id);
              const activeJob = latestJobByScriptId.get(sc.id);
              const isRunning = activeJob && (activeJob.status === 'QUEUED' || activeJob.status === 'RUNNING');
              const pct = stats.targetImages > 0 ? Math.round((stats.generatedCount / stats.targetImages) * 100) : 0;

              return (
                <div key={sc.id} className="p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 hover:bg-[#F8FAFC]/70 transition-colors">
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) => {
                        if (e.target.checked) {
                          setSelectedScriptIds((prev) => (prev.includes(sc.id) ? prev : [...prev, sc.id]));
                        } else {
                          setSelectedScriptIds((prev) => prev.filter((id) => id !== sc.id));
                        }
                      }}
                      className="mt-1 rounded border-[#CBD5E1]"
                      aria-label={`Select ${sc.title}`}
                    />
                    <div className="min-w-0 space-y-1.5 flex-1">
                      <div className="flex flex-wrap items-center gap-2 text-[10px] font-bold uppercase tracking-wider">
                        <span className="text-[#B8862D]">{MB_EPIC_LABELS[sc.epic] || sc.epic}</span>
                        <span className="text-[#CBD5E1]">·</span>
                        <span className="text-[#475569] font-mono">{sc.script.aspectRatio || '16:9'}</span>
                        <span className="text-[#CBD5E1]">·</span>
                        <span className="text-[#475569] font-mono tabular-nums">
                          {stats.sceneCount} scenes · {stats.promptCount} prompts
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded border ${
                            isRunning
                              ? 'bg-[#FFFDF7] text-[#8A6114] border-[#D4A754]'
                              : stats.readiness === 'ready'
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : stats.readiness === 'partial'
                                  ? 'bg-amber-50 text-amber-700 border-amber-200'
                                  : 'bg-slate-100 text-slate-600 border-slate-200'
                          }`}
                        >
                          {isRunning
                            ? 'In Queue'
                            : stats.readiness === 'ready'
                              ? 'Ready for Video'
                              : stats.readiness === 'partial'
                                ? 'Partial'
                                : 'Needs Images'}
                        </span>
                      </div>

                      <div className="text-sm font-semibold text-[#0F172A] truncate">{sc.title}</div>

                      <div className="flex items-center gap-3 max-w-md">
                        <div className="flex-1 h-1.5 rounded-full bg-slate-200 overflow-hidden">
                          <div
                            className={`h-full transition-all ${
                              stats.readiness === 'ready' ? 'bg-emerald-600' : 'bg-[#B8862D]'
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <span className="text-[11px] font-mono text-[#475569] tabular-nums shrink-0">
                          {stats.generatedCount}/{stats.targetImages} images{stats.hasThumbnailGenerated ? ' · thumb ok' : ''}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 pl-7 lg:pl-0">
                    <button
                      type="button"
                      disabled={Boolean(isRunning) || queueSingleMut.isPending || stats.sceneCount === 0}
                      onClick={() => queueSingleMut.mutate(sc.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0F172A] hover:bg-[#1E293B] text-white text-xs font-semibold disabled:opacity-50"
                    >
                      {isRunning ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-[#D4A754]" />
                      ) : (
                        <Sparkles className="h-3.5 w-3.5 text-[#D4A754]" />
                      )}
                      <span>
                        {isRunning
                          ? 'Queued'
                          : stats.readiness === 'partial'
                            ? 'Resume Missing'
                            : stats.readiness === 'ready'
                              ? 'Regenerate'
                              : 'Generate Images'}
                      </span>
                    </button>

                    <Link
                      to="/mb-rahasya?tab=saved"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#F6F7F9] hover:bg-[#EEF1F5] border border-[#E2E6EC] text-xs font-medium text-[#0F172A]"
                    >
                      <span>Studio</span>
                      <ArrowRight className="h-3 w-3" />
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <MbImportJsonCsvModal
        open={showImportModal}
        onClose={() => setShowImportModal(false)}
        onImported={(res) => {
          queryClient.invalidateQueries({ queryKey: ['mb-scripts'] });
          queryClient.invalidateQueries({ queryKey: ['mb-image-gen-jobs'] });
          if (res.importedScripts.length > 0 && res.autoGenerateImages) {
            queueBulkMut.mutate(res.importedScripts.map((s) => s.id));
          } else {
            flash(
              'ok',
              `Imported ${res.importedScripts.length} story script(s). Select them below to queue Kaggle GPU image generation.`
            );
          }
        }}
      />
    </div>
  );
};
