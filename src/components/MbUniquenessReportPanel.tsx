import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Music,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { apiFetch } from '../services/api';

interface MbPatternAlert {
  id: string;
  severity: 'high' | 'medium' | 'low';
  dimension: 'audio' | 'outro' | 'visual_assets' | 'template' | 'prompts' | 'pacing' | 'metadata';
  title: string;
  detail: string;
  recommendation: string;
}

interface MbDistributionBucket {
  key: string;
  count: number;
  sharePct: number;
}

interface MbScannedVideoItem {
  scriptId: number;
  jobId: string | null;
  title: string;
  epic: string;
  pillar: string;
  durationSec: number;
  sceneCount: number;
  renderTemplateId: string;
  frameMode: string;
  captionStyle: string;
  headerStyle: string;
  bgmTrackFile: string;
  bgmStartOffsetSec: number | null;
  bgmToneProfile: string;
  outroVariant: string;
  outroDurationSec: number | null;
  voiceProvider: string;
  ctaLine: string;
  statusLabel: 'rendered' | 'draft';
  warningsCount: number;
}

interface MbUniquenessReport {
  scannedAt: string;
  totalScripts: number;
  totalRenderedVideos: number;
  divergenceScore: number;
  riskLevel: 'low' | 'medium' | 'high';
  dimensions: {
    templateSpread: {
      unique: number;
      total: number;
      score: number;
      distribution: MbDistributionBucket[];
    };
    frameModeSpread: {
      unique: number;
      total: number;
      distribution: MbDistributionBucket[];
    };
    captionStyleSpread: {
      unique: number;
      total: number;
      distribution: MbDistributionBucket[];
    };
    bgmSpread: {
      unique: number;
      total: number;
      score: number;
      topSharePct: number;
      topTrack: string | null;
      uniqueStartOffsets: number;
      distribution: MbDistributionBucket[];
    };
    outroSpread: {
      uniqueVariants: number;
      uniqueDurations: number;
      minDurationSec: number | null;
      maxDurationSec: number | null;
      score: number;
      distribution: MbDistributionBucket[];
    };
    visualUniqueness: {
      totalSceneAssetsChecked: number;
      uniqueAssetHashes: number;
      duplicateAssetFiles: number;
      builtinFallbackCount: number;
      duplicatePromptCount: number;
      score: number;
    };
    voiceAndPacing: {
      uniqueVoiceProviders: number;
      uniqueCtaCount: number;
      sceneDurationMinSec: number | null;
      sceneDurationMaxSec: number | null;
      score: number;
    };
  };
  alerts: MbPatternAlert[];
  videos: MbScannedVideoItem[];
}

interface Props {
  onOpenScript?: (scriptId: number) => void;
}

function formatScoreColor(score: number): string {
  if (score >= 85) return 'text-emerald-700';
  if (score >= 65) return 'text-amber-700';
  return 'text-red-700';
}

function formatBarColor(score: number): string {
  if (score >= 85) return 'bg-emerald-600';
  if (score >= 65) return 'bg-amber-500';
  return 'bg-red-600';
}

function formatShortTrack(name: string): string {
  return name.replace(/\.mp3$/i, '').replace(/^bgm_\d+_/, '');
}

