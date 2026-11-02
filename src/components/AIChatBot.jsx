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
} from 'lucide-react';
import {
  getDetailedStateCategory,
  getWorkItemTypeMeta,
  isIncompleteTaskOrBug,
  formatNumber,
} from '../utils/workItemHelpers.js';

const AI_KEY_STORAGE = 'meowsprint_ai_api_key_v1';
const AI_PROVIDER_STORAGE = 'meowsprint_ai_provider_v1';
const AI_MODEL_STORAGE = 'meowsprint_ai_model_v1';
const AI_ENDPOINT_STORAGE = 'meowsprint_ai_endpoint_v1';
const AI_CONSENT_STORAGE = 'meowsprint_ai_privacy_consent_v1';

const PROVIDER_PRESETS = {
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
function parseDiscordInline(text, keyPrefix = 'in') {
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
          {parseDiscordInline(part.slice(3, -3), key)}
        </strong>
      );
    }
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={key} className="font-semibold text-ink">
          {parseDiscordInline(part.slice(2, -2), key)}
        </strong>
      );
    }
    if (part.startsWith('__') && part.endsWith('__') && part.length > 4) {
      return (
        <span key={key} className="underline underline-offset-2">
          {parseDiscordInline(part.slice(2, -2), key)}
        </span>
      );
    }
    if (part.startsWith('~~') && part.endsWith('~~') && part.length > 4) {
      return (
        <del key={key} className="line-through opacity-75">
          {parseDiscordInline(part.slice(2, -2), key)}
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
          {parseDiscordInline(part.slice(1, -1), key)}
        </em>
      );
    }
    return part;
  });
}

