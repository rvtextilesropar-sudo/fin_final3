import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ChevronDown,
  ChevronUp,
  LayoutGrid,
  Play,
  Search,
  Shuffle,
  Table as TableIcon,
} from 'lucide-react';
import { apiFetch } from '../services/api';
import {
  DOC_CAPTION_STYLE_LABELS,
  DOC_FRAME_MODE_LABELS,
  DOC_HEADER_STYLE_LABELS,
  DOC_PROGRESS_BAR_LABELS,
  DOC_RENDER_TEMPLATES,
  DOC_TEMPLATE_FAMILY_LABELS,
  DOC_TEXTURE_MODE_LABELS,
  DOC_THUMBNAIL_VARIANT_LABELS,
  type DocFrameMode,
  type DocRenderTemplate,
  type DocTemplateFamily,
} from '../shared/docRenderTemplates';

interface TemplateWithUsage extends DocRenderTemplate {
  index: number;
  renderCount: number;
  lastUsedAt: string | null;
}

interface TemplatesResponse {
  total: number;
  templates: TemplateWithUsage[];
}

const FAMILY_FILTERS: Array<{ id: 'all' | DocTemplateFamily; label: string }> = [
  { id: 'all', label: 'All Families' },
  { id: 'empires', label: DOC_TEMPLATE_FAMILY_LABELS.empires },
  { id: 'crises', label: DOC_TEMPLATE_FAMILY_LABELS.crises },
  { id: 'india', label: DOC_TEMPLATE_FAMILY_LABELS.india },
  { id: 'universal', label: DOC_TEMPLATE_FAMILY_LABELS.universal },
];

const FRAME_FILTERS: Array<{ id: 'all' | DocFrameMode; label: string }> = [
  { id: 'all', label: 'All Layouts' },
  { id: 'full_bleed', label: DOC_FRAME_MODE_LABELS.full_bleed },
  { id: 'letterbox_239', label: DOC_FRAME_MODE_LABELS.letterbox_239 },
  { id: 'split_frame_left', label: DOC_FRAME_MODE_LABELS.split_frame_left },
  { id: 'split_frame_right', label: DOC_FRAME_MODE_LABELS.split_frame_right },
  { id: 'polaroid_archive', label: DOC_FRAME_MODE_LABELS.polaroid_archive },
];

