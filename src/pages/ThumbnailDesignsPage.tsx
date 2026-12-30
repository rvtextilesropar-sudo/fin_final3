import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Eye,
  History,
  Image as ImageIcon,
  Layers,
  Loader2,
  Monitor,
  RefreshCw,
  RotateCcw,
  Search,
  Smartphone,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { apiFetch, getAccessToken } from '../services/api';
import type {
  ThumbnailLayoutFamily,
  ThumbnailPalette,
  ThumbnailStyleSpec,
} from '../shared/thumbnailStyles52';

interface StyleWithStatus extends ThumbnailStyleSpec {
  disabled?: boolean;
  isFlagship?: boolean;
  renderEngine?: 'hybrid_flagship' | 'vector_52';
  competitorBenchmark?: string;
  negativeSpaceZone?: string;
  samplePrompt?: string;
}

interface StylesApiResponse {
  styles: StyleWithStatus[];
  disabledStyleIds: string[];
  flagshipStyleIds?: string[];
  flagshipCount?: number;
  enabledCount: number;
  disabledCount: number;
  palettes: ThumbnailPalette[];
}

interface HistoryApiItem {
  id: number;
  jobId: string;
  scriptId: number | null;
  status: string;
  styleId: string;
  layoutFamily: string;
  paletteId: string;
  headline: string;
  sizeBytes: number;
  contrastRatio: number;
  mobileLegibilityScore: number;
  maxSimilarityScore: number;
  createdAt: string;
  coverUrl: string | null;
}

const FAMILY_LABELS: Record<'all' | ThumbnailLayoutFamily, string> = {
  all: 'All Designs',
  A_editorial_print: 'A · Editorial Print',
  B_cinematic_split: 'B · Cinematic Split',
  C_forensic_board: 'C · Forensic Board',
  D_swiss_poster: 'D · Swiss Poster',
  E_atmospheric_keyart: 'E · Atmospheric',
  F_symbolic_macro: 'F · Symbolic Macro',
  G_archival_timeline: 'G · Archival Timeline',
  H_spotlight_data: 'H · Spotlight & Data',
};

