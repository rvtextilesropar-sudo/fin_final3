import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  BookOpen,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  FileCode2,
  FileSpreadsheet,
  FileText,
  Film,
  FolderUp,
  Image as ImageIcon,
  Landmark,
  Languages,
  Layers,
  Loader2,
  Lock,
  Mic,
  Play,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Shuffle,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
  X,
  Zap,
} from 'lucide-react';
import { apiFetch, downloadAuthenticatedFile } from '../services/api';
import { AuthenticatedVideoPlayer } from '../components/AuthenticatedVideoPlayer';
import { MbImportJsonCsvModal } from '../components/MbImportJsonCsvModal';
import { MbRahasyaPreview } from '../components/MbRahasyaPreview';
import { MbTestPublishModal } from '../components/MbTestPublishModal';
import { AuthThumbImg, MbThumbnailHistoryModal } from '../components/MbThumbnailHistoryModal';
import { MbUniquenessReportPanel } from '../components/MbUniquenessReportPanel';
import { MbVoiceHookAlignmentPanel } from '../components/MbVoiceHookAlignmentPanel';
import {
  MB_BRAND_DEFAULTS,
  MB_EPIC_LABELS,
  MB_HOOK_MOOD_META,
  MB_MOOD_THEME_LIST,
  MB_PILLAR_LABELS,
  MB_PILLAR_LABELS_HI,
  MB_ROLE_LABELS_HI,
  MB_SOURCE_LABELS,
  estimateScenesDurationSec,
  hasRenderableVideo,
  type MBEpic,
  type MBHookMood,
  type MBMoodThemeId,
  type MBPillar,
  type MBRenderMode,
  type MBSceneBeat,
  type MBScriptBlueprint,
  type MBScriptRecord,
  type MBStoryRecord,
  type MBVisualAssetRecord,
  type MBVoiceId,
} from '../shared/mbRahasyaTypes';
import { exportBlueprintToCsv, exportBlueprintToJson } from '../shared/documentaryImportExport';
import {
  DOC_CAPTION_STYLE_LABELS,
  DOC_FRAME_MODE_LABELS,
  DOC_HEADER_STYLE_LABELS,
  DOC_RENDER_TEMPLATES,
  DOC_RENDER_TEMPLATE_MAP,
  DOC_TEMPLATE_FAMILY_LABELS,
  DOC_TEXTURE_MODE_LABELS,
  matchDocRenderTemplatesForStory,
  type DocTemplateFamily,
} from '../shared/docRenderTemplates';
import {
  evaluateScriptImageReadiness,
  formatImagePendingRenderError,
  type StoryImageReadinessReport,
} from '../shared/storyImageReadiness';

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error(`Could not read ${file.name}`));
    };
    reader.onerror = () => reject(new Error(`Failed reading ${file.name}`));
    reader.readAsDataURL(file);
  });
}

function isSupportedImageFile(file: File): boolean {
  const mime = (file.type || '').toLowerCase();
  if (mime === 'image/jpeg' || mime === 'image/jpg' || mime === 'image/png' || mime === 'image/webp') {
    return true;
  }
  return /\.(jpe?g|png|webp)$/i.test(file.name);
}

interface OverviewResponse {
  brand: {
    id: number | null;
    name: string;
    wordmark: string;
    handle: string;
    website: string;
    tagline: string;
    voiceProvider: MBVoiceId;
  };
  geminiConfigured: boolean;
  stats: {
    stories: number;
    visualAssets: number;
    scripts: number;
    renderedVideos: number;
  };
  themes: typeof MB_MOOD_THEME_LIST;
  assets: MBVisualAssetRecord[];
  recentScripts: MBScriptRecord[];
}

interface RenderJobSummary {
  jobId: string;
  scriptId: number | null;
  title: string;
  renderMode: string;
  aspectRatio: string;
  requestedTemplateId?: string;
  renderTemplateId?: string | null;
  renderTemplateName?: string | null;
  templateSelectionMode?: string | null;
  voiceProvider?: string | null;
  voiceProviderUsed?: string | null;
  voiceName?: string | null;
  fallbackUsed?: boolean;
  status: string;
  progress: number;
  errorMessage: string | null;
  startedAt: string | null;
  completedAt: string | null;
}

