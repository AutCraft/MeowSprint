import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Sparkles,
  Link2,
  Download,
  Upload,
  Copy,
  Check,
  ChevronDown,
  ChevronRight,
  Layers,
  AlertCircle,
  CheckCircle2,
  HelpCircle,
  Plus,
  Trash2,
  RotateCcw,
  FileSpreadsheet,
  Clock,
  Wand2,
  RefreshCw,
  FolderKanban,
  ArrowRight,
  SlidersHorizontal,
  ExternalLink,
  Info,
  BookOpen,
  AlertTriangle,
  Search,
  FolderGit2,
  ShieldCheck,
  FileCode2,
  FileUp,
} from 'lucide-react';
import AnimatedCounter from './AnimatedCounter.jsx';
import CustomDropdown from './CustomDropdown.jsx';
import { apiFetch, copyTextToClipboard } from '../utils/auth.js';
import { useI18n } from '../i18n/index.jsx';
import {
  fileToBase64,
  compressImageToBase64,
  parseFigJamCsv,
  extractPdfLocally,
  buildFileExtractSystemPrompt,
  buildFileExtractUserPrompt,
} from '../utils/figJamFileImporter.js';
import {
  TARGET_ROLES,
  CHANGE_TYPES,
  DEFAULT_PROJECT_MAPS,
  estimateTokens,
  buildTeamCalibrationSnippet,
  buildClarifySystemPrompt,
  buildClarifyUserPrompt,
  buildGenerateSystemPrompt,
  buildGenerateUserPrompt,
  parseClarifyResponse,
  parseCardPlannerResponse,
  matchRepoFilesForTasks,
  buildVerifyAgainstCodeSystemPrompt,
  buildVerifyAgainstCodeUserPrompt,
  parseVerifyResponse,
  applyVerificationVerdicts,
  formatPbiMarkdown,
  formatTaskMarkdown,
  formatAllCardsMarkdown,
  buildAzureBoardsCsv,
} from '../utils/cardPlannerPrompts.js';

const STORAGE_MAPS_KEY = 'meowsprint_card_studio_maps_v1';
const STORAGE_ACTIVE_MAP_KEY = 'meowsprint_card_studio_active_map_v1';
const STORAGE_FIGJAM_CACHE_KEY = 'meowsprint_figjam_cache_v1';
const TOKEN_WARNING_THRESHOLD = 25000;

const CHANGE_TYPE_CYCLE = ['reuse', 'modify', 'new', 'verify'];

function getChangeTypeBadgeClass(ct) {
  switch (ct) {
    case 'reuse':
      return 'bg-success-soft text-success-deep border-success/40';
    case 'modify':
      return 'bg-link-bg-soft text-link-deep border-link/30';
    case 'verify':
      return 'bg-warning-soft text-warning-deep border-warning/40';
    case 'new':
    default:
      return 'bg-violet-soft text-violet-deep border-violet/30';
  }
}

function getRoleBadgeClass(role) {
  switch (role) {
    case 'Mobile':
      return 'bg-cyan/15 text-cyan border-cyan/30';
    case 'Frontend':
      return 'bg-link-bg-soft text-link-deep border-link/30';
    case 'Backend':
      return 'bg-violet-soft text-violet-deep border-violet/30';
    case 'QA':
      return 'bg-warning-soft text-warning-deep border-warning/40';
    default:
      return 'bg-canvas-soft-2 text-body border-hairline';
  }
}

