import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Image as ImageIcon,
  Loader2,
  RefreshCw,
  Sparkles,
  X,
} from 'lucide-react';
import { apiFetch, getAccessToken } from '../services/api';

interface ThumbnailStyleSummary {
  id: string;
  index: number;
  name: string;
  family: string;
  textZone: string;
  fontVoice: string;
  paletteId: string;
  compositionHint: string;
  isFlagship?: boolean;
  competitorBenchmark?: string;
}

interface ThumbnailHistoryItem {
  id: number;
  jobId: string;
  status: string;
  styleId: string;
  layoutFamily: string;
  paletteId: string;
  textZone: string;
  headline: string;
  sizeBytes: number;
  width: number;
  height: number;
  maxSimilarityScore: number;
  minDhashDist: number;
  minPhashDist: number;
  contrastRatio: number;
  mobileLegibilityScore: number;
  rejectionReasons: string[];
  coverUrl: string | null;
  createdAt: string;
}

interface RegenResult {
  approved: boolean;
  attemptsUsed: number;
  style: ThumbnailStyleSummary;
  shortHeadline: string;
  sizeBytes: number;
  contrastRatio: number;
  mobileLegibilityScore: number;
  occlusionRisk: boolean;
  similarity: {
    passed: boolean;
    maxSimilarityScore: number;
    minDhashDist: number;
    minPhashDist: number;
    rejectionReasons: string[];
  };
  warnings: string[];
  renderMode?: 'ai_scene' | 'local_textured' | 'vector_52';
  coverUrl: string;
}