function DiscordMarkdownMessage({ text, isUser = false }) {
  if (!text) return null;
  if (isUser) {
    return <span className="whitespace-pre-wrap break-words">{text}</span>;
  }

  // Split by fenced code blocks ```lang ... ```
  const blocks = String(text).split(/(```[\s\S]*?```)/g);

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
                    {parseDiscordInline(hText, `h-${bIdx}-${lIdx}`)}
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
                    {parseDiscordInline(quoteText, `q-${bIdx}-${lIdx}`)}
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
                      {parseDiscordInline(ulMatch[3], `ul-${bIdx}-${lIdx}`)}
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
                      {parseDiscordInline(olMatch[3], `ol-${bIdx}-${lIdx}`)}
                    </span>
                  </div>
                );
              }

              return (
                <div key={`ln-${lIdx}`}>
                  {parseDiscordInline(line, `p-${bIdx}-${lIdx}`)}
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
  iteration,
  iterationName: propIterationName,
  items = [],
  analytics,
}) {
  const project = propProject || config?.project || 'Project';
  const iterationName =
    propIterationName || iteration?.name || 'Current Sprint';

  const [isOpen, setIsOpen] = useState(false);
  const [hasConsented, setHasConsented] = useState(
    () => localStorage.getItem(AI_CONSENT_STORAGE) === 'accepted'
  );
  const [showKeyConfig, setShowKeyConfig] = useState(false);

  const [provider, setProvider] = useState(
    () => localStorage.getItem(AI_PROVIDER_STORAGE) || 'gemini'
  );
  const [apiKey, setApiKey] = useState(
    () => localStorage.getItem(AI_KEY_STORAGE) || ''
  );
  const [customModel, setCustomModel] = useState(
    () =>
      localStorage.getItem(AI_MODEL_STORAGE) ||
      PROVIDER_PRESETS[localStorage.getItem(AI_PROVIDER_STORAGE) || 'gemini']
        ?.defaultModel ||
      'gemini-2.0-flash'
  );
  const [customEndpoint, setCustomEndpoint] = useState(
    () =>
      localStorage.getItem(AI_ENDPOINT_STORAGE) ||
      PROVIDER_PRESETS[localStorage.getItem(AI_PROVIDER_STORAGE) || 'gemini']
        ?.defaultEndpoint ||
      ''
  );
  const [showKey, setShowKey] = useState(false);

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
    const preset = PROVIDER_PRESETS[newProvider] || PROVIDER_PRESETS.gemini;
    setCustomModel(preset.defaultModel);
    setCustomEndpoint(preset.defaultEndpoint);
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

  // Build concise Sprint Context for the AI
  const sprintContextText = useMemo(() => {
    const teamStr =
      selectedTeams.length > 0 ? selectedTeams.join(', ') : 'All Teams';
    const incompleteItems = items.filter(isIncompleteTaskOrBug);
    const overdueItems = items.filter((i) => i.delayStatus === 'overdue');
    const reviewItems = items.filter(
      (i) => getDetailedStateCategory(i.state) === 'review'
    );

    const assigneeLines = (analytics?.assignees || [])
      .map(
        (m) =>
          `- ${m.name}: ทั้งหมด ${m.total} ใบ (เสร็จ ${m.done}, กำลังทำ ${m.active}, รอทำ ${m.todo}), Planned ${formatNumber(m.plannedEffort)}h, Actual ${formatNumber(m.actualEffort)}h`
      )
      .join('\n');

    const cardSampleLines = items
      .slice(0, 60)
      .map(
        (c) =>
          `#${c.id} [${getWorkItemTypeMeta(c.type).shortLabel}] ${c.title} | สถานะ: ${c.state} | เจ้าของ: ${c.assignedTo?.name || 'Unassigned'} | Planned: ${c.plannedEffort || 0}h`
      )
      .join('\n');

    return [
      `Project: ${project} | Team(s): ${teamStr} | Sprint: ${iterationName}`,
      `Total Cards: ${analytics?.total || 0} (Done: ${analytics?.doneCount || 0} [${analytics?.completionRate || 0}%], Active: ${analytics?.activeCount || 0}, To Do: ${analytics?.todoCount || 0})`,
      `Effort: Planned ${formatNumber(analytics?.plannedEffort || 0)}h, Actual ${formatNumber(analytics?.actualEffort || 0)}h, Remaining ${formatNumber(analytics?.remainingWork || 0)}h`,
      `Overdue Cards (ไม่รวม Test & Review): ${overdueItems.length} ใบ`,
      `Review Cards: ${reviewItems.length} ใบ`,
      `Incomplete Task/Bug Cards (ข้อมูลไม่ครบ): ${incompleteItems.length} ใบ`,
      `Team Members Workload:\n${assigneeLines}`,
      `Cards in Sprint (up to 60 items):\n${cardSampleLines}`,
    ].join('\n\n');
  }, [project, selectedTeams, iterationName, items, analytics]);

  const isConfigured = useMemo(() => {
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
    const cleanKey = apiKey.trim();
    const activeModel =
      customModel.trim() ||
      PROVIDER_PRESETS[provider]?.defaultModel ||
      'gpt-4o-mini';
    let activeEndpoint =
      customEndpoint.trim() ||
      PROVIDER_PRESETS[provider]?.defaultEndpoint ||
      '';

    if (!isConfigured) {
      setShowKeyConfig(true);
      return 'กรุณาตั้งค่า API Token ที่ปุ่ม "ตั้งค่า AI" ด้านบนก่อนเริ่มถาม-ตอบครับ';
    }

    const systemInstruction = `คุณคือผู้ช่วย AI อัจฉริยะประจำระบบ MeowSprint ตอบคำถามเป็นภาษาไทยที่กระชับ ชัดเจน อ่านง่าย โดยอ้างอิงจากข้อมูล Sprint ปัจจุบันต่อไปนี้:\n\n${sprintContextText}`;
    const recentHistory = messages.slice(-6).map((m) => ({
      role: m.role === 'assistant' ? 'assistant' : 'user',
      text: m.text,
    }));

    const isLocalhostTarget =
      activeEndpoint.includes('localhost') ||
      activeEndpoint.includes('127.0.0.1');

    // 1. Try Stateless Local/Serverless Proxy first (bypasses Browser CORS blocks for TokenMe, Claude, DeepSeek, Custom endpoints; stores nothing)
    if (!isLocalhostTarget) {
      try {
        const proxyRes = await fetch('/api/ai-chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            provider,
            endpoint: activeEndpoint,
            apiKey: cleanKey,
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
        // If proxy returned a specific API error message from upstream, surface it directly
        if (
          proxyErr.message &&
          !proxyErr.message.includes('Failed to fetch') &&
          !proxyErr.message.includes('NetworkError')
        ) {
          throw proxyErr;
        }
        // Otherwise fall back to direct browser fetch below
      }
    }

    // 2. Direct Browser Fetch Fallback (used for Localhost Ollama or if running static without proxy)
    if (provider === 'claude') {
      const endpoint =
        activeEndpoint || 'https://api.anthropic.com/v1/messages';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': cleanKey,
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
      if (cleanKey) {
        headers.Authorization = `Bearer ${cleanKey}`;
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
    )}:generateContent?key=${encodeURIComponent(cleanKey)}`;

    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: systemInstruction }],
        },
        contents: [
          ...recentHistory.map((m) => ({
            role: m.role === 'assistant' ? 'model' : 'user',
            parts: [{ text: m.text }],
          })),
          {
            role: 'user',
            parts: [{ text: userPrompt }],
          },
        ],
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
          text: `เกิดข้อผิดพลาดในการเรียก AI: ${err.message}`,
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const providerBadgeName = useMemo(() => {
    if (provider === 'claude') return `Claude (${customModel || '3.5'})`;
    if (provider === 'openai') return `OpenAI (${customModel || 'gpt-4o-mini'})`;
    if (provider === 'custom') return `Custom (${customModel || 'Model'})`;
    return `Gemini (${customModel || '2.0-flash'})`;
  }, [provider, customModel]);

  return (
    <>
      {/* Floating AI Chatbot Trigger Button (Bottom-Right) */}
      <button
        type="button"
        onClick={() => setIsOpen((v) => !v)}
        title="MeowSprint AI Chatbot (ถาม-ตอบข้อมูล Sprint ด้วย AI)"
        className="fixed bottom-4 right-4 sm:bottom-6 sm:right-6 z-40 h-11 sm:h-12 px-4 rounded-pill bg-primary text-on-primary hover:bg-ink/90 shadow-level-4 border border-white/10 inline-flex items-center gap-2 transition-all hover:scale-105 active:scale-95 print:hidden"
      >
        <Sparkles className="w-4 h-4 text-cyan shrink-0" />
        <span className="text-caption-mono font-semibold">AI Chat</span>
      </button>

      {/* AI Chat Drawer / Window */}
      {isOpen && (
        <div className="fixed bottom-18 sm:bottom-20 right-3 sm:right-6 z-50 w-[calc(100vw-1.5rem)] sm:w-[430px] max-h-[82vh] bg-canvas text-ink rounded-lg shadow-level-5 border border-hairline flex flex-col overflow-hidden print:hidden">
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
                    <select
                      value={provider}
                      onChange={(e) => handleProviderChange(e.target.value)}
                      className="w-full h-8 px-2.5 rounded-sm bg-canvas border border-hairline text-ink font-mono text-caption focus:border-ink focus:outline-none"
                    >
                      <option value="gemini">Google Gemini API</option>
                      <option value="claude">Anthropic Claude API</option>
                      <option value="openai">OpenAI API (GPT-4o / o3-mini)</option>
                      <option value="custom">
                        Custom / เจ้าอื่นๆ (TokenMe, OpenRouter, Groq, DeepSeek, Ollama)
                      </option>
                    </select>
                  </div>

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

                  <div className="flex items-center justify-between gap-2 pt-1">
                    <button
                      type="submit"
                      className="h-7 px-3 rounded-sm bg-primary text-on-primary font-mono text-[11px] inline-flex items-center gap-1"
                    >
                      <CheckCircle2 className="w-3 h-3 text-cyan" />
                      <span>บันทึกการตั้งค่า</span>
                    </button>
                    {apiKey && (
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
              <div className="flex-1 p-3.5 overflow-y-auto space-y-3 min-h-[220px] max-h-[320px] bg-canvas">
                {messages.map((m, idx) => (
                  <div
                    key={idx}
                    className={`flex ${
                      m.role === 'user' ? 'justify-end' : 'justify-start'
                    }`}
                  >
                    <div
                      className={`max-w-[88%] rounded-md px-3 py-2 text-body-sm break-words ${
                        m.role === 'user'
                          ? 'bg-primary text-on-primary'
                          : 'bg-canvas-soft border border-hairline text-body'
                      }`}
                    >
                      <DiscordMarkdownMessage
                        text={m.text}
                        isUser={m.role === 'user'}
                      />
                    </div>
                  </div>
                ))}
                {loading && (
                  <div className="flex justify-start">
                    <div className="bg-canvas-soft border border-hairline rounded-md px-3 py-2 text-caption-mono text-mute animate-pulse">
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