const TemplateMiniPreview: React.FC<{ template: DocRenderTemplate }> = ({ template }) => {
  const { colorGrade, frameMode, headerStyle, captionStyle, progressBarStyle, textureMode } = template;
  const isLetterbox = frameMode === 'letterbox_239';
  const isSplitLeft = frameMode === 'split_frame_left';
  const isSplitRight = frameMode === 'split_frame_right';
  const isPolaroid = frameMode === 'polaroid_archive';

  const bgGradient = colorGrade.grayscale
    ? `linear-gradient(135deg, #27272A 0%, #111113 55%, ${colorGrade.vignetteColor} 100%)`
    : `radial-gradient(circle at 38% 36%, rgba(${colorGrade.tintRgb.r},${colorGrade.tintRgb.g},${colorGrade.tintRgb.b},0.85) 0%, ${colorGrade.vignetteColor} 88%)`;

  return (
    <div
      className="relative aspect-video w-full overflow-hidden rounded-lg border border-black/15"
      style={{ background: bgGradient }}
      aria-label={`Layout preview for ${template.name}`}
    >
      {/* Subtle texture overlay */}
      {textureMode === 'halftone_grid' && (
        <div
          className="absolute inset-0 opacity-25"
          style={{
            backgroundImage: `linear-gradient(to right, ${colorGrade.highlightColor}40 1px, transparent 1px), linear-gradient(to bottom, ${colorGrade.highlightColor}40 1px, transparent 1px)`,
            backgroundSize: '12px 12px',
          }}
        />
      )}
      {textureMode === 'warm_leak' && (
        <div
          className="absolute -left-6 -top-6 h-24 w-24 rounded-full opacity-35 blur-xl"
          style={{ backgroundColor: colorGrade.highlightColor }}
        />
      )}
      {textureMode === 'microfilm' && (
        <div className="pointer-events-none absolute inset-0 opacity-20">
          <div className="absolute left-[22%] top-0 h-full w-px bg-[#F5EBDC]" />
          <div className="absolute left-[74%] top-0 h-full w-px bg-[#F5EBDC]" />
        </div>
      )}
      {textureMode === 'dust_grain' && (
        <div
          className="pointer-events-none absolute inset-0 opacity-30"
          style={{
            backgroundImage: 'radial-gradient(rgba(255,255,255,0.65) 0.7px, transparent 0.7px)',
            backgroundSize: '14px 14px',
          }}
        />
      )}

      {/* Letterbox bars */}
      {isLetterbox && (
        <>
          <div className="absolute inset-x-0 top-0 h-[11%] bg-black" />
          <div className="absolute inset-x-0 bottom-0 h-[11%] bg-black" />
        </>
      )}

      {/* Frame geometry */}
      {(isSplitLeft || isSplitRight) && (
        <>
          <div
            className="absolute top-[20%] h-[56%] w-[52%] rounded-[2px]"
            style={{
              left: isSplitLeft ? '5%' : '43%',
              border: `1px solid ${colorGrade.highlightColor}99`,
              background: colorGrade.grayscale
                ? 'linear-gradient(145deg,#52525B,#18181B)'
                : `linear-gradient(145deg, ${colorGrade.accentColor}66, #0A0F1A)`,
            }}
          />
          <div
            className="absolute top-[20%] flex h-[56%] w-[32%] flex-col justify-between rounded-[2px] bg-[#070B13]/85 p-1.5"
            style={{
              left: isSplitLeft ? '63%' : '5%',
              borderTop: `2px solid ${colorGrade.highlightColor}`,
              borderLeft: '1px solid rgba(255,255,255,0.12)',
              borderRight: '1px solid rgba(255,255,255,0.12)',
              borderBottom: '1px solid rgba(255,255,255,0.12)',
            }}
          >
            <div className="space-y-1">
              <div className="h-1 w-8 rounded-full" style={{ backgroundColor: colorGrade.highlightColor }} />
              <div className="h-1.5 w-full rounded-full bg-white/85" />
              <div className="h-1 w-4/5 rounded-full bg-white/35" />
            </div>
            <div className="flex gap-0.5">
              <span className="h-0.5 flex-1 rounded-full" style={{ backgroundColor: colorGrade.highlightColor }} />
              <span className="h-0.5 flex-1 rounded-full bg-white/20" />
              <span className="h-0.5 flex-1 rounded-full bg-white/20" />
            </div>
          </div>
        </>
      )}

      {isPolaroid && (
        <div className="absolute left-1/2 top-[19%] h-[58%] w-[56%] -translate-x-1/2 rounded-[2px] bg-[#EAE4D8] p-1 pb-2.5 shadow-lg">
          <div
            className="h-full w-full"
            style={{
              background: colorGrade.grayscale
                ? 'linear-gradient(135deg,#71717A,#18181B)'
                : `linear-gradient(135deg,${colorGrade.accentColor}99,#18120D)`,
            }}
          />
        </div>
      )}

      {/* Header schematic */}
      {template.showHeaderBadges && headerStyle !== 'bare_cinema' && (
        headerStyle === 'newsroom_strip' ? (
          <div className="absolute inset-x-[4%] top-[6%] flex h-[9%] items-center bg-[#080A10]/90">
            <div className="h-full w-[24%]" style={{ backgroundColor: colorGrade.accentColor }} />
            <div className="ml-2 h-1 w-[26%] rounded-full bg-white/75" />
          </div>
        ) : headerStyle === 'modern_terminal' ? (
          <div
            className="absolute inset-x-[4%] top-[6%] flex h-[8.5%] items-center justify-between bg-[#050A10]/85 px-1.5"
            style={{ borderTop: `1.5px solid ${colorGrade.highlightColor}` }}
          >
            <div className="h-1 w-10 rounded-full bg-white/85" />
            <div className="h-1 w-6 rounded-full" style={{ backgroundColor: colorGrade.highlightColor }} />
          </div>
        ) : headerStyle === 'editorial_minimal' ? (
          <div
            className="absolute inset-x-[4%] top-[7%] flex h-[8%] items-center justify-between pb-0.5"
            style={{ borderBottom: `1px solid ${colorGrade.highlightColor}66` }}
          >
            <div className="h-1.5 w-10 rounded-full bg-white/90" />
            <div className="h-1 w-6 rounded-full bg-white/60" />
          </div>
        ) : (
          <div className="absolute inset-x-[4%] top-[7%] flex items-center justify-between">
            <div
              className="h-3 w-12 rounded-[2px] bg-[#080A10]/80"
              style={{ border: `1px solid ${colorGrade.accentColor}` }}
            />
            <div
              className="h-3 w-8 rounded-[2px] bg-[#080A10]/80"
              style={{ border: `1px solid ${colorGrade.highlightColor}99` }}
            />
          </div>
        )
      )}

      {/* Caption schematic */}
      {captionStyle === 'archival_strip' ? (
        <div
          className="absolute inset-x-0 flex h-[12%] items-center justify-center bg-[#0E0B08]/90"
          style={{
            bottom: isLetterbox ? '13%' : '9%',
            borderTop: `1px solid ${colorGrade.highlightColor}88`,
            borderBottom: `1px solid ${colorGrade.highlightColor}66`,
          }}
        >
          <div className="h-1.5 w-[44%] rounded-full bg-[#F8F1E2]/90" />
        </div>
      ) : captionStyle === 'broadcast_left' ? (
        <div
          className="absolute left-[4%] flex h-[11%] w-[46%] items-center bg-[#070A10]/90 pl-2 pr-2"
          style={{ bottom: isLetterbox ? '14%' : '9%', borderLeft: `3px solid ${colorGrade.accentColor}` }}
        >
          <div className="h-1.5 w-4/5 rounded-full bg-white/90" />
        </div>
      ) : captionStyle === 'kinetic_highlight' ? (
        <div
          className="absolute left-1/2 flex h-[12%] w-[56%] -translate-x-1/2 items-center justify-center gap-1 rounded-[2px] bg-[#05070C]/90 px-2"
          style={{
            bottom: isLetterbox ? '14%' : '9%',
            borderBottom: `2px solid ${colorGrade.highlightColor}`,
          }}
        >
          <div className="h-1.5 w-8 rounded-full bg-white/85" />
          <div className="h-2.5 w-9 rounded-[2px]" style={{ backgroundColor: colorGrade.accentColor }} />
          <div className="h-1.5 w-7 rounded-full bg-white/85" />
        </div>
      ) : captionStyle === 'cinema_shadow' ? (
        <div
          className="absolute left-1/2 flex -translate-x-1/2 items-center gap-1"
          style={{ bottom: isLetterbox ? '15%' : '11%' }}
        >
          <div className="h-1.5 w-16 rounded-full bg-white shadow" />
          <div className="h-1.5 w-8 rounded-full" style={{ backgroundColor: colorGrade.highlightColor }} />
        </div>
      ) : captionStyle === 'minimal_lower' ? (
        <div
          className="absolute left-1/2 h-[8%] w-[48%] -translate-x-1/2 rounded-[2px] bg-black/55 px-2 py-1"
          style={{ bottom: isLetterbox ? '14%' : '8%' }}
        >
          <div className="mx-auto h-1 w-3/4 rounded-full bg-white/85" />
        </div>
      ) : (
        <div
          className="absolute left-1/2 flex h-[11%] w-[52%] -translate-x-1/2 items-center justify-center rounded-md bg-[#07090F]/80 px-2"
          style={{
            bottom: isLetterbox ? '14%' : '9%',
            border: `1px solid ${colorGrade.highlightColor}55`,
          }}
        >
          <div className="h-1.5 w-4/5 rounded-full bg-white/90" />
        </div>
      )}

      {/* Progress bar */}
      {progressBarStyle === 'top_accent' && (
        <div className="absolute inset-x-0 top-0 h-[3px] bg-black/40">
          <div className="h-full w-[42%]" style={{ backgroundColor: colorGrade.highlightColor }} />
        </div>
      )}
      {progressBarStyle === 'bottom_thin' && (
        <div className="absolute inset-x-0 bottom-0 h-[3px] bg-black/40">
          <div className="h-full w-[42%]" style={{ backgroundColor: colorGrade.highlightColor }} />
        </div>
      )}
    </div>
  );
};