const LazyAuthPreviewImg: React.FC<{
  url: string;
  alt: string;
  className?: string;
  eager?: boolean;
}> = ({ url, alt, className, eager = false }) => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [inView, setInView] = useState(eager);
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (eager || inView) return;
    const node = hostRef.current;
    if (!node) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setInView(true);
          observer.disconnect();
        }
      },
      { rootMargin: '220px' }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [eager, inView]);

  useEffect(() => {
    if (!inView || !url) return;
    let cancelled = false;
    let localUrl: string | null = null;
    setLoading(true);
    setFailed(false);

    const token = getAccessToken();
    const headers: HeadersInit = { 'X-Requested-With': 'DashamargStudio' };
    if (token) headers.Authorization = `Bearer ${token}`;

    fetch(url, { credentials: 'include', headers })
      .then((res) => (res.ok ? res.blob() : null))
      .then((blob) => {
        if (cancelled) return;
        if (!blob) {
          setFailed(true);
          setLoading(false);
          return;
        }
        localUrl = URL.createObjectURL(blob);
        setBlobUrl(localUrl);
        setLoading(false);
      })
      .catch(() => {
        if (!cancelled) {
          setFailed(true);
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
      if (localUrl) URL.revokeObjectURL(localUrl);
    };
  }, [inView, url]);

  return (
    <div ref={hostRef} className={`relative overflow-hidden bg-[#16130F] ${className || ''}`}>
      {blobUrl ? (
        <img src={blobUrl} alt={alt} className="h-full w-full object-cover" />
      ) : failed ? (
        <div className="flex h-full w-full flex-col items-center justify-center gap-1 bg-[#EFE9DC] text-[11px] text-[#6E6557]">
          <ImageIcon className="h-5 w-5 opacity-50" />
          <span>Preview unavailable</span>
        </div>
      ) : (
        <div className="flex h-full w-full items-center justify-center bg-[#F4EFE4] text-[#9A7225]">
          {loading ? <Loader2 className="h-5 w-5 animate-spin" /> : <ImageIcon className="h-5 w-5 opacity-35" />}
        </div>
      )}
    </div>
  );
};

export const ThumbnailDesignsPage: React.FC = () => {
  const queryClient = useQueryClient();
  const [section, setSection] = useState<'templates' | 'history'>('templates');
  const [statusFilter, setStatusFilter] = useState<'active' | 'deleted' | 'all'>('active');
  const [familyFilter, setFamilyFilter] = useState<'all' | 'flagship' | ThumbnailLayoutFamily>('flagship');
  const [previewMode, setPreviewMode] = useState<'ai' | 'local'>('ai');
  const [mobileView, setMobileView] = useState<'full' | '240' | '168'>('full');
  const [expandedPromptId, setExpandedPromptId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [searchText, setSearchText] = useState('');
  const [headlineInput, setHeadlineInput] = useState('₹4,000 करोड़ का कागज़ी खेल');
  const [appliedHeadline, setAppliedHeadline] = useState('₹4,000 करोड़ का कागज़ी खेल');
  const [yearInput, setYearInput] = useState('1991-1992');
  const [appliedYear, setAppliedYear] = useState('1991-1992');
  const [refreshNonce, setRefreshNonce] = useState(0);
  const [busyId, setBusyId] = useState<string | number | null>(null);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [lightboxStyle, setLightboxStyle] = useState<StyleWithStatus | null>(null);

  const { data: stylesData, isLoading: stylesLoading } = useQuery({
    queryKey: ['mb-thumbnail-styles'],
    queryFn: () => apiFetch<StylesApiResponse>('/mb/thumbnails/styles'),
  });

  const { data: historyData, isLoading: historyLoading } = useQuery({
    queryKey: ['mb-thumbnail-history-settings'],
    queryFn: () => apiFetch<{ items: HistoryApiItem[] }>('/mb/thumbnails/history?limit=30'),
    enabled: section === 'history',
  });

  const paletteMap = useMemo(() => {
    const map = new Map<string, ThumbnailPalette>();
    for (const p of stylesData?.palettes || []) map.set(p.id, p);
    return map;
  }, [stylesData]);

  const allStyles = stylesData?.styles || [];
  const enabledCount = stylesData?.enabledCount ?? allStyles.filter((s) => !s.disabled).length;
  const disabledCount = stylesData?.disabledCount ?? allStyles.filter((s) => s.disabled).length;
  const flagshipCount = stylesData?.flagshipCount ?? allStyles.filter((s) => s.isFlagship).length;

  const filteredStyles = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    const list = allStyles.filter((s) => {
      if (statusFilter === 'active' && s.disabled) return false;
      if (statusFilter === 'deleted' && !s.disabled) return false;
      if (familyFilter === 'flagship' && !s.isFlagship) return false;
      if (familyFilter !== 'all' && familyFilter !== 'flagship' && s.family !== familyFilter) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.id.toLowerCase().includes(q) ||
        s.compositionHint.toLowerCase().includes(q) ||
        (s.competitorBenchmark || '').toLowerCase().includes(q) ||
        s.paletteId.toLowerCase().includes(q)
      );
    });
    return [...list].sort((a, b) => Number(Boolean(b.isFlagship)) - Number(Boolean(a.isFlagship)));
  }, [allStyles, statusFilter, familyFilter, searchText]);

  const buildPreviewUrl = (styleId: string, modeOverride?: 'ai' | 'local') => {
    const params = new URLSearchParams({
      headline: appliedHeadline || '₹4,000 करोड़ का कागज़ी खेल',
      year: appliedYear || '',
      mode: modeOverride || previewMode,
    });
    if (refreshNonce > 0) params.set('v', String(refreshNonce));
    return `/api/v1/mb/thumbnails/preview/${encodeURIComponent(styleId)}.jpg?${params.toString()}`;
  };

  const handleCopyPrompt = (style: StyleWithStatus) => {
    if (!style.samplePrompt) return;
    navigator.clipboard?.writeText(style.samplePrompt).catch(() => undefined);
    setCopiedId(style.id);
    window.setTimeout(() => setCopiedId((curr) => (curr === style.id ? null : curr)), 1800);
  };

  const handleDeleteStyle = async (style: StyleWithStatus) => {
    setBusyId(style.id);
    setNotice(null);
    try {
      await apiFetch(`/mb/thumbnails/styles/${encodeURIComponent(style.id)}`, { method: 'DELETE' });
      await queryClient.invalidateQueries({ queryKey: ['mb-thumbnail-styles'] });
      setNotice({
        type: 'ok',
        text: `Removed "${style.name}" — it will no longer be picked for future videos.`,
      });
      if (lightboxStyle?.id === style.id) {
        setLightboxStyle({ ...style, disabled: true });
      }
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Failed to delete thumbnail design.' });
    } finally {
      setBusyId(null);
    }
  };

  const handleRestoreStyle = async (style: StyleWithStatus) => {
    setBusyId(style.id);
    setNotice(null);
    try {
      await apiFetch(`/mb/thumbnails/styles/${encodeURIComponent(style.id)}/restore`, { method: 'POST' });
      await queryClient.invalidateQueries({ queryKey: ['mb-thumbnail-styles'] });
      setNotice({
        type: 'ok',
        text: `Restored "${style.name}" back into active thumbnail rotation.`,
      });
      if (lightboxStyle?.id === style.id) {
        setLightboxStyle({ ...style, disabled: false });
      }
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Failed to restore thumbnail design.' });
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteHistoryItem = async (item: HistoryApiItem) => {
    setBusyId(item.id);
    setNotice(null);
    try {
      await apiFetch(`/mb/thumbnails/history/${item.id}`, { method: 'DELETE' });
      await queryClient.invalidateQueries({ queryKey: ['mb-thumbnail-history-settings'] });
      setNotice({ type: 'ok', text: `Deleted generated thumbnail "${item.headline}" from history.` });
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Failed to delete generated thumbnail.' });
    } finally {
      setBusyId(null);
    }
  };

  const handleApplyPreviewText = (e: React.FormEvent) => {
    e.preventDefault();
    setAppliedHeadline(headlineInput.trim() || '₹4,000 करोड़ का कागज़ी खेल');
    setAppliedYear(yearInput.trim());
    setRefreshNonce((n) => n + 1);
  };

  return (
    <div className="space-y-5">
      {/* Header strip */}
      <div className="flex flex-col gap-3 rounded-xl border border-[#C6A45B]/35 bg-[#F8F5EE] p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Sparkles className="h-4 w-4 text-[#9A7225]" />
            <h2 className="font-display text-lg font-semibold text-[#1C1915]">
              Thumbnail Designs ({enabledCount} Active · {disabledCount} Deleted)
            </h2>
          </div>
          <p className="text-xs text-[#6E6557]">
            Every preview below is a live 1280×720 render from your actual thumbnail engine. Delete any style you do not like — future renders will skip it automatically.
          </p>
        </div>

        <div className="inline-flex shrink-0 rounded-lg border border-[#C6A45B]/40 bg-white p-0.5">
          <button
            type="button"
            onClick={() => setSection('templates')}
            className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
              section === 'templates' ? 'bg-[#1C1915] text-[#F4EFE4]' : 'text-[#4A4236] hover:bg-[#EFE9DC]'
            }`}
          >
            <ImageIcon className="h-3.5 w-3.5" />
            <span>All Designs ({allStyles.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setSection('history')}
            className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
              section === 'history' ? 'bg-[#1C1915] text-[#F4EFE4]' : 'text-[#4A4236] hover:bg-[#EFE9DC]'
            }`}
          >
            <History className="h-3.5 w-3.5" />
            <span>Generated History</span>
          </button>
        </div>
      </div>

      {notice && (
        <div
          className={`flex items-center justify-between gap-2 rounded-lg border px-3.5 py-2.5 text-xs font-medium ${
            notice.type === 'ok'
              ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
              : 'border-red-300 bg-red-50 text-red-900'
          }`}
        >
          <span className="inline-flex items-center gap-2">
            {notice.type === 'ok' && <CheckCircle2 className="h-4 w-4 text-emerald-700" />}
            {notice.text}
          </span>
          <button type="button" onClick={() => setNotice(null)} className="opacity-70 hover:opacity-100">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {section === 'templates' ? (
        <>
          {/* Live headline tester */}
          <form
            onSubmit={handleApplyPreviewText}
            className="flex flex-col gap-2.5 rounded-xl border border-[#C6A45B]/30 bg-white p-3.5 md:flex-row md:items-end"
          >
            <div className="flex-1">
              <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-[#6E6557]">
                Test Headline Across All Designs
              </label>
              <input
                type="text"
                value={headlineInput}
                onChange={(e) => setHeadlineInput(e.target.value)}
                placeholder="₹4,000 करोड़ का कागज़ी खेल"
                className="w-full rounded-lg border border-[#C6A45B]/40 bg-[#FAF8F3] px-3 py-2 text-sm text-[#1C1915] focus:border-[#9A7225] focus:outline-none"
              />
            </div>
            <div className="w-full md:w-36">
              <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-[#6E6557]">
                Year Badge
              </label>
              <input
                type="text"
                value={yearInput}
                onChange={(e) => setYearInput(e.target.value)}
                placeholder="1991-1992"
                className="w-full rounded-lg border border-[#C6A45B]/40 bg-[#FAF8F3] px-3 py-2 text-sm text-[#1C1915] focus:border-[#9A7225] focus:outline-none"
              />
            </div>
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-[#1C1915] px-4 py-2 text-xs font-semibold text-[#F4EFE4] hover:bg-[#2F2A24]"
            >
              <RefreshCw className="h-3.5 w-3.5 text-[#D4A754]" />
              <span>Preview All</span>
            </button>
          </form>

          {/* Hybrid Studio controls bar */}
          <div className="flex flex-col gap-3 rounded-xl border border-[#C6A45B]/45 bg-[#16130F] p-3.5 text-[#F4EFE4] lg:flex-row lg:items-center lg:justify-between">
            <div className="space-y-0.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded bg-[#D4A754]/20 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#F4D078]">
                  <Sparkles className="h-3 w-3" />
                  Option C Hybrid Studio
                </span>
                <span className="text-xs font-semibold text-white">
                  {flagshipCount} Flagship Art-Direction Styles Live
                </span>
              </div>
              <p className="text-[11px] text-[#C8BFA9]">
                Toggle between AI Scene (Flux online) and Local Textured Fallback (Flux offline), or inspect real YouTube mobile feed sizes before rolling out all 52.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-lg border border-white/15 bg-black/40 p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setPreviewMode('ai')}
                  className={`inline-flex items-center gap-1 whitespace-nowrap rounded-md px-2.5 py-1 font-semibold transition-colors ${
                    previewMode === 'ai' ? 'bg-[#D4A754] text-[#16130F]' : 'text-[#D6CBB8] hover:text-white'
                  }`}
                >
                  <Sparkles className="h-3 w-3" />
                  AI Scene
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewMode('local')}
                  className={`inline-flex items-center gap-1 whitespace-nowrap rounded-md px-2.5 py-1 font-semibold transition-colors ${
                    previewMode === 'local' ? 'bg-[#D4A754] text-[#16130F]' : 'text-[#D6CBB8] hover:text-white'
                  }`}
                >
                  <Layers className="h-3 w-3" />
                  Local Fallback
                </button>
              </div>

              <div className="inline-flex rounded-lg border border-white/15 bg-black/40 p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setMobileView('full')}
                  className={`inline-flex items-center gap-1 whitespace-nowrap rounded-md px-2.5 py-1 font-semibold transition-colors ${
                    mobileView === 'full' ? 'bg-white text-[#16130F]' : 'text-[#D6CBB8] hover:text-white'
                  }`}
                >
                  <Monitor className="h-3 w-3" />
                  Full
                </button>
                <button
                  type="button"
                  onClick={() => setMobileView('240')}
                  className={`inline-flex items-center gap-1 whitespace-nowrap rounded-md px-2.5 py-1 font-semibold transition-colors ${
                    mobileView === '240' ? 'bg-white text-[#16130F]' : 'text-[#D6CBB8] hover:text-white'
                  }`}
                >
                  <Smartphone className="h-3 w-3" />
                  240×135
                </button>
                <button
                  type="button"
                  onClick={() => setMobileView('168')}
                  className={`inline-flex items-center gap-1 whitespace-nowrap rounded-md px-2.5 py-1 font-semibold transition-colors ${
                    mobileView === '168' ? 'bg-white text-[#16130F]' : 'text-[#D6CBB8] hover:text-white'
                  }`}
                >
                  <Smartphone className="h-3 w-3" />
                  168×94
                </button>
              </div>
            </div>
          </div>

          {/* Filters */}
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setFamilyFilter('flagship')}
                className={`inline-flex items-center gap-1 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                  familyFilter === 'flagship'
                    ? 'bg-[#9A7225] text-white'
                    : 'border border-[#C6A45B]/55 bg-[#F8F1E1] text-[#6B4E16] hover:bg-[#EFE2C2]'
                }`}
              >
                <Sparkles className="h-3 w-3" />
                <span>Flagship ({flagshipCount})</span>
              </button>
              {(Object.keys(FAMILY_LABELS) as Array<'all' | ThumbnailLayoutFamily>).map((fam) => (
                <button
                  key={fam}
                  type="button"
                  onClick={() => setFamilyFilter(fam)}
                  className={`whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
                    familyFilter === fam
                      ? 'bg-[#1C1915] text-[#F4EFE4]'
                      : 'border border-[#C6A45B]/35 bg-white text-[#4A4236] hover:bg-[#EFE9DC]'
                  }`}
                >
                  {FAMILY_LABELS[fam]}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-lg border border-[#C6A45B]/35 bg-white p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setStatusFilter('active')}
                  className={`rounded-md px-2.5 py-1 font-medium ${
                    statusFilter === 'active' ? 'bg-emerald-700 text-white' : 'text-[#4A4236] hover:bg-[#EFE9DC]'
                  }`}
                >
                  Active ({enabledCount})
                </button>
                <button
                  type="button"
                  onClick={() => setStatusFilter('deleted')}
                  className={`rounded-md px-2.5 py-1 font-medium ${
                    statusFilter === 'deleted' ? 'bg-red-700 text-white' : 'text-[#4A4236] hover:bg-[#EFE9DC]'
                  }`}
                >
                  Deleted ({disabledCount})
                </button>
                <button
                  type="button"
                  onClick={() => setStatusFilter('all')}
                  className={`rounded-md px-2.5 py-1 font-medium ${
                    statusFilter === 'all' ? 'bg-[#1C1915] text-[#F4EFE4]' : 'text-[#4A4236] hover:bg-[#EFE9DC]'
                  }`}
                >
                  All
                </button>
              </div>

              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#6E6557]" />
                <input
                  type="text"
                  value={searchText}
                  onChange={(e) => setSearchText(e.target.value)}
                  placeholder="Search styles..."
                  className="w-44 rounded-lg border border-[#C6A45B]/35 bg-white py-1.5 pl-8 pr-3 text-xs text-[#1C1915] placeholder:text-[#8E8474] focus:border-[#9A7225] focus:outline-none"
                />
              </div>
            </div>
          </div>

          {stylesLoading ? (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="h-64 animate-pulse rounded-xl border border-[#C6A45B]/25 bg-[#F8F5EE]" />
              ))}
            </div>
          ) : filteredStyles.length === 0 ? (
            <div className="rounded-xl border border-[#C6A45B]/30 bg-white py-12 text-center text-sm text-[#6E6557]">
              No thumbnail designs match this filter.
            </div>
          ) : mobileView !== 'full' ? (
            <div className="rounded-xl border border-[#2B2620] bg-[#0F0F12] p-5 text-white">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs text-[#D6CBB8]">
                  <Smartphone className="h-4 w-4 text-[#D4A754]" />
                  <span>
                    YouTube Mobile Feed Preview ({mobileView === '168' ? '168×94 suggested sidebar' : '240×135 phone home'}) · Mode:{' '}
                    <strong className="text-white">{previewMode === 'ai' ? 'AI Scene' : 'Local Fallback'}</strong>
                  </span>
                </div>
                <span className="text-[11px] text-[#9A9182]">Click any thumbnail to inspect 1280×720</span>
              </div>
              <div className="flex flex-wrap gap-4">
                {filteredStyles.map((style, idx) => (
                  <button
                    key={style.id}
                    type="button"
                    onClick={() => setLightboxStyle(style)}
                    className={`group text-left ${mobileView === '168' ? 'w-[168px]' : 'w-[240px]'}`}
                  >
                    <div
                      className={`relative overflow-hidden rounded-lg border ${
                        style.isFlagship ? 'border-[#D4A754]/70' : 'border-white/15'
                      } ${mobileView === '168' ? 'h-[94px] w-[168px]' : 'h-[135px] w-[240px]'}`}
                    >
                      <LazyAuthPreviewImg
                        url={buildPreviewUrl(style.id)}
                        alt={style.name}
                        className="h-full w-full"
                        eager={idx < 8}
                      />
                      <span className="absolute bottom-1 right-1 rounded bg-black/85 px-1 py-0.5 font-mono text-[9px] font-bold text-white">
                        14:43
                      </span>
                    </div>
                    <div className="mt-1.5 line-clamp-1 text-[11px] font-semibold text-white group-hover:text-[#F4D078]">
                      {style.isFlagship ? '★ ' : ''}
                      {style.name}
                    </div>
                    <div className="line-clamp-1 text-[10px] text-[#9A9182]">
                      {style.competitorBenchmark || FAMILY_LABELS[style.family]}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {filteredStyles.map((style, idx) => {
                const pal = paletteMap.get(style.paletteId);
                const isBusy = busyId === style.id;
                const url = buildPreviewUrl(style.id);
                const promptOpen = expandedPromptId === style.id;
                return (
                  <div
                    key={style.id}
                    className={`flex flex-col overflow-hidden rounded-xl border bg-white transition-colors ${
                      style.disabled
                        ? 'border-red-200 opacity-75'
                        : style.isFlagship
                        ? 'border-[#C6A45B] shadow-sm hover:border-[#9A7225]'
                        : 'border-[#C6A45B]/35 hover:border-[#9A7225]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setLightboxStyle(style)}
                      className="group relative aspect-video w-full overflow-hidden border-b border-[#EFE9DC] text-left"
                    >
                      <LazyAuthPreviewImg
                        url={url}
                        alt={style.name}
                        className="h-full w-full"
                        eager={idx < 6}
                      />
                      {style.isFlagship && (
                        <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded bg-[#16130F]/90 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#F4D078]">
                          <Sparkles className="h-2.5 w-2.5" />
                          {previewMode === 'ai' ? 'Hybrid · AI Scene' : 'Hybrid · Fallback'}
                        </span>
                      )}
                      <span className="absolute right-2 top-2 inline-flex items-center gap-1 rounded bg-black/70 px-2 py-0.5 text-[10px] font-semibold text-white opacity-0 transition-opacity group-hover:opacity-100">
                        <Eye className="h-3 w-3" />
                        Full Size
                      </span>
                      {style.disabled && (
                        <span className="absolute left-2 bottom-2 rounded bg-red-700 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
                          Deleted
                        </span>
                      )}
                    </button>

                    <div className="flex flex-1 flex-col justify-between gap-3 p-3.5">
                      <div className="space-y-1.5">
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="text-sm font-semibold text-[#1C1915]">
                            <span className="mr-1.5 font-mono text-xs text-[#9A7225]">
                              {String(style.index).padStart(2, '0')}.
                            </span>
                            {style.name}
                          </h3>
                          {pal && (
                            <div className="flex shrink-0 items-center gap-1 pt-0.5">
                              <span
                                title={pal.primary}
                                className="h-3 w-3 rounded-sm border border-black/20"
                                style={{ backgroundColor: pal.primary }}
                              />
                              <span
                                title={pal.accent}
                                className="h-3 w-3 rounded-sm border border-black/20"
                                style={{ backgroundColor: pal.accent }}
                              />
                              <span
                                title={pal.highlight}
                                className="h-3 w-3 rounded-sm border border-black/20"
                                style={{ backgroundColor: pal.highlight }}
                              />
                            </div>
                          )}
                        </div>
                        <div className="text-[11px] text-[#6E6557]">
                          {style.competitorBenchmark || FAMILY_LABELS[style.family]} ·{' '}
                          <span className="font-mono text-[10px]">{style.id}</span>
                        </div>
                        {style.negativeSpaceZone && (
                          <div className="text-[10px] font-medium uppercase tracking-wide text-[#9A7225]">
                            Text Zone: {style.negativeSpaceZone.replace(/_/g, ' ')}
                          </div>
                        )}
                        <p className="line-clamp-2 text-[11px] leading-relaxed text-[#4A4236]">
                          {style.compositionHint}
                        </p>

                        {style.samplePrompt && (
                          <div className="pt-1">
                            <button
                              type="button"
                              onClick={() => setExpandedPromptId(promptOpen ? null : style.id)}
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#6B4E16] hover:text-[#1C1915]"
                            >
                              {promptOpen ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                              <span>Dynamic Flux Prompt</span>
                            </button>
                            {promptOpen && (
                              <div className="mt-1.5 rounded-lg border border-[#C6A45B]/30 bg-[#FAF8F3] p-2.5 text-[10px] leading-relaxed text-[#3B342B]">
                                <div className="mb-1.5 flex items-center justify-between">
                                  <span className="font-semibold uppercase tracking-wider text-[#9A7225]">
                                    Auto-generated per script
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => handleCopyPrompt(style)}
                                    className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-semibold text-[#1C1915] hover:bg-[#EFE9DC]"
                                  >
                                    <Copy className="h-2.5 w-2.5" />
                                    {copiedId === style.id ? 'Copied' : 'Copy'}
                                  </button>
                                </div>
                                <p className="font-mono text-[10px] text-[#4A4236]">{style.samplePrompt}</p>
                              </div>
                            )}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center justify-between gap-2 border-t border-[#EFE9DC] pt-2.5">
                        <button
                          type="button"
                          onClick={() => setLightboxStyle(style)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-[#6E6557] hover:text-[#1C1915]"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          <span>Inspect</span>
                        </button>

                        {style.disabled ? (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleRestoreStyle(style)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-600/40 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-900 hover:bg-emerald-100 disabled:opacity-60"
                          >
                            {isBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RotateCcw className="h-3.5 w-3.5" />}
                            <span>Restore</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleDeleteStyle(style)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-800 hover:bg-red-100 disabled:opacity-60"
                          >
                            {isBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
                            <span>Delete</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      ) : (
        <div className="space-y-4">
          {historyLoading ? (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className="h-60 animate-pulse rounded-xl border border-[#C6A45B]/25 bg-[#F8F5EE]" />
              ))}
            </div>
          ) : !historyData?.items?.length ? (
            <div className="rounded-xl border border-[#C6A45B]/30 bg-white py-12 text-center text-sm text-[#6E6557]">
              No generated thumbnails saved in history yet. Render a video to see covers here.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {historyData.items.map((item) => {
                const isBusy = busyId === item.id;
                return (
                  <div
                    key={item.id}
                    className="flex flex-col overflow-hidden rounded-xl border border-[#C6A45B]/35 bg-white"
                  >
                    <div className="relative aspect-video w-full overflow-hidden border-b border-[#EFE9DC]">
                      {item.coverUrl ? (
                        <LazyAuthPreviewImg url={item.coverUrl} alt={item.headline} className="h-full w-full" eager />
                      ) : (
                        <div className="flex h-full items-center justify-center bg-[#EFE9DC] text-xs text-[#6E6557]">
                          No preview file
                        </div>
                      )}
                      <span
                        className={`absolute left-2 top-2 rounded px-2 py-0.5 text-[10px] font-bold uppercase text-white ${
                          item.status === 'approved' ? 'bg-emerald-700' : 'bg-red-700'
                        }`}
                      >
                        {item.status}
                      </span>
                    </div>
                    <div className="flex flex-1 flex-col justify-between gap-2 p-3.5">
                      <div>
                        <div className="truncate text-sm font-semibold text-[#1C1915]">{item.headline}</div>
                        <div className="mt-0.5 text-[11px] text-[#6E6557]">
                          Style: <span className="font-mono">{item.styleId}</span> · Job:{' '}
                          <span className="font-mono">{item.jobId.slice(0, 14)}</span>
                        </div>
                        <div className="mt-1 flex flex-wrap gap-x-3 text-[11px] text-[#4A4236]">
                          <span>Contrast: {item.contrastRatio.toFixed(1)}:1</span>
                          <span>Sim: {Math.round(item.maxSimilarityScore * 100)}%</span>
                        </div>
                      </div>
                      <div className="flex justify-end border-t border-[#EFE9DC] pt-2.5">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleDeleteHistoryItem(item)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-800 hover:bg-red-100 disabled:opacity-60"
                        >
                          {isBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
                          <span>Delete Cover</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Full-size inspection modal */}
      {lightboxStyle && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          onClick={() => setLightboxStyle(null)}
        >
          <div
            className="w-full max-w-4xl overflow-hidden rounded-2xl border border-[#C6A45B]/45 bg-[#FAF8F3] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#C6A45B]/30 px-5 py-3.5">
              <div>
                <h3 className="font-display text-base font-semibold text-[#1C1915]">
                  #{String(lightboxStyle.index).padStart(2, '0')} · {lightboxStyle.name}
                </h3>
                <p className="text-xs text-[#6E6557]">
                  {FAMILY_LABELS[lightboxStyle.family]} · {lightboxStyle.id} · 1280×720 MozJPEG
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLightboxStyle(null)}
                className="rounded-lg p-1.5 text-[#6E6557] hover:bg-[#EFE9DC] hover:text-[#1C1915]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="p-4">
              <LazyAuthPreviewImg
                url={buildPreviewUrl(lightboxStyle.id)}
                alt={lightboxStyle.name}
                className="aspect-video w-full rounded-xl border border-black/15"
                eager
              />
              {lightboxStyle.isFlagship && (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#C6A45B]/35 bg-[#F8F1E1] px-3 py-2 text-xs">
                  <span className="font-semibold text-[#6B4E16]">
                    Benchmark: {lightboxStyle.competitorBenchmark} · Text Zone:{' '}
                    {(lightboxStyle.negativeSpaceZone || 'left').replace(/_/g, ' ')}
                  </span>
                  <div className="inline-flex rounded-md border border-[#C6A45B]/45 bg-white p-0.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setPreviewMode('ai')}
                      className={`rounded px-2 py-0.5 font-semibold ${
                        previewMode === 'ai' ? 'bg-[#16130F] text-[#F4D078]' : 'text-[#4A4236]'
                      }`}
                    >
                      AI Scene
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewMode('local')}
                      className={`rounded px-2 py-0.5 font-semibold ${
                        previewMode === 'local' ? 'bg-[#16130F] text-[#F4D078]' : 'text-[#4A4236]'
                      }`}
                    >
                      Local Fallback
                    </button>
                  </div>
                </div>
              )}
              {lightboxStyle.samplePrompt && (
                <div className="mt-3 rounded-lg border border-[#C6A45B]/30 bg-white p-3">
                  <div className="mb-1 flex items-center justify-between">
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-[#9A7225]">
                      Dynamic Flux Prompt Preview
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopyPrompt(lightboxStyle)}
                      className="inline-flex items-center gap-1 rounded border border-[#C6A45B]/40 px-2 py-0.5 text-[10px] font-semibold text-[#1C1915] hover:bg-[#EFE9DC]"
                    >
                      <Copy className="h-3 w-3" />
                      {copiedId === lightboxStyle.id ? 'Copied' : 'Copy Prompt'}
                    </button>
                  </div>
                  <p className="font-mono text-[11px] leading-relaxed text-[#4A4236]">{lightboxStyle.samplePrompt}</p>
                </div>
              )}
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                <p className="max-w-xl text-xs text-[#4A4236]">{lightboxStyle.compositionHint}</p>
                {lightboxStyle.disabled ? (
                  <button
                    type="button"
                    disabled={busyId === lightboxStyle.id}
                    onClick={() => handleRestoreStyle(lightboxStyle)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Restore Design</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={busyId === lightboxStyle.id}
                    onClick={() => handleDeleteStyle(lightboxStyle)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-red-700 px-4 py-2 text-xs font-semibold text-white hover:bg-red-800"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Delete This Design</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