export const MbUniquenessReportPanel: React.FC<Props> = ({ onOpenScript }) => {
  const [filterMode, setFilterMode] = useState<'all' | 'rendered'>('all');
  const [searchTerm, setSearchTerm] = useState('');

  const { data, isLoading, isFetching, error, refetch } = useQuery({
    queryKey: ['mb-uniqueness-report'],
    queryFn: () => apiFetch<{ report: MbUniquenessReport }>('/mb/uniqueness-report'),
    staleTime: 15_000,
  });

  const report = data?.report || null;

  const filteredVideos = useMemo(() => {
    if (!report) return [];
    const q = searchTerm.trim().toLowerCase();
    return report.videos.filter((v) => {
      if (filterMode === 'rendered' && v.statusLabel !== 'rendered') return false;
      if (!q) return true;
      return (
        v.title.toLowerCase().includes(q) ||
        v.renderTemplateId.toLowerCase().includes(q) ||
        v.bgmTrackFile.toLowerCase().includes(q) ||
        v.outroVariant.toLowerCase().includes(q)
      );
    });
  }, [report, filterMode, searchTerm]);

  if (isLoading) {
    return (
      <div className="bg-white rounded-xl border border-[#E2E6EC] p-10 flex items-center justify-center gap-3 text-xs font-medium text-[#475569]">
        <Loader2 className="h-4 w-4 animate-spin text-[#B8862D]" />
        <span>Scanning generated MP4 renders, audio tracks, outro layouts, and asset SHA-256 hashes...</span>
      </div>
    );
  }

  if (error || !report) {
    return (
      <div className="bg-white rounded-xl border border-red-200 p-6 flex items-center justify-between gap-4">
        <div className="text-xs text-red-700">
          {error instanceof Error ? error.message : 'Unable to load content divergence report.'}
        </div>
        <button
          type="button"
          onClick={() => void refetch()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0F172A] text-white text-xs font-semibold"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          <span>Retry Scan</span>
        </button>
      </div>
    );
  }

  const riskText =
    report.riskLevel === 'low'
      ? 'LOW PATTERN RISK — YOUTUBE SAFE'
      : report.riskLevel === 'medium'
        ? 'MODERATE PATTERN OVERLAP'
        : 'HIGH REPETITIVE PATTERN RISK';

  const riskColor =
    report.riskLevel === 'low'
      ? 'text-emerald-700'
      : report.riskLevel === 'medium'
        ? 'text-amber-700'
        : 'text-red-700';

  const dimCards = [
    {
      label: 'Templates & Framing',
      score: report.dimensions.templateSpread.score,
      primary: `${report.dimensions.templateSpread.unique} / ${report.dimensions.templateSpread.total || report.totalScripts} unique templates`,
      secondary: `${report.dimensions.frameModeSpread.unique} frame modes · ${report.dimensions.captionStyleSpread.unique} caption styles`,
    },
    {
      label: 'BGM & Audio Diversity',
      score: report.dimensions.bgmSpread.score,
      primary: `${report.dimensions.bgmSpread.unique} tracks · ${report.dimensions.bgmSpread.uniqueStartOffsets} start offsets`,
      secondary: report.dimensions.bgmSpread.topTrack
        ? `Top track: ${formatShortTrack(report.dimensions.bgmSpread.topTrack)} (${report.dimensions.bgmSpread.topSharePct}%)`
        : 'No BGM track usage recorded yet',
    },
    {
      label: 'Outro End-Card Variation',
      score: report.dimensions.outroSpread.score,
      primary: `${report.dimensions.outroSpread.uniqueVariants} / 5 layouts · ${report.dimensions.outroSpread.uniqueDurations} timings`,
      secondary:
        report.dimensions.outroSpread.minDurationSec !== null &&
        report.dimensions.outroSpread.maxDurationSec !== null
          ? `Duration spread: ${report.dimensions.outroSpread.minDurationSec.toFixed(1)}s – ${report.dimensions.outroSpread.maxDurationSec.toFixed(1)}s`
          : 'Render videos to inspect outro timings',
    },
    {
      label: 'Visual Pixels & Prompts',
      score: report.dimensions.visualUniqueness.score,
      primary: `${report.dimensions.visualUniqueness.uniqueAssetHashes} unique PNG hashes`,
      secondary: `${report.dimensions.visualUniqueness.duplicateAssetFiles} dup hashes · ${report.dimensions.visualUniqueness.builtinFallbackCount} stock · ${report.dimensions.visualUniqueness.duplicatePromptCount} prompt overlaps`,
    },
  ];

  return (
    <div className="space-y-4">
      {/* Executive Header & Score Summary */}
      <div className="bg-white rounded-xl border border-[#E2E6EC] p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-4">
          <div className="h-14 w-14 rounded-xl bg-[#0F172A] text-[#D4A754] flex flex-col items-center justify-center shrink-0">
            <span className="text-xl font-black leading-none tabular-nums">{report.divergenceScore}</span>
            <span className="text-[9px] font-bold uppercase tracking-widest text-slate-300 mt-1">/ 100</span>
          </div>
          <div className="space-y-1">
            <div className={`text-[11px] font-extrabold uppercase tracking-wider flex items-center gap-1.5 ${riskColor}`}>
              {report.riskLevel === 'low' ? (
                <ShieldCheck className="h-4 w-4 shrink-0" />
              ) : (
                <AlertTriangle className="h-4 w-4 shrink-0" />
              )}
              <span>{riskText}</span>
            </div>
            <h2 className="text-base font-bold text-[#0F172A]">
              Video Uniqueness &amp; Content Divergence Scanner
            </h2>
            <p className="text-xs text-[#64748B] tabular-nums">
              Scanned {report.totalRenderedVideos} rendered MP4s across {report.totalScripts} story scripts ·{' '}
              {report.dimensions.voiceAndPacing.uniqueCtaCount} unique CTAs ·{' '}
              Last scan {new Date(report.scannedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={isFetching}
          onClick={() => void refetch()}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0F172A] hover:bg-[#1E293B] text-white text-xs font-bold disabled:opacity-60"
        >
          <RefreshCw className={`h-3.5 w-3.5 text-[#D4A754] ${isFetching ? 'animate-spin' : ''}`} />
          <span>{isFetching ? 'Scanning...' : 'Refresh Scan'}</span>
        </button>
      </div>

      {/* 4 Dimension Breakdown Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        {dimCards.map((card) => (
          <div key={card.label} className="bg-white rounded-xl border border-[#E2E6EC] p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#64748B]">{card.label}</span>
              <span className={`text-sm font-black tabular-nums ${formatScoreColor(card.score)}`}>
                {card.score}%
              </span>
            </div>
            <div className="h-1.5 w-full rounded bg-[#EEF1F5] overflow-hidden">
              <div
                className={`h-full transition-all ${formatBarColor(card.score)}`}
                style={{ width: `${Math.max(4, card.score)}%` }}
              />
            </div>
            <div className="text-xs font-semibold text-[#0F172A] tabular-nums">{card.primary}</div>
            <div className="text-[11px] text-[#64748B] leading-snug">{card.secondary}</div>
          </div>
        ))}
      </div>

      {/* BGM & Outro Distribution Spread */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white rounded-xl border border-[#E2E6EC] p-4 space-y-3">
          <div className="flex items-center justify-between border-b border-[#EEF1F5] pb-2.5">
            <div className="flex items-center gap-2 text-xs font-bold text-[#0F172A]">
              <Music className="h-4 w-4 text-[#B8862D]" />
              <span>BGM Track Distribution Across Renders</span>
            </div>
            <span className="text-[11px] font-mono text-[#64748B] tabular-nums">
              {report.dimensions.bgmSpread.unique} active tracks
            </span>
          </div>
          {report.dimensions.bgmSpread.distribution.length === 0 ? (
            <p className="text-xs text-[#64748B] py-2">No completed renders with BGM metadata found yet.</p>
          ) : (
            <div className="space-y-2.5">
              {report.dimensions.bgmSpread.distribution.map((row) => {
                const clustered = row.sharePct >= 50 && report.totalRenderedVideos >= 4;
                return (
                  <div key={row.key} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-[#0F172A] truncate max-w-[260px]" title={row.key}>
                        {row.key}
                      </span>
                      <span
                        className={`font-mono text-[11px] font-semibold tabular-nums ${
                          clustered ? 'text-red-700' : 'text-[#475569]'
                        }`}
                      >
                        {row.count} ({row.sharePct}%)
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded bg-[#EEF1F5] overflow-hidden">
                      <div
                        className={`h-full ${clustered ? 'bg-red-600' : 'bg-[#0F172A]'}`}
                        style={{ width: `${Math.max(5, row.sharePct)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="bg-white rounded-xl border border-[#E2E6EC] p-4 space-y-3">
          <div className="flex items-center justify-between border-b border-[#EEF1F5] pb-2.5">
            <div className="flex items-center gap-2 text-xs font-bold text-[#0F172A]">
              <Sparkles className="h-4 w-4 text-[#B8862D]" />
              <span>Outro Layout &amp; Template Spread</span>
            </div>
            <span className="text-[11px] font-mono text-[#64748B] tabular-nums">
              {report.dimensions.outroSpread.uniqueVariants} outro styles · {report.dimensions.templateSpread.unique} templates
            </span>
          </div>
          {report.dimensions.outroSpread.distribution.length === 0 ? (
            <p className="text-xs text-[#64748B] py-2">Render videos to verify outro card distribution.</p>
          ) : (
            <div className="space-y-2.5">
              {report.dimensions.outroSpread.distribution.map((row) => {
                const sameEverywhere = row.sharePct === 100 && report.totalRenderedVideos >= 3;
                return (
                  <div key={row.key} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-[#0F172A]">{row.key}</span>
                      <span
                        className={`font-mono text-[11px] font-semibold tabular-nums ${
                          sameEverywhere ? 'text-red-700' : 'text-[#475569]'
                        }`}
                      >
                        {row.count} ({row.sharePct}%)
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded bg-[#EEF1F5] overflow-hidden">
                      <div
                        className={`h-full ${sameEverywhere ? 'bg-red-600' : 'bg-[#B8862D]'}`}
                        style={{ width: `${Math.max(5, row.sharePct)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Detected Pattern Alerts & Fixes */}
      <div className="bg-white rounded-xl border border-[#E2E6EC] p-4 space-y-3">
        <div className="flex items-center justify-between border-b border-[#EEF1F5] pb-2.5">
          <h3 className="text-xs font-bold uppercase tracking-wider text-[#0F172A]">
            Detected Repetition Risks ({report.alerts.length})
          </h3>
          <span className="text-[11px] text-[#64748B]">
            Target threshold: Score ≥ 85 &amp; zero High alerts before bulk YouTube upload
          </span>
        </div>

        {report.alerts.length === 0 ? (
          <div className="flex items-center gap-2.5 py-3 text-xs font-semibold text-emerald-700">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>Zero repetitive automation patterns detected across audio, outro, templates, and scene assets.</span>
          </div>
        ) : (
          <div className="space-y-2.5">
            {report.alerts.map((al) => {
              const borderClass =
                al.severity === 'high'
                  ? 'border-l-4 border-l-red-600 border-[#FEE2E2] bg-[#FEF2F2]/60'
                  : al.severity === 'medium'
                    ? 'border-l-4 border-l-amber-500 border-[#FEF3C7] bg-[#FFFBEB]/60'
                    : 'border-l-4 border-l-slate-400 border-[#E2E6EC] bg-[#F8FAFC]';
              const sevLabelColor =
                al.severity === 'high'
                  ? 'text-red-700'
                  : al.severity === 'medium'
                    ? 'text-amber-800'
                    : 'text-[#475569]';
              return (
                <div key={al.id} className={`rounded-lg border p-3.5 space-y-1 ${borderClass}`}>
                  <div className="flex flex-wrap items-center gap-2 text-[11px]">
                    <span className={`font-extrabold uppercase tracking-wider ${sevLabelColor}`}>
                      {al.severity.toUpperCase()} · {al.dimension.replace('_', ' ').toUpperCase()}
                    </span>
                    <span className="text-[#CBD5E1]">·</span>
                    <span className="font-bold text-[#0F172A]">{al.title}</span>
                  </div>
                  <p className="text-xs text-[#334155]">{al.detail}</p>
                  <p className="text-[11px] font-medium text-[#0F172A]">Action: {al.recommendation}</p>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Side-by-Side Per-Video Fingerprint Table */}
      <div className="bg-white rounded-xl border border-[#E2E6EC] overflow-hidden">
        <div className="p-4 border-b border-[#EEF1F5] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#0F172A]">
              Per-Video Structural Fingerprint Matrix ({filteredVideos.length})
            </h3>
            <p className="text-[11px] text-[#64748B]">
              Compare render template, framing, BGM track &amp; seek offset, outro layout, and voice across episodes.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="search"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Filter title, template, BGM..."
              className="px-3 py-1.5 rounded-lg bg-[#F6F7F9] border border-[#E2E6EC] text-xs text-[#0F172A] focus:outline-none focus:border-[#B8862D]"
            />
            <div className="inline-flex items-center rounded-lg border border-[#E2E6EC] bg-[#F6F7F9] p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setFilterMode('all')}
                className={`px-2.5 py-1 rounded-md font-semibold ${
                  filterMode === 'all' ? 'bg-[#0F172A] text-white' : 'text-[#475569]'
                }`}
              >
                All ({report.videos.length})
              </button>
              <button
                type="button"
                onClick={() => setFilterMode('rendered')}
                className={`px-2.5 py-1 rounded-md font-semibold ${
                  filterMode === 'rendered' ? 'bg-[#0F172A] text-white' : 'text-[#475569]'
                }`}
              >
                Rendered ({report.totalRenderedVideos})
              </button>
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#F8FAFC] border-b border-[#E2E6EC] text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
                <th className="py-2.5 px-3">Story</th>
                <th className="py-2.5 px-3">Template / Frame</th>
                <th className="py-2.5 px-3">BGM Track &amp; Offset</th>
                <th className="py-2.5 px-3">Outro Variant</th>
                <th className="py-2.5 px-3">Pacing &amp; Voice</th>
                {onOpenScript && <th className="py-2.5 px-3 text-right">Studio</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF1F5]">
              {filteredVideos.map((v) => (
                <tr key={v.scriptId} className="hover:bg-[#F8FAFC]">
                  <td className="py-2.5 px-3 max-w-[230px]">
                    <div className="font-semibold text-[#0F172A] truncate" title={v.title}>
                      #{v.scriptId} · {v.title}
                    </div>
                    <div className="text-[11px] text-[#64748B] font-mono tabular-nums">
                      {v.epic} · {v.statusLabel === 'rendered' ? 'Rendered MP4' : 'Draft'}
                    </div>
                  </td>
                  <td className="py-2.5 px-3">
                    <div className="font-medium text-[#0F172A] font-mono text-[11px]">{v.renderTemplateId}</div>
                    <div className="text-[11px] text-[#64748B]">
                      {v.frameMode} · {v.captionStyle}
                    </div>
                  </td>
                  <td className="py-2.5 px-3">
                    <div className="font-medium text-[#0F172A] font-mono text-[11px]">
                      {formatShortTrack(v.bgmTrackFile)}
                    </div>
                    <div className="text-[11px] text-[#64748B] font-mono tabular-nums">
                      {v.bgmStartOffsetSec !== null ? `@${v.bgmStartOffsetSec.toFixed(1)}s` : 'offset n/a'} · {v.bgmToneProfile}
                    </div>
                  </td>
                  <td className="py-2.5 px-3">
                    <div className="font-medium text-[#0F172A] font-mono text-[11px]">{v.outroVariant}</div>
                    <div className="text-[11px] text-[#64748B] font-mono tabular-nums">
                      {v.outroDurationSec !== null ? `${v.outroDurationSec.toFixed(1)}s` : '—'}
                    </div>
                  </td>
                  <td className="py-2.5 px-3">
                    <div className="font-medium text-[#0F172A] tabular-nums">
                      {v.sceneCount} scenes{v.durationSec > 0 ? ` · ${v.durationSec.toFixed(1)}s` : ''}
                    </div>
                    <div className="text-[11px] text-[#64748B]">{v.voiceProvider}</div>
                  </td>
                  {onOpenScript && (
                    <td className="py-2.5 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => onOpenScript(v.scriptId)}
                        className="px-2.5 py-1 rounded-md bg-[#F6F7F9] hover:bg-[#E2E6EC] border border-[#E2E6EC] text-[11px] font-semibold text-[#0F172A]"
                      >
                        Open
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