const Swatch: React.FC<{ hex: string; label: string }> = ({ hex, label }) => (
  <span className="inline-flex items-center gap-1.5 text-[11px] text-[#4A4236]">
    <span
      className="h-3 w-3 shrink-0 rounded-sm border border-black/15"
      style={{ backgroundColor: hex }}
    />
    <span className="text-[#6E6557]">{label}</span>
    <span className="font-mono text-[10px] text-[#1C1915]">{hex.toUpperCase()}</span>
  </span>
);

export const RenderTemplatesPage: React.FC = () => {
  const [familyFilter, setFamilyFilter] = useState<'all' | DocTemplateFamily>('all');
  const [frameFilter, setFrameFilter] = useState<'all' | DocFrameMode>('all');
  const [searchText, setSearchText] = useState('');
  const [viewMode, setViewMode] = useState<'grid' | 'table'>('grid');
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());

  const { data, isLoading, error } = useQuery({
    queryKey: ['mb-render-templates'],
    queryFn: () => apiFetch<TemplatesResponse>('/mb/render-templates'),
  });

  const allTemplates: TemplateWithUsage[] = useMemo(() => {
    if (data?.templates?.length) return data.templates;
    return DOC_RENDER_TEMPLATES.map((t, i) => ({
      index: i + 1,
      ...t,
      renderCount: 0,
      lastUsedAt: null,
    }));
  }, [data]);

  const filtered = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return allTemplates.filter((t) => {
      if (familyFilter !== 'all' && t.family !== familyFilter) return false;
      if (frameFilter !== 'all' && t.frameMode !== frameFilter) return false;
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        t.id.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        DOC_CAPTION_STYLE_LABELS[t.captionStyle].toLowerCase().includes(q) ||
        DOC_HEADER_STYLE_LABELS[t.headerStyle].toLowerCase().includes(q) ||
        DOC_FRAME_MODE_LABELS[t.frameMode].toLowerCase().includes(q) ||
        DOC_TEXTURE_MODE_LABELS[t.textureMode].toLowerCase().includes(q)
      );
    });
  }, [allTemplates, familyFilter, frameFilter, searchText]);

  const totalRendered = useMemo(
    () => allTemplates.reduce((acc, t) => acc + t.renderCount, 0),
    [allTemplates]
  );

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <div className="space-y-5">
      {/* Header strip */}
      <div className="flex flex-col gap-3 rounded-xl border border-[#C6A45B]/35 bg-[#F8F5EE] p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <h2 className="font-display text-lg font-semibold text-[#1C1915]">
            Video Render Templates ({allTemplates.length})
          </h2>
          <p className="text-xs text-[#6E6557]">
            Every template renders cleanly in both 1080p and 720p (16:9 and 9:16) with zero duplicate layout combinations.{' '}
            <span className="font-mono tabular-nums text-[#1C1915]">
              {totalRendered} total completed renders
            </span>{' '}
            tracked across rotation history.
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <Link
            to="/?tab=studio&template=random"
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#C6A45B]/50 bg-white px-3.5 py-2 text-xs font-semibold text-[#1C1915] hover:bg-[#EFE9DC]"
          >
            <Shuffle className="h-3.5 w-3.5 text-[#9A7225]" />
            <span>Render Random Template</span>
          </Link>
          <Link
            to="/?tab=studio"
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#1C1915] px-3.5 py-2 text-xs font-semibold text-[#F4EFE4] hover:bg-[#2F2A24]"
          >
            <Play className="h-3.5 w-3.5 text-[#D4A754]" />
            <span>Open Render Studio</span>
          </Link>
        </div>
      </div>

      {/* Filters & view switch */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-1.5">
          {FAMILY_FILTERS.map((fam) => {
            const active = familyFilter === fam.id;
            const count =
              fam.id === 'all'
                ? allTemplates.length
                : allTemplates.filter((t) => t.family === fam.id).length;
            return (
              <button
                key={fam.id}
                type="button"
                onClick={() => setFamilyFilter(fam.id)}
                className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                  active
                    ? 'bg-[#1C1915] text-[#F4EFE4]'
                    : 'border border-[#C6A45B]/35 bg-white text-[#4A4236] hover:bg-[#EFE9DC]'
                }`}
              >
                {fam.label} <span className="font-mono tabular-nums opacity-75">({count})</span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#6E6557]" />
            <input
              type="text"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Search templates..."
              className="w-52 rounded-lg border border-[#C6A45B]/35 bg-white py-1.5 pl-8 pr-3 text-xs text-[#1C1915] placeholder:text-[#8E8474] focus:border-[#9A7225] focus:outline-none"
            />
          </div>

          <select
            aria-label="Filter by frame layout"
            value={frameFilter}
            onChange={(e) => setFrameFilter(e.target.value as 'all' | DocFrameMode)}
            className="rounded-lg border border-[#C6A45B]/35 bg-white px-2.5 py-1.5 text-xs text-[#1C1915]"
          >
            {FRAME_FILTERS.map((f) => (
              <option key={f.id} value={f.id}>
                {f.label}
              </option>
            ))}
          </select>

          <div className="inline-flex rounded-lg border border-[#C6A45B]/35 bg-white p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              aria-label="Card grid view"
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium ${
                viewMode === 'grid' ? 'bg-[#1C1915] text-[#F4EFE4]' : 'text-[#4A4236] hover:bg-[#EFE9DC]'
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              <span>Cards</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              aria-label="Comparison table view"
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium ${
                viewMode === 'table' ? 'bg-[#1C1915] text-[#F4EFE4]' : 'text-[#4A4236] hover:bg-[#EFE9DC]'
              }`}
            >
              <TableIcon className="h-3.5 w-3.5" />
              <span>Table</span>
            </button>
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          Showing built-in template catalog (could not load live render usage counts right now).
        </div>
      )}

      {isLoading && !data ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-72 animate-pulse rounded-xl border border-[#C6A45B]/25 bg-[#F8F5EE]" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-xl border border-[#C6A45B]/30 bg-white py-12 text-center">
          <p className="text-sm font-medium text-[#1C1915]">No templates match your filters.</p>
          <button
            type="button"
            onClick={() => {
              setFamilyFilter('all');
              setFrameFilter('all');
              setSearchText('');
            }}
            className="mt-3 rounded-lg border border-[#C6A45B]/45 bg-[#F8F5EE] px-3 py-1.5 text-xs font-semibold text-[#1C1915] hover:bg-[#EFE9DC]"
          >
            Reset Filters
          </button>
        </div>
      ) : viewMode === 'grid' ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((tpl) => {
            const isExpanded = expandedIds.has(tpl.id);
            return (
              <div
                key={tpl.id}
                className="flex flex-col justify-between rounded-xl border border-[#C6A45B]/35 bg-white p-4 transition-colors hover:border-[#9A7225]/70"
              >
                <div className="space-y-3">
                  <TemplateMiniPreview template={tpl} />

                  <div className="space-y-1">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-sm font-semibold text-[#1C1915]">
                        <span className="mr-1.5 font-mono text-xs text-[#9A7225] tabular-nums">
                          {String(tpl.index).padStart(2, '0')}.
                        </span>
                        {tpl.name}
                      </h3>
                      <span className="shrink-0 font-mono text-[10px] text-[#6E6557] tabular-nums">
                        {tpl.renderCount} {tpl.renderCount === 1 ? 'render' : 'renders'}
                      </span>
                    </div>
                    <div className="text-[11px] text-[#6E6557]">
                      {DOC_TEMPLATE_FAMILY_LABELS[tpl.family]} ·{' '}
                      <span className="font-mono text-[10px]">{tpl.id}</span>
                    </div>
                    <p className="text-xs leading-relaxed text-[#4A4236]">{tpl.description}</p>
                  </div>

                  {/* Primary spec list (clean unboxed grid) */}
                  <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 border-t border-[#EFE9DC] pt-3 text-[11px]">
                    <div>
                      <dt className="text-[#8E8474]">Frame Layout</dt>
                      <dd className="font-medium text-[#1C1915]">{DOC_FRAME_MODE_LABELS[tpl.frameMode]}</dd>
                    </div>
                    <div>
                      <dt className="text-[#8E8474]">Caption Style</dt>
                      <dd className="font-medium text-[#1C1915]">{DOC_CAPTION_STYLE_LABELS[tpl.captionStyle]}</dd>
                    </div>
                    <div>
                      <dt className="text-[#8E8474]">Header Chrome</dt>
                      <dd className="font-medium text-[#1C1915]">{DOC_HEADER_STYLE_LABELS[tpl.headerStyle]}</dd>
                    </div>
                    <div>
                      <dt className="text-[#8E8474]">Texture Overlay</dt>
                      <dd className="font-medium text-[#1C1915]">{DOC_TEXTURE_MODE_LABELS[tpl.textureMode]}</dd>
                    </div>
                    <div>
                      <dt className="text-[#8E8474]">Progress Bar</dt>
                      <dd className="font-medium text-[#1C1915]">{DOC_PROGRESS_BAR_LABELS[tpl.progressBarStyle]}</dd>
                    </div>
                    <div>
                      <dt className="text-[#8E8474]">Thumbnail Style</dt>
                      <dd className="font-medium text-[#1C1915]">{DOC_THUMBNAIL_VARIANT_LABELS[tpl.thumbnailVariant]}</dd>
                    </div>
                  </dl>

                  {/* Palette swatches */}
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-[#EFE9DC] pt-2.5">
                    <Swatch hex={tpl.colorGrade.accentColor} label="Accent" />
                    <Swatch hex={tpl.colorGrade.highlightColor} label="Highlight" />
                    <Swatch hex={tpl.colorGrade.vignetteColor} label="Vignette" />
                  </div>

                  {/* Expanded full technical parameters */}
                  {isExpanded && (
                    <div className="space-y-2 border-t border-[#EFE9DC] pt-3 text-[11px] text-[#4A4236]">
                      <div className="grid grid-cols-2 gap-x-3 gap-y-1.5">
                        <div>
                          <span className="text-[#8E8474]">Chapter Intro Card: </span>
                          <span className="font-medium text-[#1C1915]">{tpl.showChapterIntroCard ? 'Yes' : 'No'}</span>
                        </div>
                        <div>
                          <span className="text-[#8E8474]">Corner Watermark: </span>
                          <span className="font-medium text-[#1C1915]">{tpl.showCornerWatermark ? 'Yes' : 'No'}</span>
                        </div>
                        <div>
                          <span className="text-[#8E8474]">Header Badges: </span>
                          <span className="font-medium text-[#1C1915]">{tpl.showHeaderBadges ? 'Shown' : 'Hidden'}</span>
                        </div>
                        <div>
                          <span className="text-[#8E8474]">Ember Particles: </span>
                          <span className="font-medium text-[#1C1915]">{tpl.useEmberParticles ? 'Enabled' : 'Off'}</span>
                        </div>
                        <div>
                          <span className="text-[#8E8474]">Crossfade Speed: </span>
                          <span className="font-mono font-medium text-[#1C1915] tabular-nums">
                            {tpl.rhythm.xfadeDurationSec.toFixed(2)}s
                          </span>
                        </div>
                        <div>
                          <span className="text-[#8E8474]">Shot B Split: </span>
                          <span className="font-mono font-medium text-[#1C1915] tabular-nums">
                            {Math.round(tpl.rhythm.shotBSplitRatio * 100)}%
                          </span>
                        </div>
                        <div>
                          <span className="text-[#8E8474]">Contrast / Sat: </span>
                          <span className="font-mono font-medium text-[#1C1915] tabular-nums">
                            {tpl.colorGrade.contrastSlope.toFixed(2)} / {tpl.colorGrade.saturation.toFixed(2)}
                          </span>
                        </div>
                        <div>
                          <span className="text-[#8E8474]">Grain / Vignette: </span>
                          <span className="font-mono font-medium text-[#1C1915] tabular-nums">
                            {tpl.colorGrade.grainStrength} / {Math.round(tpl.colorGrade.vignetteOpacity * 100)}%
                          </span>
                        </div>
                        <div>
                          <span className="text-[#8E8474]">Color Mode: </span>
                          <span className="font-medium text-[#1C1915]">
                            {tpl.colorGrade.grayscale ? 'Monochrome B&W' : 'Full Color Graded'}
                          </span>
                        </div>
                        <div>
                          <span className="text-[#8E8474]">Twist Hard Cuts: </span>
                          <span className="font-medium text-[#1C1915]">{tpl.rhythm.hardCutOnTwists ? 'Yes' : 'Smooth'}</span>
                        </div>
                        <div>
                          <span className="text-[#8E8474]">Lower-Third Hold: </span>
                          <span className="font-mono font-medium text-[#1C1915] tabular-nums">
                            {tpl.lowerThirdDurationSec.toFixed(1)}s
                          </span>
                        </div>
                        <div>
                          <span className="text-[#8E8474]">Chart Hold / Pos: </span>
                          <span className="font-mono font-medium text-[#1C1915] tabular-nums">
                            {tpl.dataGraphicDurationSec.toFixed(1)}s · {tpl.dataGraphicPosition.replace('_', ' ')}
                          </span>
                        </div>
                      </div>
                      <div>
                        <span className="text-[#8E8474]">Transitions: </span>
                        <span className="font-mono text-[10px] text-[#1C1915]">
                          {tpl.rhythm.transitionPool.join(' · ')}
                        </span>
                      </div>
                      <div>
                        <span className="text-[#8E8474]">Camera Motions: </span>
                        <span className="font-mono text-[10px] text-[#1C1915]">
                          {tpl.rhythm.motionPool.join(' · ')}
                        </span>
                      </div>
                      <div>
                        <span className="text-[#8E8474]">Resolutions: </span>
                        <span className="font-medium text-[#1C1915]">
                          1080p (1920×1080 / 1080×1920) · 720p (1280×720 / 720×1280)
                        </span>
                      </div>
                      {tpl.lastUsedAt && (
                        <div>
                          <span className="text-[#8E8474]">Last Used: </span>
                          <span className="font-mono text-[10px] text-[#1C1915]">
                            {new Date(tpl.lastUsedAt).toLocaleString()}
                          </span>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Card actions */}
                <div className="mt-4 flex items-center justify-between gap-2 border-t border-[#EFE9DC] pt-3">
                  <button
                    type="button"
                    onClick={() => toggleExpand(tpl.id)}
                    className="inline-flex items-center gap-1 whitespace-nowrap text-xs font-medium text-[#6E6557] hover:text-[#1C1915]"
                  >
                    {isExpanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                    <span>{isExpanded ? 'Hide Details' : 'Full Specs'}</span>
                  </button>
                  <Link
                    to={`/?tab=studio&template=${encodeURIComponent(tpl.id)}`}
                    className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#1C1915] px-3 py-1.5 text-xs font-semibold text-[#F4EFE4] hover:bg-[#2F2A24]"
                  >
                    <Play className="h-3 w-3 text-[#D4A754]" />
                    <span>Use in Studio</span>
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-[#C6A45B]/35 bg-white">
          <table className="w-full min-w-[1040px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#C6A45B]/30 bg-[#F8F5EE] text-[11px] font-semibold text-[#4A4236]">
                <th className="px-3 py-2.5">#</th>
                <th className="px-3 py-2.5">Template</th>
                <th className="px-3 py-2.5">Family</th>
                <th className="px-3 py-2.5">Frame Layout</th>
                <th className="px-3 py-2.5">Caption</th>
                <th className="px-3 py-2.5">Header</th>
                <th className="px-3 py-2.5">Texture</th>
                <th className="px-3 py-2.5">Colors</th>
                <th className="px-3 py-2.5 text-right">Xfade</th>
                <th className="px-3 py-2.5 text-right">Split</th>
                <th className="px-3 py-2.5 text-right">Grain</th>
                <th className="px-3 py-2.5 text-right">Renders</th>
                <th className="px-3 py-2.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFE9DC]">
              {filtered.map((tpl) => (
                <tr key={tpl.id} className="hover:bg-[#F8F5EE]/65">
                  <td className="px-3 py-2.5 font-mono text-[11px] text-[#9A7225] tabular-nums">
                    {String(tpl.index).padStart(2, '0')}
                  </td>
                  <td className="px-3 py-2.5">
                    <div className="font-semibold text-[#1C1915]">{tpl.name}</div>
                    <div className="font-mono text-[10px] text-[#8E8474]">{tpl.id}</div>
                  </td>
                  <td className="px-3 py-2.5 text-[#4A4236]">{DOC_TEMPLATE_FAMILY_LABELS[tpl.family]}</td>
                  <td className="px-3 py-2.5 text-[#1C1915]">{DOC_FRAME_MODE_LABELS[tpl.frameMode]}</td>
                  <td className="px-3 py-2.5 text-[#1C1915]">{DOC_CAPTION_STYLE_LABELS[tpl.captionStyle]}</td>
                  <td className="px-3 py-2.5 text-[#4A4236]">{DOC_HEADER_STYLE_LABELS[tpl.headerStyle]}</td>
                  <td className="px-3 py-2.5 text-[#4A4236]">{DOC_TEXTURE_MODE_LABELS[tpl.textureMode]}</td>
                  <td className="px-3 py-2.5">
                    <div className="flex items-center gap-1">
                      <span
                        title={`Accent: ${tpl.colorGrade.accentColor}`}
                        className="h-3.5 w-3.5 rounded-sm border border-black/15"
                        style={{ backgroundColor: tpl.colorGrade.accentColor }}
                      />
                      <span
                        title={`Highlight: ${tpl.colorGrade.highlightColor}`}
                        className="h-3.5 w-3.5 rounded-sm border border-black/15"
                        style={{ backgroundColor: tpl.colorGrade.highlightColor }}
                      />
                      <span
                        title={`Vignette: ${tpl.colorGrade.vignetteColor}`}
                        className="h-3.5 w-3.5 rounded-sm border border-black/15"
                        style={{ backgroundColor: tpl.colorGrade.vignetteColor }}
                      />
                    </div>
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums text-[#1C1915]">
                    {tpl.rhythm.xfadeDurationSec.toFixed(2)}s
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums text-[#1C1915]">
                    {Math.round(tpl.rhythm.shotBSplitRatio * 100)}%
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums text-[#1C1915]">
                    {tpl.colorGrade.grainStrength}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums text-[#1C1915]">
                    {tpl.renderCount}
                  </td>
                  <td className="px-3 py-2.5 text-right">
                    <Link
                      to={`/?tab=studio&template=${encodeURIComponent(tpl.id)}`}
                      className="inline-flex items-center gap-1 whitespace-nowrap rounded-md bg-[#1C1915] px-2.5 py-1 text-[11px] font-semibold text-[#F4EFE4] hover:bg-[#2F2A24]"
                    >
                      Use
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