function formatKb(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  return bytes < 1024 * 1024 ? `${(bytes / 1024).toFixed(0)} KB` : `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

const FAMILY_LABELS: Record<string, string> = {
  A_editorial_print: 'A · Editorial Print',
  B_cinematic_split: 'B · Cinematic Split',
  C_forensic_board: 'C · Forensic Board',
  D_swiss_poster: 'D · Swiss Poster',
  E_atmospheric_keyart: 'E · Atmospheric Key-Art',
  F_symbolic_macro: 'F · Symbolic Macro',
  G_archival_timeline: 'G · Archival Timeline',
  H_spotlight_data: 'H · Spotlight & Data',
};

export const AuthThumbImg: React.FC<{ url: string | null; alt: string; className?: string }> = ({
  url,
  alt,
  className,
}) => {
  const [blobUrl, setBlobUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!url) {
      setBlobUrl(null);
      return;
    }
    let revoked = false;
    let local: string | null = null;
    const token = getAccessToken();
    const headers: HeadersInit = { 'X-Requested-With': 'DashamargStudio' };
    if (token) headers.Authorization = `Bearer ${token}`;

    fetch(url, { credentials: 'include', headers, cache: 'no-store' })
      .then((r) => (r.ok ? r.blob() : null))
      .then((b) => {
        if (!b || revoked) return;
        local = URL.createObjectURL(b);
        setBlobUrl(local);
      })
      .catch(() => {
        if (!revoked) setBlobUrl(null);
      });

    return () => {
      revoked = true;
      if (local) URL.revokeObjectURL(local);
    };
  }, [url]);

  if (!blobUrl) {
    return (
      <div className={`flex items-center justify-center bg-slate-100 text-slate-400 ${className || ''}`}>
        <ImageIcon className="h-5 w-5" />
      </div>
    );
  }
  return <img src={blobUrl} alt={alt} className={className} />;
};

export const MbThumbnailHistoryModal: React.FC<{
  open: boolean;
  scriptId: number | null;
  currentCoverUrl?: string | null;
  onClose: () => void;
  onUpdated?: (res?: RegenResult) => void;
}> = ({ open, scriptId, currentCoverUrl, onClose, onUpdated }) => {
  const [styles, setStyles] = useState<ThumbnailStyleSummary[]>([]);
  const [history, setHistory] = useState<ThumbnailHistoryItem[]>([]);
  const [selectedStyleId, setSelectedStyleId] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<RegenResult | null>(null);

  const loadAll = async () => {
    setLoading(true);
    setError(null);
    try {
      const [sRes, hRes] = await Promise.all([
        apiFetch<{ styles: ThumbnailStyleSummary[] }>('/mb/thumbnails/styles'),
        apiFetch<{ items: ThumbnailHistoryItem[] }>('/mb/thumbnails/history?limit=15'),
      ]);
      setStyles(sRes.styles || []);
      setHistory(hRes.items || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load thumbnail studio.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!open) {
      setLastResult(null);
      setError(null);
      return;
    }
    void loadAll();
  }, [open, scriptId]);

  if (!open || !scriptId) return null;

  const regenerate = async (styleId?: string) => {
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch<RegenResult>(`/mb/scripts/${scriptId}/thumbnails/regenerate`, {
        method: 'POST',
        body: JSON.stringify(styleId ? { styleId } : {}),
      });
      setLastResult(res);
      const hRes = await apiFetch<{ items: ThumbnailHistoryItem[] }>('/mb/thumbnails/history?limit=15');
      setHistory(hRes.items || []);
      onUpdated?.(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to regenerate thumbnail.');
    } finally {
      setBusy(false);
    }
  };

  const activeCoverUrl = lastResult?.coverUrl || currentCoverUrl || null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 backdrop-blur-[2px] p-4">
      <div className="w-full max-w-5xl max-h-[90vh] flex flex-col rounded-2xl bg-white border border-[#E2E6EC] shadow-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#E2E6EC] flex items-center justify-between bg-[#F8FAFC]">
          <div>
            <h2 className="text-sm font-bold text-[#0F172A]">
              52-Style Thumbnail Studio & Previous-15 Diversity Check
            </h2>
            <p className="text-[11px] text-[#64748B]">
              Native 1280×720 MozJPEG (&lt;2 MB) · Multi-signal dHash, pHash, color &amp; Sobel edge similarity guard
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-slate-200/70 text-[#475569]"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800 flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {loading ? (
            <div className="py-12 flex items-center justify-center text-xs text-[#64748B] gap-2">
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Loading 52 style directions &amp; previous 15 thumbnails...</span>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                <div className="lg:col-span-7 space-y-2">
                  <div className="aspect-video w-full rounded-xl overflow-hidden border border-[#E2E6EC] bg-slate-100">
                    <AuthThumbImg
                      url={activeCoverUrl}
                      alt="Active 1280x720 thumbnail"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  {lastResult && (
                    <div
                      className={`rounded-lg border px-3 py-2 text-[11px] flex flex-wrap items-center justify-between gap-2 ${
                        lastResult.approved
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                          : 'border-amber-200 bg-amber-50 text-amber-900'
                      }`}
                    >
                      <span className="inline-flex items-center gap-1.5 font-semibold">
                        {lastResult.approved ? (
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" />
                        ) : (
                          <AlertTriangle className="h-3.5 w-3.5 text-amber-700" />
                        )}
                        {lastResult.approved ? 'Approved unique' : 'Review needed'} · {lastResult.style.name}
                      </span>
                      <span>
                        {formatKb(lastResult.sizeBytes)}
                        {lastResult.renderMode
                          ? ` · ${lastResult.renderMode === 'ai_scene' ? 'AI Scene' : lastResult.renderMode === 'local_textured' ? 'Local Fallback' : 'Vector 52'}`
                          : ''}
                        {' · '}Contrast {lastResult.contrastRatio}:1 · Sim{' '}
                        {(lastResult.similarity.maxSimilarityScore * 100).toFixed(0)}% · dHash min{' '}
                        {lastResult.similarity.minDhashDist}/64 · Try #{lastResult.attemptsUsed}
                      </span>
                    </div>
                  )}
                </div>

                <div className="lg:col-span-5 space-y-3 rounded-xl border border-[#E2E6EC] bg-[#F8FAFC] p-3.5">
                  <div className="text-xs font-semibold text-[#0F172A]">Generate Distinct Thumbnail</div>
                  <select
                    value={selectedStyleId}
                    onChange={(e) => setSelectedStyleId(e.target.value)}
                    className="w-full rounded-lg border border-[#E2E6EC] bg-white px-2.5 py-2 text-xs text-[#0F172A]"
                  >
                    <option value="">Auto-Pick Most Distinct Style (Recommended)</option>
                    {styles.some((s) => s.isFlagship) && (
                      <optgroup label="★ Flagship Hybrid Studio (Recommended)">
                        {styles
                          .filter((s) => s.isFlagship)
                          .map((s) => (
                            <option key={`flagship_${s.id}`} value={s.id}>
                              ★ #{s.index} {s.name} ({s.competitorBenchmark || s.textZone})
                            </option>
                          ))}
                      </optgroup>
                    )}
                    {Object.entries(FAMILY_LABELS).map(([famKey, famLabel]) => (
                      <optgroup key={famKey} label={famLabel}>
                        {styles
                          .filter((s) => s.family === famKey)
                          .map((s) => (
                            <option key={s.id} value={s.id}>
                              #{s.index} {s.name} ({s.textZone})
                            </option>
                          ))}
                      </optgroup>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void regenerate(selectedStyleId || undefined)}
                    className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#B8862D] hover:bg-[#9f7324] text-white px-3 py-2 text-xs font-semibold disabled:opacity-50"
                  >
                    {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                    <span>{selectedStyleId ? 'Render Selected Style' : 'Auto-Generate Distinct Cover'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void loadAll()}
                    className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#E2E6EC] bg-white hover:bg-slate-50 px-3 py-1.5 text-[11px] font-medium text-[#475569]"
                  >
                    <RefreshCw className="h-3 w-3" />
                    <span>Refresh Previous-15 Grid</span>
                  </button>
                  {lastResult?.warnings && lastResult.warnings.length > 0 && (
                    <ul className="text-[11px] text-amber-800 space-y-1 pt-1 list-disc pl-4">
                      {lastResult.warnings.map((w, idx) => (
                        <li key={idx}>{w}</li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>

              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold text-[#0F172A]">
                    Previous 15 Approved Thumbnails ({history.length}/15 tracked)
                  </h3>
                  <span className="text-[11px] text-[#64748B]">
                    Rejects style repeats (last 15), family (last 3), palette (last 4), zone (last 2)
                  </span>
                </div>
                {history.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-[#CBD5E1] py-8 text-center text-xs text-[#64748B]">
                    No thumbnails logged yet. Generate one above to initialize visual history tracking.
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
                    {history.map((item) => (
                      <div
                        key={item.id}
                        className="rounded-lg border border-[#E2E6EC] bg-white overflow-hidden flex flex-col"
                      >
                        <div className="aspect-video w-full bg-slate-100 overflow-hidden">
                          <AuthThumbImg
                            url={item.coverUrl}
                            alt={item.headline}
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <div className="p-2 text-[10px] space-y-0.5">
                          <div className="font-semibold text-[#0F172A] truncate" title={item.styleId}>
                            {item.styleId}
                          </div>
                          <div className="text-[#64748B] truncate">
                            {item.paletteId} · {item.textZone}
                          </div>
                          <div className="text-[#475569]">
                            Sim {(item.maxSimilarityScore * 100).toFixed(0)}% · {item.contrastRatio}:1
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