function loadSavedProjectMaps() {
  try {
    const raw = localStorage.getItem(STORAGE_MAPS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {
    // ignore
  }
  return DEFAULT_PROJECT_MAPS;
}

export default function CardStudioView({
  config = {},
  selectedTeams = [],
  currentIterationObj = null,
  sprintItems = [],
  pastSprintItems = [],
}) {
  const { t, lang } = useI18n();

  // Primary Step 1: Hybrid FigJam File Importer (PDF / Image / CSV / MD / TXT)
  const [fileImportLoading, setFileImportLoading] = useState(false);
  const [fileImportStatus, setFileImportStatus] = useState('');
  const [fileImportMeta, setFileImportMeta] = useState(null);
  const [fileImportError, setFileImportError] = useState(null);
  const [dragOverFile, setDragOverFile] = useState(false);
  const specFileInputRef = useRef(null);

  // Hidden Optional: FigJam Link Importer (Figma API)
  const [showFigJamLinkImporter, setShowFigJamLinkImporter] = useState(false);
  const [figJamUrl, setFigJamUrl] = useState('');
  const [figmaConfigured, setFigmaConfigured] = useState(true);
  const [figmaAllowlistEnabled, setFigmaAllowlistEnabled] = useState(false);
  const [loadingFigJam, setLoadingFigJam] = useState(false);
  const [figJamMeta, setFigJamMeta] = useState(null);
  const [figJamError, setFigJamError] = useState(null);

  // Input Studio State
  const [planInput, setPlanInput] = useState('');
  const [acceptanceCriteria, setAcceptanceCriteria] = useState('');
  const [figmaDesignUrl, setFigmaDesignUrl] = useState('');
  const [showOptionalFields, setShowOptionalFields] = useState(false);

  // Compact Project Map State (persisted in localStorage + JSON import/export)
  const [projectMaps, setProjectMaps] = useState(loadSavedProjectMaps);
  const [activeMapId, setActiveMapId] = useState(() => {
    try {
      return localStorage.getItem(STORAGE_ACTIVE_MAP_KEY) || 'mobile-app';
    } catch {
      return 'mobile-app';
    }
  });
  const [showProjectMap, setShowProjectMap] = useState(false);
  const [mapNotice, setMapNotice] = useState(null);
  const mapImportInputRef = useRef(null);

  // Azure DevOps Wiki Picker State
  const [showWikiPicker, setShowWikiPicker] = useState(false);
  const [wikis, setWikis] = useState([]);
  const [selectedWikiId, setSelectedWikiId] = useState('');
  const [wikiPages, setWikiPages] = useState([]);
  const [selectedWikiPaths, setSelectedWikiPaths] = useState([]);
  const [wikiSearch, setWikiSearch] = useState('');
  const [loadingWikis, setLoadingWikis] = useState(false);
  const [loadingWikiPages, setLoadingWikiPages] = useState(false);
  const [loadingWikiContent, setLoadingWikiContent] = useState(false);
  const [wikiError, setWikiError] = useState(null);

  // Hidden Advanced: Instant Deterministic Git Repo Structure Picker State
  const [showRepoSummarizer, setShowRepoSummarizer] = useState(false);
  const [repos, setRepos] = useState([]);
  const [selectedRepoId, setSelectedRepoId] = useState('');
  const [loadingRepos, setLoadingRepos] = useState(false);
  const [loadingRepoTree, setLoadingRepoTree] = useState(false);
  const [applyingRepoMap, setApplyingRepoMap] = useState(false);
  const [repoStructure, setRepoStructure] = useState(null); // { sourceRoot, folderCount, totalSourceFiles, techStackLines, modules, docFiles }
  const [selectedRepoModules, setSelectedRepoModules] = useState([]);
  const [selectedRepoDocFiles, setSelectedRepoDocFiles] = useState([]);
  const [repoModuleSearch, setRepoModuleSearch] = useState('');
  const [repoError, setRepoError] = useState(null);

  // Roles & Calibration State
  const [selectedRoles, setSelectedRoles] = useState([
    'Mobile',
    'Frontend',
    'Backend',
    'QA',
  ]);
  const [useTeamCalibration, setUseTeamCalibration] = useState(true);

  // 2-Step AI Execution State
  const [loadingStep, setLoadingStep] = useState(null); // null | 'clarify' | 'generate' | 'verify'
  const [progressMessage, setProgressMessage] = useState('');
  const [aiError, setAiError] = useState(null);
  const [lastRawReply, setLastRawReply] = useState('');
  const [lastAiMeta, setLastAiMeta] = useState(null);
  const [showRawReply, setShowRawReply] = useState(false);
  const [clarifyData, setClarifyData] = useState(null);
  const [showClarifyPanel, setShowClarifyPanel] = useState(true);
  const [result, setResult] = useState(null);
  const [autoVerifyRepo, setAutoVerifyRepo] = useState(true);
  const [verifyTargetRole, setVerifyTargetRole] = useState('ALL');
  const [removedTasks, setRemovedTasks] = useState([]);
  const [showRemovedTasks, setShowRemovedTasks] = useState(true);
  const [verifySummary, setVerifySummary] = useState(null);
  const [roleFilter, setRoleFilter] = useState('ALL');
  const [copiedId, setCopiedId] = useState(null);
  const [csvExported, setCsvExported] = useState(false);

  // Check Figma server status silently on mount
  useEffect(() => {
    let mounted = true;
    apiFetch('/api/figma?action=status')
      .then((data) => {
        if (!mounted || !data) return;
        setFigmaConfigured(Boolean(data.configured));
        setFigmaAllowlistEnabled(Boolean(data.allowlistEnabled));
      })
      .catch(() => {
        // non-blocking
      });
    return () => {
      mounted = false;
    };
  }, []);

  // Persist project maps to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_MAPS_KEY, JSON.stringify(projectMaps));
      localStorage.setItem(STORAGE_ACTIVE_MAP_KEY, activeMapId);
    } catch {
      // ignore
    }
  }, [projectMaps, activeMapId]);

  const activeMap = useMemo(
    () => projectMaps.find((m) => m.id === activeMapId) || projectMaps[0],
    [projectMaps, activeMapId]
  );

  const teamCalibrationText = useMemo(
    () =>
      useTeamCalibration
        ? buildTeamCalibrationSnippet(sprintItems, pastSprintItems)
        : '',
    [useTeamCalibration, sprintItems, pastSprintItems]
  );

  // Silently track estimated tokens in the background; warn only if > 25,000 tokens
  const estimatedInputTokens = useMemo(() => {
    const combined = [
      activeMap?.content || '',
      planInput,
      acceptanceCriteria,
      teamCalibrationText,
      (clarifyData?.questions || [])
        .map((q) => `${q.question} ${q.answer || ''}`)
        .join(' '),
    ].join('\n');
    return estimateTokens(combined) + 380;
  }, [
    activeMap?.content,
    planInput,
    acceptanceCriteria,
    teamCalibrationText,
    clarifyData,
  ]);

  const isContextTooLarge = estimatedInputTokens > TOKEN_WARNING_THRESHOLD;

  const filteredWikiPages = useMemo(() => {
    const q = wikiSearch.trim().toLowerCase();
    if (!q) return wikiPages;
    return wikiPages.filter(
      (p) =>
        p.path.toLowerCase().includes(q) || p.title.toLowerCase().includes(q)
    );
  }, [wikiPages, wikiSearch]);

  const repoOptions = useMemo(
    () =>
      repos.map((r) => ({
        value: r.id,
        label: r.name,
        subtitle: r.defaultBranch ? `branch: ${r.defaultBranch}` : undefined,
      })),
    [repos]
  );

  const filteredRepoModules = useMemo(() => {
    const mods = repoStructure?.modules || [];
    const q = repoModuleSearch.trim().toLowerCase();
    if (!q) return mods;
    return mods.filter((m) => m.label.toLowerCase().includes(q));
  }, [repoStructure?.modules, repoModuleSearch]);

  const fetchRepoStructure = async (repoId) => {
    if (!repoId) return;
    setLoadingRepoTree(true);
    setRepoError(null);
    setRepoStructure(null);
    setSelectedRepoModules([]);
    setSelectedRepoDocFiles([]);
    setRepoModuleSearch('');
    try {
      const data = await apiFetch(
        `/api/repo-map?action=tree&repoId=${encodeURIComponent(repoId)}`
      );
      const mods = Array.isArray(data?.modules) ? data.modules : [];
      const docs = Array.isArray(data?.docFiles) ? data.docFiles : [];
      if (mods.length === 0 && docs.length === 0) {
        setRepoError(t('No source folders or documentation files found in this repository.'));
        return;
      }
      setRepoStructure(data);
      // Pre-select all modules by default; doc files (e.g. README.md) are opt-in independent of folders
      setSelectedRepoModules(mods.map((m) => m.id));
      setVerifyTargetRole(data.detectedRole || 'ALL');
    } catch (err) {
      setRepoError(err.message || t('Unable to load folder structure from the Git repository.'));
    } finally {
      setLoadingRepoTree(false);
    }
  };

  const handleToggleRepoSummarizer = async () => {
    const nextOpen = !showRepoSummarizer;
    setShowRepoSummarizer(nextOpen);
    if (!nextOpen || repos.length > 0) return;

    setLoadingRepos(true);
    setRepoError(null);
    try {
      const data = await apiFetch('/api/repo-map?action=list');
      const list = Array.isArray(data.repos) ? data.repos : [];
      setRepos(list);
      if (list.length > 0) {
        const firstId = list[0].id;
        setSelectedRepoId(firstId);
        await fetchRepoStructure(firstId);
      } else {
        setRepoError(t('No Git repositories found in this project.'));
      }
    } catch (err) {
      setRepoError(err.message || t('Unable to load Git repositories.'));
    } finally {
      setLoadingRepos(false);
    }
  };

  const handleSelectRepoChange = (newRepoId) => {
    setSelectedRepoId(newRepoId);
    fetchRepoStructure(newRepoId);
  };

  const toggleRepoModule = (modId) => {
    setSelectedRepoModules((prev) =>
      prev.includes(modId) ? prev.filter((id) => id !== modId) : [...prev, modId]
    );
  };

  const toggleRepoDocFile = (filePath) => {
    setSelectedRepoDocFiles((prev) =>
      prev.includes(filePath)
        ? prev.filter((p) => p !== filePath)
        : [...prev, filePath]
    );
  };

  const handleApplyRepoStructureToMap = async (mode = 'replace') => {
    if (
      !repoStructure ||
      (selectedRepoModules.length === 0 && selectedRepoDocFiles.length === 0)
    ) {
      return;
    }
    const repoObj = repos.find((r) => r.id === selectedRepoId);
    const repoName = repoObj?.name || 'Repository';

    setApplyingRepoMap(true);
    setRepoError(null);
    try {
      // Optional: fetch selected doc files (e.g. README.md) independent of selected folders
      let docSectionMd = '';
      if (selectedRepoDocFiles.length > 0) {
        const params = new URLSearchParams({
          action: 'file',
          repoId: selectedRepoId,
          paths: selectedRepoDocFiles.join('||'),
        });
        const docRes = await apiFetch(`/api/repo-map?${params.toString()}`);
        if (docRes?.combinedMarkdown) {
          docSectionMd = `## Repo Documentation (${selectedRepoDocFiles.join(', ')})\n\n${docRes.combinedMarkdown}`;
        }
      }

      const chosenMods = (repoStructure.modules || []).filter((m) =>
        selectedRepoModules.includes(m.id)
      );
      const totalFolders = chosenMods.reduce((s, m) => s + m.folderCount, 0);
      const totalFiles = chosenMods.reduce((s, m) => s + m.fileCount, 0);

      const headerLines = [`# ${repoName} Project Structure Map`];
      if (repoStructure.sourceRoot && chosenMods.length > 0) {
        headerLines.push(`> Source Root: \`${repoStructure.sourceRoot}/\``);
      }
      if (repoStructure.techStackLines?.length > 0) {
        headerLines.push(
          '',
          '## Tech Stack & Dependencies',
          ...repoStructure.techStackLines
        );
      }
      if (chosenMods.length > 0) {
        headerLines.push(
          '',
          `## Folder & File Structure (${chosenMods.length} modules · ${totalFolders} folders · ${totalFiles} files)`
        );
      }

      const stripExt = (name) => name.replace(/\.[^.]+$/, '');

      const buildBody = (maxFilesPerFolder, removeExtensions = false) => {
        const body = [];
        for (const mod of chosenMods) {
          body.push('', `### ${mod.label}`);
          const folderEntries =
            Array.isArray(mod.folders) && mod.folders.length > 0
              ? mod.folders
              : (mod.lines || []).map((l) => ({ raw: l }));

          for (const entry of folderEntries) {
            if (entry.raw) {
              body.push(entry.raw);
              continue;
            }
            const files = entry.files || [];
            if (maxFilesPerFolder === 0) {
              body.push(`- ${entry.path} (${files.length} files)`);
            } else {
              const shown = files
                .slice(0, maxFilesPerFolder)
                .map((f) => (removeExtensions ? stripExt(f) : f));
              const more = files.length - shown.length;
              const suffix = more > 0 ? `, +${more} more` : '';
              body.push(`- ${entry.path}: ${shown.join(', ')}${suffix}`);
            }
          }
        }
        return body;
      };

      const MAX_MAP_TOKENS = 15000;
      const docTokens = docSectionMd ? estimateTokens(docSectionMd) : 0;
      const treeBudget = Math.max(2500, MAX_MAP_TOKENS - docTokens);

      const densityLevels = [
        { maxFiles: Infinity, strip: false, label: t('all files') },
        { maxFiles: Infinity, strip: true, label: t('all files (compact names)') },
        { maxFiles: 10, strip: true, label: t('all folders (up to 10 files/folder)') },
        { maxFiles: 6, strip: true, label: t('all folders (up to 6 files/folder)') },
        { maxFiles: 3, strip: true, label: t('all folders (up to 3 files/folder)') },
        { maxFiles: 0, strip: true, label: t('all folders (folder names only)') },
      ];

      let chosenBody = [];
      let chosenLabel = densityLevels[0].label;

      if (chosenMods.length > 0) {
        for (const lvl of densityLevels) {
          const candidateBody = buildBody(lvl.maxFiles, lvl.strip);
          const fullCandidate = [...headerLines, ...candidateBody].join('\n');
          chosenBody = candidateBody;
          chosenLabel = lvl.label;
          if (estimateTokens(fullCandidate) <= treeBudget) {
            break;
          }
        }
      }

      const finalParts = [[...headerLines, ...chosenBody].join('\n').trim()];
      if (docSectionMd) finalParts.push(docSectionMd);
      const finalMd = finalParts.filter(Boolean).join('\n\n').trim();

      if (mode === 'append' && activeMap?.content?.trim()) {
        handleUpdateActiveMapContent(`${activeMap.content.trim()}\n\n${finalMd}`);
      } else {
        handleUpdateActiveMapContent(finalMd);
      }

      const summaryPieces = [];
      if (chosenMods.length > 0) {
        summaryPieces.push(
          t('{{folders}} folders ({{files}} files · {{density}})', {
            folders: totalFolders,
            files: totalFiles,
            density: chosenLabel,
          })
        );
      }
      if (selectedRepoDocFiles.length > 0) {
        summaryPieces.push(
          t('{{count}} doc files', { count: selectedRepoDocFiles.length })
        );
      }

      setMapNotice(
        t('Imported from repo "{{repoName}}" ({{summary}}) into "{{mapName}}".', {
          repoName,
          summary: summaryPieces.join(' + '),
          mapName: activeMap?.name || '',
        })
      );
      setTimeout(() => setMapNotice(null), 5000);
    } catch (err) {
      setRepoError(err.message || t('Unable to import data from the repository.'));
    } finally {
      setApplyingRepoMap(false);
    }
  };

  const handleOpenWikiPicker = async () => {
    const nextOpen = !showWikiPicker;
    setShowWikiPicker(nextOpen);
    if (!nextOpen || wikis.length > 0) return;

    setLoadingWikis(true);
    setWikiError(null);
    try {
      const data = await apiFetch('/api/wiki?action=list');
      const list = Array.isArray(data.wikis) ? data.wikis : [];
      setWikis(list);
      if (list.length > 0) {
        const firstId = list[0].id;
        setSelectedWikiId(firstId);
        await fetchWikiPagesList(firstId);
      } else {
        setWikiError(t('No Azure DevOps Wiki found in this project.'));
      }
    } catch (err) {
      setWikiError(err.message || t('Unable to load Azure Wiki list.'));
    } finally {
      setLoadingWikis(false);
    }
  };

  const fetchWikiPagesList = async (wikiId) => {
    if (!wikiId) return;
    setLoadingWikiPages(true);
    setWikiError(null);
    setSelectedWikiPaths([]);
    try {
      const data = await apiFetch(
        `/api/wiki?action=pages&wikiId=${encodeURIComponent(wikiId)}`
      );
      setWikiPages(Array.isArray(data.pages) ? data.pages : []);
    } catch (err) {
      setWikiPages([]);
      setWikiError(err.message || t('Unable to load wiki pages.'));
    } finally {
      setLoadingWikiPages(false);
    }
  };

  const toggleWikiPath = (pagePath) => {
    setSelectedWikiPaths((prev) =>
      prev.includes(pagePath)
        ? prev.filter((p) => p !== pagePath)
        : [...prev, pagePath]
    );
  };

  const handleImportFromWiki = async (mode = 'replace') => {
    if (!selectedWikiId || selectedWikiPaths.length === 0) return;
    setLoadingWikiContent(true);
    setWikiError(null);
    try {
      const params = new URLSearchParams({
        action: 'content',
        wikiId: selectedWikiId,
        paths: selectedWikiPaths.join('||'),
      });
      const data = await apiFetch(`/api/wiki?${params.toString()}`);
      const md = String(data.combinedMarkdown || '').trim();
      if (!md) {
        setWikiError(t('The selected wiki pages have no content.'));
        return;
      }
      if (mode === 'append' && activeMap?.content?.trim()) {
        handleUpdateActiveMapContent(`${activeMap.content.trim()}\n\n${md}`);
      } else {
        handleUpdateActiveMapContent(md);
      }
      setMapNotice(
        t('Imported {{count}} pages from Azure Wiki into "{{mapName}}".', {
          count: selectedWikiPaths.length,
          mapName: activeMap?.name || '',
        })
      );
      setTimeout(() => setMapNotice(null), 3500);
      setShowWikiPicker(false);
    } catch (err) {
      setWikiError(err.message || t('Unable to fetch content from Azure Wiki.'));
    } finally {
      setLoadingWikiContent(false);
    }
  };

  const handleSpecFileUpload = async (file) => {
    if (!file) return;
    setFileImportLoading(true);
    setFileImportError(null);
    setFileImportMeta(null);

    const fileName = file.name || 'document';
    const lower = fileName.toLowerCase();
    const isPdf = file.type === 'application/pdf' || lower.endsWith('.pdf');
    const isImage =
      file.type.startsWith('image/') ||
      /\.(png|jpg|jpeg|webp)$/i.test(lower);
    const isCsv = file.type === 'text/csv' || lower.endsWith('.csv');
    const isText =
      lower.endsWith('.md') ||
      lower.endsWith('.markdown') ||
      lower.endsWith('.txt');

    try {
      // 1. Instant local CSV (FigJam Export as CSV)
      if (isCsv) {
        setFileImportStatus(t('Parsing FigJam CSV file...'));
        const text = await file.text();
        const md = parseFigJamCsv(text, fileName);
        if (!md) {
          setFileImportError(t('No data found in this CSV file.'));
          return;
        }
        setPlanInput(md);
        setClarifyData(null);
        setFileImportMeta({
          fileName,
          modeLabel: t('FigJam CSV (parsed locally)'),
        });
        return;
      }

      // 2. Instant local Markdown / Text
      if (isText) {
        const text = (await file.text()).trim();
        if (!text) {
          setFileImportError(t('The file is empty.'));
          return;
        }
        setPlanInput(text);
        setClarifyData(null);
        setFileImportMeta({
          fileName,
          modeLabel: t('Text / Markdown'),
        });
        return;
      }

      // 3. Hybrid PDF (Local pdfjs-dist Text Layer + AI Visual/File Flow Reconstruction with automatic local fallback!)
      if (isPdf) {
        setFileImportStatus(t('1/2 Extracting text from PDF (Text Layer)...'));
        const tooBigForRawPdf = file.size > 3 * 1024 * 1024; // Keep well under Vercel Hobby 4.5MB limit
        const localPdf = await extractPdfLocally(file, {
          renderPreviewImage: tooBigForRawPdf,
        });

        // Hybrid Mode (always on): send PDF (or compressed page image if > 3MB) + local text layer to AI!
        setFileImportStatus(t('2/2 AI is reading flows and connectors from PDF...'));
        let attachment = null;
        if (!tooBigForRawPdf) {
          const base64 = await fileToBase64(file);
          attachment = {
            base64,
            mimeType: 'application/pdf',
            name: fileName,
          };
        } else if (localPdf.previewImageAttachment) {
          attachment = localPdf.previewImageAttachment;
        }

        try {
          const aiRes = await apiFetch('/api/ai-chat', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              provider: 'default',
              systemInstruction: buildFileExtractSystemPrompt({ lang }),
              userPrompt: buildFileExtractUserPrompt({
                fileName,
                localPdfText: localPdf.extractedText || '',
                lang,
              }),
              messages: [],
              ...(attachment ? { attachment } : {}),
              reasoningEffort: 'low',
              maxTokens: 8192,
            }),
          });

          let md = String(aiRes.reply || '')
            .replace(/<think>[\s\S]*?<\/think>/gi, '')
            .replace(/<thinking>[\s\S]*?<\/thinking>/gi, '')
            .trim();
          const fence = md.match(/^```(?:markdown|md)?\s*([\s\S]*?)```$/i);
          if (fence && fence[1]) md = fence[1].trim();

          if (md) {
            setPlanInput(md);
            setClarifyData(null);
            setFileImportMeta({
              fileName,
              pages: localPdf.pageCount || 1,
              modeLabel:
                attachment?.mimeType === 'application/pdf'
                  ? t('Hybrid (PDF + Text Layer + AI Flow)')
                  : t('Hybrid (PDF Image + Text Layer + AI Flow)'),
            });
            return;
          }
        } catch (aiPdfErr) {
          // Graceful Hybrid Fallback: if AI gateway rejects raw PDF, fall back seamlessly to local extracted PDF text!
          if (localPdf.ok && localPdf.extractedText) {
            setPlanInput(`# FigJam PDF: ${fileName}\n\n${localPdf.extractedText}`);
            setClarifyData(null);
            setFileImportMeta({
              fileName,
              pages: localPdf.pageCount || 1,
              modeLabel: t('Fallback: Extracted from PDF Text Layer'),
            });
            return;
          }
          throw aiPdfErr;
        }

        if (localPdf.ok && localPdf.extractedText) {
          setPlanInput(`# FigJam PDF: ${fileName}\n\n${localPdf.extractedText}`);
          setClarifyData(null);
          setFileImportMeta({
            fileName,
            pages: localPdf.pageCount || 1,
            modeLabel: t('PDF Text Layer'),
          });
          return;
        }

        setFileImportError(t('Unable to extract content from this PDF file.'));
        return;
      }

      // 4. Image (Export Section as PNG / Screenshot)
      if (isImage) {
        setFileImportStatus(t('Compressing image and reading flow with AI...'));
        const compressed = await compressImageToBase64(file);
        const aiRes = await apiFetch('/api/ai-chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            provider: 'default',
            systemInstruction: buildFileExtractSystemPrompt({ lang }),
            userPrompt: buildFileExtractUserPrompt({ fileName, lang }),
            messages: [],
            attachment: compressed,
            reasoningEffort: 'low',
            maxTokens: 8192,
          }),
        });

        let md = String(aiRes.reply || '')
          .replace(/<think>[\s\S]*?<\/think>/gi, '')
          .replace(/<thinking>[\s\S]*?<\/thinking>/gi, '')
          .trim();
        const fence = md.match(/^```(?:markdown|md)?\s*([\s\S]*?)```$/i);
        if (fence && fence[1]) md = fence[1].trim();

        if (!md) {
          setFileImportError(t('AI could not read details from this image.'));
          return;
        }
        setPlanInput(md);
        setClarifyData(null);
        setFileImportMeta({
          fileName,
          modeLabel: t('AI Image Extraction'),
        });
        return;
      }

      setFileImportError(
        t('Supported file types: .pdf, .png, .jpg, .webp, .csv, .md, and .txt.')
      );
    } catch (err) {
      setFileImportError(
        err?.message || t('An error occurred while reading the file. Please try again.')
      );
    } finally {
      setFileImportLoading(false);
      setFileImportStatus('');
    }
  };

  const handleFetchFigJam = async (forceRefresh = false) => {
    const cleanUrl = figJamUrl.trim();
    if (!cleanUrl) {
      setFigJamError(t('Please paste a FigJam section link before fetching.'));
      return;
    }

    // Check browser localStorage cache first to preserve precious Figma API quota
    if (!forceRefresh) {
      try {
        const rawCache = localStorage.getItem(STORAGE_FIGJAM_CACHE_KEY);
        const cacheMap = rawCache ? JSON.parse(rawCache) : {};
        const hit = cacheMap?.[cleanUrl];
        if (hit && hit.extractedMarkdown) {
          setFigJamMeta({
            fileName: hit.fileName,
            rootName: hit.rootName,
            stats: hit.stats,
            truncated: hit.truncated,
            sourceUrl: hit.sourceUrl || cleanUrl,
            fromCache: true,
          });
          setPlanInput(hit.extractedMarkdown);
          setClarifyData(null);
          setFigJamError(null);
          return;
        }
      } catch {
        // ignore storage errors
      }
    }

    setLoadingFigJam(true);
    setFigJamError(null);
    try {
      const data = await apiFetch('/api/figma', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: cleanUrl, forceRefresh }),
      });

      if (data.configured === false) {
        setFigmaConfigured(false);
        setFigJamError(
          t(
            'FIGMA_ACCESS_TOKEN is not configured in .env / Vercel (you can upload a PDF export or paste text directly below instead).'
          )
        );
        return;
      }

      setFigmaConfigured(true);
      setFigJamMeta({
        fileName: data.fileName,
        rootName: data.rootName,
        stats: data.stats,
        truncated: data.truncated,
        sourceUrl: data.sourceUrl,
        fromCache: Boolean(data.fromCache),
      });
      setPlanInput(data.extractedMarkdown || '');
      setClarifyData(null);

      // Save to browser cache (keep latest 10 sections)
      try {
        const rawCache = localStorage.getItem(STORAGE_FIGJAM_CACHE_KEY);
        const cacheMap = rawCache ? JSON.parse(rawCache) : {};
        cacheMap[cleanUrl] = {
          fileName: data.fileName,
          rootName: data.rootName,
          stats: data.stats,
          truncated: data.truncated,
          sourceUrl: data.sourceUrl,
          extractedMarkdown: data.extractedMarkdown || '',
          savedAt: Date.now(),
        };
        const keys = Object.keys(cacheMap);
        if (keys.length > 10) {
          keys
            .sort((a, b) => (cacheMap[a]?.savedAt || 0) - (cacheMap[b]?.savedAt || 0))
            .slice(0, keys.length - 10)
            .forEach((k) => delete cacheMap[k]);
        }
        localStorage.setItem(STORAGE_FIGJAM_CACHE_KEY, JSON.stringify(cacheMap));
      } catch {
        // ignore quota errors
      }
    } catch (err) {
      setFigJamError(err.message || t('Unable to fetch data from FigJam.'));
    } finally {
      setLoadingFigJam(false);
    }
  };

  const handleUpdateActiveMapContent = (newContent) => {
    setProjectMaps((prev) =>
      prev.map((m) => (m.id === activeMap.id ? { ...m, content: newContent } : m))
    );
  };

  const handleResetActiveMap = () => {
    const def = DEFAULT_PROJECT_MAPS.find((m) => m.id === activeMap.id);
    if (!def) return;
    handleUpdateActiveMapContent(def.content);
  };

  const handleExportProjectMaps = () => {
    const blob = new Blob([JSON.stringify(projectMaps, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'meowsprint-project-maps.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportProjectMaps = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const lowerName = file.name.toLowerCase();
      if (
        lowerName.endsWith('.md') ||
        lowerName.endsWith('.markdown') ||
        lowerName.endsWith('.txt')
      ) {
        if (!text.trim()) {
          setAiError(t('The uploaded file has no content.'));
          return;
        }
        handleUpdateActiveMapContent(text.trim());
        setMapNotice(
          t('Imported "{{fileName}}" into "{{mapName}}".', {
            fileName: file.name,
            mapName: activeMap?.name || '',
          })
        );
        setTimeout(() => setMapNotice(null), 3500);
        return;
      }

      const parsed = JSON.parse(text);
      if (Array.isArray(parsed) && parsed.length > 0 && parsed[0].content) {
        setProjectMaps(parsed);
        setActiveMapId(parsed[0].id || 'custom');
        setMapNotice(
          t('Imported Project Maps from "{{fileName}}".', { fileName: file.name })
        );
        setTimeout(() => setMapNotice(null), 3500);
      } else {
        setAiError(
          t('Invalid Project Map JSON file (or upload a .md / .txt file instead).')
        );
      }
    } catch {
      setAiError(t('Unable to read file. Please upload a .md, .txt, or .json file.'));
    } finally {
      e.target.value = '';
    }
  };

  const toggleRole = (roleId) => {
    setSelectedRoles((prev) => {
      if (prev.includes(roleId)) {
        if (prev.length <= 1) return prev;
        return prev.filter((r) => r !== roleId);
      }
      return [...prev, roleId];
    });
  };

  // Step 1: Analyze & Clarify
  const handleAnalyzeClarify = async () => {
    if (!planInput.trim()) {
      setAiError(t('Please import a FigJam file or enter requirements before analyzing.'));
      return;
    }
    setLoadingStep('clarify');
    setAiError(null);
    setLastRawReply('');
    setLastAiMeta(null);
    setShowRawReply(false);
    try {
      const systemInstruction = buildClarifySystemPrompt({ lang });
      const userPrompt = buildClarifyUserPrompt({
        planInput,
        acceptanceCriteria,
        projectMap: activeMap?.content || '',
        selectedRoles,
        figmaDesignUrl: figmaDesignUrl || figJamMeta?.sourceUrl || '',
      });

      const res = await apiFetch('/api/ai-chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider: 'default',
          systemInstruction,
          userPrompt,
          messages: [],
          jsonMode: true,
          maxTokens: 8192,
        }),
      });

      setLastRawReply(res.reply || '');
      setLastAiMeta({ finishReason: res.finishReason, usage: res.usage });
      const parsed = parseClarifyResponse(res.reply);
      setClarifyData(parsed);
      setShowClarifyPanel(true);
    } catch (err) {
      setAiError(err.message || t('An error occurred while analyzing with AI.'));
    } finally {
      setLoadingStep(null);
    }
  };

  // Stage 2: Verify Draft Plan against REAL source code in selected Git Repo and soft-prune existing tasks
  const runCodeVerificationOnPlan = async (draftPlan) => {
    if (
      !draftPlan ||
      !selectedRepoId ||
      !Array.isArray(repoStructure?.allFilePaths) ||
      repoStructure.allFilePaths.length === 0
    ) {
      return {
        finalPlan: draftPlan,
        pruned: [],
        summary: null,
      };
    }

    const repoObj = repos.find((r) => r.id === selectedRepoId);
    const repoName = repoObj?.name || 'Repository';

    const { tasksToVerify, matchedFiles } = matchRepoFilesForTasks(
      draftPlan.tasks,
      repoStructure.allFilePaths,
      { targetRole: verifyTargetRole, maxFiles: 8 }
    );

    if (tasksToVerify.length === 0 || matchedFiles.length === 0) {
      return {
        finalPlan: draftPlan,
        pruned: [],
        summary: {
          repoName,
          targetRole: verifyTargetRole,
          filesRead: 0,
          filePaths: [],
          checked: 0,
          removed: 0,
          refined: 0,
          confirmedNew: 0,
          note: t(
            'No matching files found in the repository for the drafted cards (all cards kept).'
          ),
        },
      };
    }

    setProgressMessage(
      t('2/3 Reading real source code in repo "{{repoName}}" ({{count}} relevant files)...', {
        repoName,
        count: matchedFiles.length,
      })
    );

    const filePaths = matchedFiles.map((f) => f.path);
    const params = new URLSearchParams({
      action: 'file',
      repoId: selectedRepoId,
      paths: filePaths.join('||'),
      maxChars: '5500',
    });
    const codeRes = await apiFetch(`/api/repo-map?${params.toString()}`);
    const loadedFiles = (codeRes?.files || []).filter((f) => f?.content);

    if (loadedFiles.length === 0) {
      return {
        finalPlan: draftPlan,
        pruned: [],
        summary: null,
      };
    }

    setProgressMessage(
      t(
        '3/3 AI is comparing {{count}} cards against real code to prune already-implemented tasks...',
        { count: tasksToVerify.length }
      )
    );

    const verifyRes = await apiFetch('/api/ai-chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        provider: 'default',
        systemInstruction: buildVerifyAgainstCodeSystemPrompt({ lang }),
        userPrompt: buildVerifyAgainstCodeUserPrompt({
          tasksToVerify,
          codeFiles: loadedFiles,
          repoName,
        }),
        messages: [],
        jsonMode: true,
        maxTokens: 8192,
      }),
    });

    const verdicts = parseVerifyResponse(verifyRes.reply);
    const applied = applyVerificationVerdicts(draftPlan, verdicts, loadedFiles);

    return {
      finalPlan: applied.activeResult,
      pruned: applied.removedTasks,
      summary: {
        repoName,
        targetRole: verifyTargetRole,
        filesRead: loadedFiles.length,
        filePaths: loadedFiles.map((f) => f.path),
        ...applied.verifyStats,
      },
    };
  };

  // Manual re-run of code verification on current generated cards
  const handleManualVerifyWithRepo = async () => {
    if (!result || !selectedRepoId || !repoStructure?.allFilePaths?.length) return;
    setLoadingStep('verify');
    setAiError(null);
    try {
      const { finalPlan, pruned, summary } = await runCodeVerificationOnPlan(result);
      setResult(finalPlan);
      if (pruned.length > 0) {
        setRemovedTasks((prev) => {
          const existingIds = new Set(prev.map((t) => t.id));
          return [...prev, ...pruned.filter((t) => !existingIds.has(t.id))];
        });
        setShowRemovedTasks(true);
      }
      setVerifySummary(summary);
    } catch (err) {
      setAiError(err.message || t('Unable to verify against repository source code.'));
    } finally {
      setLoadingStep(null);
      setProgressMessage('');
    }
  };

  // Step 2: Generate PBI + Sub-tasks (with optional Automatic Repo Code Verification Loop!)
  const handleGenerateCards = async (includeClarifications = true) => {
    if (!planInput.trim()) {
      setAiError(t('Please import a FigJam file or enter requirements before generating cards.'));
      return;
    }
    const willVerify =
      autoVerifyRepo &&
      Boolean(selectedRepoId) &&
      Array.isArray(repoStructure?.allFilePaths) &&
      repoStructure.allFilePaths.length > 0;

    setLoadingStep('generate');
    setProgressMessage(
      willVerify
        ? t('1/3 AI is drafting initial PBI and Sub-tasks...')
        : t('AI is breaking down the Parent PBI and role-based Sub-tasks...')
    );
    setAiError(null);
    setLastRawReply('');
    setLastAiMeta(null);
    setShowRawReply(false);
    setRemovedTasks([]);
    setVerifySummary(null);
    try {
      const systemInstruction = buildGenerateSystemPrompt({ lang });
      const userPrompt = buildGenerateUserPrompt({
        planInput,
        acceptanceCriteria,
        projectMap: activeMap?.content || '',
        selectedRoles,
        clarifications: includeClarifications ? clarifyData?.questions || [] : [],
        teamCalibration: teamCalibrationText,
        figmaDesignUrl: figmaDesignUrl || figJamMeta?.sourceUrl || '',
      });

      const res = await apiFetch('/api/ai-chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider: 'default',
          systemInstruction,
          userPrompt,
          messages: [],
          jsonMode: true,
          maxTokens: 16384,
        }),
      });

      setLastRawReply(res.reply || '');
      setLastAiMeta({ finishReason: res.finishReason, usage: res.usage });
      const draftPlan = parseCardPlannerResponse(res.reply);

      // Save Draft immediately so even if Stage 2 verification hits an error, user never loses Draft!
      setResult(draftPlan);
      setRoleFilter('ALL');
      if (clarifyData) setShowClarifyPanel(false);

      if (willVerify) {
        try {
          const { finalPlan, pruned, summary } =
            await runCodeVerificationOnPlan(draftPlan);
          setResult(finalPlan);
          setRemovedTasks(pruned);
          if (pruned.length > 0) setShowRemovedTasks(true);
          setVerifySummary(summary);
        } catch (verifyErr) {
          // Non-blocking: Draft stays visible, show gentle note
          setVerifySummary({
            repoName:
              repos.find((r) => r.id === selectedRepoId)?.name || 'Repository',
            filesRead: 0,
            filePaths: [],
            removed: 0,
            refined: 0,
            note: t(
              'Draft created, but repository code verification failed ({{error}}) — you can click "Verify Repo Code" to retry.',
              { error: verifyErr.message || 'error' }
            ),
          });
        }
      }
    } catch (err) {
      setAiError(err.message || t('An error occurred while generating cards with AI.'));
    } finally {
      setLoadingStep(null);
      setProgressMessage('');
    }
  };

  const handleRestoreRemovedTask = (taskId) => {
    const target = removedTasks.find((t) => t.id === taskId);
    if (!target) return;
    setRemovedTasks((prev) => prev.filter((t) => t.id !== taskId));
    setResult((prev) => {
      if (!prev) return prev;
      const restored = {
        ...target,
        verifyVerdict: 'restored',
      };
      const nextTasks = [...prev.tasks, restored];
      const counts = { reuse: 0, modify: 0, new: 0, verify: 0 };
      for (const t of nextTasks) {
        counts[t.changeType] = (counts[t.changeType] || 0) + 1;
      }
      return {
        ...prev,
        impactSummary: { ...prev.impactSummary, ...counts },
        tasks: nextTasks,
      };
    });
  };

  // Inline editing helpers for generated cards
  const updatePbiField = (field, value) => {
    setResult((prev) =>
      prev ? { ...prev, pbi: { ...prev.pbi, [field]: value } } : prev
    );
  };

  const updateTask = (taskId, patch) => {
    setResult((prev) => {
      if (!prev) return prev;
      const nextTasks = prev.tasks.map((t) =>
        t.id === taskId ? { ...t, ...patch } : t
      );
      const counts = { reuse: 0, modify: 0, new: 0, verify: 0 };
      for (const t of nextTasks) {
        counts[t.changeType] = (counts[t.changeType] || 0) + 1;
      }
      return {
        ...prev,
        impactSummary: { ...prev.impactSummary, ...counts },
        tasks: nextTasks,
      };
    });
  };

  const deleteTask = (taskId) => {
    setResult((prev) => {
      if (!prev) return prev;
      const nextTasks = prev.tasks.filter((t) => t.id !== taskId);
      const counts = { reuse: 0, modify: 0, new: 0, verify: 0 };
      for (const t of nextTasks) {
        counts[t.changeType] = (counts[t.changeType] || 0) + 1;
      }
      return {
        ...prev,
        impactSummary: { ...prev.impactSummary, ...counts },
        tasks: nextTasks,
      };
    });
  };

  const addCustomTask = () => {
    setResult((prev) => {
      if (!prev) return prev;
      const defaultRole =
        roleFilter !== 'ALL' ? roleFilter : selectedRoles[0] || 'Frontend';
      const newTask = {
        id: `custom-${Date.now()}`,
        role: defaultRole,
        title: t('[{{role}}] New sub-task', {
          role: TARGET_ROLES.find((r) => r.id === defaultRole)?.short || defaultRole,
        }),
        description: '',
        acceptanceCriteria: [],
        changeType: 'new',
        existingRef: '-',
        estimateHours: 2,
      };
      const nextTasks = [...prev.tasks, newTask];
      const counts = { reuse: 0, modify: 0, new: 0, verify: 0 };
      for (const t of nextTasks) {
        counts[t.changeType] = (counts[t.changeType] || 0) + 1;
      }
      return {
        ...prev,
        impactSummary: { ...prev.impactSummary, ...counts },
        tasks: nextTasks,
      };
    });
  };

  const handleCopy = async (id, text) => {
    const ok = await copyTextToClipboard(text);
    if (ok) {
      setCopiedId(id);
      setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 1800);
    }
  };

  const handleExportAzureCsv = () => {
    if (!result) return;
    const primaryTeam = selectedTeams[0] || '';
    const areaPath =
      config?.project && primaryTeam && primaryTeam !== config.project
        ? `${config.project}\\${primaryTeam}`
        : config?.project || '';
    const iterationPath = currentIterationObj?.path || '';
    const csvText = buildAzureBoardsCsv(result, {
      areaPath,
      iterationPath,
      figmaUrl: figmaDesignUrl || figJamMeta?.sourceUrl || figJamUrl || '',
    });

    const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const safeTitle = (result.pbi?.title || 'card-studio')
      .replace(/[^\p{L}\p{N}_-]+/gu, '_')
      .slice(0, 48);
    a.href = url;
    a.download = `azure-boards-import-${safeTitle}.csv`;
    a.click();
    URL.revokeObjectURL(url);

    setCsvExported(true);
    setTimeout(() => setCsvExported(false), 2500);
  };

  const totalEstimateHours = useMemo(() => {
    if (!result?.tasks) return 0;
    return Number(
      result.tasks
        .reduce((sum, t) => sum + (Number(t.estimateHours) || 0), 0)
        .toFixed(1)
    );
  }, [result?.tasks]);

  const filteredTasks = useMemo(() => {
    if (!result?.tasks) return [];
    if (roleFilter === 'ALL') return result.tasks;
    return result.tasks.filter((t) => t.role === roleFilter);
  }, [result?.tasks, roleFilter]);

  const referenceLink = figmaDesignUrl || figJamMeta?.sourceUrl || figJamUrl || '';
  const hasInputReady = planInput.trim().length > 0;
  const hasCardsReady = Boolean(result);
  const changeTypeDescriptions = {
    reuse: t('Already exists in the project — just toggle a feature flag or reuse'),
    modify: t('Existing screen or module — extend or update'),
    new: t('Does not exist yet — build from scratch'),
    verify: t('Uncertain if this exists — check codebase first'),
  };

  return (
    <div className="space-y-5">
      {/* Guided 3-Step Journey Strip (Beginner-friendly, following DESIGN.md stark ink-on-canvas rhythm) */}
      <nav
        aria-label={t('Card Studio workflow steps')}
        className="bg-canvas rounded-lg px-4 py-3 shadow-level-2 border border-hairline flex flex-wrap items-center justify-between gap-3"
      >
        <div className="flex flex-wrap items-center gap-2 sm:gap-4 text-body-sm">
          <div className="inline-flex items-center gap-2">
            <span
              className={`w-6 h-6 rounded-full text-caption-mono font-medium inline-flex items-center justify-center shrink-0 transition-colors ${
                hasInputReady
                  ? 'bg-success text-white'
                  : 'bg-primary text-on-primary'
              }`}
            >
              {hasInputReady ? <Check className="w-3.5 h-3.5" /> : '1'}
            </span>
            <span className={hasInputReady ? 'text-ink font-medium' : 'text-ink font-medium'}>
              {t('Import file or enter brief')}
            </span>
          </div>

          <ChevronRight className="w-3.5 h-3.5 text-hairline-strong hidden sm:inline shrink-0" />

          <div className="inline-flex items-center gap-2">
            <span
              className={`w-6 h-6 rounded-full text-caption-mono font-medium inline-flex items-center justify-center shrink-0 transition-colors ${
                hasCardsReady
                  ? 'bg-success text-white'
                  : hasInputReady
                  ? 'bg-primary text-on-primary'
                  : 'bg-canvas-soft-2 text-mute border border-hairline'
              }`}
            >
              {hasCardsReady ? <Check className="w-3.5 h-3.5" /> : '2'}
            </span>
            <span className={hasInputReady || hasCardsReady ? 'text-ink font-medium' : 'text-mute'}>
              {t('Select roles & generate cards')}
            </span>
          </div>

          <ChevronRight className="w-3.5 h-3.5 text-hairline-strong hidden sm:inline shrink-0" />

          <div className="inline-flex items-center gap-2">
            <span
              className={`w-6 h-6 rounded-full text-caption-mono font-medium inline-flex items-center justify-center shrink-0 transition-colors ${
                hasCardsReady
                  ? 'bg-primary text-on-primary'
                  : 'bg-canvas-soft-2 text-mute border border-hairline'
              }`}
            >
              3
            </span>
            <span className={hasCardsReady ? 'text-ink font-medium' : 'text-mute'}>
              {t('Review & export to Azure Boards')}
            </span>
          </div>
        </div>

        {!hasInputReady && (
          <button
            type="button"
            onClick={() => {
              setPlanInput(t('cardStudio.sampleRequirement'));
              setClarifyData(null);
            }}
            className="text-caption text-link hover:underline inline-flex items-center gap-1 shrink-0"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>{t('Try sample requirement')}</span>
          </button>
        )}
      </nav>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 sm:gap-6 items-start">
      {/* LEFT COLUMN (45% / 5 cols): INPUT STUDIO */}
      <div className="xl:col-span-5 space-y-4 sm:space-y-5">
        {/* 1. Primary Step 1: Hybrid FigJam File Importer (PDF / Image / CSV) + Hidden FigJam Link Option */}
        <section className="bg-canvas rounded-lg p-5 sm:p-6 shadow-level-3 border border-hairline space-y-4">
          <div className="flex items-start gap-3">
            <span className="w-7 h-7 rounded-full bg-primary text-on-primary text-caption-mono font-medium inline-flex items-center justify-center shrink-0 mt-0.5">
              1
            </span>
            <div className="min-w-0">
              <div className="text-caption-mono uppercase text-mute">
                {t('STEP 1 · IMPORT PLAN')}
              </div>
              <h2 className="text-body-md-strong text-ink mt-0.5">
                {t('Upload a FigJam file or type requirements below')}
              </h2>
              <p className="text-caption text-body mt-0.5">
                {t('In FigJam, right-click a Section →')}{' '}
                <span className="text-ink font-medium">Export selection → PDF</span>{' '}
                {t('then drag and drop it here')}
              </p>
            </div>
          </div>

          <input
            ref={specFileInputRef}
            type="file"
            accept=".pdf,.png,.jpg,.jpeg,.webp,.csv,.md,.markdown,.txt,application/pdf,image/*"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleSpecFileUpload(f);
              e.target.value = '';
            }}
            className="hidden"
          />

          <div
            onClick={() => !fileImportLoading && specFileInputRef.current?.click()}
            onDragOver={(e) => {
              e.preventDefault();
              setDragOverFile(true);
            }}
            onDragLeave={() => setDragOverFile(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOverFile(false);
              const f = e.dataTransfer?.files?.[0];
              if (f && !fileImportLoading) handleSpecFileUpload(f);
            }}
            className={`rounded-md border border-dashed p-5 text-center cursor-pointer transition-colors ${
              dragOverFile
                ? 'border-link bg-link-bg-soft/35'
                : 'border-hairline-strong hover:border-ink bg-canvas-soft hover:bg-canvas-soft-2/60'
            } ${fileImportLoading ? 'opacity-65 pointer-events-none' : ''}`}
          >
            {fileImportLoading ? (
              <div className="py-2 flex flex-col items-center gap-2">
                <RefreshCw className="w-5 h-5 text-link animate-spin" />
                <div className="text-body-sm-strong text-ink">
                  {fileImportStatus || t('Reading file...')}
                </div>
              </div>
            ) : (
              <div className="space-y-1.5">
                <div className="w-10 h-10 rounded-full bg-canvas border border-hairline shadow-level-1 flex items-center justify-center mx-auto">
                  <FileUp className="w-4 h-4 text-ink" />
                </div>
                <div className="text-body-sm-strong text-ink">
                  {t('Click to choose a file, or drag and drop here')}
                </div>
                <div className="text-caption text-mute">
                  {t('Supports PDF, images (PNG/JPG), CSV, or text files (.md / .txt)')}
                </div>
              </div>
            )}
          </div>

          {fileImportError && (
            <div className="rounded-sm p-3 bg-error-soft border border-error/30 text-error-deep text-caption flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{fileImportError}</span>
            </div>
          )}

          {fileImportMeta && (
            <div className="rounded-md p-3 bg-success-soft/35 border border-success/30 flex flex-wrap items-center justify-between gap-2 text-caption">
              <div className="text-success-deep font-medium truncate">
                {fileImportMeta.pages
                  ? t('✓ Imported: {{fileName}} ({{pages}} pages)', {
                      fileName: fileImportMeta.fileName,
                      pages: fileImportMeta.pages,
                    })
                  : t('✓ Imported: {{fileName}}', {
                      fileName: fileImportMeta.fileName,
                    })}
              </div>
              <span className="px-2 py-0.5 rounded-full bg-canvas border border-hairline text-[11px] font-mono text-body shrink-0">
                {fileImportMeta.modeLabel}
              </span>
            </div>
          )}

          {/* Hidden Optional: FigJam Link Importer (Collapsed by default) */}
          <div className="pt-2 border-t border-hairline">
            <button
              type="button"
              onClick={() => setShowFigJamLinkImporter((v) => !v)}
              className="inline-flex items-center gap-1.5 text-[11px] font-mono text-mute hover:text-ink transition-colors"
            >
              {showFigJamLinkImporter ? (
                <ChevronDown className="w-3.5 h-3.5" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5" />
              )}
              <Link2 className="w-3.5 h-3.5" />
              <span>{t('Optional: Import via FigJam link (Figma API)')}</span>
            </button>

            {showFigJamLinkImporter && (
              <div className="mt-2.5 p-3 rounded-md bg-canvas-soft border border-hairline space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-mono text-mute">
                    {t('Right-click a Section in FigJam → Copy link to selection (?node-id=...)')}
                  </span>
                  {figmaAllowlistEnabled && (
                    <span
                      title={t('Restricted to files permitted via FIGMA_ALLOWED_FILE_KEYS')}
                      className="px-2 py-0.5 rounded-full bg-success-soft text-success-deep border border-success/30 text-[10px] font-mono shrink-0"
                    >
                      {t('Allowlist')}
                    </span>
                  )}
                </div>

                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="url"
                    value={figJamUrl}
                    onChange={(e) => {
                      setFigJamUrl(e.target.value);
                      if (figJamError) setFigJamError(null);
                    }}
                    placeholder={t('Paste FigJam section link (with ?node-id=...)')}
                    className="flex-1 min-w-0 h-9 px-3 rounded-sm bg-canvas border border-hairline focus:border-ink focus:outline-none text-caption text-ink"
                  />
                  <button
                    type="button"
                    onClick={() => handleFetchFigJam(false)}
                    disabled={loadingFigJam}
                    className="h-9 px-3 rounded-sm bg-primary text-on-primary hover:bg-ink/90 text-caption-mono font-medium inline-flex items-center justify-center gap-1.5 shrink-0 transition-colors disabled:opacity-50"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${loadingFigJam ? 'animate-spin' : ''}`}
                    />
                    <span>{loadingFigJam ? t('Fetching...') : t('Fetch Link')}</span>
                  </button>
                </div>

                {!figmaConfigured && (
                  <div className="rounded-sm p-2.5 bg-canvas border border-hairline text-caption text-body flex items-start gap-2">
                    <Info className="w-4 h-4 text-link shrink-0 mt-0.5" />
                    <div>
                      <code className="font-mono text-ink">FIGMA_ACCESS_TOKEN</code>{' '}
                      {t('is not set in')}{' '}
                      <code className="font-mono text-ink">.env</code> / Vercel —{' '}
                      {t('export the section as PDF and upload it above instead.')}
                    </div>
                  </div>
                )}

                {figJamError && (
                  <div className="rounded-sm p-2.5 bg-error-soft border border-error/30 text-error-deep text-caption flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{figJamError}</span>
                  </div>
                )}

                {figJamMeta && (
                  <div className="rounded-md p-2.5 bg-success-soft/35 border border-success/30 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-caption-mono text-success-deep font-medium truncate">
                        {figJamMeta.fromCache
                          ? t('✓ Fetched: {{fileName}} › {{rootName}} (Cached)', {
                              fileName: figJamMeta.fileName,
                              rootName: figJamMeta.rootName,
                            })
                          : t('✓ Fetched: {{fileName}} › {{rootName}}', {
                              fileName: figJamMeta.fileName,
                              rootName: figJamMeta.rootName,
                            })}
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {figJamMeta.fromCache && (
                          <button
                            type="button"
                            onClick={() => handleFetchFigJam(true)}
                            disabled={loadingFigJam}
                            title={t('Fetch latest data from Figma API (uses API quota)')}
                            className="text-caption-mono text-mute hover:text-ink underline"
                          >
                            {t('Refresh')}
                          </button>
                        )}
                        {figJamMeta.sourceUrl && (
                          <a
                            href={figJamMeta.sourceUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-caption-mono text-link hover:underline inline-flex items-center gap-1 shrink-0"
                          >
                            {t('Open')}
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-1.5 text-[11px] font-mono">
                      <span className="px-2 py-0.5 rounded-full bg-canvas border border-hairline text-ink">
                        {t('{{count}} Stickies', { count: figJamMeta.stats?.stickies || 0 })}
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-canvas border border-hairline text-ink">
                        {t('{{count}} Flow Nodes', { count: figJamMeta.stats?.shapes || 0 })}
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-canvas border border-hairline text-ink">
                        {t('{{count}} Arrows', { count: figJamMeta.stats?.connectors || 0 })}
                      </span>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </section>

        {/* 2. Editable Requirement / Extracted FigJam Content */}
        <section className="bg-canvas rounded-lg p-5 sm:p-6 shadow-level-3 border border-hairline space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <label className="block text-body-sm-strong text-ink">
                {t('Requirements & Workflow Details')}
              </label>
              <span className="text-caption text-mute">
                {t('Content extracted from uploaded files appears here. Edit or trim unrelated parts freely.')}
              </span>
            </div>
            {planInput && (
              <button
                type="button"
                onClick={() => {
                  setPlanInput('');
                  setFigJamMeta(null);
                  setFileImportMeta(null);
                  setClarifyData(null);
                }}
                className="text-caption text-mute hover:text-ink shrink-0"
              >
                {t('Clear')}
              </button>
            )}
          </div>
          <textarea
            value={planInput}
            onChange={(e) => setPlanInput(e.target.value)}
            rows={7}
            placeholder={t(
              'Paste notes from FigJam or describe what you want to build (feature scope, flow steps, edge cases)...'
            )}
            className="w-full p-3 rounded-sm bg-canvas-soft border border-hairline focus:border-ink focus:outline-none text-body-sm text-ink leading-relaxed resize-y"
          />

          {/* Optional extra AC & Figma Design link */}
          <button
            type="button"
            onClick={() => setShowOptionalFields((v) => !v)}
            className="inline-flex items-center gap-1.5 text-caption-mono text-link hover:underline"
          >
            {showOptionalFields ? (
              <ChevronDown className="w-3.5 h-3.5" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5" />
            )}
            <span>{t('Add Acceptance Criteria or Figma Design link (optional)')}</span>
          </button>

          {showOptionalFields && (
            <div className="space-y-3 pt-1">
              <div>
                <label className="block text-caption-mono uppercase text-mute mb-1">
                  {t('ADDITIONAL ACCEPTANCE CRITERIA')}
                </label>
                <textarea
                  value={acceptanceCriteria}
                  onChange={(e) => setAcceptanceCriteria(e.target.value)}
                  rows={3}
                  placeholder={t(
                    '- User should be able to...\n- On error, display a clear message...'
                  )}
                  className="w-full p-2.5 rounded-sm bg-canvas-soft border border-hairline focus:border-ink focus:outline-none text-body-sm text-ink resize-y"
                />
              </div>
              <div>
                <label className="block text-caption-mono uppercase text-mute mb-1">
                  {t('FIGMA DESIGN LINK (auto-attached to exported cards)')}
                </label>
                <input
                  type="url"
                  value={figmaDesignUrl}
                  onChange={(e) => setFigmaDesignUrl(e.target.value)}
                  placeholder="https://www.figma.com/design/..."
                  className="w-full h-9 px-3 rounded-sm bg-canvas-soft border border-hairline focus:border-ink focus:outline-none text-body-sm text-ink"
                />
              </div>
            </div>
          )}
        </section>

        {/* 3. Compact Project Map (Collapsible + MD/TXT/JSON + Azure Wiki + Hidden Repo AI Summary) */}
        <section className="bg-canvas rounded-lg shadow-level-3 border border-hairline overflow-visible">
          <button
            type="button"
            onClick={() => setShowProjectMap((v) => !v)}
            className={`w-full px-4 sm:px-5 py-3.5 flex items-center justify-between gap-2 hover:bg-canvas-soft/60 transition-colors text-left ${
              showProjectMap ? 'rounded-t-lg' : 'rounded-lg'
            }`}
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-7 h-7 rounded-full bg-canvas-soft border border-hairline flex items-center justify-center shrink-0">
                <Layers className="w-3.5 h-3.5 text-ink" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-body-sm-strong text-ink truncate">
                    {t('Existing Project Map ({{name}})', { name: activeMap?.name || '' })}
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-canvas-soft border border-hairline text-[11px] text-mute shrink-0">
                    {t('Optional')}
                  </span>
                </div>
                <div className="text-caption text-mute truncate">
                  {t('Helps AI recognize existing screens and modules to avoid duplicate cards')}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {showProjectMap ? (
                <ChevronDown className="w-4 h-4 text-mute" />
              ) : (
                <ChevronRight className="w-4 h-4 text-mute" />
              )}
            </div>
          </button>

          {showProjectMap && (
            <div className="px-4 sm:px-5 pb-4 pt-2 border-t border-hairline space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1.5">
                  {projectMaps.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setActiveMapId(m.id)}
                      className={`px-2.5 py-1 rounded-full text-caption border transition-colors ${
                        activeMap?.id === m.id
                          ? 'bg-primary text-on-primary border-ink font-medium'
                          : 'bg-canvas-soft text-body border-hairline hover:text-ink'
                      }`}
                    >
                      {m.name}
                    </button>
                  ))}
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleOpenWikiPicker}
                    title={t('Import documentation / project map from Azure DevOps Wiki')}
                    className={`h-7 px-2.5 rounded-sm border text-[11px] font-mono inline-flex items-center gap-1 transition-colors ${
                      showWikiPicker
                        ? 'bg-link-bg-soft text-link-deep border-link/40 font-medium'
                        : 'bg-canvas-soft border-hairline hover:border-hairline-strong text-link hover:text-link-deep'
                    }`}
                  >
                    <BookOpen className="w-3 h-3" />
                    {t('Azure Wiki')}
                  </button>
                  <input
                    ref={mapImportInputRef}
                    type="file"
                    accept=".md,.markdown,.txt,.json,text/markdown,text/plain,application/json"
                    onChange={handleImportProjectMaps}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => mapImportInputRef.current?.click()}
                    title={t('Upload a .md, .txt, or .json file into Project Map')}
                    className="h-7 px-2 rounded-sm bg-canvas-soft border border-hairline hover:border-hairline-strong text-[11px] font-mono text-body hover:text-ink inline-flex items-center gap-1"
                  >
                    <Upload className="w-3 h-3" />
                    {t('Upload .md/.txt')}
                  </button>
                  <button
                    type="button"
                    onClick={handleExportProjectMaps}
                    title={t('Export Project Maps (JSON) to share with teammates')}
                    className="h-7 px-2 rounded-sm bg-canvas-soft border border-hairline hover:border-hairline-strong text-[11px] font-mono text-body hover:text-ink inline-flex items-center gap-1"
                  >
                    <Download className="w-3 h-3" />
                    {t('Export')}
                  </button>
                  <button
                    type="button"
                    onClick={handleResetActiveMap}
                    title={t('Reset to default template')}
                    className="h-7 px-2 rounded-sm bg-canvas-soft border border-hairline hover:border-hairline-strong text-[11px] font-mono text-mute hover:text-ink inline-flex items-center gap-1"
                  >
                    <RotateCcw className="w-3 h-3" />
                  </button>
                </div>
              </div>

              {mapNotice && (
                <div className="px-3 py-2 rounded-sm bg-success-soft/40 border border-success/30 text-success-deep text-caption flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>{mapNotice}</span>
                </div>
              )}

              {/* Azure DevOps Wiki Inline Picker */}
              {showWikiPicker && (
                <div className="p-3 rounded-md bg-canvas-soft border border-link/30 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-caption-mono uppercase text-link flex items-center gap-1.5">
                      <BookOpen className="w-3.5 h-3.5" />
                      {t('IMPORT FROM AZURE DEVOPS WIKI')}
                    </div>
                    {wikis.length > 1 && (
                      <select
                        value={selectedWikiId}
                        onChange={(e) => {
                          const id = e.target.value;
                          setSelectedWikiId(id);
                          fetchWikiPagesList(id);
                        }}
                        className="h-7 px-2 rounded-sm bg-canvas border border-hairline text-caption text-ink"
                      >
                        {wikis.map((w) => (
                          <option key={w.id} value={w.id}>
                            {w.name}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>

                  {wikiError && (
                    <div className="p-2 rounded-sm bg-error-soft border border-error/30 text-error-deep text-caption">
                      {wikiError}
                    </div>
                  )}

                  {loadingWikis || loadingWikiPages ? (
                    <div className="py-3 text-caption text-mute flex items-center gap-2">
                      <RefreshCw className="w-3.5 h-3.5 animate-spin text-link" />
                      <span>{t('Loading pages from Azure Wiki...')}</span>
                    </div>
                  ) : (
                    wikiPages.length > 0 && (
                      <>
                        <div className="relative">
                          <Search className="w-3.5 h-3.5 text-mute absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            type="text"
                            value={wikiSearch}
                            onChange={(e) => setWikiSearch(e.target.value)}
                            placeholder={t('Search wiki pages...')}
                            className="w-full h-8 pl-8 pr-2.5 rounded-sm bg-canvas border border-hairline focus:border-ink focus:outline-none text-caption text-ink"
                          />
                        </div>

                        <div className="max-h-44 overflow-y-auto divide-y divide-hairline bg-canvas rounded-sm border border-hairline">
                          {filteredWikiPages.length === 0 ? (
                            <div className="p-3 text-center text-caption text-mute">
                              {t('No wiki pages match your search')}
                            </div>
                          ) : (
                            filteredWikiPages.map((p) => {
                              const checked = selectedWikiPaths.includes(p.path);
                              return (
                                <label
                                  key={p.path}
                                  className={`flex items-center gap-2 px-2.5 py-1.5 cursor-pointer text-caption transition-colors ${
                                    checked
                                      ? 'bg-link-bg-soft/40 text-ink font-medium'
                                      : 'hover:bg-canvas-soft text-body'
                                  }`}
                                  style={{ paddingLeft: `${10 + p.depth * 12}px` }}
                                >
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() => toggleWikiPath(p.path)}
                                    className="rounded border-hairline-strong shrink-0"
                                  />
                                  <span className="truncate" title={p.path}>
                                    {p.title}
                                  </span>
                                </label>
                              );
                            })
                          )}
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                          <span className="text-[11px] font-mono text-mute">
                            {t('{{count}} pages selected', { count: selectedWikiPaths.length })}
                          </span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleImportFromWiki('append')}
                              disabled={
                                loadingWikiContent || selectedWikiPaths.length === 0
                              }
                              className="h-7 px-2.5 rounded-sm bg-canvas border border-hairline hover:border-ink text-[11px] font-mono text-ink disabled:opacity-40"
                            >
                              {t('Append to Map')}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleImportFromWiki('replace')}
                              disabled={
                                loadingWikiContent || selectedWikiPaths.length === 0
                              }
                              className="h-7 px-2.5 rounded-sm bg-primary text-on-primary hover:bg-ink/90 text-[11px] font-mono inline-flex items-center gap-1 disabled:opacity-40"
                            >
                              {loadingWikiContent && (
                                <RefreshCw className="w-3 h-3 animate-spin" />
                              )}
                              <span>{t('Replace Project Map')}</span>
                            </button>
                          </div>
                        </div>
                      </>
                    )
                  )}
                </div>
              )}

              <textarea
                value={activeMap?.content || ''}
                onChange={(e) => handleUpdateActiveMapContent(e.target.value)}
                rows={7}
                className="w-full p-2.5 rounded-sm bg-canvas-soft border border-hairline focus:border-ink focus:outline-none text-caption-mono text-ink leading-relaxed resize-y"
              />

              {/* Hidden Advanced Option: Instant 100% Complete Git Repo Folder Structure Picker */}
              <div className="pt-1 border-t border-hairline">
                <button
                  type="button"
                  onClick={handleToggleRepoSummarizer}
                  className="inline-flex items-center gap-1.5 text-[11px] font-mono text-mute hover:text-ink transition-colors"
                >
                  {showRepoSummarizer ? (
                    <ChevronDown className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronRight className="w-3.5 h-3.5" />
                  )}
                  <FolderGit2 className="w-3.5 h-3.5" />
                  <span>{t('Optional: Import live folder structure from Git Repo')}</span>
                </button>

                {showRepoSummarizer && (
                  <div className="mt-2.5 p-3 rounded-md bg-canvas-soft border border-hairline space-y-2.5">
                    {repoError && (
                      <div className="p-2 rounded-sm bg-error-soft border border-error/30 text-error-deep text-caption">
                        {repoError}
                      </div>
                    )}

                    <CustomDropdown
                      value={selectedRepoId}
                      onChange={handleSelectRepoChange}
                      options={repoOptions}
                      searchable={true}
                      disabled={loadingRepos || loadingRepoTree || repos.length === 0}
                      placeholder={
                        loadingRepos
                          ? t('Loading Git repositories...')
                          : t('Select Repository')
                      }
                      icon={FolderGit2}
                      className="w-full"
                    />

                    {loadingRepoTree && (
                      <div className="py-2 text-caption text-mute flex items-center gap-2">
                        <RefreshCw className="w-3.5 h-3.5 animate-spin text-link" />
                        <span>{t('Fetching full folder and file structure...')}</span>
                      </div>
                    )}

                    {repoStructure && !loadingRepoTree && (
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-mute">
                          <span>
                            {t('Found {{modules}} modules · {{folders}} folders · {{files}} files', {
                              modules: repoStructure.modules?.length || 0,
                              folders: repoStructure.folderCount,
                              files: repoStructure.totalSourceFiles,
                            })}
                          </span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                setSelectedRepoModules(
                                  (repoStructure.modules || []).map((m) => m.id)
                                )
                              }
                              className="text-link hover:underline"
                            >
                              {t('Select all')}
                            </button>
                            <button
                              type="button"
                              onClick={() => setSelectedRepoModules([])}
                              className="hover:text-ink"
                            >
                              {t('Clear')}
                            </button>
                          </div>
                        </div>

                        {(repoStructure.modules?.length || 0) > 6 && (
                          <div className="relative">
                            <Search className="w-3.5 h-3.5 text-mute absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                            <input
                              type="text"
                              value={repoModuleSearch}
                              onChange={(e) => setRepoModuleSearch(e.target.value)}
                              placeholder={t('Search modules / folders...')}
                              className="w-full h-8 pl-8 pr-2.5 rounded-sm bg-canvas border border-hairline focus:border-ink focus:outline-none text-caption text-ink"
                            />
                          </div>
                        )}

                        <div className="max-h-48 overflow-y-auto divide-y divide-hairline bg-canvas rounded-sm border border-hairline">
                          {filteredRepoModules.map((mod) => {
                            const checked = selectedRepoModules.includes(mod.id);
                            return (
                              <label
                                key={mod.id}
                                className={`flex items-center justify-between gap-2 px-2.5 py-1.5 cursor-pointer text-caption transition-colors ${
                                  checked
                                    ? 'bg-link-bg-soft/40 text-ink font-medium'
                                    : 'hover:bg-canvas-soft text-body'
                                }`}
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() => toggleRepoModule(mod.id)}
                                    className="rounded border-hairline-strong shrink-0"
                                  />
                                  <span className="font-mono truncate">
                                    {mod.label}
                                  </span>
                                </div>
                                <span className="text-[11px] font-mono text-mute shrink-0">
                                  {mod.folderCount} dir · {mod.fileCount} files
                                </span>
                              </label>
                            );
                          })}
                        </div>

                        {/* Independent Doc / README Files Picker (not tied to folder selection) */}
                        {(repoStructure.docFiles?.length || 0) > 0 && (
                          <div className="pt-2 border-t border-hairline space-y-1.5">
                            <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-mute">
                              <span>
                                {t('Repo doc files (e.g. README.md · selectable independently)')}
                              </span>
                              {selectedRepoDocFiles.length > 0 && (
                                <button
                                  type="button"
                                  onClick={() => setSelectedRepoDocFiles([])}
                                  className="hover:text-ink"
                                >
                                  {t('Clear ({{count}})', { count: selectedRepoDocFiles.length })}
                                </button>
                              )}
                            </div>
                            <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto py-0.5">
                              {repoStructure.docFiles.map((df) => {
                                const checked = selectedRepoDocFiles.includes(df.path);
                                return (
                                  <button
                                    key={df.path}
                                    type="button"
                                    onClick={() => toggleRepoDocFile(df.path)}
                                    title={df.path}
                                    className={`px-2 py-1 rounded-sm border text-[11px] font-mono inline-flex items-center gap-1 transition-colors ${
                                      checked
                                        ? 'bg-link-bg-soft text-link-deep border-link/40 font-medium'
                                        : 'bg-canvas text-body border-hairline hover:text-ink'
                                    }`}
                                  >
                                    {checked && <Check className="w-3 h-3 shrink-0" />}
                                    <span className="max-w-[200px] truncate">
                                      {df.path}
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        )}

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                          <span className="text-[11px] font-mono text-mute">
                            {selectedRepoDocFiles.length > 0
                              ? t('Selected {{selected}}/{{total}} modules + {{docs}} doc files', {
                                  selected: selectedRepoModules.length,
                                  total: repoStructure.modules?.length || 0,
                                  docs: selectedRepoDocFiles.length,
                                })
                              : t('Selected {{selected}}/{{total}} modules', {
                                  selected: selectedRepoModules.length,
                                  total: repoStructure.modules?.length || 0,
                                })}
                          </span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleApplyRepoStructureToMap('append')}
                              disabled={
                                applyingRepoMap ||
                                (selectedRepoModules.length === 0 &&
                                  selectedRepoDocFiles.length === 0)
                              }
                              className="h-7 px-2.5 rounded-sm bg-canvas border border-hairline hover:border-ink text-[11px] font-mono text-ink disabled:opacity-40"
                            >
                              {t('Append to Map')}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleApplyRepoStructureToMap('replace')}
                              disabled={
                                applyingRepoMap ||
                                (selectedRepoModules.length === 0 &&
                                  selectedRepoDocFiles.length === 0)
                              }
                              className="h-7 px-2.5 rounded-sm bg-primary text-on-primary hover:bg-ink/90 text-[11px] font-mono inline-flex items-center gap-1 disabled:opacity-40"
                            >
                              {applyingRepoMap ? (
                                <RefreshCw className="w-3 h-3 animate-spin" />
                              ) : (
                                <FolderGit2 className="w-3 h-3" />
                              )}
                              <span>
                                {applyingRepoMap
                                  ? t('Importing files...')
                                  : t('Replace Map')}
                              </span>
                            </button>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
        </section>

        {/* 4. Target Roles, Calibration, Silent Context Warning (>25k) & Primary Pill Actions */}
        <section className="bg-canvas rounded-lg p-5 sm:p-6 shadow-level-3 border border-hairline space-y-4">
          <div className="flex items-start gap-3">
            <span className="w-7 h-7 rounded-full bg-primary text-on-primary text-caption-mono font-medium inline-flex items-center justify-center shrink-0 mt-0.5">
              2
            </span>
            <div className="min-w-0 flex-1">
              <div className="text-caption-mono uppercase text-mute">
                {t('STEP 2 · SELECT ROLES & GENERATE')}
              </div>
              <h2 className="text-body-md-strong text-ink mt-0.5">
                {t('Choose roles involved in this feature')}
              </h2>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {TARGET_ROLES.map((r) => {
              const active = selectedRoles.includes(r.id);
              return (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => toggleRole(r.id)}
                  className={`px-3.5 py-1.5 rounded-pill-sm text-body-sm border inline-flex items-center gap-1.5 transition-colors ${
                    active
                      ? 'bg-primary text-on-primary border-ink font-medium shadow-level-1'
                      : 'bg-canvas-soft text-body border-hairline hover:border-hairline-strong hover:text-ink'
                  }`}
                >
                  {active && <Check className="w-3.5 h-3.5" />}
                  <span>{r.label}</span>
                </button>
              );
            })}
          </div>

          {/* Read-only Team Calibration Toggle (Current + Previous Sprint) */}
          {(sprintItems.length > 0 || pastSprintItems.length > 0) && (
            <label className="flex items-start gap-2.5 p-2.5 rounded-sm bg-canvas-soft border border-hairline cursor-pointer">
              <input
                type="checkbox"
                checked={useTeamCalibration}
                onChange={(e) => setUseTeamCalibration(e.target.checked)}
                className="mt-0.5 rounded border-hairline-strong"
              />
              <div className="text-caption leading-snug">
                <span className="text-ink font-medium">
                  {t('Calibrate card naming & estimates from current and previous sprints')}
                </span>
                <span className="block text-mute mt-0.5">
                  {t(
                    'Attaches sample Azure DevOps items and actual hours (Read-Only) so titles and estimates match your team.'
                  )}
                </span>
              </div>
            </label>
          )}

          {/* Auto-Verify Draft Cards against REAL Git Repo Code */}
          {repoStructure?.allFilePaths?.length > 0 && (
            <div className="p-2.5 rounded-sm bg-success-soft/25 border border-success/35 space-y-2">
              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoVerifyRepo}
                  onChange={(e) => setAutoVerifyRepo(e.target.checked)}
                  className="mt-0.5 rounded border-hairline-strong"
                />
                <div className="text-caption leading-snug">
                  <span className="text-ink font-medium flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-success shrink-0" />
                    {t('Auto-verify drafted cards against repo "{{repoName}}"', {
                      repoName:
                        repos.find((r) => r.id === selectedRepoId)?.name || 'Repository',
                    })}
                  </span>
                  <span className="block text-mute mt-0.5">
                    {t(
                      'AI reads relevant source files and automatically prunes tasks that are already implemented (1-click restore).'
                    )}
                  </span>
                </div>
              </label>

              {autoVerifyRepo && (
                <div className="flex flex-wrap items-center gap-1.5 pl-6 text-[11px] font-mono">
                  <span className="text-mute">{t('Verify roles:')}</span>
                  {['ALL', 'Mobile', 'Frontend', 'Backend'].map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setVerifyTargetRole(r)}
                      className={`px-2 py-0.5 rounded-full border transition-colors ${
                        verifyTargetRole === r
                          ? 'bg-primary text-on-primary border-ink font-medium'
                          : 'bg-canvas text-body border-hairline hover:text-ink'
                      }`}
                    >
                      {r === 'ALL' ? t('All Roles (excl. QA)') : r}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Silent Background Guard (>25,000 tokens — no token numbers shown in UI) */}
          {isContextTooLarge && (
            <div className="rounded-md p-3.5 bg-warning-soft/70 border border-warning/40 text-warning-deep text-caption flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                <span className="font-medium text-body-sm">
                  {t('Input context is getting long — consider trimming it down')}
                </span>
                <span className="block mt-0.5 opacity-90 leading-relaxed">
                  {t(
                    'Trimming unrelated sections from your plan or project map helps AI analyze more accurately and completely (you can still proceed).'
                  )}
                </span>
              </div>
            </div>
          )}

          {/* Error Display */}
          {aiError && (
            <div className="rounded-sm p-3 bg-error-soft border border-error/30 text-error-deep text-caption space-y-2">
              <div className="flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span className="break-words">{aiError}</span>
              </div>
              {lastRawReply && (
                <div className="pl-6">
                  <button
                    type="button"
                    onClick={() => setShowRawReply((v) => !v)}
                    className="underline text-[11px] font-mono"
                  >
                    {showRawReply ? t('Hide raw AI response') : t('Show raw AI response')}
                  </button>
                  {showRawReply && (
                    <div className="mt-2 space-y-1.5">
                      {lastAiMeta && (
                        <div className="text-[11px] font-mono text-mute">
                          finish_reason: {lastAiMeta.finishReason || 'unknown'}
                        </div>
                      )}
                      <pre className="p-2 rounded-xs bg-canvas text-ink border border-hairline max-h-48 overflow-auto text-[11px] whitespace-pre-wrap break-words">
                        {lastRawReply}
                      </pre>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Action CTAs (DESIGN.md Pill Primary + Secondary) */}
          <div className="space-y-2.5 pt-1">
            <button
              type="button"
              onClick={() => handleGenerateCards(Boolean(clarifyData))}
              disabled={loadingStep !== null || !planInput.trim()}
              className="w-full h-11 px-5 rounded-pill bg-primary text-on-primary hover:bg-ink/90 text-body-sm-strong inline-flex items-center justify-center gap-2 shadow-level-2 transition-colors disabled:opacity-45"
            >
              {loadingStep === 'generate' ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>{t('Generating cards...')}</span>
                </>
              ) : (
                <>
                  <Wand2 className="w-4 h-4" />
                  <span>
                    {clarifyData
                      ? t('Generate Cards with Answers')
                      : t('Generate Cards with AI')}
                  </span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleAnalyzeClarify}
              disabled={loadingStep !== null || !planInput.trim()}
              className="w-full h-10 px-4 rounded-pill bg-canvas text-ink border border-hairline-strong hover:border-ink hover:bg-canvas-soft text-body-sm font-medium inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-45"
            >
              {loadingStep === 'clarify' ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin text-link" />
                  <span>{t('Checking ambiguities...')}</span>
                </>
              ) : (
                <>
                  <HelpCircle className="w-4 h-4 text-body" />
                  <span>{t('Clarify ambiguities with AI first (optional)')}</span>
                </>
              )}
            </button>
          </div>
        </section>
      </div>

      {/* RIGHT COLUMN (55% / 7 cols): CLARIFICATION & GENERATED CARDS WORKSPACE */}
      <div className="xl:col-span-7 space-y-5">
        {/* Empty Onboarding State (DESIGN.md calm ink-on-canvas aesthetic) */}
        {!clarifyData && !result && !loadingStep && (
          <section className="bg-canvas rounded-lg p-6 sm:p-10 shadow-level-3 border border-hairline text-center space-y-6">
            <div className="w-12 h-12 rounded-full bg-canvas-soft border border-hairline shadow-level-1 flex items-center justify-center mx-auto">
              <Sparkles className="w-5 h-5 text-ink" />
            </div>
            <div className="max-w-md mx-auto space-y-2">
              <h2 className="text-display-md text-ink">
                {t('Turn plans into ready-to-use cards.')}
              </h2>
              <p className="text-body-sm text-body leading-relaxed">
                {t('Upload a FigJam PDF or type your requirements on the left, then click')}{' '}
                <strong className="text-ink">{t('Generate Cards with AI')}</strong>{' '}
                {t('to break down a Parent PBI and role-based sub-tasks automatically.')}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-left max-w-2xl mx-auto pt-1">
              <div className="p-4 rounded-md bg-canvas-soft border border-hairline space-y-1">
                <div className="text-caption-mono text-mute">{t('01 · ATTACH OR TYPE')}</div>
                <div className="text-body-sm-strong text-ink">{t('Add FigJam plan')}</div>
                <div className="text-caption text-body leading-relaxed">
                  {t('Supports exported section PDFs, images, CSV, or direct text briefs.')}
                </div>
              </div>
              <div className="p-4 rounded-md bg-canvas-soft border border-hairline space-y-1">
                <div className="text-caption-mono text-mute">{t('02 · AUTO BREAKDOWN')}</div>
                <div className="text-body-sm-strong text-ink">{t('Split by team role')}</div>
                <div className="text-caption text-body leading-relaxed">
                  {t('Generates PBI + Sub-tasks with hour estimates and existing-code checks.')}
                </div>
              </div>
              <div className="p-4 rounded-md bg-canvas-soft border border-hairline space-y-1">
                <div className="text-caption-mono text-mute">{t('03 · READY TO SHIP')}</div>
                <div className="text-body-sm-strong text-ink">{t('Export to Azure Boards')}</div>
                <div className="text-caption text-body leading-relaxed">
                  {t('Edit titles or estimates inline, then export CSV or copy Markdown.')}
                </div>
              </div>
            </div>

            {!hasInputReady && (
              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setPlanInput(t('cardStudio.sampleRequirement'));
                    setClarifyData(null);
                  }}
                  className="h-9 px-4 rounded-pill bg-canvas text-ink border border-hairline-strong hover:border-ink hover:bg-canvas-soft text-body-sm font-medium inline-flex items-center gap-1.5 transition-colors"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{t('Load sample requirement to try')}</span>
                </button>
              </div>
            )}
          </section>
        )}

        {/* Loading Shimmer */}
        {loadingStep && (
          <section className="bg-canvas rounded-lg p-6 shadow-level-3 border border-hairline space-y-4">
            <div className="flex items-center gap-3">
              <RefreshCw className="w-5 h-5 animate-spin text-link shrink-0" />
              <div>
                <div className="text-body-md-strong text-ink">
                  {progressMessage ||
                    (loadingStep === 'clarify'
                      ? t('AI is reading the FigJam flow and checking for ambiguities...')
                      : t('AI is breaking down the Parent PBI and role-based Sub-tasks...'))}
                </div>
                <div className="text-caption text-mute">
                  {loadingStep === 'verify'
                    ? t('Comparing drafted cards against real source code in Azure DevOps Git...')
                    : t('Typically takes about 5–20 seconds')}
                </div>
              </div>
            </div>
            <div className="space-y-2.5 animate-pulse pt-2">
              <div className="h-4 bg-canvas-soft-2 rounded w-3/4" />
              <div className="h-4 bg-canvas-soft-2 rounded w-full" />
              <div className="h-20 bg-canvas-soft-2 rounded w-full" />
            </div>
          </section>
        )}

        {/* Step 1: Clarification Panel */}
        {clarifyData && !loadingStep && (
          <section className="bg-canvas rounded-lg shadow-level-3 border border-link/40 overflow-hidden">
            <div
              onClick={() => setShowClarifyPanel((v) => !v)}
              className="px-4 sm:px-6 py-4 bg-link-bg-soft/40 border-b border-hairline flex items-center justify-between gap-3 cursor-pointer"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <HelpCircle className="w-5 h-5 text-link shrink-0" />
                <div className="min-w-0">
                  <div className="text-body-md-strong text-ink">
                    {t('Initial Analysis & Clarifying Questions ({{count}})', {
                      count: clarifyData.questions.length,
                    })}
                  </div>
                  <div className="text-caption text-body truncate">
                    {t(
                      'Answer only what you need, or leave blank to use the suggested default and generate cards.'
                    )}
                  </div>
                </div>
              </div>
              {showClarifyPanel ? (
                <ChevronDown className="w-4 h-4 text-mute shrink-0" />
              ) : (
                <ChevronRight className="w-4 h-4 text-mute shrink-0" />
              )}
            </div>

            {showClarifyPanel && (
              <div className="p-4 sm:p-6 space-y-4">
                {clarifyData.summary && (
                  <div className="p-3.5 rounded-md bg-canvas-soft border border-hairline text-body-sm text-ink leading-relaxed">
                    {clarifyData.summary}
                  </div>
                )}

                {(clarifyData.detectedFlows.length > 0 ||
                  clarifyData.existingMatches.length > 0) && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {clarifyData.detectedFlows.length > 0 && (
                      <div className="p-3 rounded-md bg-canvas-soft border border-hairline space-y-1.5">
                        <div className="text-caption-mono uppercase text-mute">
                          {t('DETECTED FLOWS / SCOPE')}
                        </div>
                        <ul className="space-y-1 text-caption text-body list-disc pl-4">
                          {clarifyData.detectedFlows.map((f, i) => (
                            <li key={i}>{f}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {clarifyData.existingMatches.length > 0 && (
                      <div className="p-3 rounded-md bg-success-soft/25 border border-success/30 space-y-1.5">
                        <div className="text-caption-mono uppercase text-success-deep">
                          {t('EXISTING PROJECT MAP MATCHES')}
                        </div>
                        <ul className="space-y-1 text-caption text-ink list-disc pl-4">
                          {clarifyData.existingMatches.map((m, i) => (
                            <li key={i}>{m}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}

                {clarifyData.questions.length > 0 && (
                  <div className="space-y-3">
                    {clarifyData.questions.map((q, idx) => (
                      <div
                        key={q.id || idx}
                        className="p-3.5 rounded-md bg-canvas-soft border border-hairline space-y-2"
                      >
                        <div className="text-body-sm-strong text-ink">
                          {idx + 1}. {q.question}
                        </div>
                        {q.why && (
                          <div className="text-caption text-mute">{q.why}</div>
                        )}
                        <input
                          type="text"
                          value={q.answer || ''}
                          onChange={(e) => {
                            const val = e.target.value;
                            setClarifyData((prev) => ({
                              ...prev,
                              questions: prev.questions.map((item, i) =>
                                i === idx ? { ...item, answer: val } : item
                              ),
                            }));
                          }}
                          placeholder={
                            q.suggestedDefault
                              ? t('Default if left blank: {{default}}', {
                                  default: q.suggestedDefault,
                                })
                              : t('Type an answer (or leave blank)...')
                          }
                          className="w-full h-9 px-3 rounded-sm bg-canvas border border-hairline focus:border-ink focus:outline-none text-body-sm text-ink"
                        />
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => handleGenerateCards(true)}
                    disabled={loadingStep !== null}
                    className="h-10 px-5 rounded-sm bg-primary text-on-primary hover:bg-ink/90 text-body-sm-strong inline-flex items-center gap-2 transition-colors"
                  >
                    <Wand2 className="w-4 h-4" />
                    <span>{t('Step 2: Generate PBI + Sub-tasks')}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}
          </section>
        )}

        {/* Step 2: Generated Cards Results */}
        {result && !loadingStep && (
          <div className="space-y-5">
            {/* Impact Summary & Export Bar */}
            <section className="bg-canvas rounded-lg p-4 sm:p-5 shadow-level-4 border border-hairline space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="text-caption-mono uppercase text-mute">
                    {t('GENERATED PLAN SUMMARY')}
                  </div>
                  <div className="flex flex-wrap items-baseline gap-3 mt-1">
                    <span className="text-display-md font-mono text-ink">
                      1 PBI + <AnimatedCounter value={result.tasks.length} /> Tasks
                    </span>
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-link-bg-soft text-link-deep border border-link/30 text-caption-mono font-medium">
                      <Clock className="w-3.5 h-3.5" />
                      {t('Total')} <AnimatedCounter value={totalEstimateHours} suffix="h" />
                    </span>
                  </div>
                </div>

                {/* Export & Copy All Actions */}
                <div className="flex flex-wrap items-center gap-2">
                  {repoStructure?.allFilePaths?.length > 0 && (
                    <button
                      type="button"
                      onClick={handleManualVerifyWithRepo}
                      disabled={loadingStep !== null}
                      title={t(
                        'Read real source files in the selected repository to verify and prune already-implemented cards'
                      )}
                      className="h-9 px-3 rounded-sm bg-success-soft/60 text-success-deep border border-success/40 hover:bg-success-soft text-body-sm-strong inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
                    >
                      <ShieldCheck className="w-4 h-4" />
                      <span>{t('Verify Repo Code')}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={handleExportAzureCsv}
                    className="h-9 px-3.5 rounded-sm bg-primary text-on-primary hover:bg-ink/90 text-body-sm-strong inline-flex items-center gap-1.5 transition-colors"
                    title={t(
                      'Download a parent-child CSV (Parent PBI → Child Tasks) ready to import into Azure Boards'
                    )}
                  >
                    {csvExported ? (
                      <>
                        <Check className="w-4 h-4 text-success" />
                        <span>{t('CSV Downloaded')}</span>
                      </>
                    ) : (
                      <>
                        <FileSpreadsheet className="w-4 h-4" />
                        <span>{t('Export Azure Boards CSV')}</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      handleCopy('all', formatAllCardsMarkdown(result, referenceLink))
                    }
                    className="h-9 px-3 rounded-sm bg-canvas text-ink border border-hairline hover:border-ink text-body-sm-strong inline-flex items-center gap-1.5 transition-colors"
                  >
                    {copiedId === 'all' ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-success" />
                        <span>{t('Copied')}</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>{t('Copy All')}</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Impact Breakdown Pills */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {['reuse', 'modify', 'new', 'verify'].map((ct) => (
                  <div
                    key={ct}
                    className="p-2.5 rounded-md bg-canvas-soft border border-hairline flex items-center justify-between"
                  >
                    <span
                      className={`px-2 py-0.5 rounded-full border text-[11px] font-mono font-medium ${getChangeTypeBadgeClass(
                        ct
                      )}`}
                    >
                      {CHANGE_TYPES[ct].short}
                    </span>
                    <span className="text-body-md-strong font-mono text-ink">
                      {result.impactSummary?.[ct] || 0}
                    </span>
                  </div>
                ))}
              </div>

              {result.impactSummary?.notes && (
                <div className="text-caption text-body bg-canvas-soft/80 px-3 py-2 rounded-sm border border-hairline">
                  <strong className="text-ink">{t('AI Notes:')}</strong>{' '}
                  {result.impactSummary.notes}
                </div>
              )}

              {/* Repo Code Verification Summary Banner */}
              {verifySummary && (
                <div className="p-3 rounded-md bg-success-soft/30 border border-success/35 space-y-1.5 text-caption">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-success-deep font-medium">
                      <ShieldCheck className="w-4 h-4 shrink-0" />
                      <span>
                        {verifySummary.filesRead > 0
                          ? t('Verified against repo "{{repoName}}" ({{count}} files read)', {
                              repoName: verifySummary.repoName,
                              count: verifySummary.filesRead,
                            })
                          : t('Verified against repo "{{repoName}}"', {
                              repoName: verifySummary.repoName,
                            })}
                      </span>
                    </div>
                    {verifySummary.filesRead > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px]">
                        <span className="px-2 py-0.5 rounded-full bg-warning-soft text-warning-deep border border-warning/30">
                          {t('Pruned {{count}}', { count: verifySummary.removed || 0 })}
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-link-bg-soft text-link-deep border border-link/30">
                          {t('Refined {{count}}', { count: verifySummary.refined || 0 })}
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-canvas border border-hairline text-ink">
                          {t('Confirmed new {{count}}', {
                            count: verifySummary.confirmedNew || 0,
                          })}
                        </span>
                      </div>
                    )}
                  </div>
                  {verifySummary.note && (
                    <div className="text-body">{verifySummary.note}</div>
                  )}
                  {verifySummary.filePaths?.length > 0 && (
                    <div className="text-[11px] font-mono text-mute flex flex-wrap items-center gap-1 pt-0.5">
                      <span>{t('Files inspected:')}</span>
                      {verifySummary.filePaths.map((fp) => (
                        <span
                          key={fp}
                          title={fp}
                          className="px-1.5 py-0.5 rounded-xs bg-canvas border border-hairline text-body"
                        >
                          {fp.split('/').pop()}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </section>

            {/* Parent PBI Card (Editable) */}
            <section className="bg-canvas rounded-lg p-4 sm:p-5 shadow-level-3 border-2 border-ink/20 space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-link-bg-soft text-link-deep border border-link/30 text-caption-mono font-medium uppercase">
                  <FolderKanban className="w-3.5 h-3.5" />
                  {t('PARENT PBI')}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    handleCopy('pbi', formatPbiMarkdown(result.pbi, referenceLink))
                  }
                  className="h-7 px-2.5 rounded-sm bg-canvas-soft border border-hairline hover:border-ink text-caption-mono text-ink inline-flex items-center gap-1.5 transition-colors"
                >
                  {copiedId === 'pbi' ? (
                    <>
                      <Check className="w-3 h-3 text-success" />
                      <span>{t('Copied')}</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3" />
                      <span>{t('Copy PBI')}</span>
                    </>
                  )}
                </button>
              </div>

              <div>
                <label className="block text-[11px] font-mono uppercase text-mute mb-1">
                  {t('PBI TITLE')}
                </label>
                <input
                  type="text"
                  value={result.pbi.title}
                  onChange={(e) => updatePbiField('title', e.target.value)}
                  className="w-full h-9 px-3 rounded-sm bg-canvas-soft border border-hairline focus:border-ink focus:outline-none text-body-md-strong text-ink"
                />
              </div>

              <div>
                <label className="block text-[11px] font-mono uppercase text-mute mb-1">
                  {t('DESCRIPTION')}
                </label>
                <textarea
                  value={result.pbi.description}
                  onChange={(e) => updatePbiField('description', e.target.value)}
                  rows={2}
                  className="w-full p-2.5 rounded-sm bg-canvas-soft border border-hairline focus:border-ink focus:outline-none text-body-sm text-ink resize-y"
                />
              </div>

              <div>
                <label className="block text-[11px] font-mono uppercase text-mute mb-1">
                  {t('ACCEPTANCE CRITERIA (1 item per line)')}
                </label>
                <textarea
                  value={(result.pbi.acceptanceCriteria || []).join('\n')}
                  onChange={(e) =>
                    updatePbiField(
                      'acceptanceCriteria',
                      e.target.value.split('\n').filter((l) => l.trim().length > 0)
                    )
                  }
                  rows={Math.max(3, (result.pbi.acceptanceCriteria || []).length)}
                  className="w-full p-2.5 rounded-sm bg-canvas-soft border border-hairline focus:border-ink focus:outline-none text-body-sm text-ink resize-y"
                />
              </div>
            </section>

            {/* Sub-tasks Filter & Editable List */}
            <section className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5 text-caption-mono">
                  <span className="inline-flex items-center gap-1 text-mute mr-1">
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                    {t('ROLE:')}
                  </span>
                  {['ALL', ...TARGET_ROLES.map((r) => r.id)].map((r) => {
                    const count =
                      r === 'ALL'
                        ? result.tasks.length
                        : result.tasks.filter((t) => t.role === r).length;
                    if (r !== 'ALL' && count === 0) return null;
                    return (
                      <button
                        key={r}
                        type="button"
                        onClick={() => setRoleFilter(r)}
                        className={`px-2.5 py-1 rounded-full border transition-colors ${
                          roleFilter === r
                            ? 'bg-primary text-on-primary border-ink font-medium'
                            : 'bg-canvas text-body border-hairline hover:text-ink'
                        }`}
                      >
                        {r === 'ALL'
                          ? t('All ({{count}})', { count })
                          : `${r} (${count})`}
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={addCustomTask}
                  className="h-8 px-3 rounded-sm bg-canvas border border-hairline hover:border-ink text-caption-mono text-ink inline-flex items-center gap-1.5 transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{t('Add Sub-task')}</span>
                </button>
              </div>

              <div className="space-y-3">
                {filteredTasks.map((task) => {
                  const ctMeta = CHANGE_TYPES[task.changeType] || CHANGE_TYPES.new;
                  const ctDesc =
                    changeTypeDescriptions[task.changeType] ||
                    changeTypeDescriptions.new;
                  const cycleChangeType = () => {
                    const idx = CHANGE_TYPE_CYCLE.indexOf(task.changeType);
                    const next =
                      CHANGE_TYPE_CYCLE[(idx + 1) % CHANGE_TYPE_CYCLE.length];
                    updateTask(task.id, { changeType: next });
                  };

                  return (
                    <div
                      key={task.id}
                      className="bg-canvas rounded-lg p-4 shadow-level-2 border border-hairline hover:border-hairline-strong transition-colors space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`px-2 py-0.5 rounded-full border text-[11px] font-mono font-medium ${getRoleBadgeClass(
                              task.role
                            )}`}
                          >
                            {task.role}
                          </span>
                          <button
                            type="button"
                            onClick={cycleChangeType}
                            title={t('{{desc}} (Click to cycle status)', {
                              desc: ctDesc,
                            })}
                            className={`px-2 py-0.5 rounded-full border text-[11px] font-mono font-medium cursor-pointer transition-opacity hover:opacity-80 ${getChangeTypeBadgeClass(
                              task.changeType
                            )}`}
                          >
                            {ctMeta.label}
                          </button>
                          {task.existingRef && task.existingRef !== '-' && (
                            <span className="text-[11px] font-mono text-mute bg-canvas-soft px-2 py-0.5 rounded-sm border border-hairline">
                              Ref: {task.existingRef}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5">
                          <div className="inline-flex items-center gap-1 bg-canvas-soft border border-hairline rounded-sm px-2 h-7">
                            <Clock className="w-3 h-3 text-mute" />
                            <input
                              type="number"
                              min="0"
                              step="0.5"
                              value={task.estimateHours}
                              onChange={(e) =>
                                updateTask(task.id, {
                                  estimateHours: Math.max(0, Number(e.target.value) || 0),
                                })
                              }
                              className="w-11 bg-transparent text-right text-caption-mono text-ink font-medium focus:outline-none"
                            />
                            <span className="text-caption-mono text-mute">h</span>
                          </div>

                          <button
                            type="button"
                            onClick={() =>
                              handleCopy(task.id, formatTaskMarkdown(task))
                            }
                            title={t('Copy this card')}
                            className="h-7 px-2 rounded-sm bg-canvas-soft border border-hairline hover:border-ink text-caption-mono text-ink inline-flex items-center gap-1"
                          >
                            {copiedId === task.id ? (
                              <Check className="w-3 h-3 text-success" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() => deleteTask(task.id)}
                            title={t('Delete this card')}
                            className="h-7 w-7 rounded-sm bg-canvas-soft border border-hairline hover:border-error hover:text-error-deep text-mute inline-flex items-center justify-center transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <input
                        type="text"
                        value={task.title}
                        onChange={(e) =>
                          updateTask(task.id, { title: e.target.value })
                        }
                        className="w-full h-8 px-2.5 rounded-sm bg-canvas-soft border border-hairline focus:border-ink focus:outline-none text-body-sm-strong text-ink"
                      />

                      <textarea
                        value={task.description}
                        onChange={(e) =>
                          updateTask(task.id, { description: e.target.value })
                        }
                        rows={2}
                        placeholder={t('Implementation details...')}
                        className="w-full p-2.5 rounded-sm bg-canvas-soft border border-hairline focus:border-ink focus:outline-none text-caption text-body focus:text-ink resize-y"
                      />

                      {task.verifyReason && (
                        <div
                          className={`px-2.5 py-1.5 rounded-sm border text-[11px] flex items-start gap-1.5 ${
                            task.verifyVerdict === 'partial_exists'
                              ? 'bg-link-bg-soft/40 border-link/30 text-link-deep'
                              : 'bg-success-soft/30 border-success/30 text-success-deep'
                          }`}
                        >
                          <FileCode2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                          <span className="break-words">
                            <strong>
                              {task.verifyVerdict === 'partial_exists'
                                ? t('Refined from code')
                                : task.verifyVerdict === 'restored'
                                ? t('Card restored')
                                : t('Verified in code')}
                              {task.verifyEvidence ? ` (${task.verifyEvidence})` : ''}:
                            </strong>{' '}
                            {task.verifyReason}
                          </span>
                        </div>
                      )}

                      {task.acceptanceCriteria?.length > 0 && (
                        <div className="pt-1 space-y-1">
                          <div className="text-[11px] font-mono uppercase text-mute">
                            {t('DONE CRITERIA')}
                          </div>
                          <ul className="space-y-1 text-caption text-body">
                            {task.acceptanceCriteria.map((ac, i) => (
                              <li key={i} className="flex items-start gap-1.5">
                                <CheckCircle2 className="w-3.5 h-3.5 text-success shrink-0 mt-0.5" />
                                <span>{ac}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Soft-Removed Cards Panel (Pruned because already implemented in Repo — 1-click Restore) */}
            {removedTasks.length > 0 && (
              <section className="bg-canvas rounded-lg shadow-level-2 border border-warning/40 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowRemovedTasks((v) => !v)}
                  className="w-full px-4 sm:px-5 py-3.5 bg-warning-soft/35 flex items-center justify-between gap-2 text-left hover:bg-warning-soft/50 transition-colors"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <ShieldCheck className="w-4 h-4 text-warning-deep shrink-0" />
                    <div className="min-w-0">
                      <div className="text-body-sm-strong text-ink">
                        {t('Auto-pruned cards — already found in codebase ({{count}})', {
                          count: removedTasks.length,
                        })}
                      </div>
                      <div className="text-caption text-body truncate">
                        {t(
                          'Excluded from CSV Export / Copy All (click "Restore" to bring any card back).'
                        )}
                      </div>
                    </div>
                  </div>
                  {showRemovedTasks ? (
                    <ChevronDown className="w-4 h-4 text-mute shrink-0" />
                  ) : (
                    <ChevronRight className="w-4 h-4 text-mute shrink-0" />
                  )}
                </button>

                {showRemovedTasks && (
                  <div className="divide-y divide-hairline">
                    {removedTasks.map((rt) => (
                      <div
                        key={rt.id}
                        className="p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3 bg-canvas-soft/40"
                      >
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`px-2 py-0.5 rounded-full border text-[11px] font-mono font-medium ${getRoleBadgeClass(
                                rt.role
                              )}`}
                            >
                              {rt.role}
                            </span>
                            <span className="px-2 py-0.5 rounded-full bg-success-soft text-success-deep border border-success/30 text-[11px] font-mono font-medium">
                              {t('Already in code')}
                            </span>
                            {rt.verifyEvidence && (
                              <span className="text-[11px] font-mono text-link inline-flex items-center gap-1">
                                <FileCode2 className="w-3 h-3" />
                                {rt.verifyEvidence}
                              </span>
                            )}
                          </div>
                          <div className="text-body-sm-strong text-mute line-through">
                            {rt.title}
                          </div>
                          {rt.verifyReason && (
                            <div className="text-caption text-body">
                              <strong className="text-ink">{t('Code evidence:')}</strong>{' '}
                              {rt.verifyReason}
                            </div>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() => handleRestoreRemovedTask(rt.id)}
                          className="h-8 px-3 rounded-sm bg-canvas border border-hairline hover:border-ink text-caption-mono text-ink inline-flex items-center gap-1.5 shrink-0 self-start transition-colors"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>{t('Restore')}</span>
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}
          </div>
        )}
      </div>
      </div>
    </div>
  );
}
