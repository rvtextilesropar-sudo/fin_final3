import React, { useMemo, useRef, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileCode2,
  FileSpreadsheet,
  FileUp,
  Loader2,
  Sparkles,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import { apiFetch, downloadAuthenticatedFile } from '../services/api';
import {
  MB_EPIC_LABELS,
  MB_HOOK_MOOD_META,
  MB_PILLAR_LABELS,
  type MBEpic,
  type MBPillar,
  type MBScriptRecord,
  type MBStoryRecord,
} from '../shared/mbRahasyaTypes';
import {
  buildDemoHooksCsv,
  buildDemoJsonPackage,
  buildDemoUnifiedCsv,
  parseDocumentaryImportInput,
  type DocumentaryImportPreview,
  type ImportFormat,
} from '../shared/documentaryImportExport';

interface MbImportJsonCsvModalProps {
  open: boolean;
  onClose: () => void;
  defaultScope?: 'scripts' | 'hooks';
  onImported: (result: {
    importedScripts: MBScriptRecord[];
    importedStories: MBStoryRecord[];
    importedHooksCount: number;
    autoGenerateImages?: boolean;
  }) => void;
}

const ALL_PILLARS = Object.keys(MB_PILLAR_LABELS) as MBPillar[];

const LAYOUT_LABELS: Record<DocumentaryImportPreview['detectedLayout'], string> = {
  json_single: 'JSON Documentary Package',
  json_batch: 'JSON Multi-Script Batch',
  json_hooks: 'JSON Hooks Collection',
  csv_unified: 'Unified CSV (Meta + Hooks + Scenes)',
  csv_scenes: 'Scene-by-Scene Script CSV',
  csv_hooks: 'Hooks Library CSV',
};

export const MbImportJsonCsvModal: React.FC<MbImportJsonCsvModalProps> = ({
  open,
  onClose,
  defaultScope = 'scripts',
  onImported,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [rawText, setRawText] = useState('');
  const [fileName, setFileName] = useState<string | null>(null);
  const [inputMode, setInputMode] = useState<'upload' | 'paste'>('upload');
  const [formatHint, setFormatHint] = useState<'auto' | ImportFormat>('auto');
  const [fallbackTitle, setFallbackTitle] = useState('');
  const [fallbackEpic, setFallbackEpic] = useState<MBEpic>('empires');
  const [fallbackPillar, setFallbackPillar] = useState<MBPillar>('hidden_money_truths');
  const [fallbackLanguage, setFallbackLanguage] = useState<'hi' | 'hinglish'>('hi');
  const [fallbackAspectRatio, setFallbackAspectRatio] = useState<'16:9' | '9:16'>('16:9');
  const [saveToStudio, setSaveToStudio] = useState(defaultScope !== 'hooks');
  const [saveToVault, setSaveToVault] = useState(true);
  const [saveHooksToLibrary, setSaveHooksToLibrary] = useState(true);
  const [autoGenerateImages, setAutoGenerateImages] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // AI Story Batch Prompt Builder state
  const [promptStoryCount, setPromptStoryCount] = useState<number>(10);
  const [promptSelectedPillars, setPromptSelectedPillars] = useState<MBPillar[]>([
    'scams_and_frauds',
    'market_crashes',
    'corporate_wars',
    'middle_class_money',
    'india_finance',
  ]);
  const [promptRuntimeMin, setPromptRuntimeMin] = useState<'5' | '8' | '10'>('10');
  const [promptLanguage, setPromptLanguage] = useState<'hi' | 'hinglish'>('hi');
  const [promptExpanded, setPromptExpanded] = useState<boolean>(true);
  const [promptCopied, setPromptCopied] = useState<boolean>(false);

  const togglePromptPillar = (p: MBPillar) => {
    setPromptSelectedPillars((prev) =>
      prev.includes(p) ? prev.filter((item) => item !== p) : [...prev, p]
    );
  };

  const generatedAiPrompt = useMemo(() => {
    const count = Math.max(1, Math.min(500, Number.isFinite(promptStoryCount) ? Math.round(promptStoryCount) : 10));
    const chosenPillars = promptSelectedPillars.length > 0 ? promptSelectedPillars : ALL_PILLARS;
    const categoriesFormatted = chosenPillars
      .map((p) => `"${p}" (${MB_PILLAR_LABELS[p]})`)
      .join(', ');
    const runtimeRule =
      promptRuntimeMin === '5'
        ? '5-6 minutes (~14-16 scenes, ~700-850 spoken words, maxBrollReuse=2)'
        : promptRuntimeMin === '8'
          ? '7-9 minutes (~18-22 scenes, ~950-1,250 spoken words, maxBrollReuse=2, maxCanvasReuse=3)'
          : '10-12 minutes (~24-28 scenes, ~1,300-1,650 spoken words, maxBrollReuse=2, maxCanvasReuse=3)';
    const langRule =
      promptLanguage === 'hi'
        ? 'Natural investigative Hindi in Devanagari (narrationDevanagari + onScreenCaption), with natural Hinglish mirrors in narrationHinglish & titleHinglish.'
        : 'Conversational Indian Hinglish in Roman script (language: "hinglish"), with Devanagari backups in narrationDevanagari.';

    return [
      `You are a senior financial documentary researcher, Hindi scriptwriter, and visual timeline architect for the YouTube channel "Finance ki files".`,
      ``,
      `TASK:`,
      `Take the attached "financial_documentary_multi_story_demo.json" (Schema v2.0) as the exact structural reference.`,
      `1. COMPLETELY REMOVE all existing demo stories inside "stories" (delete the Lehman Brothers 2008 and 1992 Dalal Street demo stories — do NOT keep any old demo stories).`,
      `2. Generate EXACTLY ${count} brand-new, historically and financially accurate stories inside "stories" (zero duplicate topics, zero repeated titles).`,
      `3. Distribute those ${count} stories evenly across ONLY these selected categories ("documentary.pillar" must use these exact IDs): ${categoriesFormatted}.`,
      `4. Target per-video length: ${runtimeRule}.`,
      `5. Language style: ${langRule}`,
      ``,
      `SCHEMA v2.0 CONTRACT (FOLLOW STRICTLY):`,
      `- Root JSON object: { "schemaVersion": "2.0", "note": "Custom ${count}-story batch", "stories": [ ...exact ${count} items... ] }`,
      `- Each story MUST include top-level: "hookMode" ("replace_scene_1"), "selectedHookIndex" (0), "audioBed" (targetLoudnessLufs -14, bgmDbUnderVoice -19, moodArcs), "assetBudgetPolicy" ({ "targetAvgBeatSec": 4.0, "distinctAssetRatio": 0.6, "maxBrollReuse": 2, "maxCanvasReuse": 3, "minReuseGapRatio": 0.2 }), "visualStyleAnchor" (consistent 35mm film aesthetic + strictly zero text), "documentary", "hooks" (2-3 distinct mood hooks), and "scenes".`,
      `- Inside "documentary": include "title", "titleHinglish", "epic" ("empires" | "crises" | "india"), "pillar" (exact ID from selected categories), "language" ("${promptLanguage}"), "yearTag", "sourceType" ("public_filing" | "regulatory_archive" | "financial_history"), "sourceRef" (real primary citation), "themeId" ("wallstreet_obsidian" | "bullion_amber" | "crisis_crimson" | "reserve_emerald" | "dalal_indigo" | "archive_slate"), "aspectRatio": "16:9", "hookMood", "summary", "characters", "conceptBreakdownHi", "conceptBreakdownHinglish", "realFacts" (3-5 verified facts), "thumbnailConcept" (imagePrompt MUST end with "strictly zero text, no words, no letters, no numbers, no logos."), "ctaLoopLine", "ctaLoopLineHinglish", "hashtags", "youtubeTags", "chapters", and "compliance".`,
      `- Inside each scene: include "actId", "beatIntent" ("SHOCK" | "MATH" | "COMPARE" | "MISTAKE" | "STORY" | "CTA"), "label", "role" ("hook" | "setup" | "mystery" | "reveal" | "twist" | "cta"), "narrationDevanagari", "narrationHinglish", "onScreenCaption" (max 7-8 clean words), "onScreenCaptionHinglish", "captionHighlightWords" (1-3 impactful content words, never single-letter particles), "visualCue", "characters", "imagePrompt", "secondaryImagePrompt", "audioCues" ({ "bgmMood", "sfxTriggers" }), "overlays" ("lowerThirds" / "dataGraphic" where helpful), AND "shots" array.`,
      ``,
      `TWO-LAYER PACING & ANTI-REPETITION RULES FOR "scenes[].shots[]":`,
      `- Break every scene into 4-6 short visual beats inside "shots[]" with "targetDurationSec" between 3.0 and 5.0 seconds (never above 8.5s single hold).`,
      `- Maintain ~55-65% distinct assets across the whole episode; zero back-to-back repeats.`,
      `- Use "assetType": "broll_ai" for unique cinematic scenes ("reusePolicy": "once" or "cap_2_cross_act" with >=20% runtime gap) and put a fresh prompt ending in ", strictly zero text, no words, no letters, no logos.".`,
      `- Use SVG canvas beats ("ledger_canvas", "data_card", "comparison_card") whenever explaining numbers, timelines, ratios, or losses. Do NOT write AI image prompts on SVG beats; if reusing a canvas via "reuseGroupId" (max 2-3x), you MUST provide a distinct "onScreenDelta" explaining the changed highlight/figure.`,
      `- Use "assetType": "signature_anchor" ("reusePolicy": "once_callback") at most once near the payoff/CTA scene with "assetRef" matching the opening callback premise.`,
      ``,
      `OUTPUT REQUIREMENT:`,
      `Return ONLY valid, raw UTF-8 JSON matching this schema (no markdown \`\`\` fences, no commentary, no placeholders like "...", no unverified facts). Ensure JSON parses cleanly and contains all ${count} complete stories ready for immediate upload.`,
    ].join('\n');
  }, [promptStoryCount, promptSelectedPillars, promptRuntimeMin, promptLanguage]);

  const handleCopyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(generatedAiPrompt);
      setPromptCopied(true);
      window.setTimeout(() => setPromptCopied(false), 2000);
    } catch {
      // Fallback via textarea selection
      const ta = document.createElement('textarea');
      ta.value = generatedAiPrompt;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      setPromptCopied(true);
      window.setTimeout(() => setPromptCopied(false), 2000);
    }
  };

  const parsedResult = useMemo<{ preview: DocumentaryImportPreview | null; error: string | null }>(() => {
    if (!rawText.trim()) return { preview: null, error: null };
    try {
      const preview = parseDocumentaryImportInput(rawText, {
        formatHint,
        fallbackTitle: fallbackTitle.trim() || undefined,
        fallbackEpic,
        fallbackPillar,
        fallbackLanguage,
        fallbackAspectRatio,
      });
      return { preview, error: null };
    } catch (err) {
      return {
        preview: null,
        error: err instanceof Error ? err.message : 'Unable to parse file content.',
      };
    }
  }, [rawText, formatHint, fallbackTitle, fallbackEpic, fallbackPillar, fallbackLanguage, fallbackAspectRatio]);

  const commitMut = useMutation({
    mutationFn: () =>
      apiFetch<{
        importedScripts: MBScriptRecord[];
        importedStories: MBStoryRecord[];
        importedHooksCount: number;
      }>('/mb/import/commit', {
        method: 'POST',
        body: JSON.stringify({
          rawText,
          formatHint,
          fallbackTitle: fallbackTitle.trim() || undefined,
          fallbackEpic,
          fallbackPillar,
          fallbackLanguage,
          fallbackAspectRatio,
          saveToStudio,
          saveToVault,
          saveHooksToLibrary,
        }),
      }),
    onSuccess: (res) => {
      setErrorMsg(null);
      onImported({ ...res, autoGenerateImages: Boolean(autoGenerateImages && saveToStudio && res.importedScripts.length > 0) });
      setRawText('');
      setFileName(null);
      onClose();
    },
    onError: (err) => {
      setErrorMsg(err instanceof Error ? err.message : 'Import failed.');
    },
  });

  if (!open) return null;

  const triggerLocalDownload = (name: string, content: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1200);
  };

  const downloadServerDemo = async (kind: 'json' | 'csv' | 'hooks-csv') => {
    try {
      if (kind === 'json') {
        await downloadAuthenticatedFile('/mb/import/demo/json', 'financial_documentary_multi_story_demo.json');
      } else if (kind === 'csv') {
        await downloadAuthenticatedFile('/mb/import/demo/csv', 'financial_documentary_demo_10min.csv');
      } else {
        await downloadAuthenticatedFile('/mb/import/demo/hooks-csv', 'financial_hooks_demo.csv');
      }
    } catch {
      if (kind === 'json') {
        triggerLocalDownload('financial_documentary_multi_story_demo.json', buildDemoJsonPackage(), 'application/json;charset=utf-8');
      } else if (kind === 'csv') {
        triggerLocalDownload('financial_documentary_demo_10min.csv', buildDemoUnifiedCsv(), 'text/csv;charset=utf-8');
      } else {
        triggerLocalDownload('financial_hooks_demo.csv', buildDemoHooksCsv(), 'text/csv;charset=utf-8');
      }
    }
  };

  const handleFile = async (file: File) => {
    setErrorMsg(null);
    if (file.size > 25 * 1024 * 1024) {
      setErrorMsg('File size exceeds 25 MB limit.');
      return;
    }
    const text = await file.text();
    const lower = file.name.toLowerCase();
    if (lower.endsWith('.json')) setFormatHint('json');
    else if (lower.endsWith('.csv')) setFormatHint('csv');
    else setFormatHint('auto');
    setFileName(file.name);
    setRawText(text);
  };

  const loadSampleIntoPreview = (kind: 'json' | 'csv' | 'hooks-csv') => {
    setErrorMsg(null);
    if (kind === 'json') {
      setFormatHint('json');
      setFileName('financial_documentary_multi_story_demo.json');
      setRawText(buildDemoJsonPackage());
    } else if (kind === 'csv') {
      setFormatHint('csv');
      setFileName('financial_documentary_demo_10min.csv');
      setRawText(buildDemoUnifiedCsv());
    } else {
      setFormatHint('csv');
      setFileName('financial_hooks_demo.csv');
      setRawText(buildDemoHooksCsv());
    }
  };

  const preview = parsedResult.preview;
  const emptyScripts = preview ? preview.scripts.filter((s) => s.sceneCount === 0) : [];
  const hasEmptySceneError = Boolean((saveToStudio || saveToVault) && emptyScripts.length > 0);
  const blockingIssues = preview
    ? preview.issues.filter(
        (issue) =>
          issue.severity === 'error' &&
          (saveToStudio ||
            saveToVault ||
            issue.code === 'batch_size_exceeded' ||
            issue.code === 'invalid_story_object')
      )
    : [];
  const warningIssues = preview ? preview.issues.filter((issue) => issue.severity === 'warning') : [];
  const hasBlockingValidationError = blockingIssues.length > 0;
  const totalPrompts = preview ? preview.scripts.reduce((acc, s) => acc + (s.promptCount || 0), 0) : 0;
  const effectiveError =
    errorMsg ||
    parsedResult.error ||
    (hasBlockingValidationError
      ? `Import blocked by ${blockingIssues.length} validation error(s). Fix the highlighted issues before importing.`
      : hasEmptySceneError
        ? `Cannot import script(s) with 0 scenes: ${emptyScripts.map((s) => `"${s.title}"`).join(', ')}. Add at least 1 scene per script before importing.`
        : null);
  const hasImportableContent = Boolean(
    preview &&
      !hasEmptySceneError &&
      !hasBlockingValidationError &&
      (preview.scripts.length > 0 || preview.standaloneHooks.length > 0)
  );
  const hasDestinationSelected =
    (preview?.scripts.length ? saveToStudio || saveToVault || saveHooksToLibrary : saveHooksToLibrary);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 overflow-y-auto">
      <div className="w-full max-w-4xl bg-white rounded-2xl border border-[#E2E6EC] shadow-2xl overflow-hidden my-4">
        {/* Header */}
        <div className="bg-[#0F172A] text-white px-6 py-4 flex items-center justify-between gap-4">
          <div className="space-y-0.5">
            <div className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#D4A754]">
              JSON & CSV Production Importer
            </div>
            <h2 className="font-display text-lg font-semibold">
              Upload Scripts, Scenes, Hooks & Metadata — or Download 10-Min Demo
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800"
            aria-label="Close importer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-6 space-y-5 max-h-[82vh] overflow-y-auto">
          {/* 1. Download Demo Templates Strip */}
          <div className="rounded-xl bg-[#F8FAFC] border border-[#E2E6EC] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs font-bold text-[#0F172A]">1. Download Ready-to-Use Demo Templates (Multi-Story Batch)</div>
                <p className="text-[11px] text-[#64748B]">
                  Multi-Story JSON includes 2 full Hindi + Hinglish documentaries inside a <code className="font-mono text-[#0F172A]">"stories"</code> array — add 1, 10, or 100 stories and upload cleanly.
                </p>
              </div>
              <button
                type="button"
                onClick={() => loadSampleIntoPreview(defaultScope === 'hooks' ? 'hooks-csv' : 'json')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#FFFDF7] border border-[#D4A754]/60 text-[11px] font-semibold text-[#8A6114] hover:bg-[#FEF9E7]"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>Test Multi-Story Demo in Preview</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <button
                type="button"
                onClick={() => void downloadServerDemo('json')}
                className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg bg-white border border-[#E2E6EC] hover:border-[#0F172A] text-left transition-colors"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <FileCode2 className="h-4 w-4 text-[#B8862D] shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[#0F172A] truncate">Demo Multi-Story (.json v2.0)</div>
                    <div className="text-[10px] text-[#64748B] truncate">2 Stories · Overlays, SFX & Chapters</div>
                  </div>
                </div>
                <Download className="h-3.5 w-3.5 text-[#475569] shrink-0" />
              </button>

              <button
                type="button"
                onClick={() => void downloadServerDemo('csv')}
                className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg bg-white border border-[#E2E6EC] hover:border-[#0F172A] text-left transition-colors"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <FileSpreadsheet className="h-4 w-4 text-emerald-700 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[#0F172A] truncate">Demo Script + Hooks (.csv)</div>
                    <div className="text-[10px] text-[#64748B] truncate">Excel / Google Sheets UTF-8 BOM</div>
                  </div>
                </div>
                <Download className="h-3.5 w-3.5 text-[#475569] shrink-0" />
              </button>

              <button
                type="button"
                onClick={() => void downloadServerDemo('hooks-csv')}
                className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg bg-white border border-[#E2E6EC] hover:border-[#0F172A] text-left transition-colors"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <FileSpreadsheet className="h-4 w-4 text-indigo-700 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[#0F172A] truncate">Demo Hooks Only (.csv)</div>
                    <div className="text-[10px] text-[#64748B] truncate">6 Moods · Hindi + Hinglish Hooks</div>
                  </div>
                </div>
                <Download className="h-3.5 w-3.5 text-[#475569] shrink-0" />
              </button>
            </div>
          </div>

          {/* 2. AI Story Batch Prompt Builder */}
          <div className="rounded-xl bg-[#FFFDF7] border border-[#D4A754]/60 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-start gap-2">
                <Wand2 className="h-4 w-4 text-[#B8862D] shrink-0 mt-0.5" />
                <div>
                  <div className="text-xs font-bold text-[#0F172A]">
                    2. AI Agent Prompt Builder (Replace Demo Stories With New Batch)
                  </div>
                  <p className="text-[11px] text-[#64748B]">
                    Set your manual story count & categories, copy this prompt with your downloaded v2.0 Demo JSON into any AI agent to delete the old demo stories and generate your custom batch.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPromptExpanded((v) => !v)}
                  className="px-2.5 py-1 rounded-lg bg-white border border-[#E2E6EC] text-[11px] font-semibold text-[#475569] hover:text-[#0F172A]"
                >
                  {promptExpanded ? 'Hide Prompt' : 'Show Prompt'}
                </button>
                <button
                  type="button"
                  onClick={() => void handleCopyPrompt()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0F172A] hover:bg-[#1E293B] text-white text-[11px] font-bold transition-colors"
                >
                  {promptCopied ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                      <span>Copied AI Prompt</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5 text-[#D4A754]" />
                      <span>Copy Best AI Prompt</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Manual Controls Row: Stories Count, Runtime, Language */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#475569]">
                  Stories Count (Manual)
                </span>
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    min={1}
                    max={500}
                    value={promptStoryCount}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setPromptStoryCount(Number.isFinite(val) ? Math.max(1, Math.min(500, val)) : 1);
                    }}
                    className="w-20 px-2.5 py-1.5 rounded-lg bg-white border border-[#CBD5E1] text-xs font-bold text-[#0F172A] tabular-nums"
                  />
                  <div className="flex flex-wrap gap-1">
                    {[5, 10, 25, 50, 100].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setPromptStoryCount(preset)}
                        className={`px-2 py-1 rounded text-[10px] font-semibold border transition-colors ${
                          promptStoryCount === preset
                            ? 'bg-[#0F172A] text-[#D4A754] border-[#0F172A]'
                            : 'bg-white text-[#475569] border-[#E2E6EC] hover:border-[#94A3B8]'
                        }`}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <label className="space-y-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#475569]">
                  Target Runtime / Video
                </span>
                <select
                  value={promptRuntimeMin}
                  onChange={(e) => setPromptRuntimeMin(e.target.value as '5' | '8' | '10')}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-[#CBD5E1] text-xs font-medium text-[#0F172A]"
                >
                  <option value="5">5–6 min (~14–16 scenes)</option>
                  <option value="8">7–9 min (~18–22 scenes)</option>
                  <option value="10">10–12 min (~24–28 scenes)</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#475569]">
                  Script Language
                </span>
                <select
                  value={promptLanguage}
                  onChange={(e) => setPromptLanguage(e.target.value as 'hi' | 'hinglish')}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-[#CBD5E1] text-xs font-medium text-[#0F172A]"
                >
                  <option value="hi">Hindi (Devanagari + Hinglish sync)</option>
                  <option value="hinglish">Hinglish (Roman Hindi primary)</option>
                </select>
              </label>
            </div>

            {/* Categories Selector */}
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#475569]">
                  Categories To Generate ({promptSelectedPillars.length === 0 ? 'All 15 fallback' : `${promptSelectedPillars.length} selected`})
                </span>
                <div className="flex items-center gap-2 text-[10px] font-semibold">
                  <button
                    type="button"
                    onClick={() => setPromptSelectedPillars([...ALL_PILLARS])}
                    className="text-[#8A6114] hover:underline"
                  >
                    Select All 15
                  </button>
                  <span className="text-[#CBD5E1]">|</span>
                  <button
                    type="button"
                    onClick={() =>
                      setPromptSelectedPillars([
                        'scams_and_frauds',
                        'market_crashes',
                        'corporate_wars',
                        'middle_class_money',
                        'india_finance',
                      ])
                    }
                    className="text-[#475569] hover:underline"
                  >
                    Top 5 Mix
                  </button>
                  <span className="text-[#CBD5E1]">|</span>
                  <button
                    type="button"
                    onClick={() => setPromptSelectedPillars([])}
                    className="text-[#64748B] hover:underline"
                  >
                    Clear
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {ALL_PILLARS.map((pillarId) => {
                  const selected = promptSelectedPillars.includes(pillarId);
                  return (
                    <button
                      key={pillarId}
                      type="button"
                      onClick={() => togglePromptPillar(pillarId)}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-medium border transition-colors ${
                        selected
                          ? 'bg-[#0F172A] text-[#FDE68A] border-[#0F172A]'
                          : 'bg-white text-[#475569] border-[#E2E6EC] hover:border-[#94A3B8]'
                      }`}
                    >
                      {MB_PILLAR_LABELS[pillarId]}
                    </button>
                  );
                })}
              </div>
            </div>

            {promptExpanded && (
              <textarea
                readOnly
                value={generatedAiPrompt}
                rows={7}
                onFocus={(e) => e.currentTarget.select()}
                className="w-full rounded-lg border border-[#E2D3A8] bg-white p-3 font-mono text-[11px] leading-relaxed text-[#1E293B] focus:outline-none focus:border-[#B8862D]"
              />
            )}
          </div>

          {/* 3. Upload or Paste */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-bold text-[#0F172A]">3. Upload File or Paste JSON / CSV</div>
              <div className="inline-flex rounded-lg border border-[#E2E6EC] bg-[#F6F7F9] p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setInputMode('upload')}
                  className={`px-3 py-1 rounded-md font-semibold ${
                    inputMode === 'upload' ? 'bg-[#0F172A] text-white' : 'text-[#475569]'
                  }`}
                >
                  Upload File
                </button>
                <button
                  type="button"
                  onClick={() => setInputMode('paste')}
                  className={`px-3 py-1 rounded-md font-semibold ${
                    inputMode === 'paste' ? 'bg-[#0F172A] text-white' : 'text-[#475569]'
                  }`}
                >
                  Paste JSON / CSV
                </button>
              </div>
            </div>

            {inputMode === 'upload' ? (
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragActive(true);
                }}
                onDragLeave={() => setDragActive(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragActive(false);
                  const f = e.dataTransfer.files?.[0];
                  if (f) void handleFile(f);
                }}
                className={`rounded-xl border-2 border-dashed p-6 text-center transition-colors ${
                  dragActive
                    ? 'border-[#B8862D] bg-[#FFFDF7]'
                    : 'border-[#CBD5E1] bg-[#F8FAFC] hover:border-[#94A3B8]'
                }`}
              >
                <FileUp className="h-7 w-7 text-[#64748B] mx-auto mb-2" />
                <div className="text-xs font-semibold text-[#0F172A]">
                  {fileName ? `Loaded: ${fileName}` : 'Drop your .json or .csv file here'}
                </div>
                <p className="text-[11px] text-[#64748B] mt-1">
                  Supports Multi-Story Batch JSON ({"{\"stories\": [...]}"}), Single Story JSON, Unified CSV, Scene CSV (with optional image_a & image_b), or Hooks CSV (up to 25 MB).
                </p>
                <div className="mt-3 flex items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0F172A] text-white text-xs font-semibold hover:bg-[#1E293B]"
                  >
                    <Upload className="h-3.5 w-3.5 text-[#D4A754]" />
                    <span>Choose .JSON or .CSV</span>
                  </button>
                  {rawText && (
                    <button
                      type="button"
                      onClick={() => {
                        setRawText('');
                        setFileName(null);
                        setErrorMsg(null);
                        if (fileInputRef.current) fileInputRef.current.value = '';
                      }}
                      className="px-3 py-2 rounded-lg bg-white border border-[#E2E6EC] text-xs font-medium text-[#475569]"
                    >
                      Clear
                    </button>
                  )}
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,.csv,application/json,text/csv"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleFile(f);
                  }}
                />
              </div>
            ) : (
              <textarea
                value={rawText}
                onChange={(e) => {
                  setFileName(null);
                  setErrorMsg(null);
                  setRawText(e.target.value);
                }}
                rows={7}
                placeholder='Paste JSON (e.g. {"documentary": {...}, "hooks": [...], "scenes": [...]}) or CSV rows here...'
                className="w-full rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] p-3 font-mono text-[11px] text-[#0F172A] focus:outline-none focus:border-[#B8862D]"
              />
            )}
          </div>

          {/* Fallback / Defaults */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
            <label className="space-y-1">
              <span className="text-[10px] font-semibold text-[#475569]">Format</span>
              <select
                value={formatHint}
                onChange={(e) => setFormatHint(e.target.value as 'auto' | ImportFormat)}
                className="w-full px-2.5 py-1.5 rounded-lg bg-[#F6F7F9] border border-[#E2E6EC] text-xs text-[#0F172A]"
              >
                <option value="auto">Auto-detect</option>
                <option value="json">JSON</option>
                <option value="csv">CSV</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-[10px] font-semibold text-[#475569]">Default Language</span>
              <select
                value={fallbackLanguage}
                onChange={(e) => setFallbackLanguage(e.target.value as 'hi' | 'hinglish')}
                className="w-full px-2.5 py-1.5 rounded-lg bg-[#F6F7F9] border border-[#E2E6EC] text-xs text-[#0F172A]"
              >
                <option value="hi">Hindi (Devanagari)</option>
                <option value="hinglish">Hinglish (Roman)</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-[10px] font-semibold text-[#475569]">Fallback Series</span>
              <select
                value={fallbackEpic}
                onChange={(e) => setFallbackEpic(e.target.value as MBEpic)}
                className="w-full px-2.5 py-1.5 rounded-lg bg-[#F6F7F9] border border-[#E2E6EC] text-xs text-[#0F172A]"
              >
                {(Object.keys(MB_EPIC_LABELS) as MBEpic[]).map((ep) => (
                  <option key={ep} value={ep}>
                    {MB_EPIC_LABELS[ep]}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-[10px] font-semibold text-[#475569]">Fallback Category</span>
              <select
                value={fallbackPillar}
                onChange={(e) => setFallbackPillar(e.target.value as MBPillar)}
                className="w-full px-2.5 py-1.5 rounded-lg bg-[#F6F7F9] border border-[#E2E6EC] text-xs text-[#0F172A]"
              >
                {ALL_PILLARS.map((p) => (
                  <option key={p} value={p}>
                    {MB_PILLAR_LABELS[p]}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-[10px] font-semibold text-[#475569]">Video Format</span>
              <select
                value={fallbackAspectRatio}
                onChange={(e) => setFallbackAspectRatio(e.target.value as '16:9' | '9:16')}
                className="w-full px-2.5 py-1.5 rounded-lg bg-[#F6F7F9] border border-[#E2E6EC] text-xs text-[#0F172A]"
              >
                <option value="16:9">16:9 YouTube</option>
                <option value="9:16">9:16 Short / Reel</option>
              </select>
            </label>
          </div>

          {/* Validation Error */}
          {effectiveError && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-900 flex items-start gap-2">
              <AlertTriangle className="h-4 w-4 text-red-600 shrink-0 mt-0.5" />
              <span>{effectiveError}</span>
            </div>
          )}

          {/* 3. Live Validation & Preview */}
          {preview && (
            <div className="rounded-xl border border-[#E2E6EC] bg-white p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E6EC] pb-3">
                <div className="flex items-center gap-2">
                  {hasBlockingValidationError ? (
                    <AlertTriangle className="h-4 w-4 text-red-600" />
                  ) : (
                    <CheckCircle2 className="h-4 w-4 text-emerald-700" />
                  )}
                  <span className="text-xs font-bold text-[#0F172A]">
                    {hasBlockingValidationError ? 'Validation Failed' : 'Validated'}: {LAYOUT_LABELS[preview.detectedLayout]}
                  </span>
                </div>
                <div className="text-[11px] font-semibold text-[#475569] tabular-nums">
                  {preview.scripts.length} script(s) · {preview.totalWords} words · ~{preview.totalEstimatedMinutes} min
                  {totalPrompts > 0 ? ` · ${totalPrompts} image prompts` : ''}
                  {preview.standaloneHooks.length > 0 ? ` · ${preview.standaloneHooks.length} standalone hooks` : ''}
                  {preview.duplicateTitlesInBatch > 0 ? ` · ${preview.duplicateTitlesInBatch} duplicate title(s)` : ''}
                </div>
              </div>

              {blockingIssues.length > 0 && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-[11px] text-red-900 space-y-1 max-h-[160px] overflow-y-auto">
                  <div className="font-bold text-red-950">
                    {blockingIssues.length} Blocking Error{blockingIssues.length === 1 ? '' : 's'}
                  </div>
                  {blockingIssues.slice(0, 20).map((issue, i) => (
                    <div key={`${issue.code}-${i}`} className="flex items-start gap-1.5">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5 text-red-600" />
                      <span>{issue.message}</span>
                    </div>
                  ))}
                  {blockingIssues.length > 20 && (
                    <div className="font-semibold text-red-800 pt-0.5">
                      + {blockingIssues.length - 20} more error(s) not shown
                    </div>
                  )}
                </div>
              )}

              {(warningIssues.length > 0 || preview.warnings.length > 0) && (
                <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-900 space-y-1 max-h-[160px] overflow-y-auto">
                  {(() => {
                    const warnMessages =
                      warningIssues.length > 0
                        ? warningIssues.map((issue) => issue.message)
                        : preview.warnings;
                    return (
                      <>
                        {warnMessages.slice(0, 20).map((w, i) => (
                          <div key={i} className="flex items-start gap-1.5">
                            <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5 text-amber-700" />
                            <span>{w}</span>
                          </div>
                        ))}
                        {warnMessages.length > 20 && (
                          <div className="font-semibold text-amber-800 pt-0.5">
                            + {warnMessages.length - 20} more warning(s) not shown
                          </div>
                        )}
                      </>
                    );
                  })()}
                </div>
              )}

              {preview.scripts.length > 0 && (
                <div className="space-y-2.5 max-h-[220px] overflow-y-auto pr-1">
                  {preview.scripts.map((sc, i) => (
                    <div key={i} className="rounded-lg bg-[#F8FAFC] border border-[#E2E6EC] p-3 space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-xs font-bold text-[#0F172A]">{sc.title}</div>
                        <span className="text-[11px] font-mono text-[#B8862D] tabular-nums">
                          {sc.sceneCount} scenes · {sc.promptCount || 0} prompts{sc.hasThumbnailPrompt ? ' + thumb prompt' : ''} · {sc.hookCount} hooks · ~{sc.estimatedMinutes} min ({sc.wordCount}w)
                        </span>
                      </div>
                      <div className="text-[11px] text-[#475569]">
                        {MB_EPIC_LABELS[sc.epic]} · {MB_PILLAR_LABELS[sc.pillar]} ·{' '}
                        {sc.language === 'hi' ? 'Hindi Devanagari' : 'Hinglish'} · {sc.aspectRatio}
                      </div>
                      {sc.blueprint.scenes[0] && (
                        <div className="text-[11px] text-[#334155] bg-white rounded border border-[#E2E6EC] px-2.5 py-1.5 line-clamp-2">
                          <span className="font-semibold text-[#0F172A]">Scene 1:</span>{' '}
                          {sc.blueprint.scenes[0].narrationDevanagari || sc.blueprint.scenes[0].narrationLine}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {preview.standaloneHooks.length > 0 && (
                <div className="space-y-1.5 max-h-[160px] overflow-y-auto pr-1">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[#475569]">
                    Standalone Hooks ({preview.standaloneHooks.length})
                  </div>
                  {preview.standaloneHooks.slice(0, 6).map((hk, i) => (
                    <div key={i} className="rounded-lg bg-[#F8FAFC] border border-[#E2E6EC] px-3 py-2 text-[11px]">
                      <span className="font-bold text-[#B8862D]">
                        {MB_HOOK_MOOD_META[hk.mood]?.label || hk.mood}:
                      </span>{' '}
                      <span className="text-[#0F172A]">{hk.spokenDevanagari || hk.spokenHinglish}</span>
                    </div>
                  ))}
                </div>
              )}

              {/* Destination & Image Processing Checkboxes */}
              <div className="space-y-3 pt-2 border-t border-[#E2E6EC] text-xs">
                <div className="flex flex-wrap items-center gap-4">
                  {preview.scripts.length > 0 && (
                    <>
                      <label className="inline-flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={saveToStudio}
                          onChange={(e) => setSaveToStudio(e.target.checked)}
                          className="rounded border-[#CBD5E1]"
                        />
                        <span className="font-medium text-[#0F172A]">Load into Script & Video Studio</span>
                      </label>
                      <label className="inline-flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={saveToVault}
                          onChange={(e) => setSaveToVault(e.target.checked)}
                          className="rounded border-[#CBD5E1]"
                        />
                        <span className="font-medium text-[#0F172A]">Save to Pick Story Library</span>
                      </label>
                    </>
                  )}
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={saveHooksToLibrary}
                      onChange={(e) => setSaveHooksToLibrary(e.target.checked)}
                      className="rounded border-[#CBD5E1]"
                    />
                    <span className="font-medium text-[#0F172A]">Import Hooks into Hooks Library</span>
                  </label>
                </div>

                {preview.scripts.length > 0 && saveToStudio && (
                  <label className="flex items-start gap-2.5 p-3 rounded-lg bg-[#FFFDF7] border border-[#D4A754]/50 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={autoGenerateImages}
                      onChange={(e) => setAutoGenerateImages(e.target.checked)}
                      className="mt-0.5 rounded border-[#CBD5E1]"
                    />
                    <div className="space-y-0.5">
                      <span className="font-bold text-[#0F172A]">
                        Process & Generate Scene Images (Kaggle GPU API) right after import
                      </span>
                      <p className="text-[11px] text-[#64748B]">
                        Generates PNG images via Kaggle GPU for each AI B-roll beat (<code className="font-mono text-[#0F172A]">broll_ai</code> / legacy Shot A & Shot B prompts), automatically skips SVG-rendered <code className="font-mono text-[#0F172A]">ledger_canvas</code>, <code className="font-mono text-[#0F172A]">data_card</code>, and <code className="font-mono text-[#0F172A]">comparison_card</code> beats, and attaches them directly before rendering. Configure your Kaggle Gradio URL in Settings → Voice & Image Keys.
                      </p>
                    </div>
                  </label>
                )}
              </div>
            </div>
          )}

          {/* Optional title override for minimal Scene CSVs */}
          {preview?.detectedLayout === 'csv_scenes' && (
            <label className="block space-y-1">
              <span className="text-[11px] font-semibold text-[#475569]">Override Documentary Title (optional)</span>
              <input
                type="text"
                value={fallbackTitle}
                onChange={(e) => setFallbackTitle(e.target.value)}
                placeholder="Enter documentary title if not set inside CSV..."
                className="w-full px-3 py-2 rounded-lg bg-[#F6F7F9] border border-[#E2E6EC] text-xs text-[#0F172A]"
              />
            </label>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 bg-[#F8FAFC] border-t border-[#E2E6EC] flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg bg-white border border-[#E2E6EC] text-xs font-semibold text-[#475569] hover:text-[#0F172A]"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!hasImportableContent || !hasDestinationSelected || commitMut.isPending}
            onClick={() => commitMut.mutate()}
            className="inline-flex items-center gap-2 px-5 py-2 rounded-lg bg-[#0F172A] hover:bg-[#1E293B] text-white text-xs font-bold disabled:opacity-50"
          >
            {commitMut.isPending ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-[#D4A754]" />
            ) : (
              <Upload className="h-3.5 w-3.5 text-[#D4A754]" />
            )}
            <span>{commitMut.isPending ? 'Importing...' : 'Import & Save'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
