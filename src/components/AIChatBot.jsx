import React, { useState, useRef, useEffect, useMemo } from 'react';
import {
  Bot,
  X,
  Send,
  KeyRound,
  Sparkles,
  Trash2,
  Eye,
  EyeOff,
  CheckCircle2,
  ShieldCheck,
  Settings2,
  RotateCcw,
} from 'lucide-react';
import {
  DONE_STATES,
  isCodeReviewState,
  getDetailedStateCategory,
  getWorkItemTypeMeta,
  isIncompleteTaskOrBug,
  formatNumber,
  cleanLatexMath,
} from '../utils/workItemHelpers.js';
import CustomDropdown from './CustomDropdown.jsx';

const AI_KEY_STORAGE = 'meowsprint_ai_api_key_v1';
const AI_PROVIDER_STORAGE = 'meowsprint_ai_provider_v1';
const AI_MODEL_STORAGE = 'meowsprint_ai_model_v1';
const AI_ENDPOINT_STORAGE = 'meowsprint_ai_endpoint_v1';
const AI_CONSENT_STORAGE = 'meowsprint_ai_privacy_consent_v1';

const PROVIDER_PRESETS = {
  default: {
    label: 'Default (ค่าเริ่มต้น)',
    defaultModel: '',
    defaultEndpoint: '',
    keyPlaceholder: 'ใช้งานการตั้งค่าเริ่มต้นของระบบ',
    modelHint: 'ค่าเริ่มต้นของระบบ',
  },
  gemini: {
    label: 'Google Gemini API',
    defaultModel: 'gemini-2.0-flash',
    defaultEndpoint: 'https://generativelanguage.googleapis.com/v1beta',
    keyPlaceholder: 'กรอก Gemini API Key (AIza...)',
    modelHint: 'เช่น gemini-2.0-flash, gemini-1.5-pro',
  },
  claude: {
    label: 'Anthropic Claude API',
    defaultModel: 'claude-3-5-sonnet-latest',
    defaultEndpoint: 'https://api.anthropic.com/v1/messages',
    keyPlaceholder: 'กรอก Anthropic API Key (sk-ant-...)',
    modelHint: 'เช่น claude-3-5-sonnet-latest, claude-3-5-haiku-latest',
  },
  openai: {
    label: 'OpenAI API',
    defaultModel: 'gpt-4o-mini',
    defaultEndpoint: 'https://api.openai.com/v1/chat/completions',
    keyPlaceholder: 'กรอก OpenAI API Key (sk-...)',
    modelHint: 'เช่น gpt-4o-mini, gpt-4o',
  },
  custom: {
    label: 'Custom / เจ้าอื่นๆ (TokenMe, OpenRouter, Groq, DeepSeek, Ollama)',
    defaultModel: 'google/gemma-4-31b-it',
    defaultEndpoint: 'https://api.tokenme.limited/api/v1/chat/completions',
    keyPlaceholder: 'กรอก API Key ของผู้ให้บริการ (เช่น TokenMe API Key)',
    modelHint: 'เช่น google/gemma-4-31b-it, deepseek-chat, llama-3.3-70b-versatile',
  },
};

const CUSTOM_QUICK_PRESETS = [
  {
    name: 'TokenMe',
    endpoint: 'https://api.tokenme.limited/api/v1/chat/completions',
    model: 'google/gemma-4-31b-it',
  },
  {
    name: 'OpenRouter',
    endpoint: 'https://openrouter.ai/api/v1/chat/completions',
    model: 'meta-llama/llama-3.3-70b-instruct',
  },
  {
    name: 'Groq',
    endpoint: 'https://api.groq.com/openai/v1/chat/completions',
    model: 'llama-3.3-70b-versatile',
  },
  {
    name: 'DeepSeek',
    endpoint: 'https://api.deepseek.com/v1/chat/completions',
    model: 'deepseek-chat',
  },
  {
    name: 'Mistral',
    endpoint: 'https://api.mistral.ai/v1/chat/completions',
    model: 'mistral-small-latest',
  },
  {
    name: 'Ollama (Local)',
    endpoint: 'http://localhost:11434/v1/chat/completions',
    model: 'llama3.2',
  },
];

/**
 * Discord-style inline & block Markdown renderer for AI Chat messages.
 * Supports: ***bold italic***, **bold**, __underline__, *italic*, _italic_, ~~strikethrough~~,
 * `inline code`, ```code blocks```, ### headings, > blockquotes, and bullet/numbered lists.
 */
function parseDiscordInline(text, keyPrefix = 'in', onSelectCard) {
  if (!text) return null;
  const tokenRegex =
    /(\*\*\*[\s\S]+?\*\*\*|\*\*[\s\S]+?\*\*|__[\s\S]+?__|~~[\s\S]+?~~|`[^`\n]+`|\*[^*\n]+\*|_[^_\n]+_)/g;
  const parts = String(text).split(tokenRegex);

  return parts.map((part, idx) => {
    if (!part) return null;
    const key = `${keyPrefix}-${idx}`;

    if (part.startsWith('***') && part.endsWith('***') && part.length > 6) {
      return (
        <strong key={key} className="font-bold italic text-ink">
          {parseDiscordInline(part.slice(3, -3), key, onSelectCard)}
        </strong>
      );
    }
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={key} className="font-semibold text-ink">
          {parseDiscordInline(part.slice(2, -2), key, onSelectCard)}
        </strong>
      );
    }
    if (part.startsWith('__') && part.endsWith('__') && part.length > 4) {
      return (
        <span key={key} className="underline underline-offset-2">
          {parseDiscordInline(part.slice(2, -2), key, onSelectCard)}
        </span>
      );
    }
    if (part.startsWith('~~') && part.endsWith('~~') && part.length > 4) {
      return (
        <del key={key} className="line-through opacity-75">
          {parseDiscordInline(part.slice(2, -2), key, onSelectCard)}
        </del>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={key}
          className="px-1.5 py-0.5 mx-0.5 rounded-xs bg-canvas-soft-2 border border-hairline font-mono text-[12px] text-link-deep"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    if (
      ((part.startsWith('*') && part.endsWith('*')) ||
        (part.startsWith('_') && part.endsWith('_'))) &&
      part.length > 2
    ) {
      return (
        <em key={key} className="italic">
          {parseDiscordInline(part.slice(1, -1), key, onSelectCard)}
        </em>
      );
    }

    // Plain text: detect #<cardId> mentions and render as blue underlined clickable link
    const cardTokens = part.split(/(#\d+)/g);
    if (cardTokens.length > 1) {
      return cardTokens.map((chunk, cIdx) => {
        const m = chunk.match(/^#(\d+)$/);
        if (m) {
          const cardId = Number(m[1]);
          return (
            <button
              key={`${key}-cid-${cIdx}`}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                if (onSelectCard) {
                  onSelectCard(cardId);
                }
              }}
              title={`คลิกเพื่อดูรายละเอียดการ์ด #${cardId}`}
              className="text-link underline hover:text-link-deep font-mono font-medium inline cursor-pointer select-text mx-0.5"
            >
              #{cardId}
            </button>
          );
        }
        return chunk;
      });
    }

    return part;
  });
}