interface TtsConfigStatus {
  url: string;
  hasApiKey: boolean;
  maskedKeyHint: string;
  apiMode: 'generate' | 'v1_tts';
  allowFallbackToDefault: boolean;
  configured?: boolean;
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

function normalizeAllowedVoice(v?: string | null): 'maya2_tts' | 'edge_neural_madhur' | 'edge_neural_swara' {
  if (v === 'edge_neural_swara') return 'edge_neural_swara';
  if (v === 'edge_neural_madhur') return 'edge_neural_madhur';
  return 'maya2_tts';
}

function formatVoiceProviderLabel(provider?: string | null, voiceName?: string | null): string {
  if (!provider) return 'Not set';
  if (provider === 'custom_upload') return voiceName ? `Uploaded Voice (${voiceName})` : 'Uploaded Voice';
  if (provider === 'maya2_tts' || provider === 'mithi_v2_flash') return voiceName ? `Custom TTS (${voiceName})` : 'Custom TTS';
  if (provider === 'edge_neural_swara') return 'Swara / Neerja';
  if (provider === 'edge_neural_madhur') return 'Madhur Neural (Male)';
  if (provider === 'google_tts') return 'Google TTS (fallback)';
  return voiceName || provider;
}

function getRenderStageLabel(status: string, progress: number, voiceLabel: string): string {
  if (status === 'QUEUED' || status === 'PENDING') return `Queued — starting render with ${voiceLabel}...`;
  if (status === 'COMPLETED') return 'Render complete — ready to play & download.';
  if (status === 'FAILED') return 'Render failed.';
  if (status === 'CANCELLED') return 'Render cancelled.';
  if (progress < 35) return `Generating Hindi voiceover (${voiceLabel})...`;
  if (progress < 82) return 'Rendering scenes, dual shots & captions...';
  return 'Mixing audio, finalizing MP4 & running QA check...';
}

type StudioTab = 'stories' | 'studio' | 'alignment' | 'vault' | 'saved' | 'uniqueness';
type ScriptLanguage = 'hi' | 'hinglish';

const ALL_PILLARS = Object.keys(MB_PILLAR_LABELS) as MBPillar[];

const SERIES_OPTIONS: Array<{ id: 'all' | MBEpic; label: string }> = [
  { id: 'all', label: 'All Series' },
  { id: 'empires', label: 'Empires & Billionaires' },
  { id: 'crises', label: 'Scams, Crashes & Systems' },
  { id: 'india', label: 'India & Middle Class' },
];

export const MbRahasyaStudioPage: React.FC = () => {
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = (searchParams.get('tab') as StudioTab) || 'stories';

  const [tab, setTab] = useState<StudioTab>(initialTab);
  const [lang, setLang] = useState<ScriptLanguage>('hi');
  const [seriesFilter, setSeriesFilter] = useState<'all' | MBEpic>('all');
  const [pillarFilter, setPillarFilter] = useState<'all' | MBPillar>('all');
  const [searchInput, setSearchInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedStoryId, setSelectedStoryId] = useState<number | null>(null);
  const [selectedHookIdx, setSelectedHookIdx] = useState(0);

  // Active Studio Script State
  const [activeScript, setActiveScript] = useState<MBScriptRecord | null>(null);
  const [activeSceneIndex, setActiveSceneIndex] = useState(0);
  const [thumbPromptDraft, setThumbPromptDraft] = useState('');
  const [videoFormat, setVideoFormat] = useState<'16:9' | '9:16'>('16:9');
  const [renderMode, setRenderMode] = useState<MBRenderMode>('cinema');
  const initialTemplateParam = searchParams.get('template');
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>(() => {
    if (
      initialTemplateParam === 'random' ||
      initialTemplateParam === 'auto' ||
      (initialTemplateParam && DOC_RENDER_TEMPLATE_MAP[initialTemplateParam])
    ) {
      return initialTemplateParam;
    }
    return 'auto';
  });
  const [renderJobId, setRenderJobId] = useState<string | null>(null);
  const [renderedCoverUrl, setRenderedCoverUrl] = useState<string | null>(null);
  const [renderStatus, setRenderStatus] = useState<{ status: string; progress: number; error?: string } | null>(null);
  const [selectedThumbStyleId, setSelectedThumbStyleId] = useState<string>('auto');
  const [rerenderNewThumb, setRerenderNewThumb] = useState<boolean>(true);
  const [thumbRevision, setThumbRevision] = useState<number>(0);
  const [coverRevision, setCoverRevision] = useState<number>(0);
  const [thumbModalTarget, setThumbModalTarget] = useState<{ scriptId: number; coverUrl?: string | null } | null>(null);
  const [buildingThumbPrompt, setBuildingThumbPrompt] = useState<boolean>(false);

  // Bulk Render Selection & Import Modal
  const [showImportModal, setShowImportModal] = useState(false);
  const [bulkSelectedIds, setBulkSelectedIds] = useState<number[]>([]);
  const [savedFilter, setSavedFilter] = useState<'all' | 'rendered' | 'draft'>('all');

  // Vault upload & Bulk Folder/Multi-Image Upload
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const bulkVaultFilesInputRef = useRef<HTMLInputElement | null>(null);
  const bulkVaultFolderInputRef = useRef<HTMLInputElement | null>(null);
  const bulkStudioFilesInputRef = useRef<HTMLInputElement | null>(null);
  const bulkStudioFolderInputRef = useRef<HTMLInputElement | null>(null);
  const [bulkUploadProgress, setBulkUploadProgress] = useState<{
    done: number;
    total: number;
    active: boolean;
  } | null>(null);
  const [uploadTitle, setUploadTitle] = useState('');
  const [uploadEpic, setUploadEpic] = useState<MBEpic>('empires');
  const [uploadMood, setUploadMood] = useState<MBMoodThemeId>('wallstreet_obsidian');

  // Feedback toast (single managed timer prevents overlapping clears/flicker)
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [confirmDeleteVideoJobId, setConfirmDeleteVideoJobId] = useState<string | null>(null);
  const [testPublishScriptId, setTestPublishScriptId] = useState<number | null>(null);
  const flashTimerRef = useRef<number | null>(null);
  const activeScriptIdRef = useRef<number | null>(null);
  const handledRenderJobsRef = useRef<Set<string>>(new Set());
  const isMountedRef = useRef(true);

  activeScriptIdRef.current = activeScript?.id ?? null;

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    setRenderedCoverUrl(null);
  }, [activeScript?.renderJobId]);

  useEffect(() => {
    const paramTpl = searchParams.get('template');
    if (paramTpl === 'random' || paramTpl === 'auto' || (paramTpl && DOC_RENDER_TEMPLATE_MAP[paramTpl])) {
      setSelectedTemplateId(paramTpl);
    }
  }, [searchParams]);

  const flash = (type: 'ok' | 'err', text: string) => {
    if (flashTimerRef.current !== null) {
      window.clearTimeout(flashTimerRef.current);
    }
    setNotice({ type, text });
    flashTimerRef.current = window.setTimeout(() => {
      setNotice((prev) => (prev?.text === text ? null : prev));
      flashTimerRef.current = null;
    }, 5000);
  };

  useEffect(() => {
    return () => {
      if (flashTimerRef.current !== null) {
        window.clearTimeout(flashTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const paramTab = searchParams.get('tab') as StudioTab | null;
    if (paramTab && ['stories', 'studio', 'alignment', 'vault', 'saved'].includes(paramTab)) {
      setTab(paramTab);
    }
  }, [searchParams]);

  const switchTab = (next: StudioTab) => {
    setTab(next);
    const nextParams = new URLSearchParams(searchParams);
    if (next === 'stories') nextParams.delete('tab');
    else nextParams.set('tab', next);
    setSearchParams(nextParams, { replace: true });
  };

  useEffect(() => {
    const timer = window.setTimeout(() => setSearchQuery(searchInput.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  // Data queries
  const { data: overview } = useQuery({
    queryKey: ['mb-overview'],
    queryFn: () => apiFetch<OverviewResponse>('/mb/overview'),
  });

  const { data: storiesData, isLoading: storiesLoading } = useQuery({
    queryKey: ['mb-stories', seriesFilter, pillarFilter, searchQuery],
    queryFn: () => {
      const qs = new URLSearchParams({ limit: '500', offset: '0' });
      if (seriesFilter !== 'all') qs.set('epic', seriesFilter);
      if (pillarFilter !== 'all') qs.set('pillar', pillarFilter);
      if (searchQuery) qs.set('q', searchQuery);
      return apiFetch<{ stories: MBStoryRecord[]; total: number }>(`/mb/stories?${qs.toString()}`);
    },
  });

  const { data: allStoriesForCount } = useQuery({
    queryKey: ['mb-stories-all-summary'],
    queryFn: () => apiFetch<{ stories: MBStoryRecord[]; total: number }>('/mb/stories?limit=500&offset=0'),
  });

  const { data: assetsData } = useQuery({
    queryKey: ['mb-assets'],
    queryFn: () => apiFetch<{ assets: MBVisualAssetRecord[] }>('/mb/assets'),
  });

  const { data: scriptsData } = useQuery({
    queryKey: ['mb-scripts'],
    queryFn: () => apiFetch<{ scripts: MBScriptRecord[] }>('/mb/scripts?limit=500&offset=0'),
  });

  const { data: renderJobsData } = useQuery({
    queryKey: ['mb-render-jobs'],
    queryFn: () => apiFetch<{ jobs: RenderJobSummary[] }>('/mb/render-jobs?limit=250'),
    refetchInterval: (query) => {
      const list = query.state.data?.jobs || [];
      const hasActive = list.some((j) => j.status === 'QUEUED' || j.status === 'RUNNING' || j.status === 'PENDING');
      return hasActive ? 2500 : tab === 'saved' ? 8000 : false;
    },
  });

  const {
    data: ttsConfigData,
    isFetching: ttsConfigChecking,
    refetch: refetchTtsConfig,
  } = useQuery({
    queryKey: ['mb-tts-config'],
    queryFn: () => apiFetch<TtsConfigStatus>('/mb/tts-config'),
    staleTime: 0,
    refetchOnMount: 'always',
  });

  type MbImageGenJobSummary = {
    jobId: string;
    scriptId: number;
    storyId: number | null;
    title: string;
    status: 'QUEUED' | 'RUNNING' | 'COMPLETED' | 'PARTIAL' | 'FAILED' | 'CANCELLED';
    totalImages: number;
    completedImages: number;
    failedImages: number;
    skippedImages: number;
    currentScene: number | null;
    currentSlot: 'A' | 'B' | 'THUMB' | null;
    folderPath: string;
    errors: string[];
    updatedAt: string;
  };

  const { data: imageGenJobsData } = useQuery({
    queryKey: ['mb-image-gen-jobs'],
    queryFn: () => apiFetch<{ jobs: MbImageGenJobSummary[] }>('/mb/image-gen-jobs?limit=250'),
    refetchInterval: (query) => {
      const list = query.state.data?.jobs || [];
      const hasActive = list.some((j) => j.status === 'QUEUED' || j.status === 'RUNNING');
      return hasActive ? 2500 : tab === 'saved' || tab === 'studio' ? 10000 : false;
    },
  });

  type ThumbStyleOption = {
    id: string;
    index: number;
    name: string;
    family: string;
    textZone: string;
    disabled?: boolean;
    isFlagship?: boolean;
    competitorBenchmark?: string;
  };
  const { data: thumbStylesData } = useQuery({
    queryKey: ['mb-thumbnail-styles'],
    queryFn: () => apiFetch<{ styles: ThumbStyleOption[] }>('/mb/thumbnails/styles'),
    staleTime: 60_000,
  });
  const activeThumbStyles = useMemo(
    () => (thumbStylesData?.styles || []).filter((s) => !s.disabled),
    [thumbStylesData]
  );

  const stories = storiesData?.stories || [];
  const allStories = allStoriesForCount?.stories || [];
  const assets = assetsData?.assets || overview?.assets || [];
  const assetKeySet = useMemo(() => new Set(assets.map((a) => a.assetKey)), [assets]);
  const getStoryReadiness = (story: MBStoryRecord): StoryImageReadinessReport =>
    story.imageReadiness || evaluateScriptImageReadiness(story.script, assetKeySet);
  const getScriptReadiness = (sc: MBScriptRecord): StoryImageReadinessReport =>
    sc.imageReadiness || evaluateScriptImageReadiness(sc.script, assetKeySet);
  const imageGenJobs = imageGenJobsData?.jobs || [];
  const latestImgJobByScriptId = useMemo(() => {
    const map = new Map<number, MbImageGenJobSummary>();
    for (const j of imageGenJobs) {
      if (!map.has(j.scriptId)) map.set(j.scriptId, j);
    }
    return map;
  }, [imageGenJobs]);
  const prevImgCompletedRef = useRef<string>('');
  useEffect(() => {
    const sig = imageGenJobs.map((j) => `${j.jobId}:${j.status}:${j.completedImages}`).join('|');
    if (prevImgCompletedRef.current && prevImgCompletedRef.current !== sig) {
      queryClient.invalidateQueries({ queryKey: ['mb-scripts'] });
      queryClient.invalidateQueries({ queryKey: ['mb-stories'] });
      queryClient.invalidateQueries({ queryKey: ['mb-stories-all-summary'] });
      queryClient.invalidateQueries({ queryKey: ['mb-assets'] });
      const currentId = activeScriptIdRef.current;
      if (currentId) {
        apiFetch<{ script: MBScriptRecord }>(`/mb/scripts/${currentId}`)
          .then((r) => {
            if (activeScriptIdRef.current === currentId) {
              setActiveScript(r.script);
            }
          })
          .catch(() => {});
      }
    }
    prevImgCompletedRef.current = sig;
  }, [imageGenJobs, queryClient]);
  const scripts = scriptsData?.scripts || [];
  const recentRenderJobs = renderJobsData?.jobs || [];
  const latestJobByScriptId = useMemo(() => {
    const map = new Map<number, RenderJobSummary>();
    for (const j of recentRenderJobs) {
      if (j.scriptId && !map.has(j.scriptId)) {
        map.set(j.scriptId, j);
      }
    }
    return map;
  }, [recentRenderJobs]);

  const pillarCounts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const s of allStories) {
      map[s.pillar] = (map[s.pillar] || 0) + 1;
    }
    return map;
  }, [allStories]);

  const selectedStory = useMemo(() => {
    if (!stories.length) return null;
    return stories.find((s) => s.id === selectedStoryId) || stories[0];
  }, [stories, selectedStoryId]);

  useEffect(() => {
    if (selectedStory && selectedStory.id !== selectedStoryId) {
      setSelectedStoryId(selectedStory.id);
      setSelectedHookIdx(selectedStory.script.selectedHookIndex || 0);
    }
  }, [selectedStory, selectedStoryId]);

  useEffect(() => {
    if (scripts.length === 0) return;
    if (!activeScript) {
      setActiveScript(scripts[0]);
      setVideoFormat(scripts[0].script.aspectRatio === '9:16' ? '9:16' : '16:9');
      return;
    }
    const serverRow = scripts.find((s) => s.id === activeScript.id);
    if (
      serverRow &&
      (serverRow.renderJobId !== activeScript.renderJobId ||
        serverRow.videoAvailable !== activeScript.videoAvailable ||
        serverRow.status !== activeScript.status ||
        serverRow.updatedAt !== activeScript.updatedAt)
    ) {
      setActiveScript((prev) =>
        prev && prev.id === serverRow.id
          ? {
              ...prev,
              renderJobId: serverRow.renderJobId,
              videoAvailable: serverRow.videoAvailable,
              status: serverRow.status,
              updatedAt: serverRow.updatedAt,
              script: serverRow.script,
            }
          : prev
      );
    }
  }, [activeScript, scripts]);

  // Auto-resume tracking when switching to a script that already has a queued/running render job
  useEffect(() => {
    if (!activeScript) {
      setRenderStatus(null);
      return;
    }
    const latest = latestJobByScriptId.get(activeScript.id);
    if (
      latest &&
      !handledRenderJobsRef.current.has(latest.jobId) &&
      (latest.status === 'QUEUED' || latest.status === 'PENDING' || latest.status === 'RUNNING')
    ) {
      setRenderJobId((prev) => (prev === latest.jobId ? prev : latest.jobId));
      setRenderStatus({
        status: latest.status,
        progress: latest.progress || 0,
        error: latest.errorMessage || undefined,
      });
    } else if (!renderJobId && latest && latest.status === 'FAILED') {
      setRenderStatus({
        status: 'FAILED',
        progress: latest.progress || 0,
        error: latest.errorMessage || 'Render failed.',
      });
    } else if (!renderJobId) {
      setRenderStatus(null);
    }
  }, [activeScript?.id, latestJobByScriptId, renderJobId]);

  // Poll render job if active (depends only on renderJobId so completion never re-triggers an infinite loop)
  useEffect(() => {
    if (!renderJobId) return;
    if (handledRenderJobsRef.current.has(renderJobId)) return;

    const jobIdAtStart = renderJobId;
    let cancelled = false;
    let timerId: number | null = null;

    const poll = async () => {
      try {
        const res = await apiFetch<{
          job?: { status: string; progress?: number; error?: string; errorMessage?: string | null };
          status?: string;
          progress?: number;
          error?: string;
        }>(`/mb/render-jobs/${encodeURIComponent(jobIdAtStart)}`);
        if (cancelled) return;
        const st = res.job?.status || res.status || 'RUNNING';
        const pr = res.job?.progress ?? res.progress ?? 0;
        const err = res.job?.errorMessage || res.job?.error || res.error || undefined;
        setRenderStatus({ status: st, progress: pr, error: err });

        if (st === 'COMPLETED' || st === 'FAILED' || st === 'CANCELLED') {
          handledRenderJobsRef.current.add(jobIdAtStart);
          if (st === 'COMPLETED') {
            flash('ok', 'Documentary video render completed with fresh thumbnail cover.');
            setCoverRevision((n) => n + 1);
            setThumbRevision((n) => n + 1);
            queryClient.invalidateQueries({ queryKey: ['mb-assets'] });
            const currentId = activeScriptIdRef.current;
            if (currentId) {
              try {
                const refreshed = await apiFetch<{ script: MBScriptRecord }>(`/mb/scripts/${currentId}`);
                if (isMountedRef.current && activeScriptIdRef.current === currentId) {
                  setActiveScript(refreshed.script);
                }
              } catch {
                // fallback handled by mb-scripts query invalidation sync
              }
            }
          } else if (err) {
            flash('err', `Render failed: ${err}`);
          }
          if (isMountedRef.current) {
            setRenderJobId((prev) => (prev === jobIdAtStart ? null : prev));
          }
          queryClient.invalidateQueries({ queryKey: ['mb-scripts'] });
          queryClient.invalidateQueries({ queryKey: ['mb-overview'] });
          queryClient.invalidateQueries({ queryKey: ['mb-render-jobs'] });
          queryClient.invalidateQueries({ queryKey: ['mb-uniqueness-report'] });
          return;
        }
      } catch {
        // retry silently
      }
      if (!cancelled) {
        timerId = window.setTimeout(poll, 2000);
      }
    };

    poll();
    return () => {
      cancelled = true;
      if (timerId !== null) window.clearTimeout(timerId);
    };
  }, [renderJobId, queryClient]);

  // Mutations
  const loadStoryMut = useMutation({
    mutationFn: (p: { storyId: number; hookMood?: MBHookMood; themeId?: MBMoodThemeId }) =>
      apiFetch<{ script: MBScriptRecord }>('/mb/scripts/from-story', {
        method: 'POST',
        body: JSON.stringify(p),
      }),
    onSuccess: (res) => {
      setActiveScript(res.script);
      setActiveSceneIndex(0);
      queryClient.invalidateQueries({ queryKey: ['mb-scripts'] });
      queryClient.invalidateQueries({ queryKey: ['mb-overview'] });
      switchTab('studio');
      flash('ok', 'Documentary loaded into Script & Video Studio.');
    },
    onError: (err) => flash('err', err instanceof Error ? err.message : 'Failed to load documentary.'),
  });

  const bulkRenderMut = useMutation({
    mutationFn: (scriptIds: number[]) =>
      apiFetch<{ queued: boolean; queuedCount: number; jobs: Array<{ jobId: string; scriptId: number }> }>('/mb/scripts/bulk-render', {
        method: 'POST',
        body: JSON.stringify({
          scriptIds,
          aspectRatio: videoFormat,
          renderMode,
          templateId: selectedTemplateId,
          voiceProvider: normalizeAllowedVoice(activeScript?.voiceProvider),
          thumbnailStyleId: selectedThumbStyleId !== 'auto' ? selectedThumbStyleId : undefined,
          regenerateThumbnailOnRerender: rerenderNewThumb,
        }),
      }),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['mb-render-jobs'] });
      queryClient.invalidateQueries({ queryKey: ['mb-scripts'] });
      if (res.jobs[0]) {
        setRenderJobId(res.jobs[0].jobId);
      }
      const modeLabel =
        renderMode === 'fast'
          ? 'Draft 720p (Static Preview)'
          : renderMode === 'cinema_720'
            ? 'Cinema 720p (Full Motion)'
            : 'Cinema 1080p (Full Motion)';
      flash('ok', `Queued ${res.queuedCount} video render(s) in ${modeLabel} mode.`);
    },
    onError: (err) => flash('err', err instanceof Error ? err.message : 'Bulk render queueing failed.'),
  });

  const generateImagesMut = useMutation({
    mutationFn: (p: { scriptId: number; overwriteExisting?: boolean }) =>
      apiFetch<{ queued: boolean; job: MbImageGenJobSummary }>(`/mb/scripts/${p.scriptId}/generate-images`, {
        method: 'POST',
        body: JSON.stringify({
          aspectRatio: videoFormat,
          overwriteExisting: Boolean(p.overwriteExisting),
        }),
      }),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['mb-image-gen-jobs'] });
      flash('ok', `Started Kaggle GPU batch image generation (${res.job.totalImages} images -> ${res.job.folderPath}).`);
    },
    onError: (err) => flash('err', err instanceof Error ? err.message : 'Could not start image generation.'),
  });

  const bulkGenerateImagesMut = useMutation({
    mutationFn: (scriptIds: number[]) =>
      apiFetch<{ queued: boolean; queuedCount: number; jobs: MbImageGenJobSummary[] }>('/mb/scripts/bulk-generate-images', {
        method: 'POST',
        body: JSON.stringify({ scriptIds }),
      }),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['mb-image-gen-jobs'] });
      flash('ok', `Queued Kaggle GPU image generation for ${res.queuedCount} story(ies). Images will save into story folders automatically.`);
    },
    onError: (err) => flash('err', err instanceof Error ? err.message : 'Could not queue batch image generation.'),
  });

  const cancelImageGenMut = useMutation({
    mutationFn: (jobId: string) =>
      apiFetch<{ job: MbImageGenJobSummary }>(`/mb/image-gen-jobs/${encodeURIComponent(jobId)}/cancel`, {
        method: 'POST',
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['mb-image-gen-jobs'] });
      flash('ok', 'Image generation batch cancelled.');
    },
    onError: (err) => flash('err', err instanceof Error ? err.message : 'Could not cancel job.'),
  });

  const updateScenePrompt = (sceneIdx: number, slot: 'A' | 'B', nextPrompt: string) => {
    if (!activeScript) return;
    const nextScenes = activeScript.script.scenes.map((sc, i): MBSceneBeat => {
      if (i !== sceneIdx) return sc;
      return slot === 'A'
        ? { ...sc, imagePrompt: nextPrompt }
        : { ...sc, secondaryImagePrompt: nextPrompt };
    });
    const nextBlueprint: MBScriptBlueprint = { ...activeScript.script, scenes: nextScenes };
    setActiveScript({ ...activeScript, script: nextBlueprint });
    updateScriptMut.mutate({ id: activeScript.id, script: nextBlueprint });
  };

  useEffect(() => {
    setThumbPromptDraft(
      activeScript?.script.thumbnailConcept?.imagePrompt ||
        activeScript?.script.thumbnailConcept?.visualScene ||
        ''
    );
    setSelectedThumbStyleId('auto');
  }, [
    activeScript?.id,
    activeScript?.script.thumbnailConcept?.imagePrompt,
  ]);

  const buildPromptForStyle = async (styleId: string, customScene?: string) => {
    if (!activeScript) return;
    setBuildingThumbPrompt(true);
    try {
      const res = await apiFetch<{
        styleId: string;
        styleName: string;
        prompt: string;
        negativeSpaceZone: string;
      }>(`/mb/scripts/${activeScript.id}/thumbnail-prompt-preview`, {
        method: 'POST',
        body: JSON.stringify({
          styleId: styleId === 'auto' ? undefined : styleId,
          customScene: customScene?.trim() || undefined,
        }),
      });
      setThumbPromptDraft(res.prompt);
      flash('ok', `Prompt tuned for ${res.styleName} (text space: ${res.negativeSpaceZone}).`);
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Could not build style prompt.');
    } finally {
      setBuildingThumbPrompt(false);
    }
  };

  const saveThumbnailPrompt = () => {
    if (!activeScript) return;
    const trimmed = thumbPromptDraft.trim();
    const existing = activeScript.script.thumbnailConcept;
    const nextBlueprint: MBScriptBlueprint = {
      ...activeScript.script,
      thumbnailConcept: {
        visualScene: existing?.visualScene || `Editorial documentary thumbnail for ${activeScript.script.titleHinglish || activeScript.title}`,
        headlineHi: existing?.headlineHi || activeScript.title,
        headlineHinglish: existing?.headlineHinglish || activeScript.script.titleHinglish || activeScript.title,
        emotionCue: existing?.emotionCue || activeScript.script.hookMood || 'question',
        colorScheme: existing?.colorScheme || 'Obsidian slate background, warm bullion gold accent',
        ...existing,
        imagePrompt: trimmed,
        preferredStyleId: selectedThumbStyleId !== 'auto' ? selectedThumbStyleId : undefined,
      },
    };
    setActiveScript({ ...activeScript, script: nextBlueprint });
    updateScriptMut.mutate({ id: activeScript.id, script: nextBlueprint });
    flash('ok', 'Thumbnail prompt & preferred style saved.');
  };

  const generateThumbnailMut = useMutation({
    mutationFn: (p: { scriptId: number; prompt?: string; styleId?: string }) =>
      apiFetch<{
        ok: boolean;
        thumbnail: { assetId: number | null; assetKey: string; imageUrl: string; filePath: string; promptUsed: string };
        script?: MBScriptRecord;
      }>(`/mb/scripts/${p.scriptId}/generate-thumbnail`, {
        method: 'POST',
        body: JSON.stringify({
          prompt: p.prompt?.trim() || undefined,
          aspectRatio: videoFormat,
          styleId: p.styleId && p.styleId !== 'auto' ? p.styleId : undefined,
        }),
      }),
    onSuccess: (res) => {
      if (res.script) setActiveScript(res.script);
      setThumbRevision((n) => n + 1);
      setCoverRevision((n) => n + 1);
      queryClient.invalidateQueries({ queryKey: ['mb-scripts'] });
      queryClient.invalidateQueries({ queryKey: ['mb-assets'] });
      flash('ok', `Thumbnail generated & saved to ${res.thumbnail.filePath}.`);
    },
    onError: (err) => flash('err', err instanceof Error ? err.message : 'Thumbnail generation failed.'),
  });

  const updateScriptMut = useMutation({
    mutationFn: (patch: { id: number; selectedHookIndex?: number; voiceProvider?: MBVoiceId; themeId?: MBMoodThemeId; script?: MBScriptBlueprint }) =>
      apiFetch<{ script: MBScriptRecord }>(`/mb/scripts/${patch.id}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      }),
    onSuccess: (res) => {
      setActiveScript(res.script);
      queryClient.invalidateQueries({ queryKey: ['mb-scripts'] });
    },
    onError: (err) => flash('err', err instanceof Error ? err.message : 'Could not save script update.'),
  });

  const handleRenderVideoClick = (sc: MBScriptRecord) => {
    const readiness = getScriptReadiness(sc);
    if (!readiness.canRenderVideo) {
      const msg = formatImagePendingRenderError(readiness, sc.title);
      setRenderStatus({ status: 'FAILED', progress: 0, error: msg });
      flash('err', msg);
      return;
    }
    renderVideoMut.mutate(sc.id);
  };

  const handleBulkRenderClick = (scriptIds: number[]) => {
    const pendingSelected = scriptIds
      .map((id) => scripts.find((s) => s.id === id))
      .filter((s): s is MBScriptRecord => Boolean(s))
      .filter((s) => !getScriptReadiness(s).canRenderVideo);
    if (pendingSelected.length > 0) {
      const msg =
        pendingSelected.length === 1
          ? formatImagePendingRenderError(getScriptReadiness(pendingSelected[0]), pendingSelected[0].title)
          : `${pendingSelected.length} selected stories still have pending images (${pendingSelected.map((p) => `"${p.title}"`).join(', ')}). Generate all scene images first before rendering.`;
      flash('err', msg);
      return;
    }
    bulkRenderMut.mutate(scriptIds);
  };

  const renderVideoMut = useMutation({
    mutationFn: (scriptId: number) =>
      apiFetch<{ jobId: string }>(`/mb/scripts/${scriptId}/render-video`, {
        method: 'POST',
        body: JSON.stringify({
          aspectRatio: videoFormat,
          renderMode,
          templateId: selectedTemplateId,
          voiceProvider: normalizeAllowedVoice(activeScript?.voiceProvider),
          thumbnailStyleId: selectedThumbStyleId !== 'auto' ? selectedThumbStyleId : undefined,
          regenerateThumbnailOnRerender: rerenderNewThumb,
        }),
      }),
    onSuccess: (res) => {
      handledRenderJobsRef.current.delete(res.jobId);
      setRenderJobId(res.jobId);
      setRenderStatus({ status: 'QUEUED', progress: 2 });
      queryClient.invalidateQueries({ queryKey: ['mb-render-jobs'] });
      const tplLabel =
        selectedTemplateId === 'random'
          ? 'Random Template'
          : selectedTemplateId === 'auto'
            ? 'Auto Rotate'
            : DOC_RENDER_TEMPLATE_MAP[selectedTemplateId]?.name || selectedTemplateId;
      const modeLabel =
        renderMode === 'fast'
          ? 'Draft 720p'
          : renderMode === 'cinema_720'
            ? 'Cinema 720p Full Motion'
            : 'Cinema 1080p Full Motion';
      flash(
        'ok',
        `${videoFormat === '16:9' ? '16:9 YouTube' : '9:16 Short'} (${modeLabel}) rendering started · Template: ${tplLabel} · Voice: ${
          formatVoiceProviderLabel(normalizeAllowedVoice(activeScript?.voiceProvider))
        }.`
      );
    },
    onError: (err) => {
      setRenderStatus({
        status: 'FAILED',
        progress: 0,
        error: err instanceof Error ? err.message : 'Could not start video render.',
      });
      flash('err', err instanceof Error ? err.message : 'Could not start video render.');
    },
  });

  const deleteRenderedVideoMut = useMutation({
    mutationFn: (jobId: string) =>
      apiFetch<{ deleted: boolean; jobId: string }>(`/mb/render-jobs/${encodeURIComponent(jobId)}`, {
        method: 'DELETE',
      }),
    onSuccess: async (_res, deletedJobId) => {
      setConfirmDeleteVideoJobId(null);
      if (renderJobId === deletedJobId) {
        setRenderJobId(null);
      }
      queryClient.setQueryData<{ scripts: MBScriptRecord[] }>(['mb-scripts'], (prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          scripts: prev.scripts.map((s) =>
            s.renderJobId === deletedJobId
              ? { ...s, renderJobId: null, videoAvailable: false, status: 'draft' }
              : s
          ),
        };
      });
      if (activeScript?.renderJobId === deletedJobId) {
        setRenderStatus(null);
        setActiveScript({
          ...activeScript,
          renderJobId: null,
          videoAvailable: false,
          status: 'draft',
        });
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['mb-render-jobs'] }),
        queryClient.invalidateQueries({ queryKey: ['mb-scripts'] }),
        queryClient.invalidateQueries({ queryKey: ['mb-overview'] }),
      ]);
      flash('ok', 'Rendered video deleted. Script draft is kept so you can re-render anytime.');
    },
    onError: (err) => {
      setConfirmDeleteVideoJobId(null);
      flash('err', err instanceof Error ? err.message : 'Could not delete rendered video.');
    },
  });

  const deleteScriptMut = useMutation({
    mutationFn: (id: number) => apiFetch(`/mb/scripts/${id}`, { method: 'DELETE' }),
    onSuccess: (_res, deletedId) => {
      queryClient.invalidateQueries({ queryKey: ['mb-scripts'] });
      queryClient.invalidateQueries({ queryKey: ['mb-overview'] });
      if (activeScript?.id === deletedId) setActiveScript(null);
      flash('ok', 'Draft removed.');
    },
  });

  const uploadAssetMut = useMutation({
    mutationFn: async (file: File) => {
      const dataUrl = await readFileAsDataUrl(file);
      return apiFetch<{ asset: MBVisualAssetRecord }>('/mb/assets/upload', {
        method: 'POST',
        body: JSON.stringify({
          title: uploadTitle.trim() || file.name.replace(/\.[^.]+$/, ''),
          epic: uploadEpic,
          characters: [uploadEpic === 'india' ? 'indian_market' : 'wall_street'],
          moodTags: [uploadMood],
          shotType: 'establishing_wide',
          dataUrl,
        }),
      });
    },
    onSuccess: () => {
      setUploadTitle('');
      if (fileInputRef.current) fileInputRef.current.value = '';
      queryClient.invalidateQueries({ queryKey: ['mb-assets'] });
      queryClient.invalidateQueries({ queryKey: ['mb-overview'] });
      flash('ok', 'Visual asset uploaded to vault.');
    },
    onError: (err) => flash('err', err instanceof Error ? err.message : 'Asset upload failed.'),
  });

  const deleteAssetMut = useMutation({
    mutationFn: (id: number) => apiFetch(`/mb/assets/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['mb-assets'] });
      queryClient.invalidateQueries({ queryKey: ['mb-overview'] });
      flash('ok', 'Uploaded image removed from vault.');
    },
    onError: (err) => flash('err', err instanceof Error ? err.message : 'Could not delete asset.'),
  });

  const autoAssignDualMut = useMutation({
    mutationFn: (p: { scriptId: number; assetIds?: number[]; preferUploadedOnly?: boolean }) =>
      apiFetch<{ script: MBScriptRecord; assignedCount: number }>(
        `/mb/scripts/${p.scriptId}/auto-assign-dual-images`,
        {
          method: 'POST',
          body: JSON.stringify({
            assetIds: p.assetIds,
            preferUploadedOnly: p.preferUploadedOnly,
          }),
        }
      ),
    onSuccess: (res) => {
      setActiveScript(res.script);
      queryClient.invalidateQueries({ queryKey: ['mb-scripts'] });
      flash('ok', `Assigned 2 distinct shots (Shot A + Shot B) across ${res.assignedCount} scenes.`);
    },
    onError: (err) => flash('err', err instanceof Error ? err.message : 'Dual-image assignment failed.'),
  });

  const handleBulkImageFiles = async (fileList: FileList | null, autoPairIntoActiveScript: boolean) => {
    if (!fileList || fileList.length === 0) return;
    const validFiles = Array.from(fileList)
      .filter(isSupportedImageFile)
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));

    if (validFiles.length === 0) {
      flash('err', 'No supported JPEG, PNG, or WebP images were found in the selection.');
      return;
    }

    const epicToUse = activeScript?.epic || uploadEpic;
    const moodToUse = activeScript?.themeId || uploadMood;
    const charTag = epicToUse === 'india' ? 'indian_market' : 'wall_street';

    setBulkUploadProgress({ done: 0, total: validFiles.length, active: true });
    const uploadedIds: number[] = [];
    const errors: string[] = [];

    try {
      const CHUNK_SIZE = 4;
      for (let i = 0; i < validFiles.length; i += CHUNK_SIZE) {
        const chunk = validFiles.slice(i, i + CHUNK_SIZE);
        const items = await Promise.all(
          chunk.map(async (f, idx) => ({
            title: f.name.replace(/\.[^.]+$/, '').slice(0, 115) || `Scene Frame ${i + idx + 1}`,
            epic: epicToUse,
            characters: [charTag],
            moodTags: [moodToUse],
            shotType: (idx % 2 === 0 ? 'establishing_wide' : 'dramatic_closeup') as
              | 'establishing_wide'
              | 'dramatic_closeup',
            dataUrl: await readFileAsDataUrl(f),
          }))
        );

        const res = await apiFetch<{ uploaded: MBVisualAssetRecord[]; errors?: string[] }>('/mb/assets/upload-batch', {
          method: 'POST',
          body: JSON.stringify({ items }),
        });
        for (const asset of res.uploaded || []) {
          uploadedIds.push(asset.id);
        }
        if (res.errors && res.errors.length > 0) {
          errors.push(...res.errors);
        }
        setBulkUploadProgress({
          done: Math.min(validFiles.length, i + chunk.length),
          total: validFiles.length,
          active: true,
        });
      }

      await queryClient.invalidateQueries({ queryKey: ['mb-assets'] });
      await queryClient.invalidateQueries({ queryKey: ['mb-overview'] });

      if (autoPairIntoActiveScript && activeScript && uploadedIds.length > 0) {
        autoAssignDualMut.mutate({ scriptId: activeScript.id, assetIds: uploadedIds });
      } else {
        flash(
          uploadedIds.length > 0 ? 'ok' : 'err',
          `Uploaded ${uploadedIds.length} of ${validFiles.length} images to Visual Vault.${
            errors.length ? ` (${errors.length} failed)` : ''
          }`
        );
      }
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Batch upload failed.');
    } finally {
      setBulkUploadProgress(null);
    }
  };

  const updateSceneShot = (sceneIdx: number, slot: 'A' | 'B', assetKey: string) => {
    if (!activeScript) return;
    const chosen = assets.find((a) => a.assetKey === assetKey);
    if (!chosen) return;
    const nextScenes = activeScript.script.scenes.map((sc, i): MBSceneBeat => {
      if (i !== sceneIdx) return sc;
      if (slot === 'A') {
        return {
          ...sc,
          imageAssetKey: chosen.assetKey,
          imageAssetId: chosen.id,
          imageTitle: chosen.title,
        };
      }
      return {
        ...sc,
        secondaryImageAssetKey: chosen.assetKey,
        secondaryImageAssetId: chosen.id,
        secondaryImageTitle: chosen.title,
      };
    });
    const nextBlueprint: MBScriptBlueprint = { ...activeScript.script, scenes: nextScenes };
    setActiveScript({ ...activeScript, script: nextBlueprint });
    updateScriptMut.mutate({ id: activeScript.id, script: nextBlueprint });
  };

  const copyText = (key: string, value: string, label = 'Copied to clipboard') => {
    navigator.clipboard.writeText(value).then(() => {
      setCopiedKey(key);
      flash('ok', label);
      window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1800);
    });
  };

  const downloadTextFile = (filename: string, content: string, mime = 'text/plain;charset=utf-8') => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1200);
  };

  const buildYoutubePack = (story: MBStoryRecord, activeLang: ScriptLanguage) => {
    const bp = story.script;
    const title = activeLang === 'hi' ? bp.title : bp.titleHinglish || bp.title;
    const concept =
      activeLang === 'hi' ? bp.conceptBreakdownHi : bp.conceptBreakdownHinglish || bp.conceptBreakdownHi;
    const hookLines = (bp.hooks || []).map((h, i) => {
      const txt = activeLang === 'hi' ? h.spokenDevanagari || h.spokenLine : h.spokenHinglish || h.spokenLine;
      return `Hook ${i + 1} (${MB_HOOK_MOOD_META[h.mood]?.label || h.mood}): ${txt}`;
    });
    const acts = bp.scenes.map((sc, i) => {
      const narration =
        activeLang === 'hi' ? sc.narrationDevanagari || sc.narrationLine : sc.narrationHinglish || sc.narrationLine;
      return `${i + 1}. ${sc.label} [${sc.durationSec}s]\n   ${narration}\n   Visual Cue: ${sc.visualCue || 'Archival financial b-roll'}`;
    });

    return [
      `YOUTUBE TITLE (${activeLang === 'hi' ? 'Hindi' : 'Hinglish'}):`,
      title,
      '',
      `SERIES: ${MB_EPIC_LABELS[story.epic]} | CATEGORY: ${MB_PILLAR_LABELS[story.pillar]} | YEAR: ${bp.yearTag || 'Historical'}`,
      `SOURCE: ${story.sourceRef}`,
      '',
      'THUMBNAIL CONCEPT:',
      `- Headline: ${activeLang === 'hi' ? bp.thumbnailConcept?.headlineHi || title : bp.thumbnailConcept?.headlineHinglish || title}`,
      `- Visual: ${bp.thumbnailConcept?.visualScene || 'High-contrast archival documentary composition'}`,
      `- Palette: ${bp.thumbnailConcept?.colorScheme || 'Obsidian slate & bullion gold'}`,
      '',
      'OPENING HOOKS:',
      ...hookLines,
      '',
      'CORE CONCEPT EXPLAINED:',
      concept || story.summary,
      '',
      'VERIFIED REAL FACTS:',
      ...(bp.realFacts || []).map((f) => `- ${f}`),
      '',
      'DOCUMENTARY SCENES:',
      ...acts,
      '',
      'HASHTAGS:',
      (bp.hashtags || MB_BRAND_DEFAULTS.hashtags).join(' '),
    ].join('\n');
  };

  return (
    <div className="space-y-6">
      {/* Studio Header Banner */}
      <section className="bg-[#0F172A] text-white rounded-xl border border-slate-800 p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
        <div className="space-y-1.5 min-w-0">
          <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-[#D4A754]">
            <Landmark className="h-3.5 w-3.5" />
            <span>Finance ki files</span>
          </div>
          <h1 className="font-display text-2xl sm:text-[26px] font-semibold tracking-tight text-white">
            Create Financial Documentary Videos in 3 Simple Steps
          </h1>
          <p className="text-xs text-slate-300 max-w-2xl">
            Pick a built-in story or upload your own JSON / CSV script, choose a voice &amp; format, then download your finished Hindi or Hinglish MP4.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <div className="rounded-lg bg-slate-800/85 border border-slate-700 px-3.5 py-2 text-center min-w-[78px]">
            <div className="text-lg font-bold text-[#D4A754] tabular-nums">
              {overview?.stats.stories ?? allStories.length}
            </div>
            <div className="text-[10px] uppercase tracking-wider text-slate-300">Stories</div>
          </div>
          <div className="rounded-lg bg-slate-800/85 border border-slate-700 px-3.5 py-2 text-center min-w-[78px]">
            <div className="text-lg font-bold text-white tabular-nums">{overview?.stats.renderedVideos ?? scripts.filter((s) => hasRenderableVideo(s)).length}</div>
            <div className="text-[10px] uppercase tracking-wider text-slate-300">MP4s</div>
          </div>
          <button
            type="button"
            onClick={() => setShowImportModal(true)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#B8862D] hover:bg-[#D4A754] text-[#090D16] text-xs font-bold transition-colors whitespace-nowrap"
          >
            <Upload className="h-4 w-4" />
            <span>Upload Story (JSON / CSV)</span>
          </button>
          <button
            type="button"
            onClick={() => switchTab('saved')}
            className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-[#D4A754]/50 text-white text-xs font-semibold transition-colors whitespace-nowrap"
          >
            <Film className="h-3.5 w-3.5 text-[#D4A754]" />
            <span>My Videos &amp; Bulk Render</span>
          </button>
        </div>
      </section>

      {/* Clear 3-Step Workflow Guide */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {[
          {
            step: 'Step 1',
            title: 'Pick or Upload a Story',
            desc: 'All uploaded JSON stories appear here with image status.',
            target: 'stories' as StudioTab,
            active: tab === 'stories',
            icon: BookOpen,
          },
          {
            step: 'Step 2',
            title: 'Generate Images & Render',
            desc: 'Generate missing scene images first, then render 1080p MP4.',
            target: 'studio' as StudioTab,
            active: tab === 'studio' || tab === 'alignment',
            icon: Wand2,
          },
          {
            step: 'Step 3',
            title: 'My Videos & Bulk Render',
            desc: 'Track ready vs pending stories and download finished MP4s.',
            target: 'saved' as StudioTab,
            active: tab === 'saved',
            icon: Download,
          },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.step}
              type="button"
              onClick={() => switchTab(item.target)}
              className={`text-left rounded-xl border p-3.5 flex items-start gap-3 transition-colors ${
                item.active
                  ? 'bg-white border-[#B8862D] ring-1 ring-[#B8862D]/25'
                  : 'bg-white/80 border-[#E2E6EC] hover:border-[#B8862D]/50 hover:bg-white'
              }`}
            >
              <div
                className={`h-8 w-8 rounded-lg flex items-center justify-center shrink-0 ${
                  item.active ? 'bg-[#0F172A] text-[#D4A754]' : 'bg-[#F6F7F9] text-[#64748B]'
                }`}
              >
                <Icon className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#B8862D]">{item.step}</div>
                <div className="text-xs font-semibold text-[#0F172A]">{item.title}</div>
                <div className="text-[11px] text-[#64748B] mt-0.5">{item.desc}</div>
              </div>
            </button>
          );
        })}
      </div>

      {notice && (
        <div
          className={`fixed top-16 right-5 z-50 max-w-md px-4 py-3 rounded-lg text-xs font-medium border shadow-lg flex items-center justify-between gap-3 ${
            notice.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          <span>{notice.text}</span>
          <button type="button" onClick={() => setNotice(null)} aria-label="Dismiss notification">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Navigation Tabs + Global Language Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E6EC] pb-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'stories' as StudioTab, label: `1. Pick Story (${allStories.length || 5})`, icon: BookOpen },
            { id: 'studio' as StudioTab, label: '2. Edit & Render', icon: Wand2 },
            { id: 'saved' as StudioTab, label: `3. My Videos & Drafts (${scripts.length})`, icon: Film },
            { id: 'vault' as StudioTab, label: `Images (${assets.length})`, icon: ImageIcon },
            { id: 'alignment' as StudioTab, label: 'Voice Timing', icon: Mic },
            { id: 'uniqueness' as StudioTab, label: 'Pattern Scanner', icon: ShieldCheck },
          ].map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => switchTab(item.id)}
                className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#0F172A] text-white'
                    : 'bg-white border border-[#E2E6EC] text-[#475569] hover:text-[#0F172A] hover:bg-[#F6F7F9]'
                }`}
              >
                <Icon className={`h-3.5 w-3.5 ${active ? 'text-[#D4A754]' : ''}`} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        <div className="inline-flex items-center gap-1 rounded-lg border border-[#E2E6EC] bg-white p-1">
          <Languages className="h-3.5 w-3.5 text-[#64748B] ml-1.5 mr-0.5" />
          <button
            type="button"
            onClick={() => setLang('hi')}
            className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors ${
              lang === 'hi' ? 'bg-[#0F172A] text-white' : 'text-[#475569] hover:text-[#0F172A]'
            }`}
          >
            हिंदी (Devanagari)
          </button>
          <button
            type="button"
            onClick={() => setLang('hinglish')}
            className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors ${
              lang === 'hinglish' ? 'bg-[#0F172A] text-white' : 'text-[#475569] hover:text-[#0F172A]'
            }`}
          >
            Hinglish (Roman)
          </button>
        </div>
      </div>

      {/* ============================ TAB 1: 300-STORY VAULT ============================ */}
      {tab === 'stories' && (
        <div className="space-y-4">
          {/* Filter Toolbar */}
          <div className="bg-white rounded-xl border border-[#E2E6EC] p-3.5 flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="h-4 w-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search stories, founders, crashes, companies, or Hindi/Hinglish keywords..."
                className="w-full pl-9 pr-3 py-2 rounded-lg bg-[#F6F7F9] border border-[#E2E6EC] text-xs text-[#0F172A] placeholder:text-[#64748B] focus:outline-none focus:border-[#B8862D]"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {SERIES_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setSeriesFilter(opt.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium border whitespace-nowrap ${
                    seriesFilter === opt.id
                      ? 'bg-[#0F172A] text-white border-[#0F172A]'
                      : 'bg-[#F6F7F9] text-[#475569] border-[#E2E6EC] hover:text-[#0F172A]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <select
              aria-label="Filter by documentary category"
              value={pillarFilter}
              onChange={(e) => setPillarFilter(e.target.value as 'all' | MBPillar)}
              className="px-3 py-2 rounded-lg bg-[#F6F7F9] border border-[#E2E6EC] text-xs text-[#0F172A] focus:outline-none focus:border-[#B8862D]"
            >
              <option value="all">All Categories ({allStories.length || 5})</option>
              {ALL_PILLARS.map((p) => (
                <option key={p} value={p}>
                  {lang === 'hi' ? `${MB_PILLAR_LABELS[p]} — ${MB_PILLAR_LABELS_HI[p]}` : MB_PILLAR_LABELS[p]} (
                  {pillarCounts[p] ?? 0})
                </option>
              ))}
            </select>
          </div>

          {/* Master-Detail Workspace */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
            {/* Story List */}
            <div className="xl:col-span-5 bg-white rounded-xl border border-[#E2E6EC] overflow-hidden flex flex-col max-h-[760px]">
              <div className="px-4 py-3 border-b border-[#E2E6EC] flex items-center justify-between text-xs">
                <span className="font-semibold text-[#0F172A] tabular-nums">
                  {stories.length} Matching Documentaries
                </span>
                <span className="text-[#64748B]">Select to inspect or render</span>
              </div>

              {storiesLoading ? (
                <div className="py-16 flex justify-center">
                  <Loader2 className="h-5 w-5 animate-spin text-[#B8862D]" />
                </div>
              ) : stories.length === 0 ? (
                <div className="py-16 px-6 text-center text-xs text-[#64748B]">
                  No documentaries match your search or category filter.
                </div>
              ) : (
                <div className="overflow-y-auto divide-y divide-[#EEF1F5]">
                  {stories.map((story, idx) => {
                    const active = selectedStory?.id === story.id;
                    const displayTitle =
                      lang === 'hi' ? story.script.title || story.title : story.script.titleHinglish || story.title;
                    const readiness = getStoryReadiness(story);
                    const isReady = readiness.canRenderVideo;
                    return (
                      <button
                        key={story.id}
                        type="button"
                        onClick={() => {
                          setSelectedStoryId(story.id);
                          setSelectedHookIdx(story.script.selectedHookIndex || 0);
                        }}
                        className={`w-full text-left px-4 py-3.5 transition-colors space-y-1.5 ${
                          active ? 'bg-[#F1F5F9]' : 'bg-white hover:bg-[#F8FAFC]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 text-[10px] font-semibold uppercase tracking-wider">
                          <span className={active ? 'text-[#B8862D]' : 'text-[#64748B]'}>
                            {String(idx + 1).padStart(3, '0')} · {MB_PILLAR_LABELS[story.pillar]}
                          </span>
                          <span className="text-[#64748B] tabular-nums shrink-0">
                            {story.script.yearTag ? `${story.script.yearTag} · ` : ''}
                            {story.script.targetMinutes || 15}m
                          </span>
                        </div>
                        <div className="text-xs font-semibold text-[#0F172A] leading-snug line-clamp-2">
                          {displayTitle}
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5 text-[11px]">
                          <span
                            className={`inline-flex items-center gap-1 font-semibold tabular-nums ${
                              isReady ? 'text-emerald-700' : 'text-amber-700'
                            }`}
                          >
                            {isReady ? (
                              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                            ) : (
                              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                            )}
                            <span>
                              {isReady
                                ? `Images Ready (${readiness.readyShots}/${readiness.totalShots})`
                                : `Images Pending (${readiness.readyShots}/${readiness.totalShots})`}
                            </span>
                          </span>
                          <span className="text-[#64748B] truncate max-w-[165px]">
                            {story.videoAvailable ? 'MP4 Rendered' : story.sourceRef}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Detail Panel */}
            <div className="xl:col-span-7 space-y-4">
              {selectedStory ? (() => {
                const detailReadiness = getStoryReadiness(selectedStory);
                return (
                <article className="bg-white rounded-xl border border-[#E2E6EC] p-5 sm:p-6 space-y-6">
                  {/* Top Metadata + Title */}
                  <div className="space-y-3 border-b border-[#E2E6EC] pb-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-[#B8862D]">
                        <span>{MB_EPIC_LABELS[selectedStory.epic]}</span>
                        <span className="text-[#CBD5E1]">·</span>
                        <span className="text-[#475569]">
                          {lang === 'hi'
                            ? MB_PILLAR_LABELS_HI[selectedStory.pillar]
                            : MB_PILLAR_LABELS[selectedStory.pillar]}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 text-[11px] text-[#64748B] tabular-nums">
                        <Clock className="h-3.5 w-3.5" />
                        <span>{selectedStory.script.targetMinutes || 15} min Documentary</span>
                        {selectedStory.script.yearTag && (
                          <>
                            <span className="text-[#CBD5E1]">·</span>
                            <span>{selectedStory.script.yearTag}</span>
                          </>
                        )}
                      </div>
                    </div>

                    <h2 className="font-display text-xl sm:text-2xl font-semibold text-[#0F172A] leading-snug">
                      {lang === 'hi'
                        ? selectedStory.script.title || selectedStory.title
                        : selectedStory.script.titleHinglish || selectedStory.title}
                    </h2>
                    <p className="text-xs text-[#475569] leading-relaxed">
                      {lang === 'hi'
                        ? selectedStory.summary
                        : selectedStory.script.seoDescriptionHinglish?.split('\n')[0] || selectedStory.summary}
                    </p>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#64748B]">
                      <span>
                        Source: <span className="font-medium text-[#0F172A]">{selectedStory.sourceRef}</span> (
                        {MB_SOURCE_LABELS[selectedStory.sourceType] || 'Historical Record'})
                      </span>
                      <span
                        className={`inline-flex items-center gap-1.5 font-semibold tabular-nums ${
                          detailReadiness.canRenderVideo ? 'text-emerald-700' : 'text-amber-700'
                        }`}
                      >
                        {detailReadiness.canRenderVideo ? (
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        ) : (
                          <AlertTriangle className="h-3.5 w-3.5" />
                        )}
                        <span>
                          {detailReadiness.canRenderVideo
                            ? `All ${detailReadiness.totalShots} scene images ready — ready to render`
                            : `Images Pending (${detailReadiness.pendingShots} missing) — generate images before rendering`}
                        </span>
                      </span>
                    </div>

                    {/* Action Bar */}
                    <div className="flex flex-wrap items-center gap-2 pt-2">
                      <button
                        type="button"
                        disabled={loadStoryMut.isPending}
                        onClick={() => loadStoryMut.mutate({ storyId: selectedStory.id })}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0F172A] hover:bg-[#1E293B] text-white text-xs font-semibold disabled:opacity-60"
                      >
                        {loadStoryMut.isPending ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin text-[#D4A754]" />
                        ) : (
                          <Wand2 className="h-3.5 w-3.5 text-[#D4A754]" />
                        )}
                        <span>
                          {detailReadiness.canRenderVideo
                            ? 'Open in Studio to Render Video'
                            : 'Open in Studio to Generate Images'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          copyText(
                            `yt-${selectedStory.id}`,
                            buildYoutubePack(selectedStory, lang),
                            'YouTube documentary pack copied.'
                          )
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#F6F7F9] hover:bg-[#E2E6EC] border border-[#E2E6EC] text-xs font-semibold text-[#0F172A]"
                      >
                        {copiedKey === `yt-${selectedStory.id}` ? (
                          <Check className="h-3.5 w-3.5 text-emerald-700" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        <span>Copy Pack</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          downloadTextFile(
                            `${selectedStory.storyKey}.json`,
                            exportBlueprintToJson(selectedStory.script),
                            'application/json;charset=utf-8'
                          )
                        }
                        className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-white hover:bg-[#F6F7F9] border border-[#E2E6EC] text-xs font-medium text-[#0F172A]"
                      >
                        <FileCode2 className="h-3.5 w-3.5 text-[#B8862D]" />
                        <span>JSON</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          downloadTextFile(
                            `${selectedStory.storyKey}.csv`,
                            exportBlueprintToCsv(selectedStory.script, selectedStory.storyKey),
                            'text/csv;charset=utf-8'
                          )
                        }
                        className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-white hover:bg-[#F6F7F9] border border-[#E2E6EC] text-xs font-medium text-[#0F172A]"
                      >
                        <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700" />
                        <span>CSV</span>
                      </button>
                    </div>
                  </div>

                  {/* YouTube Thumbnail Concept */}
                  {selectedStory.script.thumbnailConcept && (
                    <div className="rounded-xl bg-[#0F172A] text-white p-4 space-y-2 border border-slate-800">
                      <div className="flex items-center justify-between gap-2 text-[10px] font-bold uppercase tracking-wider text-[#D4A754]">
                        <span>YouTube Thumbnail Concept</span>
                        <span className="text-slate-400">
                          {selectedStory.script.thumbnailConcept.colorScheme}
                        </span>
                      </div>
                      <div className="text-base font-bold leading-snug text-white">
                        {lang === 'hi'
                          ? selectedStory.script.thumbnailConcept.headlineHi
                          : selectedStory.script.thumbnailConcept.headlineHinglish}
                      </div>
                      <p className="text-xs text-slate-300 leading-relaxed">
                        {selectedStory.script.thumbnailConcept.visualScene}
                      </p>
                      {selectedStory.script.thumbnailConcept.imagePrompt && (
                        <div className="pt-2 border-t border-slate-800 space-y-1">
                          <div className="text-[10px] font-bold uppercase tracking-wider text-[#D4A754]">
                            AI Thumbnail Image Prompt
                          </div>
                          <p className="text-[11px] font-mono text-slate-300 leading-relaxed">
                            {selectedStory.script.thumbnailConcept.imagePrompt}
                          </p>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Opening Hooks */}
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-[#0F172A]">
                        Opening Hooks ({selectedStory.script.hooks?.length || 0})
                      </h3>
                      <div className="flex flex-wrap gap-1.5">
                        {(selectedStory.script.hooks || []).map((h, i) => (
                          <button
                            key={`${selectedStory.id}-h-${i}`}
                            type="button"
                            onClick={() => setSelectedHookIdx(i)}
                            className={`px-2.5 py-1 rounded-md text-[11px] font-medium border ${
                              selectedHookIdx === i
                                ? 'bg-[#0F172A] text-white border-[#0F172A]'
                                : 'bg-[#F6F7F9] text-[#475569] border-[#E2E6EC]'
                            }`}
                          >
                            {MB_HOOK_MOOD_META[h.mood]?.label || h.label}
                          </button>
                        ))}
                      </div>
                    </div>
                    {selectedStory.script.hooks?.[selectedHookIdx] && (
                      <div className="p-3.5 rounded-lg bg-[#F6F7F9] border border-[#E2E6EC] text-xs text-[#0F172A] leading-relaxed font-medium">
                        {lang === 'hi'
                          ? selectedStory.script.hooks[selectedHookIdx].spokenDevanagari ||
                            selectedStory.script.hooks[selectedHookIdx].spokenLine
                          : selectedStory.script.hooks[selectedHookIdx].spokenHinglish ||
                            selectedStory.script.hooks[selectedHookIdx].spokenLine}
                      </div>
                    )}
                  </div>

                  {/* Concept Breakdown + Verified Facts */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="rounded-lg bg-[#F6F7F9] border border-[#E2E6EC] p-4 space-y-2">
                      <h3 className="text-[11px] font-bold uppercase tracking-wider text-[#B8862D]">
                        Finance Concept Explained Simply
                      </h3>
                      <p className="text-xs text-[#0F172A] leading-relaxed">
                        {lang === 'hi'
                          ? selectedStory.script.conceptBreakdownHi || selectedStory.summary
                          : selectedStory.script.conceptBreakdownHinglish ||
                            selectedStory.script.conceptBreakdownHi ||
                            selectedStory.summary}
                      </p>
                    </div>

                    <div className="rounded-lg bg-[#F6F7F9] border border-[#E2E6EC] p-4 space-y-2">
                      <h3 className="text-[11px] font-bold uppercase tracking-wider text-[#0F5132]">
                        Verified Real Facts ({selectedStory.script.realFacts?.length || 0})
                      </h3>
                      <ul className="space-y-1.5 text-xs text-[#0F172A] list-disc pl-4">
                        {(selectedStory.script.realFacts || []).map((fact, fi) => (
                          <li key={fi} className="leading-relaxed">
                            {fact}
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  {/* 6-Act Timestamped Outline */}
                  <div className="space-y-3">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#0F172A]">
                      6-Act Documentary Storyboard ({selectedStory.script.targetMinutes || 15} Minutes)
                    </h3>
                    <div className="divide-y divide-[#E2E6EC] border border-[#E2E6EC] rounded-xl overflow-hidden">
                      {selectedStory.script.scenes.map((sc, i) => (
                        <div key={i} className="p-4 bg-white space-y-1.5">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                            <span className="font-bold text-[#0F172A]">
                              Act {i + 1}: {sc.label}
                            </span>
                            <span className="font-mono text-[#B8862D] tabular-nums">
                              {sc.durationSec}s ·{' '}
                              {lang === 'hi' ? MB_ROLE_LABELS_HI[sc.role] : sc.role.toUpperCase()}
                            </span>
                          </div>
                          <p className="text-xs text-[#334155] leading-relaxed">
                            {lang === 'hi'
                              ? sc.narrationDevanagari || sc.narrationLine
                              : sc.narrationHinglish || sc.narrationLine}
                          </p>
                          {sc.visualCue && (
                            <p className="text-[11px] text-[#64748B]">
                              <span className="font-semibold text-[#475569]">Visual cue:</span> {sc.visualCue}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                </article>
                );
              })() : (
                <div className="bg-white rounded-xl border border-[#E2E6EC] p-12 text-center text-xs text-[#64748B]">
                  Select a documentary from the list to inspect its hooks, facts, thumbnail concept, and script outline.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ============================ TAB 2: SCRIPT & VIDEO STUDIO ============================ */}
      {tab === 'studio' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          <div className="xl:col-span-7 space-y-4">
            {activeScript ? (() => {
              const estSpeechSec = estimateScenesDurationSec(activeScript.script.scenes || []);
              const estSpeechMin = Math.max(0.2, Math.round((estSpeechSec / 60) * 10) / 10);
              const totalWordCount = (activeScript.script.scenes || []).reduce((acc, sc) => {
                const txt =
                  lang === 'hinglish'
                    ? sc.narrationHinglish || sc.narrationLine || ''
                    : sc.narrationDevanagari || sc.narrationLine || '';
                return acc + txt.trim().split(/\s+/).filter(Boolean).length;
              }, 0);
              const activeReadiness = getScriptReadiness(activeScript);
              const activeImgJob = latestImgJobByScriptId.get(activeScript.id);
              const isImgGenRunning = Boolean(
                activeImgJob && (activeImgJob.status === 'QUEUED' || activeImgJob.status === 'RUNNING')
              );
              const jobForActive = latestJobByScriptId.get(activeScript.id);
              const isJobRunning =
                Boolean(renderStatus && ['QUEUED', 'PENDING', 'RUNNING'].includes(renderStatus.status)) ||
                Boolean(jobForActive && ['QUEUED', 'PENDING', 'RUNNING'].includes(jobForActive.status));
              const pct = Math.round(renderStatus?.progress ?? jobForActive?.progress ?? 0);
              return (
              <div className="bg-white rounded-xl border border-[#E2E6EC] p-5 space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E2E6EC] pb-4">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-[10px] font-bold uppercase tracking-wider text-[#B8862D]">
                      <span>
                        {MB_EPIC_LABELS[activeScript.epic]} · {MB_PILLAR_LABELS[activeScript.pillar]}
                      </span>
                      <span className="text-[#CBD5E1]">·</span>
                      <span className="font-mono text-[#0F172A] tabular-nums">
                        ~{estSpeechMin} min · {totalWordCount} words · {activeScript.script.scenes.length} scenes
                      </span>
                    </div>
                    <h2 className="font-display text-lg font-semibold text-[#0F172A]">
                      {lang === 'hi'
                        ? activeScript.script.title || activeScript.title
                        : activeScript.script.titleHinglish || activeScript.title}
                    </h2>
                    {/* Simple 3-Step Visual Readiness Strip */}
                    <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px] font-semibold">
                      <span className="inline-flex items-center gap-1 text-emerald-700">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>1. Script Ready</span>
                      </span>
                      <span className="text-[#CBD5E1]">→</span>
                      <span
                        className={`inline-flex items-center gap-1 tabular-nums ${
                          activeReadiness.canRenderVideo ? 'text-emerald-700' : 'text-amber-700'
                        }`}
                      >
                        {activeReadiness.canRenderVideo ? (
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        ) : (
                          <AlertTriangle className="h-3.5 w-3.5" />
                        )}
                        <span>
                          2. Scene Images ({activeReadiness.readyShots}/{activeReadiness.totalShots}{' '}
                          {activeReadiness.canRenderVideo ? 'Ready' : 'Pending'})
                        </span>
                      </span>
                      <span className="text-[#CBD5E1]">→</span>
                      <span
                        className={`inline-flex items-center gap-1 ${
                          hasRenderableVideo(activeScript)
                            ? 'text-emerald-700'
                            : activeReadiness.canRenderVideo
                              ? 'text-[#0F172A]'
                              : 'text-[#94A3B8]'
                        }`}
                      >
                        {!activeReadiness.canRenderVideo && !hasRenderableVideo(activeScript) && (
                          <Lock className="h-3 w-3" />
                        )}
                        <span>
                          3. {hasRenderableVideo(activeScript) ? 'MP4 Rendered' : activeReadiness.canRenderVideo ? 'Ready to Render' : 'Render Blocked'}
                        </span>
                      </span>
                    </div>
                  </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {scripts.length > 1 && (
                        <select
                          aria-label="Switch uploaded story"
                          value={activeScript.id}
                          onChange={(e) => {
                            const next = scripts.find((s) => s.id === Number(e.target.value));
                            if (next) {
                              setActiveScript(next);
                              setVideoFormat(next.script.aspectRatio === '9:16' ? '9:16' : '16:9');
                              setActiveSceneIndex(0);
                            }
                          }}
                          className="max-w-[300px] px-2.5 py-2 rounded-lg bg-[#F6F7F9] border border-[#E2E6EC] text-xs font-semibold text-[#0F172A]"
                        >
                          {scripts.map((s) => {
                            const sr = getScriptReadiness(s);
                            const imgState = sr.canRenderVideo
                              ? `Images Ready ${sr.readyShots}/${sr.totalShots}`
                              : `Images Pending ${sr.readyShots}/${sr.totalShots}`;
                            return (
                              <option key={s.id} value={s.id}>
                                #{s.id} — {s.title.slice(0, 34)} · {imgState}{hasRenderableVideo(s) ? ' · MP4' : ''}
                              </option>
                            );
                          })}
                        </select>
                      )}
                      {!activeReadiness.canRenderVideo && (
                        <button
                          type="button"
                          disabled={generateImagesMut.isPending || isImgGenRunning}
                          onClick={() => generateImagesMut.mutate({ scriptId: activeScript.id })}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#D99B32] hover:bg-[#C6A45B] text-[#090D16] text-xs font-bold disabled:opacity-60"
                        >
                          {generateImagesMut.isPending || isImgGenRunning ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Sparkles className="h-3.5 w-3.5" />
                          )}
                          <span>
                            {isImgGenRunning ? 'Generating Images...' : `Generate ${activeReadiness.pendingShots} Missing Images`}
                          </span>
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={renderVideoMut.isPending || isJobRunning}
                        onClick={() => handleRenderVideoClick(activeScript)}
                        className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold disabled:opacity-60 ${
                          activeReadiness.canRenderVideo
                            ? 'bg-[#0F172A] hover:bg-[#1E293B] text-white'
                            : 'bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-900'
                        }`}
                      >
                        {renderVideoMut.isPending || isJobRunning ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin text-[#D4A754]" />
                        ) : !activeReadiness.canRenderVideo ? (
                          <Lock className="h-3.5 w-3.5 text-amber-700" />
                        ) : (
                          <Play className="h-3.5 w-3.5 text-[#D4A754]" />
                        )}
                        <span>
                          {renderVideoMut.isPending
                            ? 'Starting...'
                            : isJobRunning
                              ? `Rendering ${pct}%...`
                              : !activeReadiness.canRenderVideo
                                ? 'Render Video (Images Pending)'
                                : hasRenderableVideo(activeScript)
                                  ? 'Re-Render Video'
                                  : 'Render Video'}
                        </span>
                      </button>
                      {videoFormat === '16:9' && (
                        <label
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#F6F7F9] border border-[#E2E6EC] text-[11px] font-medium text-[#0F172A] cursor-pointer select-none"
                          title="Automatically rotate to a fresh distinct style and regenerate the YouTube cover when rendering or re-rendering"
                        >
                          <input
                            type="checkbox"
                            checked={rerenderNewThumb}
                            onChange={(e) => setRerenderNewThumb(e.target.checked)}
                            className="accent-[#B8862D]"
                          />
                          <span>New thumbnail on re-render</span>
                        </label>
                      )}
                      <button
                        type="button"
                        onClick={() => setShowImportModal(true)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#F6F7F9] border border-[#E2E6EC] text-xs font-semibold text-[#0F172A]"
                      >
                        <Upload className="h-3.5 w-3.5 text-[#B8862D]" />
                        <span>Import JSON/CSV</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          downloadTextFile(
                            `script_${activeScript.id}.json`,
                            exportBlueprintToJson(activeScript.script, activeScript.voiceProvider),
                            'application/json;charset=utf-8'
                          )
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg bg-white border border-[#E2E6EC] text-xs font-medium text-[#0F172A]"
                      >
                        <FileCode2 className="h-3.5 w-3.5 text-[#B8862D]" />
                        <span>JSON</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          downloadTextFile(
                            `script_${activeScript.id}.csv`,
                            exportBlueprintToCsv(activeScript.script, `script_${activeScript.id}`, activeScript.voiceProvider),
                            'text/csv;charset=utf-8'
                          )
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg bg-white border border-[#E2E6EC] text-xs font-medium text-[#0F172A]"
                      >
                        <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700" />
                        <span>CSV</span>
                      </button>
                    </div>
                  </div>

                {!activeReadiness.canRenderVideo && (
                  <div className="rounded-lg bg-amber-50 border border-amber-200 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-950">
                    <div className="flex items-start gap-2">
                      <AlertTriangle className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
                      <span>
                        <strong>Generate all images first:</strong> {activeReadiness.pendingShots} of{' '}
                        {activeReadiness.totalShots} scene images are pending ({activeReadiness.pendingSceneNumbers.length > 0
                          ? `Scenes ${activeReadiness.pendingSceneNumbers.slice(0, 6).join(', ')}`
                          : 'all scenes'}). Video rendering stays locked until every scene has its generated Shot A &amp; Shot B artwork.
                      </span>
                    </div>
                  </div>
                )}

                {/* Format, Speed, Voice & Theme selectors */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="space-y-1">
                    <span className="text-[11px] font-semibold text-[#475569]">Video Format</span>
                    <select
                      value={videoFormat}
                      onChange={(e) => setVideoFormat(e.target.value as '16:9' | '9:16')}
                      className="w-full px-3 py-2 rounded-lg bg-[#F6F7F9] border border-[#E2E6EC] text-xs text-[#0F172A]"
                    >
                      <option value="16:9">16:9 YouTube</option>
                      <option value="9:16">9:16 Short / Reel</option>
                    </select>
                  </label>

                  <label className="space-y-1">
                    <span className="text-[11px] font-semibold text-[#475569] inline-flex items-center gap-1">
                      <Zap className="h-3 w-3 text-[#B8862D]" />
                      <span>Render Speed Mode</span>
                    </span>
                    <select
                      value={renderMode}
                      onChange={(e) => setRenderMode(e.target.value as MBRenderMode)}
                      className="w-full px-3 py-2 rounded-lg bg-[#FFFDF7] border border-[#D4A754]/60 text-xs font-semibold text-[#0F172A]"
                    >
                      <option value="cinema">Cinema 1080p (Full Motion &amp; FX)</option>
                      <option value="cinema_720">Cinema 720p (Full Motion · Faster)</option>
                      <option value="fast">Draft 720p (Static Preview)</option>
                    </select>
                  </label>

                  <label className="space-y-1">
                    <span className="text-[11px] font-semibold text-[#475569]">Narration Voice</span>
                    <select
                      value={normalizeAllowedVoice(activeScript.voiceProvider)}
                      onChange={(e) =>
                        updateScriptMut.mutate({
                          id: activeScript.id,
                          voiceProvider: normalizeAllowedVoice(e.target.value),
                        })
                      }
                      className="w-full px-3 py-2 rounded-lg bg-[#F6F7F9] border border-[#E2E6EC] text-xs text-[#0F172A]"
                    >
                      <option value="maya2_tts">Custom TTS</option>
                      <option value="edge_neural_madhur">Madhur Neural (Male · Deep)</option>
                      <option value="edge_neural_swara">Swara / Neerja</option>
                    </select>
                  </label>

                  <label className="space-y-1">
                    <span className="text-[11px] font-semibold text-[#475569]">Visual Color Grade</span>
                    <select
                      value={activeScript.themeId}
                      onChange={(e) =>
                        updateScriptMut.mutate({
                          id: activeScript.id,
                          themeId: e.target.value as MBMoodThemeId,
                        })
                      }
                      className="w-full px-3 py-2 rounded-lg bg-[#F6F7F9] border border-[#E2E6EC] text-xs text-[#0F172A]"
                    >
                      {MB_MOOD_THEME_LIST.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.label}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                {/* Render Template Selector (Auto / Random / Story-Matched / Specific 1–30) */}
                {(() => {
                  const rankedMatches = matchDocRenderTemplatesForStory({
                    epic: activeScript.epic,
                    pillar: activeScript.pillar,
                    hookMood: activeScript.hookMood,
                    yearTag: activeScript.script?.yearTag,
                    title: activeScript.title,
                    summary: activeScript.script?.conceptBreakdownHi || activeScript.script?.seoDescription?.slice(0, 220),
                    sourceRef: activeScript.script?.sourceRef,
                    narrationSample: (activeScript.script?.scenes || [])
                      .slice(0, 3)
                      .map((sc) => sc.narrationDevanagari || sc.narrationLine || sc.onScreenCaption || '')
                      .join(' '),
                  });
                  const matchById = new Map(rankedMatches.map((m) => [m.template.id, m]));
                  const topMatches = rankedMatches.slice(0, 4);
                  const pickedMatch = matchById.get(selectedTemplateId);

                  return (
                    <div className="rounded-lg border border-[#E2E6EC] bg-[#F8FAFC] p-3 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-[#0F172A] inline-flex items-center gap-1.5">
                          <Film className="h-3.5 w-3.5 text-[#B8862D]" />
                          <span>Render Template ({DOC_RENDER_TEMPLATES.length} Styles)</span>
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setSelectedTemplateId('random')}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors ${
                              selectedTemplateId === 'random'
                                ? 'bg-[#0F172A] text-white'
                                : 'bg-white border border-[#E2E6EC] text-[#334155] hover:bg-[#F1F5F9]'
                            }`}
                          >
                            <Shuffle className="h-3 w-3 text-[#D4A754]" />
                            <span>Random Template</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setSelectedTemplateId('auto')}
                            className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors ${
                              selectedTemplateId === 'auto'
                                ? 'bg-[#0F172A] text-white'
                                : 'bg-white border border-[#E2E6EC] text-[#334155] hover:bg-[#F1F5F9]'
                            }`}
                          >
                            Auto Rotate (Best Fit)
                          </button>
                          <Link
                            to="/settings?tab=templates"
                            className="text-[11px] font-medium text-[#9A7225] hover:underline whitespace-nowrap"
                          >
                            View all {DOC_RENDER_TEMPLATES.length} in Settings
                          </Link>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B] mr-1">
                          Best match for this story:
                        </span>
                        {topMatches.map((m) => (
                          <button
                            key={m.template.id}
                            type="button"
                            onClick={() => setSelectedTemplateId(m.template.id)}
                            title={m.matchReason}
                            className={`px-2 py-0.5 rounded text-[11px] font-medium border transition-colors ${
                              selectedTemplateId === m.template.id
                                ? 'bg-[#0F172A] text-white border-[#0F172A]'
                                : 'bg-white text-[#334155] border-[#E2E6EC] hover:border-[#B8862D]'
                            }`}
                          >
                            {m.template.name} · {m.score}%
                          </button>
                        ))}
                      </div>

                      <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                        <select
                          aria-label="Select render template"
                          value={selectedTemplateId}
                          onChange={(e) => setSelectedTemplateId(e.target.value)}
                          className="w-full sm:max-w-md px-3 py-2 rounded-lg bg-white border border-[#E2E6EC] text-xs font-medium text-[#0F172A]"
                        >
                          <option value="auto">
                            Auto Rotate (Best story fit · no repeats across {DOC_RENDER_TEMPLATES.length} videos)
                          </option>
                          <option value="random">
                            Random Template (Pick a random unused style each render)
                          </option>
                          <optgroup label="Recommended Matches for This Story">
                            {topMatches.map((m) => (
                              <option key={`rec_${m.template.id}`} value={m.template.id}>
                                {m.template.name} ({m.score}% match) — {DOC_FRAME_MODE_LABELS[m.template.frameMode]}
                              </option>
                            ))}
                          </optgroup>
                          {(['empires', 'crises', 'india', 'universal'] as DocTemplateFamily[]).map((fam) => (
                            <optgroup key={fam} label={DOC_TEMPLATE_FAMILY_LABELS[fam]}>
                              {DOC_RENDER_TEMPLATES.filter((t) => t.family === fam).map((t) => {
                                const idx = DOC_RENDER_TEMPLATES.findIndex((x) => x.id === t.id) + 1;
                                const sc = matchById.get(t.id)?.score;
                                return (
                                  <option key={t.id} value={t.id}>
                                    {String(idx).padStart(2, '0')}. {t.name}{sc ? ` (${sc}%)` : ''} — {DOC_FRAME_MODE_LABELS[t.frameMode]}
                                  </option>
                                );
                              })}
                            </optgroup>
                          ))}
                        </select>

                        {(() => {
                          const picked = DOC_RENDER_TEMPLATE_MAP[selectedTemplateId];
                          if (picked) {
                            return (
                              <div className="flex flex-col gap-0.5 text-[11px] text-[#475569]">
                                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                  <span
                                    className="inline-block h-2.5 w-2.5 rounded-sm border border-black/15"
                                    style={{ backgroundColor: picked.colorGrade.accentColor }}
                                  />
                                  <span className="font-medium text-[#0F172A]">{DOC_FRAME_MODE_LABELS[picked.frameMode]}</span>
                                  <span className="text-[#CBD5E1]">·</span>
                                  <span>{DOC_CAPTION_STYLE_LABELS[picked.captionStyle]}</span>
                                  <span className="text-[#CBD5E1]">·</span>
                                  <span>{DOC_HEADER_STYLE_LABELS[picked.headerStyle]}</span>
                                  <span className="text-[#CBD5E1]">·</span>
                                  <span>{DOC_TEXTURE_MODE_LABELS[picked.textureMode]}</span>
                                </div>
                                {pickedMatch && (
                                  <div className="text-[10.5px] text-[#64748B]">
                                    Story fit: <span className="font-semibold text-[#0F172A]">{pickedMatch.score}%</span> — {pickedMatch.matchReason}
                                  </div>
                                )}
                              </div>
                            );
                          }
                          return (
                            <div className="text-[11px] text-[#64748B]">
                              {selectedTemplateId === 'random'
                                ? `Picks a random unused story-compatible template each render (e.g. "${topMatches[0]?.template.name}" · ${topMatches[0]?.score}%).`
                                : `Automatically picks the best unused template for "${activeScript.pillar.replace(/_/g, ' ')}" (top fit: ${topMatches[0]?.template.name} · ${topMatches[0]?.score}%).`}
                            </div>
                          );
                        })()}
                      </div>
                    </div>
                  );
                })()}

                {/* Active TTS Status Banner */}
                {(() => {
                  const selectedVoice = normalizeAllowedVoice(activeScript.voiceProvider);
                  const isCustomTts = selectedVoice === 'maya2_tts';
                  const hasUrl = Boolean(ttsConfigData?.url?.trim());
                  const hasKey = Boolean(ttsConfigData?.hasApiKey);
                  const keyRequired = (ttsConfigData?.apiMode || 'generate') === 'generate';
                  const isConfigured = hasUrl && (!keyRequired || hasKey);
                  const apiOk = isConfigured && Boolean(ttsConfigData?.health?.ok);
                  const statusLabel = ttsConfigChecking
                    ? 'Checking...'
                    : !hasUrl
                      ? 'Not Configured · Missing URL'
                      : keyRequired && !hasKey
                        ? 'Not Configured · Missing API Key'
                        : apiOk
                          ? `Online${ttsConfigData?.health.voice ? ` · ${ttsConfigData.health.voice}` : ''}`
                          : 'Offline / Check API';
                  const lastRenderJob = latestJobByScriptId.get(activeScript.id);
                  const lastVoiceUsed = lastRenderJob?.voiceProviderUsed
                    ? formatVoiceProviderLabel(lastRenderJob.voiceProviderUsed, lastRenderJob.voiceName)
                    : null;
                  return (
                    <div
                      className={`text-[11px] rounded-lg px-3 py-2 border flex flex-wrap items-center justify-between gap-2 ${
                        isCustomTts && ttsConfigData && !apiOk
                          ? 'bg-red-50 border-red-200 text-red-900'
                          : 'bg-[#F8FAFC] border-[#E2E6EC] text-[#334155]'
                      }`}
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-[#0F172A]">
                          Active TTS: {isCustomTts ? 'Custom TTS' : 'Swara / Neerja'}
                        </span>
                        {isCustomTts && (
                          <>
                            <span className="text-[#CBD5E1]">·</span>
                            <span className="font-mono text-[10px]">
                              {ttsConfigData?.apiMode === 'generate' ? 'POST /generate (text-only)' : 'POST /v1/tts'}
                            </span>
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border ${
                                apiOk
                                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                                  : 'bg-red-100 border-red-300 text-red-800'
                              }`}
                            >
                              {statusLabel}
                            </span>
                            {hasKey && ttsConfigData?.maskedKeyHint && (
                              <span className="text-[10px] text-[#64748B] font-mono">
                                Key: {ttsConfigData.maskedKeyHint}
                              </span>
                            )}
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border ${
                                ttsConfigData?.allowFallbackToDefault
                                  ? 'bg-amber-50 border-amber-300 text-amber-900'
                                  : 'bg-white border-red-200 text-red-800'
                              }`}
                            >
                              {ttsConfigData?.allowFallbackToDefault ? 'Fallback ON' : 'Strict · No Fallback'}
                            </span>
                          </>
                        )}
                        {lastVoiceUsed && (
                          <>
                            <span className="text-[#CBD5E1]">·</span>
                            <span className={lastRenderJob?.fallbackUsed ? 'text-amber-800 font-semibold' : 'text-[#475569]'}>
                              Last Render: {lastVoiceUsed}
                              {lastRenderJob?.fallbackUsed ? ' (Fallback)' : ''}
                            </span>
                          </>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        {isCustomTts && (
                          <>
                            <button
                              type="button"
                              onClick={() => refetchTtsConfig()}
                              disabled={ttsConfigChecking}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white border border-[#CBD5E1] text-[10px] font-semibold text-[#0F172A] hover:bg-[#F1F5F9] disabled:opacity-50"
                            >
                              <RefreshCw className={`h-3 w-3 ${ttsConfigChecking ? 'animate-spin' : ''}`} />
                              <span>Check TTS</span>
                            </button>
                            <Link
                              to="/settings?tab=voice"
                              className="px-2 py-0.5 rounded bg-white border border-[#CBD5E1] text-[10px] font-semibold text-[#0F172A] hover:bg-[#F1F5F9]"
                            >
                              Settings
                            </Link>
                          </>
                        )}
                        <span className="text-[#64748B] hidden sm:inline">
                          {renderMode === 'fast'
                            ? 'Draft 720p (Static)'
                            : renderMode === 'cinema_720'
                              ? 'Cinema 720p (Motion)'
                              : 'Cinema 1080p (Motion)'}
                        </span>
                      </div>
                    </div>
                  );
                })()}

                {renderStatus && (() => {
                  const pct = Math.max(0, Math.min(100, Math.round(renderStatus.progress || 0)));
                  const isRunning = ['QUEUED', 'PENDING', 'RUNNING'].includes(renderStatus.status);
                  const isFailed = renderStatus.status === 'FAILED';
                  const isDone = renderStatus.status === 'COMPLETED';
                  const activeVoiceLabel = formatVoiceProviderLabel(
                    normalizeAllowedVoice(activeScript.voiceProvider)
                  );
                  return (
                    <div
                      className={`rounded-lg border p-3 text-xs space-y-2 ${
                        isFailed
                          ? 'bg-red-50 border-red-200 text-red-900'
                          : isDone
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                            : 'bg-[#FFFDF7] border-[#D4A754]/60 text-[#0F172A]'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold inline-flex items-center gap-2">
                          {isRunning && <Loader2 className="h-3.5 w-3.5 animate-spin text-[#B8862D]" />}
                          {isDone && <Check className="h-3.5 w-3.5 text-emerald-700" />}
                          {isFailed && <AlertTriangle className="h-3.5 w-3.5 text-red-700" />}
                          <span>{getRenderStageLabel(renderStatus.status, pct, activeVoiceLabel)}</span>
                        </span>
                        <span className="font-mono font-bold tabular-nums">{pct}%</span>
                      </div>
                      {isRunning && (
                        <div className="h-1.5 w-full rounded-full bg-[#EFE9DC] overflow-hidden">
                          <div
                            className="h-full bg-[#B8862D] transition-all duration-500"
                            style={{ width: `${Math.max(4, pct)}%` }}
                          />
                        </div>
                      )}
                      {renderStatus.error && (
                        <div className="text-[11px] text-red-700 break-words">
                          {renderStatus.error}
                        </div>
                      )}
                    </div>
                  );
                })()}

                {/* Dual-Slot Bulk Upload & Auto-Pair Bar */}
                {(() => {
                  const dualReadyCount = activeScript.script.scenes.filter(
                    (sc) =>
                      sc.secondaryImageAssetKey &&
                      sc.secondaryImageAssetKey !== sc.imageAssetKey
                  ).length;
                  const uploadedAssetsCount = assets.filter((a) => a.source === 'uploaded').length;
                  return (
                    <div className="rounded-xl bg-[#F8FAFC] border border-[#E2E6EC] p-3.5 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="space-y-0.5">
                          <div className="text-xs font-bold text-[#0F172A] inline-flex items-center gap-1.5">
                            <Layers className="h-3.5 w-3.5 text-[#B8862D]" />
                            <span>
                              2 Images Per Scene ({dualReadyCount} / {activeScript.script.scenes.length} Dual-Shot Ready)
                            </span>
                          </div>
                          <p className="text-[11px] text-[#64748B]">
                            Upload a folder of images (e.g. 01a.jpg, 01b.jpg, 02a.jpg, 02b.jpg) to auto-pair Shot A & Shot B across every scene.
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            disabled={Boolean(bulkUploadProgress?.active) || autoAssignDualMut.isPending}
                            onClick={() => bulkStudioFilesInputRef.current?.click()}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0F172A] hover:bg-[#1E293B] text-white text-[11px] font-semibold disabled:opacity-60"
                          >
                            <Upload className="h-3 w-3 text-[#D4A754]" />
                            <span>Bulk Upload Images</span>
                          </button>
                          <button
                            type="button"
                            disabled={Boolean(bulkUploadProgress?.active) || autoAssignDualMut.isPending}
                            onClick={() => bulkStudioFolderInputRef.current?.click()}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-[#F1F5F9] border border-[#E2E6EC] text-[11px] font-semibold text-[#0F172A] disabled:opacity-60"
                          >
                            <FolderUp className="h-3 w-3 text-[#B8862D]" />
                            <span>Upload Folder</span>
                          </button>
                          {uploadedAssetsCount >= 2 && (
                            <button
                              type="button"
                              disabled={autoAssignDualMut.isPending}
                              onClick={() =>
                                autoAssignDualMut.mutate({
                                  scriptId: activeScript.id,
                                  preferUploadedOnly: true,
                                })
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#FFFDF7] border border-[#D4A754]/70 text-[11px] font-semibold text-[#8A6114]"
                            >
                              <Sparkles className="h-3 w-3" />
                              <span>Pair Uploaded ({uploadedAssetsCount})</span>
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={autoAssignDualMut.isPending || assets.length === 0}
                            onClick={() => autoAssignDualMut.mutate({ scriptId: activeScript.id })}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#B8862D] hover:bg-[#D4A754] text-[#090D16] text-[11px] font-bold disabled:opacity-60"
                          >
                            {autoAssignDualMut.isPending ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <Wand2 className="h-3 w-3" />
                            )}
                            <span>Auto-Fill 2/Scene</span>
                          </button>
                          <button
                            type="button"
                            disabled={
                              generateImagesMut.isPending ||
                              latestImgJobByScriptId.get(activeScript.id)?.status === 'RUNNING' ||
                              latestImgJobByScriptId.get(activeScript.id)?.status === 'QUEUED'
                            }
                            onClick={() => generateImagesMut.mutate({ scriptId: activeScript.id })}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#0F172A] hover:bg-[#1E293B] border border-[#D4A754]/60 text-white text-[11px] font-bold disabled:opacity-60"
                          >
                            {generateImagesMut.isPending ||
                            latestImgJobByScriptId.get(activeScript.id)?.status === 'RUNNING' ||
                            latestImgJobByScriptId.get(activeScript.id)?.status === 'QUEUED' ? (
                              <Loader2 className="h-3 w-3 animate-spin text-[#D4A754]" />
                            ) : (
                              <Sparkles className="h-3 w-3 text-[#D4A754]" />
                            )}
                            <span>Generate Scene Images (Kaggle GPU)</span>
                          </button>
                        </div>
                      </div>

                      {(() => {
                        const imgJob = latestImgJobByScriptId.get(activeScript.id);
                        if (!imgJob) return null;
                        const isActive = imgJob.status === 'QUEUED' || imgJob.status === 'RUNNING';
                        const pct = imgJob.totalImages > 0 ? Math.round((imgJob.completedImages / imgJob.totalImages) * 100) : 0;
                        return (
                          <div className={`rounded-lg border px-3 py-2 text-[11px] space-y-1.5 ${
                            imgJob.status === 'FAILED'
                              ? 'bg-red-50 border-red-200 text-red-900'
                              : imgJob.status === 'PARTIAL'
                                ? 'bg-amber-50 border-amber-200 text-amber-900'
                                : 'bg-white border-[#D4A754]/50 text-[#0F172A]'
                          }`}>
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-semibold inline-flex items-center gap-1.5">
                                {isActive && <Loader2 className="h-3 w-3 animate-spin text-[#B8862D]" />}
                                <span>
                                  Image Batch: {imgJob.status} · {imgJob.completedImages}/{imgJob.totalImages} saved
                                  {imgJob.skippedImages > 0 ? ` (${imgJob.skippedImages} reused)` : ''}
                                  {imgJob.failedImages > 0 ? ` · ${imgJob.failedImages} failed` : ''}
                                  {imgJob.currentSlot === 'THUMB'
                                    ? ' · Thumbnail'
                                    : imgJob.currentScene
                                      ? ` · Scene ${imgJob.currentScene} Shot ${imgJob.currentSlot}`
                                      : ''}
                                </span>
                              </span>
                              {isActive && (
                                <button
                                  type="button"
                                  onClick={() => cancelImageGenMut.mutate(imgJob.jobId)}
                                  className="px-2 py-0.5 rounded border border-red-300 bg-white text-red-700 font-semibold"
                                >
                                  Cancel
                                </button>
                              )}
                            </div>
                            {isActive && (
                              <div className="h-1.5 rounded-full bg-slate-200 overflow-hidden">
                                <div className="h-full bg-[#B8862D] transition-all" style={{ width: `${pct}%` }} />
                              </div>
                            )}
                            <div className="text-[10px] text-[#64748B] font-mono truncate">
                              Folder: {imgJob.folderPath}
                            </div>
                            {imgJob.errors.length > 0 && (
                              <div className="text-[10px] text-red-800 space-y-0.5">
                                {imgJob.errors.slice(-2).map((er, ei) => (
                                  <div key={ei}>{er}</div>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })()}

                      {bulkUploadProgress?.active && (
                        <div className="text-[11px] font-semibold text-[#0F172A] bg-white border border-[#D4A754]/50 rounded-lg px-3 py-2 flex items-center gap-2">
                          <Loader2 className="h-3.5 w-3.5 animate-spin text-[#B8862D]" />
                          <span>
                            Uploading & auto-pairing images: {bulkUploadProgress.done} / {bulkUploadProgress.total}
                          </span>
                        </div>
                      )}

                      <input
                        ref={bulkStudioFilesInputRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        multiple
                        className="hidden"
                        onChange={(e) => {
                          void handleBulkImageFiles(e.target.files, true);
                          e.currentTarget.value = '';
                        }}
                      />
                      <input
                        ref={bulkStudioFolderInputRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        multiple
                        {...({ webkitdirectory: '', directory: '' } as React.InputHTMLAttributes<HTMLInputElement>)}
                        className="hidden"
                        onChange={(e) => {
                          void handleBulkImageFiles(e.target.files, true);
                          e.currentTarget.value = '';
                        }}
                      />
                    </div>
                  );
                })()}

                {/* Dedicated Thumbnail Prompt, Style Art-Direction & Kaggle GPU Generator */}
                {(() => {
                  const thumbConcept = activeScript.script.thumbnailConcept;
                  const thumbAsset =
                    assets.find((a) => thumbConcept?.imageAssetId && a.id === thumbConcept.imageAssetId) ||
                    assets.find((a) => thumbConcept?.imageAssetKey && a.assetKey === thumbConcept.imageAssetKey) ||
                    assets.find((a) => a.assetKey === `fin_gen_s${activeScript.id}_thumb`) ||
                    null;

                  return (
                    <div className="rounded-xl bg-[#0F172A] border border-slate-800 p-3.5 text-white space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="space-y-0.5">
                          <div className="text-[11px] font-bold uppercase tracking-wider text-[#D4A754]">
                            Story Thumbnail Prompt (Kaggle GPU)
                          </div>
                          <div className="text-[11px] text-slate-300">
                            Used as the dedicated cover thumbnail when rendering this video and in batch queue jobs.
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => void buildPromptForStyle(selectedThumbStyleId, thumbPromptDraft)}
                            disabled={buildingThumbPrompt}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-[11px] font-semibold text-[#D4A754] disabled:opacity-60"
                            title="Tune prompt lighting and empty text zone for the selected thumbnail style"
                          >
                            {buildingThumbPrompt ? <Loader2 className="h-3 w-3 animate-spin" /> : <Wand2 className="h-3 w-3" />}
                            <span>Build Prompt</span>
                          </button>
                          <button
                            type="button"
                            onClick={saveThumbnailPrompt}
                            disabled={updateScriptMut.isPending}
                            className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-[11px] font-semibold text-white disabled:opacity-60"
                          >
                            Save Prompt
                          </button>
                          <button
                            type="button"
                            disabled={generateThumbnailMut.isPending}
                            onClick={() =>
                              generateThumbnailMut.mutate({
                                scriptId: activeScript.id,
                                prompt: thumbPromptDraft,
                                styleId: selectedThumbStyleId,
                              })
                            }
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#B8862D] hover:bg-[#D4A754] text-[#090D16] text-[11px] font-bold disabled:opacity-60"
                          >
                            {generateThumbnailMut.isPending ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <Sparkles className="h-3 w-3" />
                            )}
                            <span>{thumbAsset ? 'Regenerate Thumbnail' : 'Generate Thumbnail'}</span>
                          </button>
                          {(thumbAsset || activeReadiness.readyShots > 0) && (
                            <button
                              type="button"
                              onClick={() =>
                                setThumbModalTarget({
                                  scriptId: activeScript.id,
                                  coverUrl: activeScript.renderJobId
                                    ? `/api/v1/mb/render-jobs/${encodeURIComponent(activeScript.renderJobId)}/cover.jpg?t=${coverRevision}`
                                    : `/api/v1/mb/scripts/${activeScript.id}/thumbnail?t=${thumbRevision}`,
                                })
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-[#D4A754]/60 text-[11px] font-semibold text-white"
                              title="Preview or swap across all 52 styles & Flagship Hybrid templates"
                            >
                              <Shuffle className="h-3 w-3 text-[#D4A754]" />
                              <span>Swap Style (52)</span>
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <label className="text-[11px] font-semibold text-slate-300 shrink-0">
                          Thumbnail Cover Style:
                        </label>
                        <select
                          value={selectedThumbStyleId}
                          onChange={(e) => {
                            const nextStyle = e.target.value;
                            setSelectedThumbStyleId(nextStyle);
                            void buildPromptForStyle(nextStyle, thumbPromptDraft);
                          }}
                          className="flex-1 min-w-[220px] rounded-lg bg-slate-900 border border-slate-700 px-2.5 py-1.5 text-[11px] text-slate-100 focus:outline-none focus:border-[#D4A754]"
                        >
                          <option value="auto">Auto Rotate New Style (Previous-15 Guard)</option>
                          {activeThumbStyles.some((s) => s.isFlagship) && (
                            <optgroup label="★ Flagship Hybrid Studio (Recommended)">
                              {activeThumbStyles
                                .filter((s) => s.isFlagship)
                                .map((s) => (
                                  <option key={`st_flag_${s.id}`} value={s.id}>
                                    ★ #{s.index} {s.name} ({s.competitorBenchmark || s.textZone})
                                  </option>
                                ))}
                            </optgroup>
                          )}
                          {activeThumbStyles
                            .filter((s) => !s.isFlagship)
                            .map((s) => (
                              <option key={s.id} value={s.id}>
                                #{s.index} {s.name} ({s.textZone})
                              </option>
                            ))}
                        </select>
                      </div>

                      <div className="flex flex-col sm:flex-row gap-3 items-start">
                        {thumbAsset && (
                          <div className="w-full sm:w-44 shrink-0 rounded-lg overflow-hidden border border-slate-700 bg-black">
                            <AuthThumbImg
                              url={`${thumbAsset.imageUrl}${thumbAsset.imageUrl.includes('?') ? '&' : '?'}v=${thumbRevision}`}
                              alt="Story thumbnail"
                              className="w-full h-24 object-cover"
                            />
                            <div className="px-2 py-1 text-[10px] font-mono text-emerald-300 bg-slate-950 truncate">
                              Linked · {thumbAsset.assetKey}
                            </div>
                          </div>
                        )}
                        <textarea
                          rows={3}
                          value={thumbPromptDraft}
                          onChange={(e) => setThumbPromptDraft(e.target.value)}
                          placeholder="Describe the dramatic high-contrast YouTube thumbnail visual (no text inside the image)..."
                          className="flex-1 w-full rounded-lg bg-slate-900 border border-slate-700 px-3 py-2 text-[11px] text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-[#D4A754]"
                        />
                      </div>
                    </div>
                  );
                })()}

                {/* Scenes */}
                <div className="space-y-2.5">
                  <div className="text-xs font-bold uppercase tracking-wider text-[#0F172A]">
                    Scenes ({activeScript.script.scenes.length})
                  </div>
                  <div className="space-y-2.5">
                    {activeScript.script.scenes.map((sc, idx) => {
                      const shotAAsset =
                        assets.find((a) => sc.imageAssetId && a.id === sc.imageAssetId) ||
                        assets.find((a) => sc.imageAssetKey && a.assetKey === sc.imageAssetKey) ||
                        assets[0];
                      const shotBAsset =
                        assets.find((a) => sc.secondaryImageAssetId && a.id === sc.secondaryImageAssetId) ||
                        assets.find((a) => sc.secondaryImageAssetKey && a.assetKey === sc.secondaryImageAssetKey) ||
                        null;

                      return (
                        <div
                          key={idx}
                          onClick={() => setActiveSceneIndex(idx)}
                          className={`rounded-lg border p-3.5 space-y-2.5 transition-colors cursor-pointer ${
                            activeSceneIndex === idx
                              ? 'bg-[#F1F5F9] border-[#B8862D]'
                              : 'bg-white border-[#E2E6EC] hover:bg-[#F8FAFC]'
                          }`}
                        >
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="font-semibold text-[#0F172A]">
                              Scene {idx + 1}: {sc.label}
                            </span>
                            <span className="font-mono text-[#64748B] tabular-nums">
                              {sc.durationSec}s
                            </span>
                          </div>
                          <p className="text-xs text-[#475569] leading-relaxed">
                            {lang === 'hi'
                              ? sc.narrationDevanagari || sc.narrationLine
                              : sc.narrationHinglish || sc.narrationLine}
                          </p>

                          {/* Dual Image Slot Pickers (Shot A + Shot B) */}
                          {assets.length > 0 && (
                            <div
                              className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-[#E2E6EC]/80"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <label className="flex items-center gap-2 bg-white rounded-md border border-[#E2E6EC] px-2 py-1.5">
                                {shotAAsset ? (
                                  <img
                                    src={shotAAsset.imageUrl}
                                    alt={shotAAsset.title}
                                    className="h-7 w-11 rounded object-cover shrink-0 bg-[#0F172A]"
                                  />
                                ) : (
                                  <div className="h-7 w-11 rounded bg-slate-200 shrink-0" />
                                )}
                                <div className="min-w-0 flex-1">
                                  <div className="text-[9px] font-bold uppercase tracking-wider text-[#B8862D]">
                                    Shot A (First Half)
                                  </div>
                                  <select
                                    aria-label={`Scene ${idx + 1} Shot A image`}
                                    value={shotAAsset?.assetKey || ''}
                                    onChange={(e) => updateSceneShot(idx, 'A', e.target.value)}
                                    className="w-full text-[11px] font-medium text-[#0F172A] bg-transparent focus:outline-none truncate"
                                  >
                                    {assets.map((a) => (
                                      <option key={`a-${a.id}`} value={a.assetKey}>
                                        {a.source === 'uploaded' ? `[Uploaded] ${a.title}` : a.title}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                              </label>

                              <label className="flex items-center gap-2 bg-white rounded-md border border-[#E2E6EC] px-2 py-1.5">
                                {shotBAsset ? (
                                  <img
                                    src={shotBAsset.imageUrl}
                                    alt={shotBAsset.title}
                                    className="h-7 w-11 rounded object-cover shrink-0 bg-[#0F172A]"
                                  />
                                ) : (
                                  <div className="h-7 w-11 rounded bg-slate-100 border border-dashed border-slate-300 shrink-0 flex items-center justify-center text-[9px] text-slate-400">
                                    Auto
                                  </div>
                                )}
                                <div className="min-w-0 flex-1">
                                  <div className="text-[9px] font-bold uppercase tracking-wider text-[#475569]">
                                    Shot B (Second Half)
                                  </div>
                                  <select
                                    aria-label={`Scene ${idx + 1} Shot B image`}
                                    value={shotBAsset?.assetKey || ''}
                                    onChange={(e) => updateSceneShot(idx, 'B', e.target.value)}
                                    className="w-full text-[11px] font-medium text-[#0F172A] bg-transparent focus:outline-none truncate"
                                  >
                                    {!shotBAsset && <option value="">Auto Vault Pick (Recommended)</option>}
                                    {assets.map((a) => (
                                      <option key={`b-${a.id}`} value={a.assetKey}>
                                        {a.source === 'uploaded' ? `[Uploaded] ${a.title}` : a.title}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                              </label>
                            </div>
                          )}

                          {/* Shot A & Shot B Generation Prompts */}
                          <div
                            className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1.5"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <label className="block space-y-1">
                              <span className="text-[9px] font-bold uppercase tracking-wider text-[#B8862D]">
                                Shot A Image Prompt
                              </span>
                              <textarea
                                key={`pa-${activeScript.id}-${idx}-${(sc.imagePrompt || '').slice(0, 24)}`}
                                defaultValue={sc.imagePrompt || sc.visualCue || ''}
                                onBlur={(e) => {
                                  const val = e.target.value.trim();
                                  if (val !== (sc.imagePrompt || '').trim()) {
                                    updateScenePrompt(idx, 'A', val);
                                  }
                                }}
                                rows={2}
                                placeholder="Describe Shot A image for Kaggle GPU generation..."
                                className="w-full rounded-md border border-[#E2E6EC] bg-white px-2 py-1 text-[10px] text-[#334155] focus:outline-none focus:border-[#B8862D]"
                              />
                            </label>
                            <label className="block space-y-1">
                              <span className="text-[9px] font-bold uppercase tracking-wider text-[#475569]">
                                Shot B Image Prompt
                              </span>
                              <textarea
                                key={`pb-${activeScript.id}-${idx}-${(sc.secondaryImagePrompt || '').slice(0, 24)}`}
                                defaultValue={sc.secondaryImagePrompt || ''}
                                onBlur={(e) => {
                                  const val = e.target.value.trim();
                                  if (val !== (sc.secondaryImagePrompt || '').trim()) {
                                    updateScenePrompt(idx, 'B', val);
                                  }
                                }}
                                rows={2}
                                placeholder="Describe Shot B cutaway image for Kaggle GPU generation..."
                                className="w-full rounded-md border border-[#E2E6EC] bg-white px-2 py-1 text-[10px] text-[#334155] focus:outline-none focus:border-[#B8862D]"
                              />
                            </label>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
              );
            })() : (
              <div className="bg-white rounded-xl border border-dashed border-[#CBD5E1] p-12 text-center space-y-3">
                <FileText className="h-8 w-8 text-[#94A3B8] mx-auto" />
                <div className="text-sm font-semibold text-[#0F172A]">No Story Selected</div>
                <p className="text-xs text-[#64748B]">
                  Upload your multi-story JSON / CSV file or select an existing story to create its video.
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowImportModal(true)}
                    className="px-4 py-2 rounded-lg bg-[#B8862D] hover:bg-[#D4A754] text-[#090D16] text-xs font-bold"
                  >
                    Upload JSON / CSV Stories
                  </button>
                  <button
                    type="button"
                    onClick={() => switchTab('saved')}
                    className="px-4 py-2 rounded-lg bg-[#0F172A] text-white text-xs font-semibold"
                  >
                    Select Uploaded Story ({scripts.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => switchTab('stories')}
                    className="px-4 py-2 rounded-lg bg-white border border-[#E2E6EC] text-[#0F172A] text-xs font-semibold"
                  >
                    Browse Vault ({overview?.stats.stories ?? allStories.length})
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="xl:col-span-5 order-first xl:order-last xl:sticky xl:top-6 space-y-4">
            {activeScript &&
              (() => {
                const jobForActive = latestJobByScriptId.get(activeScript.id);
                const isJobRunning =
                  Boolean(renderStatus && ['QUEUED', 'PENDING', 'RUNNING'].includes(renderStatus.status)) ||
                  Boolean(jobForActive && ['QUEUED', 'PENDING', 'RUNNING'].includes(jobForActive.status));
                if (!isJobRunning) return null;
                const pct = Math.max(0, Math.min(100, Math.round(renderStatus?.progress ?? jobForActive?.progress ?? 0)));
                const activeVoiceLabel = formatVoiceProviderLabel(
                  normalizeAllowedVoice(activeScript.voiceProvider)
                );
                return (
                  <div className="bg-[#0F172A] text-white rounded-xl border border-[#D4A754]/50 p-4 space-y-2.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold inline-flex items-center gap-2 text-[#FCD34D]">
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <span>Rendering Video ({pct}%)</span>
                      </span>
                      <span className="text-[11px] text-slate-300 font-mono">{activeVoiceLabel}</span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-white/15 overflow-hidden">
                      <div
                        className="h-full bg-[#D4A754] transition-all duration-500"
                        style={{ width: `${Math.max(4, pct)}%` }}
                      />
                    </div>
                    <div className="text-[11px] text-slate-300">
                      {getRenderStageLabel(renderStatus?.status || jobForActive?.status || 'RUNNING', pct, activeVoiceLabel)}
                    </div>
                  </div>
                );
              })()}

            {activeScript && hasRenderableVideo(activeScript) && activeScript.renderJobId ? (() => {
              const rJob = latestJobByScriptId.get(activeScript.id);
              const renderedJobId = activeScript.renderJobId!;
              const isConfirming = confirmDeleteVideoJobId === renderedJobId;
              return (
                <div className="bg-white rounded-xl border border-[#E2E6EC] p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="space-y-0.5">
                      <div className="text-xs font-semibold text-[#0F172A]">Rendered Documentary Preview</div>
                      {(rJob?.voiceProviderUsed || rJob?.renderTemplateName) && (
                        <div className="text-[10px] font-medium text-[#64748B]">
                          {rJob?.renderTemplateName && (
                            <>
                              Template: <span className="font-semibold text-[#0F172A]">{rJob.renderTemplateName}</span>
                              {rJob.templateSelectionMode ? ` (${rJob.templateSelectionMode})` : ''}
                            </>
                          )}
                          {rJob?.renderTemplateName && rJob?.voiceProviderUsed ? ' · ' : ''}
                          {rJob?.voiceProviderUsed && (
                            <>
                              TTS Used: <span className="font-semibold text-[#0F172A]">{formatVoiceProviderLabel(rJob.voiceProviderUsed, rJob.voiceName)}</span>
                              {rJob.fallbackUsed ? ' (Fallback)' : ''}
                            </>
                          )}
                        </div>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setTestPublishScriptId(activeScript.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#B8862D] hover:bg-[#a07323] text-white text-[11px] font-semibold"
                      >
                        <Send className="h-3 w-3" />
                        <span>Test Publish</span>
                      </button>
                      {isConfirming ? (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={deleteRenderedVideoMut.isPending}
                            onClick={() => deleteRenderedVideoMut.mutate(renderedJobId)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-red-600 hover:bg-red-700 text-white text-[11px] font-semibold disabled:opacity-60"
                          >
                            {deleteRenderedVideoMut.isPending ? <Loader2 className="h-3 w-3 animate-spin" /> : <Trash2 className="h-3 w-3" />}
                            <span>Confirm Delete</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteVideoJobId(null)}
                            className="px-2 py-1 rounded-md bg-[#F6F7F9] border border-[#E2E6EC] text-[11px] font-medium text-[#475569]"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteVideoJobId(renderedJobId)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white border border-red-200 hover:bg-red-50 text-red-700 text-[11px] font-semibold"
                        >
                          <Trash2 className="h-3 w-3" />
                          <span>Delete Video</span>
                        </button>
                      )}
                    </div>
                  </div>
                  <AuthenticatedVideoPlayer
                    key={renderedJobId}
                    playbackUrlEndpoint={`/videos/${encodeURIComponent(renderedJobId)}/playback-url`}
                    fallbackDownloadEndpoint={`/videos/${encodeURIComponent(renderedJobId)}/download`}
                    coverDownloadEndpoint={`/mb/render-jobs/${encodeURIComponent(renderedJobId)}/cover.jpg?t=${coverRevision}`}
                    coverFileName={`thumbnail_${activeScript.id}.jpg`}
                    downloadFileName={`financial_documentary_${activeScript.id}.mp4`}
                    onCoverUrl={setRenderedCoverUrl}
                    className={
                      videoFormat === '9:16'
                        ? 'w-full max-h-[540px] aspect-[9/16] object-contain bg-black mx-auto'
                        : 'w-full aspect-video object-contain bg-black'
                    }
                    showDownloadBar
                  />
                  {(renderedCoverUrl || hasRenderableVideo(activeScript)) && renderedJobId && (
                    <div className="pt-2 border-t border-[#EEF1F5] flex items-center gap-3">
                      <AuthThumbImg
                        url={`/api/v1/mb/render-jobs/${encodeURIComponent(renderedJobId)}/cover.jpg?t=${coverRevision}`}
                        alt="Rendered YouTube cover thumbnail"
                        className="w-28 aspect-video rounded-md object-cover border border-[#E2E6EC] shrink-0 bg-black"
                      />
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="text-[11px] font-semibold text-[#0F172A]">YouTube Cover Thumbnail</div>
                        <div className="text-[10px] text-[#64748B]">
                          Generated JPEG cover (also embedded inside newly rendered MP4s and set as the player poster).
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              setThumbModalTarget({
                                scriptId: activeScript.id,
                                coverUrl: `/api/v1/mb/render-jobs/${encodeURIComponent(renderedJobId)}/cover.jpg?t=${coverRevision}`,
                              })
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#0F172A] hover:bg-[#1E293B] text-[10px] font-semibold text-white"
                          >
                            <Shuffle className="h-3 w-3 text-[#D4A754]" />
                            <span>Swap Style (52)</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              downloadAuthenticatedFile(
                                `/mb/render-jobs/${encodeURIComponent(renderedJobId)}/cover.jpg?download=1`,
                                `thumbnail_${activeScript.id}.jpg`
                              )
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#F6F7F9] hover:bg-[#EEF1F5] border border-[#E2E6EC] text-[10px] font-semibold text-[#0F172A]"
                          >
                            <Download className="h-3 w-3" />
                            <span>Download Cover JPG</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })() : activeScript ? (
              <div className="bg-white rounded-xl border border-[#E2E6EC] p-5">
                <MbRahasyaPreview
                  blueprint={activeScript.script}
                  assets={assets}
                  activeSceneIndex={activeSceneIndex}
                  onSceneChange={setActiveSceneIndex}
                  aspectRatio={videoFormat}
                  brandWordmark={overview?.brand.wordmark || MB_BRAND_DEFAULTS.wordmark}
                  brandHandle={overview?.brand.handle || MB_BRAND_DEFAULTS.handle}
                />
              </div>
            ) : null}
          </div>
        </div>
      )}

      {/* ============================ TAB 3: VOICE & HOOK SYNC ============================ */}
      {tab === 'alignment' && (
        <MbVoiceHookAlignmentPanel
          activeScript={activeScript}
          stories={allStories}
          onUpdateActiveScript={(patch) => {
            if (!activeScript) return;
            updateScriptMut.mutate({ id: activeScript.id, ...patch });
          }}
          onLoadStoryIntoStudio={(storyId) => loadStoryMut.mutate({ storyId })}
          loadingStory={loadStoryMut.isPending}
          onOpenSceneInStudio={(sceneIdx) => {
            setActiveSceneIndex(sceneIdx);
            switchTab('studio');
          }}
        />
      )}

      {/* ============================ TAB 4: VISUAL VAULT ============================ */}
      {tab === 'vault' && (
        <div className="space-y-5">
          <div className="bg-white rounded-xl border border-[#E2E6EC] p-4 space-y-3">
            <div className="flex flex-wrap items-center gap-3">
              <input
                type="text"
                value={uploadTitle}
                onChange={(e) => setUploadTitle(e.target.value)}
                placeholder="Single image title (or use Bulk Upload for filenames like 01a.jpg, 01b.jpg)"
                className="flex-1 min-w-[220px] px-3 py-2 rounded-lg bg-[#F6F7F9] border border-[#E2E6EC] text-xs text-[#0F172A]"
              />
              <select
                value={uploadEpic}
                onChange={(e) => setUploadEpic(e.target.value as MBEpic)}
                className="px-3 py-2 rounded-lg bg-[#F6F7F9] border border-[#E2E6EC] text-xs text-[#0F172A]"
              >
                <option value="empires">Empires & Billionaires</option>
                <option value="crises">Scams, Crashes & Systems</option>
                <option value="india">India & Middle Class</option>
              </select>
              <select
                value={uploadMood}
                onChange={(e) => setUploadMood(e.target.value as MBMoodThemeId)}
                className="px-3 py-2 rounded-lg bg-[#F6F7F9] border border-[#E2E6EC] text-xs text-[#0F172A]"
              >
                {MB_MOOD_THEME_LIST.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </select>
              <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0F172A] text-white text-xs font-semibold cursor-pointer">
                {uploadAssetMut.isPending ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[#D4A754]" />
                ) : (
                  <Upload className="h-3.5 w-3.5 text-[#D4A754]" />
                )}
                <span>Upload 1 Image</span>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) uploadAssetMut.mutate(file);
                  }}
                />
              </label>

              <button
                type="button"
                disabled={Boolean(bulkUploadProgress?.active)}
                onClick={() => bulkVaultFilesInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#B8862D] hover:bg-[#D4A754] text-[#090D16] text-xs font-bold disabled:opacity-60"
              >
                <Layers className="h-3.5 w-3.5" />
                <span>Bulk Upload Images</span>
              </button>

              <button
                type="button"
                disabled={Boolean(bulkUploadProgress?.active)}
                onClick={() => bulkVaultFolderInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#F6F7F9] hover:bg-[#E2E6EC] border border-[#E2E6EC] text-xs font-semibold text-[#0F172A] disabled:opacity-60"
              >
                <FolderUp className="h-3.5 w-3.5 text-[#B8862D]" />
                <span>Upload Folder</span>
              </button>
            </div>

            {bulkUploadProgress?.active && (
              <div className="text-xs font-semibold text-[#0F172A] bg-[#FFFDF7] border border-[#D4A754]/50 rounded-lg px-3 py-2 flex items-center gap-2">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#B8862D]" />
                <span>
                  Uploading Visual Vault batch: {bulkUploadProgress.done} / {bulkUploadProgress.total} images...
                </span>
              </div>
            )}

            <input
              ref={bulkVaultFilesInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              multiple
              className="hidden"
              onChange={(e) => {
                void handleBulkImageFiles(e.target.files, false);
                e.currentTarget.value = '';
              }}
            />
            <input
              ref={bulkVaultFolderInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              multiple
              {...({ webkitdirectory: '', directory: '' } as React.InputHTMLAttributes<HTMLInputElement>)}
              className="hidden"
              onChange={(e) => {
                void handleBulkImageFiles(e.target.files, false);
                e.currentTarget.value = '';
              }}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {assets.map((asset) => (
              <div key={asset.id} className="bg-white rounded-xl border border-[#E2E6EC] overflow-hidden">
                <div className="aspect-video bg-[#0F172A] overflow-hidden relative">
                  <img
                    src={asset.imageUrl}
                    alt={asset.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                  {asset.source === 'uploaded' && (
                    <button
                      type="button"
                      disabled={deleteAssetMut.isPending}
                      onClick={() => deleteAssetMut.mutate(asset.id)}
                      className="absolute top-2 right-2 p-1.5 rounded-md bg-slate-950/75 hover:bg-red-700 text-white"
                      aria-label={`Delete ${asset.title}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
                <div className="p-3.5 space-y-1">
                  <div className="flex items-center justify-between gap-2 text-[10px] font-bold uppercase tracking-wider text-[#B8862D]">
                    <span>
                      {MB_EPIC_LABELS[asset.epic] || asset.epic} · {asset.source}
                    </span>
                    <span className="font-mono text-[#64748B] truncate max-w-[120px]" title={asset.assetKey}>
                      {asset.assetKey}
                    </span>
                  </div>
                  <div className="text-xs font-semibold text-[#0F172A] truncate">{asset.title}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ============================ TAB 5: MY VIDEOS & DRAFTS ============================ */}
      {tab === 'saved' && (() => {
        const renderedCount = scripts.filter((s) => hasRenderableVideo(s)).length;
        const draftCount = scripts.length - renderedCount;
        const filteredScripts = scripts.filter((s) => {
          const isRendered = hasRenderableVideo(s);
          if (savedFilter === 'rendered') return isRendered;
          if (savedFilter === 'draft') return !isRendered;
          return true;
        });
        return (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center gap-1 rounded-lg border border-[#E2E6EC] bg-white p-1 text-xs">
              {[
                { id: 'all' as const, label: `All (${scripts.length})` },
                { id: 'rendered' as const, label: `Finished MP4s (${renderedCount})` },
                { id: 'draft' as const, label: `Ready to Render (${draftCount})` },
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setSavedFilter(f.id)}
                  className={`px-3 py-1.5 rounded-md font-semibold transition-colors ${
                    savedFilter === f.id
                      ? 'bg-[#0F172A] text-white'
                      : 'text-[#475569] hover:text-[#0F172A]'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <p className="text-xs text-[#64748B]">
              Check drafts below to bulk-render multiple videos, or click MP4 to download finished ones.
            </p>
          </div>

          <div className="bg-white rounded-xl border border-[#E2E6EC] p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <button
                type="button"
                onClick={() => setBulkSelectedIds(filteredScripts.map((s) => s.id))}
                disabled={filteredScripts.length === 0}
                className="px-3 py-1.5 rounded-lg bg-[#F6F7F9] border border-[#E2E6EC] font-semibold text-[#0F172A] hover:bg-[#EEF1F5] disabled:opacity-50"
              >
                Select All ({filteredScripts.length})
              </button>
              <button
                type="button"
                onClick={() => setBulkSelectedIds(scripts.filter((s) => !hasRenderableVideo(s)).map((s) => s.id))}
                disabled={draftCount === 0}
                className="px-3 py-1.5 rounded-lg bg-[#F6F7F9] border border-[#E2E6EC] font-semibold text-[#0F172A] hover:bg-[#EEF1F5] disabled:opacity-50"
              >
                Select Unrendered ({draftCount})
              </button>
              {bulkSelectedIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => setBulkSelectedIds([])}
                  className="px-3 py-1.5 rounded-lg bg-white border border-[#E2E6EC] font-medium text-[#64748B]"
                >
                  Clear ({bulkSelectedIds.length})
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Bulk render format"
                value={videoFormat}
                onChange={(e) => setVideoFormat(e.target.value as '16:9' | '9:16')}
                className="px-2.5 py-1.5 rounded-lg bg-[#F6F7F9] border border-[#E2E6EC] text-xs font-medium text-[#0F172A]"
              >
                <option value="16:9">16:9 YouTube</option>
                <option value="9:16">9:16 Short</option>
              </select>
              <select
                aria-label="Bulk render speed"
                value={renderMode}
                onChange={(e) => setRenderMode(e.target.value as MBRenderMode)}
                className="px-2.5 py-1.5 rounded-lg bg-[#FFFDF7] border border-[#D4A754]/60 text-xs font-semibold text-[#0F172A]"
              >
                <option value="cinema">Cinema 1080p (Full Motion)</option>
                <option value="cinema_720">Cinema 720p (Full Motion)</option>
                <option value="fast">Draft 720p (Static)</option>
              </select>
              <button
                type="button"
                disabled={bulkSelectedIds.length === 0 || bulkGenerateImagesMut.isPending}
                onClick={() => bulkGenerateImagesMut.mutate(bulkSelectedIds)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#FFFDF7] hover:bg-[#FEF9E7] border border-[#D4A754]/70 text-[#8A6114] text-xs font-bold disabled:opacity-50"
              >
                {bulkGenerateImagesMut.isPending ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" />
                )}
                <span>Generate Images ({bulkSelectedIds.length})</span>
              </button>
              <button
                type="button"
                disabled={bulkSelectedIds.length === 0 || bulkRenderMut.isPending}
                onClick={() => handleBulkRenderClick(bulkSelectedIds)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0F172A] hover:bg-[#1E293B] text-white text-xs font-bold disabled:opacity-50"
              >
                {bulkRenderMut.isPending ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[#D4A754]" />
                ) : (
                  <Play className="h-3.5 w-3.5 text-[#D4A754]" />
                )}
                <span>Queue Bulk Render ({bulkSelectedIds.length})</span>
              </button>
            </div>
          </div>

          <div className="bg-white rounded-xl border border-[#E2E6EC] overflow-hidden">
            {filteredScripts.length === 0 ? (
              <div className="p-12 text-center space-y-3 text-xs text-[#64748B]">
                <div>
                  {scripts.length === 0
                    ? 'No stories or videos yet. Pick a story in Step 1 or upload a JSON / CSV file.'
                    : savedFilter === 'rendered'
                      ? 'No finished MP4 videos yet. Select a draft and click Render Video.'
                      : 'All drafts have already been rendered!'}
                </div>
                {scripts.length === 0 && (
                  <button
                    type="button"
                    onClick={() => setShowImportModal(true)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#B8862D] text-[#090D16] text-xs font-bold"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    <span>Upload Story (JSON / CSV)</span>
                  </button>
                )}
              </div>
            ) : (
              <div className="divide-y divide-[#EEF1F5]">
                {filteredScripts.map((sc) => {
                  const checked = bulkSelectedIds.includes(sc.id);
                  const latestJob = latestJobByScriptId.get(sc.id);
                  const sceneCount = sc.script.scenes?.length || 0;
                  const estMin = Math.max(0.2, Math.round((estimateScenesDurationSec(sc.script.scenes || []) / 60) * 10) / 10);
                  return (
                    <div key={sc.id} className="p-4 flex flex-wrap items-center justify-between gap-4">
                      <div className="flex items-start gap-3 min-w-0 flex-1">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setBulkSelectedIds((prev) => (prev.includes(sc.id) ? prev : [...prev, sc.id]));
                            } else {
                              setBulkSelectedIds((prev) => prev.filter((id) => id !== sc.id));
                            }
                          }}
                          className="mt-1 rounded border-[#CBD5E1]"
                          aria-label={`Select ${sc.title}`}
                        />
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2 text-[10px] font-bold uppercase tracking-wider text-[#B8862D]">
                            <span>
                              {MB_EPIC_LABELS[sc.epic] || sc.epic} · {MB_PILLAR_LABELS[sc.pillar] || sc.pillar}
                            </span>
                            <span className="text-[#CBD5E1]">·</span>
                            <span className="text-[#475569] font-mono tabular-nums">
                              {sceneCount} scenes · ~{estMin} min
                            </span>
                            <span className="text-[#CBD5E1]">·</span>
                            <span className={latestJob?.status === 'FAILED' ? 'text-red-700' : 'text-[#0F172A]'}>
                              {latestJob && (latestJob.status === 'QUEUED' || latestJob.status === 'RUNNING')
                                ? `${latestJob.status} ${latestJob.progress}%`
                                : sc.status.toUpperCase()}
                            </span>
                            {(latestJob?.voiceProviderUsed || sc.voiceProvider) && (
                              <>
                                <span className="text-[#CBD5E1]">·</span>
                                <span className={latestJob?.fallbackUsed ? 'text-amber-800' : 'text-[#475569]'}>
                                  TTS: {latestJob?.voiceProviderUsed
                                    ? formatVoiceProviderLabel(latestJob.voiceProviderUsed, latestJob.voiceName)
                                    : formatVoiceProviderLabel(normalizeAllowedVoice(sc.voiceProvider))}
                                  {latestJob?.fallbackUsed ? ' (Fallback)' : ''}
                                </span>
                              </>
                            )}
                          </div>
                          <div className="text-sm font-semibold text-[#0F172A] truncate">{sc.title}</div>
                          {(() => {
                            const ij = latestImgJobByScriptId.get(sc.id);
                            if (ij && (ij.status === 'QUEUED' || ij.status === 'RUNNING')) {
                              return (
                                <div className="text-[11px] font-semibold text-[#8A6114]">
                                  Generating Images: {ij.completedImages}/{ij.totalImages}
                                  {ij.currentSlot === 'THUMB'
                                    ? ' (Thumbnail)'
                                    : ij.currentScene
                                      ? ` (Scene ${ij.currentScene} Shot ${ij.currentSlot})`
                                      : ''}
                                </div>
                              );
                            }
                            if (ij && ij.status === 'FAILED') {
                              return <div className="text-[11px] text-red-700 truncate">Image batch failed: {ij.errors[0] || 'Check Settings → Voice & Image Keys'}</div>;
                            }
                            const r = getScriptReadiness(sc);
                            const hasThumbGen = Boolean(
                              sc.script.thumbnailConcept?.imageAssetKey &&
                                !sc.script.thumbnailConcept.imageAssetKey.startsWith('fin_builtin_')
                            );
                            if (r.canRenderVideo) {
                              return (
                                <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700 tabular-nums">
                                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                                  <span>
                                    Images Ready ({r.readyShots}/{r.totalShots})
                                    {hasThumbGen ? ' · Thumb Ready' : ''}
                                  </span>
                                </div>
                              );
                            }
                            return (
                              <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-amber-700 tabular-nums">
                                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                                <span>
                                  Images Pending ({r.readyShots}/{r.totalShots}) — Generate images before rendering
                                </span>
                              </div>
                            );
                          })()}
                          {latestJob?.status === 'FAILED' && latestJob.errorMessage && (
                            <div className="text-[11px] text-red-700 truncate">{latestJob.errorMessage}</div>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {!getScriptReadiness(sc).canRenderVideo && (
                          <button
                            type="button"
                            disabled={generateImagesMut.isPending}
                            onClick={() => generateImagesMut.mutate({ scriptId: sc.id })}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#D99B32] hover:bg-[#C6A45B] text-[#090D16] text-xs font-bold disabled:opacity-60"
                          >
                            <Sparkles className="h-3.5 w-3.5" />
                            <span>Generate Images</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setActiveScript(sc);
                            setVideoFormat(sc.script.aspectRatio === '9:16' ? '9:16' : '16:9');
                            setActiveSceneIndex(0);
                            switchTab('studio');
                          }}
                          className="px-3 py-1.5 rounded-lg bg-[#0F172A] text-white text-xs font-semibold"
                        >
                          {hasRenderableVideo(sc)
                            ? 'Open Video'
                            : getScriptReadiness(sc).canRenderVideo
                              ? 'Open & Render'
                              : 'Open Studio'}
                        </button>
                        {hasRenderableVideo(sc) && sc.renderJobId && (
                          <>
                            <button
                              type="button"
                              onClick={() =>
                                downloadAuthenticatedFile(
                                  `/videos/${encodeURIComponent(sc.renderJobId!)}/download?download=1`,
                                  `financial_documentary_${sc.id}.mp4`
                                )
                              }
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#F6F7F9] border border-[#E2E6EC] text-xs font-medium text-[#0F172A]"
                            >
                              <Download className="h-3.5 w-3.5" />
                              <span>MP4</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                downloadAuthenticatedFile(
                                  `/mb/render-jobs/${encodeURIComponent(sc.renderJobId!)}/cover.jpg?download=1`,
                                  `thumbnail_${sc.id}.jpg`
                                )
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#F6F7F9] border border-[#E2E6EC] text-xs font-medium text-[#0F172A]"
                              title="Download cover thumbnail JPG"
                            >
                              <ImageIcon className="h-3.5 w-3.5" />
                              <span>Cover</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setThumbModalTarget({
                                  scriptId: sc.id,
                                  coverUrl: `/api/v1/mb/render-jobs/${encodeURIComponent(sc.renderJobId!)}/cover.jpg?t=${coverRevision}`,
                                })
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#0F172A] hover:bg-[#1E293B] text-white text-xs font-semibold"
                              title="Swap thumbnail style across Flagship & 52 designs"
                            >
                              <Shuffle className="h-3.5 w-3.5 text-[#D4A754]" />
                              <span>Swap Style</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setTestPublishScriptId(sc.id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#B8862D] hover:bg-[#a07323] text-white text-xs font-semibold"
                              title="Inspect full metadata and test publish to YouTube, Instagram, or Facebook"
                            >
                              <Send className="h-3.5 w-3.5" />
                              <span>Test Publish</span>
                            </button>
                            {confirmDeleteVideoJobId === sc.renderJobId ? (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={deleteRenderedVideoMut.isPending}
                                  onClick={() => deleteRenderedVideoMut.mutate(sc.renderJobId!)}
                                  className="px-2 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-[11px] font-semibold disabled:opacity-60"
                                >
                                  Confirm
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteVideoJobId(null)}
                                  className="px-2 py-1.5 rounded-lg bg-white border border-[#E2E6EC] text-[11px] text-[#475569]"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteVideoJobId(sc.renderJobId!)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-red-200 hover:bg-red-50 text-xs font-medium text-red-700"
                                aria-label={`Delete rendered video for ${sc.title}`}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                                <span>Delete Video</span>
                              </button>
                            )}
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => deleteScriptMut.mutate(sc.id)}
                          className="p-1.5 rounded-lg hover:bg-red-50 text-red-600"
                          aria-label="Delete draft"
                          title="Delete script draft"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
        );
      })()}

      {/* ============================ TAB 6: PATTERN SCANNER & UNIQUENESS ============================ */}
      {tab === 'uniqueness' && (
        <MbUniquenessReportPanel
          onOpenScript={(scriptId) => {
            const found = scripts.find((s) => s.id === scriptId);
            if (found) {
              setActiveScript(found);
              setVideoFormat(found.script.aspectRatio === '9:16' ? '9:16' : '16:9');
              setActiveSceneIndex(0);
              switchTab('studio');
            }
          }}
        />
      )}

      {/* ============================ JSON / CSV IMPORT & DEMO MODAL ============================ */}
      <MbImportJsonCsvModal
        open={showImportModal}
        onClose={() => setShowImportModal(false)}
        onImported={(res) => {
          queryClient.invalidateQueries({ queryKey: ['mb-scripts'] });
          queryClient.invalidateQueries({ queryKey: ['mb-stories'] });
          queryClient.invalidateQueries({ queryKey: ['mb-stories-all-summary'] });
          queryClient.invalidateQueries({ queryKey: ['mb-overview'] });
          queryClient.invalidateQueries({ queryKey: ['mb-hooks'] });
          if (res.importedScripts.length > 0) {
            const first = res.importedScripts[0];
            setActiveScript(first);
            setVideoFormat(first.script.aspectRatio === '9:16' ? '9:16' : '16:9');
            setActiveSceneIndex(0);
            if (res.autoGenerateImages) {
              bulkGenerateImagesMut.mutate(res.importedScripts.map((s) => s.id));
            }
            if (res.importedScripts.length > 1) {
              setBulkSelectedIds(res.importedScripts.map((s) => s.id));
              switchTab('saved');
            } else {
              switchTab('studio');
            }
          }
          flash(
            'ok',
            `Imported ${res.importedScripts.length} story script(s), ${res.importedStories.length} vault story(ies), and ${res.importedHooksCount} hook(s).${
              res.autoGenerateImages ? ' Batch Kaggle GPU image generation queued.' : ''
            }`
          );
        }}
      />

      <MbTestPublishModal
        open={testPublishScriptId !== null}
        scriptId={testPublishScriptId}
        onClose={() => setTestPublishScriptId(null)}
      />

      <MbThumbnailHistoryModal
        open={thumbModalTarget !== null}
        scriptId={thumbModalTarget?.scriptId ?? null}
        currentCoverUrl={thumbModalTarget?.coverUrl ?? null}
        onClose={() => setThumbModalTarget(null)}
        onUpdated={(res) => {
          setCoverRevision((n) => n + 1);
          setThumbRevision((n) => n + 1);
          if (res?.coverUrl) setRenderedCoverUrl(res.coverUrl);
          if (res?.style?.id) {
            setSelectedThumbStyleId(res.style.id);
          }
          queryClient.invalidateQueries({ queryKey: ['mb-scripts'] });
          flash('ok', `Thumbnail updated to ${res?.style?.name || 'new style'}.`);
        }}
      />
    </div>
  );
};