function DiscordMarkdownMessage({ text, isUser = false, onSelectCard }) {
  if (!text) return null;
  const cleanText = cleanLatexMath(text);
  if (isUser) {
    return <span className="whitespace-pre-wrap break-words">{cleanText}</span>;
  }

  // Split by fenced code blocks ```lang ... ```
  const blocks = String(cleanText).split(/(```[\s\S]*?```)/g);

  return (
    <div className="space-y-1.5 leading-relaxed break-words">
      {blocks.map((block, bIdx) => {
        if (!block) return null;
        if (block.startsWith('```') && block.endsWith('```')) {
          const inner = block.slice(3, -3).replace(/^[a-zA-Z0-9_-]+\n/, '');
          return (
            <pre
              key={`cb-${bIdx}`}
              className="p-2.5 rounded-sm bg-primary text-on-primary font-mono text-[11px] overflow-x-auto my-1.5"
            >
              <code>{inner.trim()}</code>
            </pre>
          );
        }

        const lines = block.split('\n');
        return (
          <div key={`tb-${bIdx}`} className="space-y-1">
            {lines.map((line, lIdx) => {
              const trimmed = line.trim();
              if (!trimmed) {
                return <div key={`ln-${lIdx}`} className="h-1.5" />;
              }

              // Horizontal rule
              if (/^(-{3,}|\*{3,})$/.test(trimmed)) {
                return (
                  <hr
                    key={`ln-${lIdx}`}
                    className="border-hairline my-1.5"
                  />
                );
              }

              // Headings (#, ##, ###)
              const headingMatch = trimmed.match(/^(#{1,4})\s+(.*)$/);
              if (headingMatch) {
                const level = headingMatch[1].length;
                const hText = headingMatch[2];
                return (
                  <div
                    key={`ln-${lIdx}`}
                    className={`font-semibold text-ink pt-1 ${
                      level === 1
                        ? 'text-body-md'
                        : level === 2
                        ? 'text-body-sm'
                        : 'text-caption uppercase tracking-wide text-body'
                    }`}
                  >
                    {parseDiscordInline(hText, `h-${bIdx}-${lIdx}`, onSelectCard)}
                  </div>
                );
              }

              // Blockquote (> ...)
              if (trimmed.startsWith('>')) {
                const quoteText = trimmed.replace(/^>\s?/, '');
                return (
                  <div
                    key={`ln-${lIdx}`}
                    className="pl-2.5 border-l-2 border-link/60 text-body italic"
                  >
                    {parseDiscordInline(quoteText, `q-${bIdx}-${lIdx}`, onSelectCard)}
                  </div>
                );
              }

              // Unordered list (- item or * item or • item)
              const ulMatch = line.match(/^(\s*)([-*•])\s+(.*)$/);
              if (ulMatch) {
                const indent = Math.min(3, Math.floor(ulMatch[1].length / 2));
                return (
                  <div
                    key={`ln-${lIdx}`}
                    style={{ paddingLeft: `${indent * 12}px` }}
                    className="flex items-start gap-1.5"
                  >
                    <span className="text-link font-bold select-none mt-0.5">
                      •
                    </span>
                    <span className="flex-1 min-w-0">
                      {parseDiscordInline(ulMatch[3], `ul-${bIdx}-${lIdx}`, onSelectCard)}
                    </span>
                  </div>
                );
              }

              // Ordered list (1. item)
              const olMatch = line.match(/^(\s*)(\d+\.)\s+(.*)$/);
              if (olMatch) {
                const indent = Math.min(3, Math.floor(olMatch[1].length / 2));
                return (
                  <div
                    key={`ln-${lIdx}`}
                    style={{ paddingLeft: `${indent * 12}px` }}
                    className="flex items-start gap-1.5"
                  >
                    <span className="font-mono text-caption text-ink font-semibold select-none shrink-0">
                      {olMatch[2]}
                    </span>
                    <span className="flex-1 min-w-0">
                      {parseDiscordInline(olMatch[3], `ol-${bIdx}-${lIdx}`, onSelectCard)}
                    </span>
                  </div>
                );
              }

              return (
                <div key={`ln-${lIdx}`}>
                  {parseDiscordInline(line, `p-${bIdx}-${lIdx}`, onSelectCard)}
                </div>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}

export default function AIChatBot({
  config,
  project: propProject,
  selectedTeams = [],
  allTeams = [],
  iteration,
  allIterations = [],
  iterationName: propIterationName,
  items = [],
  allSprintItems = [],
  analytics,
  capacities = [],
  onSelectCard,
}) {
  const project = propProject || config?.project || 'Project';
  const iterationName =
    propIterationName || iteration?.name || 'Current Sprint';

  const [isOpen, setIsOpen] = useState(false);
  const [hasConsented, setHasConsented] = useState(
    () => localStorage.getItem(AI_CONSENT_STORAGE) === 'accepted'
  );
  const [showKeyConfig, setShowKeyConfig] = useState(false);

  const [serverAiConfig, setServerAiConfig] = useState(() => config?.aiConfig || null);

  const [provider, setProvider] = useState(
    () => localStorage.getItem(AI_PROVIDER_STORAGE) || 'default'
  );
  const [apiKey, setApiKey] = useState(
    () => localStorage.getItem(AI_KEY_STORAGE) || ''
  );
  const [customModel, setCustomModel] = useState(
    () =>
      localStorage.getItem(AI_MODEL_STORAGE) ||
      PROVIDER_PRESETS[localStorage.getItem(AI_PROVIDER_STORAGE) || 'default']
        ?.defaultModel ||
      ''
  );
  const [customEndpoint, setCustomEndpoint] = useState(
    () =>
      localStorage.getItem(AI_ENDPOINT_STORAGE) ||
      PROVIDER_PRESETS[localStorage.getItem(AI_PROVIDER_STORAGE) || 'default']
        ?.defaultEndpoint ||
      ''
  );
  const [showKey, setShowKey] = useState(false);

  // Fetch server AI configuration on mount to support Default system provider
  useEffect(() => {
    let active = true;
    fetch('/api/ai-config')
      .then((res) => (res.ok ? res.json() : null))
      .then((cfg) => {
        if (!active || !cfg) return;
        setServerAiConfig(cfg);

        // If user hasn't explicitly customized provider in localStorage, default to 'default'
        const storedProvider = localStorage.getItem(AI_PROVIDER_STORAGE);
        if (!storedProvider) {
          setProvider('default');
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const providerOptions = useMemo(() => {
    return [
      { value: 'default', label: 'Default (ค่าเริ่มต้น)' },
      { value: 'gemini', label: 'Google Gemini API' },
      { value: 'claude', label: 'Anthropic Claude API' },
      { value: 'openai', label: 'OpenAI API (GPT-4o / o3-mini)' },
      {
        value: 'custom',
        label: 'Custom / เจ้าอื่นๆ (TokenMe, OpenRouter, Groq, DeepSeek, Ollama)',
      },
    ];
  }, []);

  const [messages, setMessages] = useState([
    {
      role: 'assistant',
      text: 'สวัสดีครับ! ผมคือ MeowSprint AI Assistant รองรับทั้ง Gemini, Claude, OpenAI และ Custom Provider (เช่น TokenMe, OpenRouter, Groq, DeepSeek, Ollama) คุณสามารถตั้งค่า API Token เพื่อช่วยวิเคราะห์ภาพรวม Sprint, สรุปภาระงานของแต่ละคน, หรือหาการ์ดที่ติดปัญหาได้ทันทีครับ',
    },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const chatEndRef = useRef(null);

  useEffect(() => {
    if (isOpen && hasConsented) {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, isOpen, hasConsented]);

  const handleProviderChange = (newProvider) => {
    setProvider(newProvider);
    if (newProvider === 'default') {
      setCustomModel(serverAiConfig?.defaultModel || '');
      setCustomEndpoint(serverAiConfig?.defaultEndpoint || '');
    } else {
      const preset = PROVIDER_PRESETS[newProvider] || PROVIDER_PRESETS.gemini;
      setCustomModel(preset.defaultModel);
      setCustomEndpoint(preset.defaultEndpoint);
    }
  };

  const handleAcceptConsent = () => {
    try {
      localStorage.setItem(AI_CONSENT_STORAGE, 'accepted');
    } catch {
      // ignore
    }
    setHasConsented(true);
  };

  const handleDeclineConsent = () => {
    try {
      localStorage.removeItem(AI_CONSENT_STORAGE);
    } catch {
      // ignore
    }
    setHasConsented(false);
    setIsOpen(false);
  };

  const handleSaveKey = (e) => {
    e.preventDefault();
    if (provider === 'default') {
      localStorage.setItem(AI_PROVIDER_STORAGE, 'default');
      setShowKeyConfig(false);
      return;
    }
    const cleanKey = apiKey.trim();
    const cleanModel =
      customModel.trim() ||
      PROVIDER_PRESETS[provider]?.defaultModel ||
      'gpt-4o-mini';
    let cleanEndpoint =
      customEndpoint.trim() ||
      PROVIDER_PRESETS[provider]?.defaultEndpoint ||
      '';

    if (
      (provider === 'custom' || provider === 'openai') &&
      cleanEndpoint &&
      !cleanEndpoint.endsWith('/chat/completions') &&
      !cleanEndpoint.includes('/chat/completions?')
    ) {
      cleanEndpoint = cleanEndpoint.replace(/\/$/, '') + '/chat/completions';
      setCustomEndpoint(cleanEndpoint);
    }

    localStorage.setItem(AI_PROVIDER_STORAGE, provider);
    localStorage.setItem(AI_MODEL_STORAGE, cleanModel);
    localStorage.setItem(AI_ENDPOINT_STORAGE, cleanEndpoint);

    if (cleanKey) {
      localStorage.setItem(AI_KEY_STORAGE, cleanKey);
      setShowKeyConfig(false);
    } else if (
      provider === 'custom' &&
      (cleanEndpoint.includes('localhost') || cleanEndpoint.includes('127.0.0.1'))
    ) {
      localStorage.removeItem(AI_KEY_STORAGE);
      setShowKeyConfig(false);
    } else {
      localStorage.removeItem(AI_KEY_STORAGE);
    }
  };

  // Build comprehensive Workspace & Sprint Context for the AI
  const sprintContextText = useMemo(() => {
    const teamStr =
      selectedTeams.length > 0 ? selectedTeams.join(', ') : 'All Teams';
    const allTeamNames = (allTeams.length > 0 ? allTeams : [{ name: teamStr }])
      .map((t) => t.name || t)
      .join(', ');

    const allIterSummaries = (allIterations.length > 0 ? allIterations : [iteration])
      .filter(Boolean)
      .map(
        (it) =>
          `- ${it.name} (${it.startDate ? it.startDate.slice(0, 10) : ''} ถึง ${it.finishDate ? it.finishDate.slice(0, 10) : ''}) [${it.timeframe || 'sprint'}] Path: ${it.path}`
      )
      .join('\n');

    // Combine current items + allSprintItems without duplicates
    const itemMap = new Map();
    for (const it of [...items, ...(allSprintItems || [])]) {
      if (it?.id) itemMap.set(Number(it.id), it);
    }
    const combinedItems = Array.from(itemMap.values());

    const currentItems = items.length > 0 ? items : combinedItems;
    const incompleteItems = currentItems.filter(isIncompleteTaskOrBug);
    const overdueItems = currentItems.filter((i) => i.delayStatus === 'overdue');
    const reviewItems = currentItems.filter(
      (i) => getDetailedStateCategory(i.state) === 'review'
    );

    const assigneeLines = (analytics?.assignees || [])
      .map(
        (m) =>
          `- ${m.name}: ทั้งหมด ${m.total} ใบ (เสร็จ ${m.done}, กำลังทำ ${m.active}, รอทำ ${m.todo}), Planned ${formatNumber(m.plannedEffort)}h, Actual ${formatNumber(m.actualEffort)}h`
      )
      .join('\n');

    // Capacities & Team daily hours
    const capacityLines = (capacities || [])
      .map((cap) => {
        const memberName = cap.teamMember?.displayName || cap.name || 'Member';
        const daysOff = Array.isArray(cap.daysOff) ? cap.daysOff.length : 0;
        const totalHours = Array.isArray(cap.activities)
          ? cap.activities.reduce((acc, a) => acc + (a.capacityPerDay || 0), 0)
          : cap.capacityPerDay || 0;
        return `- ${memberName}: ${totalHours}h/วัน (วันหยุดลาในรอบนี้ ${daysOff} วัน)`;
      })
      .join('\n');

    // Group all items by sprint / iteration for complete cross-sprint intelligence (older, current, future)
    const itemsBySprint = new Map();
    for (const it of combinedItems) {
      const sPath = it.iterationPath || '';
      const sName = sPath ? sPath.split('\\').pop() : 'Unassigned Sprint';
      if (!itemsBySprint.has(sName)) {
        itemsBySprint.set(sName, { name: sName, path: sPath, items: [] });
      }
      itemsBySprint.get(sName).items.push(it);
    }

    const allSprintBreakdownLines = Array.from(itemsBySprint.values())
      .map((grp) => {
        const total = grp.items.length;
        const done = grp.items.filter((i) => DONE_STATES.has(i.state)).length;
        const active = grp.items.filter(
          (i) =>
            !DONE_STATES.has(i.state) &&
            (i.state === 'Active' ||
              i.state === 'In Progress' ||
              isCodeReviewState(i.state))
        ).length;
        const todo = Math.max(0, total - done - active);
        const planned = grp.items.reduce(
          (acc, i) => acc + (i.plannedEffort || 0),
          0
        );
        const actual = grp.items.reduce(
          (acc, i) => acc + (i.actualEffort || 0),
          0
        );
        const isCur =
          grp.name === iterationName ? ' [★ Sprint ปัจจุบันที่เลือกดู]' : '';
        return `- ${grp.name}${isCur}: รวม ${total} ใบ (เสร็จ ${done}, กำลังทำ ${active}, รอทำ ${todo}) · แผนรวม ${formatNumber(planned)}h / ทำจริง ${formatNumber(actual)}h`;
      })
      .join('\n');

    // Build Parent-Child map
    const childMap = new Map();
    for (const it of combinedItems) {
      if (it.parentId) {
        const pId = Number(it.parentId);
        if (!childMap.has(pId)) childMap.set(pId, []);
        childMap.get(pId).push(Number(it.id));
      }
    }

    // Build sprint distance map relative to current sprint so we can prioritize ±5 sprints
    const orderedIterations = [...(allIterations || [])].sort((a, b) =>
      String(a.startDate || a.path || '').localeCompare(
        String(b.startDate || b.path || '')
      )
    );
    const currentIterIdx = orderedIterations.findIndex(
      (it) =>
        (iteration?.path && it.path === iteration.path) ||
        (iterationName && it.name === iterationName)
    );
    const iterDistanceByPath = new Map();
    if (currentIterIdx >= 0) {
      orderedIterations.forEach((it, idx) => {
        const dist = Math.abs(idx - currentIterIdx);
        if (it.path) iterDistanceByPath.set(it.path, dist);
        if (it.name) iterDistanceByPath.set(it.name, dist);
      });
    }

    const getCardSprintDistance = (c) => {
      if (
        (iteration?.path && c.iterationPath === iteration.path) ||
        (iterationName && c.iterationPath?.split('\\').pop() === iterationName)
      ) {
        return 0;
      }
      if (c.iterationPath && iterDistanceByPath.has(c.iterationPath)) {
        return iterDistanceByPath.get(c.iterationPath);
      }
      const shortName = c.iterationPath?.split('\\').pop();
      if (shortName && iterDistanceByPath.has(shortName)) {
        return iterDistanceByPath.get(shortName);
      }
      return currentIterIdx >= 0 ? 999 : 1;
    };

    // Keep cards within ±5 sprints when iteration order is known, sorted closest-sprint first
    const scopedCards =
      currentIterIdx >= 0
        ? combinedItems.filter((c) => getCardSprintDistance(c) <= 5)
        : combinedItems;

    const sortedCards = [...scopedCards].sort((a, b) => {
      const distDiff = getCardSprintDistance(a) - getCardSprintDistance(b);
      if (distDiff !== 0) return distDiff;
      const aDone = DONE_STATES.has(a.state) ? 0 : 1;
      const bDone = DONE_STATES.has(b.state) ? 0 : 1;
      if (aDone !== bDone) return bDone - aDone;
      return (b.id || 0) - (a.id || 0);
    });

    // Fit current sprint in detail + ±5 neighboring sprints in compact 1-line format within ~55KB
    const MAX_CONTEXT_CARDS = 600;
    const MAX_CARD_CONTEXT_CHARS = 55000;
    const cardBlocks = [];
    let cardContextChars = 0;

    for (const c of sortedCards) {
      if (cardBlocks.length >= MAX_CONTEXT_CARDS) break;
      const sprintDist = getCardSprintDistance(c);
      const isCurrentSprintCard = sprintDist === 0;
      const typeMeta = getWorkItemTypeMeta(c.type);
      const owner = c.assignedTo?.name || 'Unassigned';
      const iterShort = c.iterationPath ? c.iterationPath.split('\\').pop() : iterationName;
      const areaShort = c.areaPath ? c.areaPath.split('\\').pop() : '';
      const prInfo = c.hasPr ? `[PR:${c.prCount || 1}]` : '';
      const delayInfo = c.delayStatus === 'overdue' ? `[Overdue ${c.delayDays || 0}d]` : '';

      let block;
      if (isCurrentSprintCard) {
        const parentItem = c.parentId ? itemMap.get(Number(c.parentId)) : null;
        const parentStr = c.parentId
          ? `Parent: #${c.parentId}${parentItem?.title ? ` (${parentItem.title})` : ''}`
          : '';
        const childIds = childMap.get(Number(c.id)) || [];
        const childrenStr = childIds.length > 0 ? `Children: [${childIds.map(cid => `#${cid}`).join(', ')}]` : '';

        const dates = [];
        if (c.startDate || c.rawStartDate) dates.push(`Start: ${(c.startDate || c.rawStartDate).slice(0, 10)}`);
        if (c.dueDate || c.finishDate || c.rawFinishDate) dates.push(`Due: ${(c.dueDate || c.finishDate || c.rawFinishDate).slice(0, 10)}`);
        if (c.closedDate) dates.push(`Closed: ${c.closedDate.slice(0, 10)}`);
        const dateStr = dates.length > 0 ? `Dates: ${dates.join(', ')}` : '';

        const tagsStr = Array.isArray(c.tags) && c.tags.length > 0 ? `Tags: ${c.tags.join(', ')}` : '';
        const extraMeta = [];
        if (c.priority) extraMeta.push(`Priority: ${c.priority}`);
        if (c.severity) extraMeta.push(`Severity: ${c.severity}`);
        if (c.activity) extraMeta.push(`Activity: ${c.activity}`);
        if (c.testResult) extraMeta.push(`TestResult: ${c.testResult}`);
        const extraMetaStr = extraMeta.join(' | ');

        const header = `### #${c.id} [${typeMeta.label || c.type}] ${c.title}`;
        const metaLine = [
          `State: ${c.state}${prInfo ? ` ${prInfo}` : ''}${delayInfo ? ` ${delayInfo}` : ''}`,
          `Assignee: ${owner}`,
          `Sprint: ${iterShort}${areaShort ? ` | Team: ${areaShort}` : ''}`,
          `Effort: Plan ${formatNumber(c.plannedEffort || 0)}h / Act ${formatNumber(c.actualEffort || 0)}h / Rem ${formatNumber(c.remainingWork || 0)}h`,
          parentStr,
          childrenStr,
          dateStr,
          tagsStr,
          extraMetaStr,
        ].filter(Boolean).join(' | ');

        let details = '';
        if (cardContextChars < MAX_CARD_CONTEXT_CHARS * 0.55) {
          if (c.description) {
            const cleanDesc = c.description.length > 200 ? c.description.slice(0, 200) + '...' : c.description;
            details += `\nDescription: ${cleanDesc}`;
          }
          if (c.acceptanceCriteria) {
            const cleanAc = c.acceptanceCriteria.length > 150 ? c.acceptanceCriteria.slice(0, 150) + '...' : c.acceptanceCriteria;
            details += `\nAcceptance Criteria: ${cleanAc}`;
          }
        }
        block = `${header}\n${metaLine}${details}`;
      } else {
        // Compact 1-line summary for ±5 neighboring sprints so all ±5 sprints fit comfortably
        const parentTag = c.parentId ? ` | Parent:#${c.parentId}` : '';
        block = `- #${c.id} [${typeMeta.label || c.type}] ${c.title} | ${c.state}${prInfo ? ` ${prInfo}` : ''}${delayInfo ? ` ${delayInfo}` : ''} | ${owner} | ${iterShort} | ${formatNumber(c.plannedEffort || 0)}h/${formatNumber(c.actualEffort || 0)}h${parentTag}`;
      }

      if (cardBlocks.length > 0 && cardContextChars + block.length > MAX_CARD_CONTEXT_CHARS) {
        break;
      }
      cardBlocks.push(block);
      cardContextChars += block.length + 1;
    }

    if (cardBlocks.length < scopedCards.length) {
      cardBlocks.push(
        `... (แสดงรายละเอียด ${cardBlocks.length} จาก ${scopedCards.length} ใบในช่วง ±5 Sprint)`
      );
    }
    const cardDetailBlocks = cardBlocks.join('\n');

    return [
      `=== ข้อมูลภาพรวม Workspace & โปรเจกต์ ===`,
      `Project: ${project}`,
      `ทุกทีมในโปรเจกต์: ${allTeamNames}`,
      `ทีมที่เลือกดูขณะนี้: ${teamStr}`,
      `Sprint ที่เลือกดูขณะนี้: ${iterationName} (${currentItems.length} cards)`,
      `รายการ Sprint/Iterations ทั้งหมดในโปรเจกต์:\n${allIterSummaries || 'ไม่มีข้อมูล Iterations เพิ่มเติม'}`,
      `=== สรุปผลงานและสถานะของทุก Sprint ในโปรเจกต์ (ทั้งเก่า ปัจจุบัน และอนาคต) ===\n${allSprintBreakdownLines || 'ไม่มีข้อมูลสรุปราย Sprint'}`,
      `=== สรุป Sprint ปัจจุบัน (${iterationName}) ===`,
      `Total Cards: ${analytics?.total || currentItems.length} (Done: ${analytics?.doneCount || 0} [${analytics?.completionRate || 0}%], Active: ${analytics?.activeCount || 0}, To Do: ${analytics?.todoCount || 0})`,
      `Effort: Planned ${formatNumber(analytics?.plannedEffort || 0)}h, Actual ${formatNumber(analytics?.actualEffort || 0)}h, Remaining ${formatNumber(analytics?.remainingWork || 0)}h`,
      `Overdue Cards (ล่าช้า): ${overdueItems.length} ใบ (${overdueItems.map(o => `#${o.id}`).join(', ')})`,
      `Review Cards (รอรีวิว/รอเปิด PR): ${reviewItems.length} ใบ (${reviewItems.map(r => `#${r.id}`).join(', ')})`,
      `Incomplete Task/Bug Cards (ข้อมูลไม่ครบ): ${incompleteItems.length} ใบ`,
      `=== ภาระงานสมาชิกในทีม (Team Workload) ===\n${assigneeLines || 'ไม่มีข้อมูลสมาชิก'}`,
      `=== ข้อมูล Capacity และวันหยุดของสมาชิก (Capacities & Days Off) ===\n${capacityLines || 'ไม่มีข้อมูล Capacity'}`,
      `=== รายละเอียดการ์ดและ Work Items ทั้งหมด (${combinedItems.length} ใบ พร้อม Description, AC, Hierarchy, Effort, Dates) ===\n\n${cardDetailBlocks || 'ไม่มีการ์ด'}`,
    ].join('\n\n');
  }, [project, selectedTeams, allTeams, iterationName, iteration, allIterations, items, allSprintItems, analytics, capacities]);

  const isConfigured = useMemo(() => {
    if (provider === 'default') return true;
    if (apiKey.trim()) return true;
    if (
      provider === 'custom' &&
      (customEndpoint.trim().includes('localhost') ||
        customEndpoint.trim().includes('127.0.0.1'))
    ) {
      return true;
    }
    return false;
  }, [apiKey, provider, customEndpoint]);

  const askAiApi = async (userPrompt) => {
    const isDefault = provider === 'default';
    const cleanKey = apiKey.trim();
    const activeModel = isDefault
      ? ''
      : customModel.trim() ||
        PROVIDER_PRESETS[provider]?.defaultModel ||
        'gpt-4o-mini';
    let activeEndpoint = isDefault
      ? ''
      : customEndpoint.trim() ||
        PROVIDER_PRESETS[provider]?.defaultEndpoint ||
        '';

    if (!isConfigured) {
      setShowKeyConfig(true);
      return 'กรุณาตั้งค่า API Token ที่ปุ่ม "ตั้งค่า AI" ด้านบนก่อนเริ่มถาม-ตอบครับ';
    }

    const systemInstruction = `คุณคือผู้ช่วย AI อัจฉริยะประจำระบบ MeowSprint มีข้อมูลโปรเจกต์และ Work Items ครบถ้วนระดับลึก (รวมถึงรายละเอียด Description, Acceptance Criteria, ลำดับชั้น PBI และ Child Tasks, สถานะ PR, วันที่เริ่ม-ส่งมอบ, ชั่วโมงงาน และข้อมูลข้าม Sprint ทุกทีม)

แนวทางในการตอบคำถาม:
1. ตอบคำถาม วิเคราะห์ วางแผน สรุปสถานะ และให้คำแนะนำเกี่ยวกับงานในโปรเจกต์ได้อย่างแม่นยำและครบถ้วน
2. เมื่อผู้ใช้ถามถึงรายละเอียดการ์ด, เงื่อนไขการตรวจรับ (Acceptance Criteria), สิ่งที่ต้องทำ หรือคำอธิบายงาน (Description) ให้อธิบายเนื้อหาอย่างละเอียด ชัดเจน ตรงประเด็น
3. เมื่อพูดถึงหรืออ้างอิงการ์ด ให้เขียน #<id> เสมอ เช่น #12345 เพื่อให้ผู้ใช้สามารถคลิกดูรายละเอียดการ์ดได้ทันที
4. ตอบเป็นภาษาไทยที่สุภาพ เป็นมืออาชีพ กระชับ ชัดเจน จัดรูปแบบด้วยหัวข้อและข้อความ Markdown ให้อ่านง่าย

ข้อมูลโปรเจกต์และ Work Items ทั้งหมด:

${sprintContextText}`;
    const recentHistory = messages
      .filter((m) => !m.isError)
      .slice(-6)
      .map((m) => ({
        role: m.role === 'assistant' ? 'assistant' : 'user',
        text: m.text,
      }));

    const isLocalhostTarget =
      !isDefault &&
      (activeEndpoint.includes('localhost') ||
        activeEndpoint.includes('127.0.0.1'));

    // 1. Try Stateless Local/Serverless Proxy first
    if (!isLocalhostTarget) {
      try {
        const proxyRes = await fetch('/api/ai-chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            provider: isDefault ? 'default' : provider,
            endpoint: activeEndpoint,
            apiKey: isDefault ? '' : cleanKey,
            model: activeModel,
            systemInstruction,
            messages: recentHistory,
            userPrompt,
          }),
        });
        const proxyData = await proxyRes.json().catch(() => null);
        if (proxyRes.ok && proxyData?.reply) {
          return proxyData.reply;
        }
        if (proxyData?.error) {
          throw new Error(proxyData.error);
        }
      } catch (proxyErr) {
        if (
          proxyErr.message &&
          !proxyErr.message.includes('Failed to fetch') &&
          !proxyErr.message.includes('NetworkError')
        ) {
          throw proxyErr;
        }
        if (isDefault) {
          throw proxyErr;
        }
        // Otherwise fall back to direct browser fetch below
      }
    }

    // 2. Direct Browser Fetch Fallback (used for Localhost Ollama or if running static without proxy)
    const browserKey = cleanKey;
    if (provider === 'claude') {
      const endpoint =
        activeEndpoint || 'https://api.anthropic.com/v1/messages';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': browserKey,
          'anthropic-version': '2023-06-01',
          'anthropic-dangerous-direct-browser-access': 'true',
        },
        body: JSON.stringify({
          model: activeModel || 'claude-3-5-sonnet-latest',
          max_tokens: 1024,
          system: systemInstruction,
          messages: [
            ...recentHistory.map((m) => ({
              role: m.role,
              content: m.text,
            })),
            { role: 'user', content: userPrompt },
          ],
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(
          data.error?.message || `Claude API Error (${res.status})`
        );
      }
      return (
        data.content?.[0]?.text || 'ไม่สามารถประมวลผลคำตอบจาก Claude ได้'
      );
    }

    if (provider === 'openai' || provider === 'custom') {
      let endpoint =
        activeEndpoint || 'https://api.openai.com/v1/chat/completions';
      if (
        !endpoint.endsWith('/chat/completions') &&
        !endpoint.includes('/chat/completions?')
      ) {
        endpoint = endpoint.replace(/\/$/, '') + '/chat/completions';
      }
      const headers = {
        'Content-Type': 'application/json',
      };
      if (browserKey) {
        headers.Authorization = `Bearer ${browserKey}`;
      }

      const isGemma = activeModel.toLowerCase().includes('gemma');
      const chatMessages = isGemma
        ? [
            ...recentHistory.map((m) => ({
              role: m.role,
              content: m.text,
            })),
            {
              role: 'user',
              content: `${systemInstruction}\n\n---\nคำถามจากผู้ใช้: ${userPrompt}`,
            },
          ]
        : [
            { role: 'system', content: systemInstruction },
            ...recentHistory.map((m) => ({
              role: m.role,
              content: m.text,
            })),
            { role: 'user', content: userPrompt },
          ];

      const res = await fetch(endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          model: activeModel || 'gpt-4o-mini',
          messages: chatMessages,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(
          data.error?.message ||
            data.message ||
            `AI API Error (${res.status})`
        );
      }
      return (
        data.choices?.[0]?.message?.content ||
        'ไม่สามารถประมวลผลคำตอบจากผู้ให้บริการ AI ได้'
      );
    }

    // Google Gemini API direct
    const geminiModel = activeModel || 'gemini-2.0-flash';
    const baseUrl = (
      activeEndpoint || 'https://generativelanguage.googleapis.com/v1beta'
    ).replace(/\/$/, '');
    const url = `${baseUrl}/models/${encodeURIComponent(
      geminiModel
    )}:generateContent?key=${encodeURIComponent(browserKey || cleanKey)}`;

    // Sanitize contents for Gemini multiturn conversation rules:
    // 1) Must start with 'user' role
    // 2) Must alternate roles (cannot have adjacent turns of same role)
    const rawTurns = recentHistory.map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.text }],
    }));
    rawTurns.push({
      role: 'user',
      parts: [{ text: userPrompt }],
    });

    while (rawTurns.length > 0 && rawTurns[0].role === 'model') {
      rawTurns.shift();
    }

    const sanitizedContents = [];
    for (const turn of rawTurns) {
      if (
        sanitizedContents.length > 0 &&
        sanitizedContents[sanitizedContents.length - 1].role === turn.role
      ) {
        sanitizedContents[sanitizedContents.length - 1].parts[0].text +=
          `\n\n${turn.parts[0].text}`;
      } else {
        sanitizedContents.push(turn);
      }
    }
    if (sanitizedContents.length === 0) {
      sanitizedContents.push({ role: 'user', parts: [{ text: userPrompt }] });
    }

    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: systemInstruction }],
        },
        contents: sanitizedContents,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(
        data.error?.message || `Gemini API Error (${res.status})`
      );
    }
    return (
      data.candidates?.[0]?.content?.parts?.[0]?.text ||
      'ไม่สามารถประมวลผลคำตอบจาก Gemini ได้'
    );
  };

  const handleSend = async (customPrompt = null) => {
    const promptText = (customPrompt ?? input).trim();
    if (!promptText || loading) return;

    if (!customPrompt) setInput('');
    setMessages((prev) => [...prev, { role: 'user', text: promptText }]);
    setLoading(true);

    try {
      const reply = await askAiApi(promptText);
      setMessages((prev) => [...prev, { role: 'assistant', text: reply }]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          isError: true,
          text: `เกิดข้อผิดพลาดในการเรียก AI: ${err.message}`,
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleRetry = async (userMsgIdx) => {
    const targetMsg = messages[userMsgIdx];
    if (!targetMsg || targetMsg.role !== 'user' || loading) return;
    const promptText = targetMsg.text;

    setMessages((prev) =>
      prev.filter((_, i) => !(i === userMsgIdx + 1 && prev[i]?.isError))
    );
    setLoading(true);

    try {
      const reply = await askAiApi(promptText);
      setMessages((prev) => [...prev, { role: 'assistant', text: reply }]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          isError: true,
          text: `เกิดข้อผิดพลาดในการเรียก AI: ${err.message}`,
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const providerBadgeName = useMemo(() => {
    if (provider === 'default') {
      const model = serverAiConfig?.defaultModel || customModel || '';
      return model ? `Default (${model})` : 'Default';
    }
    if (provider === 'claude') return `Claude (${customModel || '3.5'})`;
    if (provider === 'openai') return `OpenAI (${customModel || 'gpt-4o-mini'})`;
    if (provider === 'custom') return `Custom (${customModel || 'Model'})`;
    return `Gemini (${customModel || '2.0-flash'})`;
  }, [provider, customModel, serverAiConfig]);

  return (
    <>
      {/* Floating AI Chatbot Trigger Button (Bottom-Right) */}
      <button
        type="button"
        onClick={() => setIsOpen((v) => !v)}
        title="MeowSprint AI Chatbot (ถาม-ตอบข้อมูล Sprint ด้วย AI)"
        className="fixed bottom-4 right-4 sm:bottom-6 sm:right-6 z-40 h-11 sm:h-12 px-4 rounded-pill bg-primary text-on-primary hover:bg-ink/90 shadow-level-4 border border-white/10 inline-flex items-center gap-2 transition-all hover:scale-105 active:scale-95 print:hidden group"
      >
        <Sparkles className="w-4 h-4 text-cyan shrink-0 transition-transform group-hover:rotate-12" />
        <span className="text-caption-mono font-semibold">AI Chat</span>
      </button>

      {/* AI Chat Drawer / Window with Pop Animation */}
      {isOpen && (
        <div className="fixed bottom-18 sm:bottom-20 right-3 sm:right-6 z-50 w-[calc(100vw-1.5rem)] sm:w-[450px] max-h-[82vh] bg-canvas text-ink rounded-lg shadow-level-5 border border-hairline flex flex-col overflow-hidden animate-chat-pop print:hidden">
          {/* Header */}
          <div className="p-3.5 sm:p-4 bg-primary text-on-primary flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Bot className="w-5 h-5 text-cyan shrink-0" />
              <div className="min-w-0">
                <div className="text-body-sm-strong truncate">
                  MeowSprint AI Assistant
                </div>
                <div className="text-[11px] font-mono text-mute truncate">
                  {!hasConsented
                    ? 'รอการยืนยันความเป็นส่วนตัวก่อนเริ่มใช้งาน'
                    : isConfigured
                    ? `พร้อมใช้งาน · ${providerBadgeName}`
                    : 'ยังไม่ได้ตั้งค่า API Token'}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {hasConsented && (
                <button
                  type="button"
                  onClick={() => setShowKeyConfig((v) => !v)}
                  className="h-7 px-2.5 rounded-sm bg-white/10 hover:bg-white/20 text-on-primary text-caption-mono inline-flex items-center gap-1"
                >
                  <Settings2 className="w-3.5 h-3.5 text-cyan" />
                  <span>ตั้งค่า AI</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="w-7 h-7 rounded-full hover:bg-white/10 flex items-center justify-center text-on-primary"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Privacy & Local Processing Consent Gate */}
          {!hasConsented ? (
            <div className="p-4 sm:p-5 bg-canvas space-y-4 text-body-sm overflow-y-auto">
              <div className="flex items-start gap-3 p-3.5 rounded-md bg-link-bg-soft/60 border border-link/25">
                <ShieldCheck className="w-5 h-5 text-link shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold text-ink">
                    ข้อตกลงความเป็นส่วนตัวและการประมวลผลข้อมูล (Local & Direct AI Processing)
                  </div>
                  <p className="text-caption text-body mt-1 leading-relaxed">
                    ก่อนเริ่มใช้งานผู้ช่วย AI กรุณาตรวจสอบและยืนยันหลักการทำงานของระบบดังนี้:
                  </p>
                </div>
              </div>

              <ul className="space-y-2.5 text-caption text-body pl-1">
                <li className="flex items-start gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-success mt-1.5 shrink-0" />
                  <span>
                    <strong className="text-ink">ไม่มีการเก็บข้อมูลลง Database:</strong>{' '}
                    ข้อมูลการ์ดงานใน Sprint และ API Token ของคุณจะถูกเก็บและทำงานแบบ{' '}
                    <strong className="text-ink">Local บนเบราว์เซอร์ของคุณทั้งหมด</strong>{' '}
                    ไม่มีการบันทึกเข้าสู่ฐานข้อมูลกลางของระบบ MeowSprint
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-warning mt-1.5 shrink-0" />
                  <span>
                    <strong className="text-ink">
                      ประมวลผลบน Platform ที่คุณเลือกโดยตรง:
                    </strong>{' '}
                    เมื่อคุณกดส่งคำถาม ข้อมูลสรุปใน Sprint จะถูกส่งไปประมวลผลยังแพลตฟอร์ม AI ที่คุณเลือกและตั้งค่าไว้เท่านั้น (เช่น Gemini, Claude, OpenAI, TokenMe หรือ Custom Provider ของคุณ)
                  </span>
                </li>
              </ul>

              <div className="pt-2 flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={handleAcceptConsent}
                  className="flex-1 h-9 px-4 rounded-sm bg-primary text-on-primary hover:bg-ink/90 text-caption-mono font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
                >
                  <CheckCircle2 className="w-4 h-4 text-cyan" />
                  <span>ยืนยันและเริ่มใช้งาน</span>
                </button>
                <button
                  type="button"
                  onClick={handleDeclineConsent}
                  className="h-9 px-4 rounded-sm bg-canvas-soft hover:bg-error-soft text-body hover:text-error-deep border border-hairline text-caption-mono font-medium inline-flex items-center justify-center transition-colors"
                >
                  ปฏิเสธ
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Provider, Model, Endpoint & Token Configuration Form */}
              {(showKeyConfig || !isConfigured) && (
                <form
                  onSubmit={handleSaveKey}
                  className="p-3.5 bg-canvas-soft border-b border-hairline space-y-2.5 text-caption max-h-[360px] overflow-y-auto"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono uppercase text-ink font-semibold flex items-center gap-1.5">
                      <KeyRound className="w-3.5 h-3.5 text-link" />
                      ผู้ให้บริการ AI (Provider)
                    </span>
                    <button
                      type="button"
                      onClick={handleDeclineConsent}
                      className="text-[11px] font-mono text-mute hover:text-error-deep underline"
                      title="ถอนคำยินยอมและปิดใช้งาน AI"
                    >
                      ถอนคำยินยอม
                    </button>
                  </div>

                  {/* Provider Selector */}
                  <div>
                    <CustomDropdown
                      value={provider}
                      onChange={(val) => handleProviderChange(val)}
                      options={providerOptions}
                      className="w-full"
                    />
                  </div>

                  {provider === 'default' ? (
                    <div className="p-3 rounded-sm bg-canvas border border-hairline space-y-1.5">
                      <div className="flex items-center gap-1.5 text-caption font-semibold text-ink">
                        <Sparkles className="w-3.5 h-3.5 text-cyan" />
                        <span>ใช้งานผู้ช่วย AI ค่าเริ่มต้น (Default)</span>
                      </div>
                      <p className="text-[11px] text-body leading-relaxed">
                        เปิดใช้งานโมเดลเริ่มต้นของระบบ พร้อมตอบคำถามทันทีโดยไม่ต้องกำหนดค่าหรือกรอก Token เพิ่มเติม
                        {serverAiConfig?.defaultModel ? (
                          <span className="block font-mono text-[10px] text-mute mt-1">
                            โมเดลปัจจุบัน: {serverAiConfig.defaultModel}
                          </span>
                        ) : null}
                      </p>
                      <div className="text-[10px] text-mute font-mono pt-1 border-t border-hairline/60">
                        * สามารถเปลี่ยนหัวข้อด้านบนหากต้องการใช้ API Key หรือผู้ให้บริการรายอื่น (เช่น Gemini, OpenAI, Claude, Custom)
                      </div>
                    </div>
                  ) : (
                    <>
                      {/* Quick Presets for Custom / Smaller Providers */}
                      {provider === 'custom' && (
                        <div className="space-y-1">
                          <div className="text-[10px] font-mono text-mute">
                            เลือกตั้งค่าด่วนสำหรับผู้ให้บริการรายย่อย / Local:
                          </div>
                          <div className="flex flex-wrap gap-1">
                            {CUSTOM_QUICK_PRESETS.map((preset) => (
                              <button
                                key={preset.name}
                                type="button"
                                onClick={() => {
                                  setCustomEndpoint(preset.endpoint);
                                  setCustomModel(preset.model);
                                }}
                                className="px-2 py-0.5 rounded-xs bg-canvas hover:bg-link-bg-soft border border-hairline text-[10px] font-mono text-ink"
                              >
                                {preset.name}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Custom Endpoint URL */}
                      {provider === 'custom' && (
                        <div>
                          <label className="block text-[10px] font-mono text-mute mb-1">
                            API Endpoint URL (OpenAI-Compatible Chat Completions)
                          </label>
                          <input
                            type="text"
                            value={customEndpoint}
                            onChange={(e) => setCustomEndpoint(e.target.value)}
                            placeholder="https://api.tokenme.limited/api/v1/chat/completions"
                            className="w-full h-8 px-2.5 rounded-sm bg-canvas text-ink border border-hairline focus:border-ink focus:outline-none font-mono text-[11px]"
                          />
                        </div>
                      )}

                      {/* Model Name Input */}
                      <div>
                        <label className="block text-[10px] font-mono text-mute mb-1">
                          ชื่อโมเดล (Model ID) —{' '}
                          <span>{PROVIDER_PRESETS[provider]?.modelHint}</span>
                        </label>
                        <input
                          type="text"
                          value={customModel}
                          onChange={(e) => setCustomModel(e.target.value)}
                          placeholder={PROVIDER_PRESETS[provider]?.defaultModel}
                          className="w-full h-8 px-2.5 rounded-sm bg-canvas text-ink border border-hairline focus:border-ink focus:outline-none font-mono text-caption"
                        />
                      </div>

                      {/* API Token Input */}
                      <div>
                        <label className="block text-[10px] font-mono text-mute mb-1">
                          API Token (เก็บในเบราว์เซอร์ของคุณเท่านั้น)
                        </label>
                        <div className="relative">
                          <input
                            type={showKey ? 'text' : 'password'}
                            value={apiKey}
                            onChange={(e) => setApiKey(e.target.value)}
                            placeholder={PROVIDER_PRESETS[provider]?.keyPlaceholder}
                            className="w-full h-8 pl-2.5 pr-9 rounded-sm bg-canvas text-ink border border-hairline focus:border-ink focus:outline-none font-mono text-caption"
                          />
                          <button
                            type="button"
                            onClick={() => setShowKey((v) => !v)}
                            className="absolute right-2.5 top-2 text-mute hover:text-ink"
                          >
                            {showKey ? (
                              <EyeOff className="w-4 h-4" />
                            ) : (
                              <Eye className="w-4 h-4" />
                            )}
                          </button>
                        </div>
                      </div>
                    </>
                  )}

                  <div className="flex items-center justify-between gap-2 pt-1">
                    <button
                      type="submit"
                      className="h-7 px-3 rounded-sm bg-primary text-on-primary font-mono text-[11px] inline-flex items-center gap-1"
                    >
                      <CheckCircle2 className="w-3 h-3 text-cyan" />
                      <span>{provider === 'default' ? 'ยืนยันการเลือก' : 'บันทึกการตั้งค่า'}</span>
                    </button>
                    {provider !== 'default' && apiKey && (
                      <button
                        type="button"
                        onClick={() => {
                          setApiKey('');
                          localStorage.removeItem(AI_KEY_STORAGE);
                        }}
                        className="text-error-deep hover:underline font-mono text-[11px] inline-flex items-center gap-1"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>ลบ Token</span>
                      </button>
                    )}
                  </div>
                </form>
              )}

              {/* Quick Prompt Suggestions */}
              <div className="px-3 py-2 bg-canvas-soft/60 border-b border-hairline flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                {[
                  'สรุปภาพรวม Sprint นี้',
                  'ใครยังรับงานเพิ่มได้บ้าง?',
                  'การ์ดไหนติด Review หรือล่าช้า?',
                  'การ์ดไหนข้อมูลยังไม่ครบ?',
                ].map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => handleSend(q)}
                    className="px-2.5 py-1 rounded-full bg-canvas hover:bg-canvas-soft-2 border border-hairline text-[11px] font-mono text-ink whitespace-nowrap shrink-0"
                  >
                    {q}
                  </button>
                ))}
              </div>

              {/* Messages Area */}
              <div className="flex-1 p-3.5 overflow-y-auto space-y-3 min-h-[220px] max-h-[340px] bg-canvas">
                {messages.map((m, idx) => {
                  const hasFailedReply =
                    m.role === 'user' && Boolean(messages[idx + 1]?.isError);
                  return (
                    <div
                      key={idx}
                      className={`flex items-center gap-1.5 ${
                        m.role === 'user' ? 'justify-end' : 'justify-start'
                      }`}
                    >
                      {hasFailedReply && (
                        <button
                          type="button"
                          onClick={() => handleRetry(idx)}
                          disabled={loading}
                          title="ส่งข้อความนี้ใหม่อีกครั้ง (Retry)"
                          aria-label="Retry"
                          className="p-1.5 rounded-full bg-error-soft text-error-deep border border-error/30 hover:bg-error/15 transition-colors shrink-0 disabled:opacity-50"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <div
                        className={`max-w-[88%] rounded-md px-3.5 py-2 text-body-sm break-words ${
                          m.role === 'user'
                            ? 'bg-primary text-on-primary'
                            : m.isError
                            ? 'bg-error-soft border border-error/40 text-error-deep'
                            : 'bg-canvas-soft border border-hairline text-body'
                        }`}
                      >
                        <DiscordMarkdownMessage
                          text={m.text}
                          isUser={m.role === 'user'}
                          onSelectCard={onSelectCard}
                        />
                      </div>
                    </div>
                  );
                })}
                {loading && (
                  <div className="flex justify-start">
                    <div className="bg-canvas-soft border border-hairline rounded-md px-3.5 py-2 text-caption-mono text-mute animate-pulse">
                      กำลังประมวลผลบน {providerBadgeName}...
                    </div>
                  </div>
                )}
                <div ref={chatEndRef} />
              </div>

              {/* Input Bar */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleSend();
                }}
                className="p-2.5 bg-canvas-soft border-t border-hairline flex items-center gap-2"
              >
                <input
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder="ถาม AI เกี่ยวกับ Sprint นี้..."
                  className="flex-1 h-9 px-3 rounded-sm bg-canvas text-ink border border-hairline focus:border-ink focus:outline-none text-body-sm"
                />
                <button
                  type="submit"
                  disabled={loading || !input.trim()}
                  className="h-9 px-3 rounded-sm bg-primary text-on-primary hover:bg-ink/90 disabled:opacity-50 inline-flex items-center justify-center"
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>
            </>
          )}
        </div>
      )}
    </>
  );
}
