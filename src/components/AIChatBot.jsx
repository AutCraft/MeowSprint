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
const AI_TOOL_FALLBACK_STORAGE = 'meowsprint_ai_tool_fallback_v1';

const VALID_AI_TOOLS = new Set([
  'get_sprint_cards',
  'search_cards',
  'get_card_detail',
  'get_member_workload',
  'get_pull_requests',
]);

/**
 * Tolerant JSON tool-call extractor for small/custom models that may wrap JSON
 * in markdown code fences or mix conversational text around the JSON object.
 */
function parseAiToolCall(rawText) {
  if (!rawText || typeof rawText !== 'string') return { status: 'none' };
  const trimmed = rawText.trim();
  const candidates = [];

  // 1. Extract ```json ... ``` or ``` ... ``` blocks first
  const fenceRegex = /```(?:json)?\s*([\s\S]*?)```/gi;
  let fenceMatch;
  while ((fenceMatch = fenceRegex.exec(trimmed)) !== null) {
    if (fenceMatch[1]) candidates.push(fenceMatch[1].trim());
  }

  // 2. Scan balanced {...} blocks containing "tool"
  for (let i = 0; i < trimmed.length; i++) {
    if (trimmed[i] !== '{') continue;
    let depth = 0;
    let inStr = false;
    let escaped = false;
    for (let j = i; j < trimmed.length; j++) {
      const ch = trimmed[j];
      if (escaped) {
        escaped = false;
        continue;
      }
      if (ch === '\\' && inStr) {
        escaped = true;
        continue;
      }
      if (ch === '"') {
        inStr = !inStr;
        continue;
      }
      if (!inStr) {
        if (ch === '{') depth++;
        else if (ch === '}') {
          depth--;
          if (depth === 0) {
            const slice = trimmed.slice(i, j + 1);
            if (slice.includes('"tool"')) candidates.push(slice);
            break;
          }
        }
      }
    }
  }

  for (const cand of candidates) {
    try {
      const parsed = JSON.parse(cand);
      if (parsed && typeof parsed === 'object' && typeof parsed.tool === 'string') {
        const toolName = parsed.tool.trim();
        if (!VALID_AI_TOOLS.has(toolName)) {
          return { status: 'invalid_tool', tool: toolName };
        }
        const rawArgs = parsed.args ?? parsed.arguments ?? parsed.params ?? {};
        if (typeof rawArgs !== 'object' || Array.isArray(rawArgs) || rawArgs === null) {
          return { status: 'malformed' };
        }
        return { status: 'valid', tool: toolName, args: rawArgs };
      }
    } catch {
      // try next candidate
    }
  }

  if (/"tool"\s*:/.test(trimmed)) {
    return { status: 'malformed' };
  }
  return { status: 'none' };
}

function executeAiTool(toolName, args, ctx) {
  const {
    combinedItems = [],
    allIterations = [],
    iterationName = '',
    capacities = [],
    pullRequests = [],
  } = ctx;
  const MAX_TOOL_RESULTS = 40;

  const sprintNames = Array.from(
    new Set([
      ...allIterations.map((it) => it.name).filter(Boolean),
      ...combinedItems
        .map((c) => (c.iterationPath ? c.iterationPath.split('\\').pop() : ''))
        .filter(Boolean),
    ])
  );

  const matchSprint = (input) => {
    const q = String(input || '').trim().toLowerCase();
    if (!q) return { matched: iterationName, exact: true };
    const exact = sprintNames.find((n) => n.toLowerCase() === q);
    if (exact) return { matched: exact, exact: true };
    const partial = sprintNames.find(
      (n) => n.toLowerCase().includes(q) || q.includes(n.toLowerCase())
    );
    if (partial) return { matched: partial, exact: false };
    const qDigits = q.match(/\d+/)?.[0];
    if (qDigits) {
      const numMatch = sprintNames.find(
        (n) => n.match(/\d+/)?.[0] === qDigits
      );
      if (numMatch) return { matched: numMatch, exact: false };
    }
    return { matched: null, available: sprintNames };
  };

  const memberNames = Array.from(
    new Set([
      ...combinedItems.map((c) => c.assignedTo?.name).filter(Boolean),
      ...capacities.map((c) => c.teamMember?.displayName || c.name).filter(Boolean),
    ])
  );

  const matchMember = (input) => {
    const q = String(input || '').trim().toLowerCase();
    if (!q) return { matched: null, available: memberNames };
    const exact = memberNames.find((n) => n.toLowerCase() === q);
    if (exact) return { matched: exact };
    const partial = memberNames.find((n) => n.toLowerCase().includes(q));
    if (partial) return { matched: partial };
    return { matched: null, available: memberNames };
  };

  const formatCompactCard = (c) => {
    const typeMeta = getWorkItemTypeMeta(c.type);
    const owner = c.assignedTo?.name || 'Unassigned';
    const iterShort = c.iterationPath ? c.iterationPath.split('\\').pop() : iterationName;
    const prInfo = c.hasPr ? ` [PR:${c.prCount || 1}]` : '';
    const delayInfo = c.delayStatus === 'overdue' ? ` [Overdue ${c.delayDays || 0}d]` : '';
    return `- #${c.id} [${typeMeta.label || c.type}] ${c.title} | ผู้ทำ: ${owner} | สถานะ: ${c.state}${prInfo}${delayInfo} | Sprint: ${iterShort} | ${formatNumber(c.plannedEffort || 0)}h/${formatNumber(c.actualEffort || 0)}h`;
  };

  if (toolName === 'get_sprint_cards') {
    const sprintRes = matchSprint(args.sprint || iterationName);
    if (!sprintRes.matched) {
      return `ไม่พบ Sprint "${args.sprint}" ในระบบ — รายชื่อ Sprint ที่ถูกต้องคือ: ${sprintRes.available.slice(0, 20).join(', ')}`;
    }
    const targetSprint = sprintRes.matched;
    let list = combinedItems.filter(
      (c) => (c.iterationPath ? c.iterationPath.split('\\').pop() : iterationName) === targetSprint
    );
    if (args.state) {
      const s = String(args.state).toLowerCase();
      list = list.filter((c) => String(c.state || '').toLowerCase().includes(s));
    }
    if (args.type) {
      const t = String(args.type).toLowerCase();
      list = list.filter((c) => String(c.type || '').toLowerCase().includes(t));
    }
    if (args.assignee) {
      const a = String(args.assignee).toLowerCase();
      list = list.filter((c) => String(c.assignedTo?.name || 'Unassigned').toLowerCase().includes(a));
    }
    const limit = Math.min(Math.max(1, Number(args.limit) || MAX_TOOL_RESULTS), MAX_TOOL_RESULTS);
    const sliced = list.slice(0, limit);
    if (sliced.length === 0) {
      return `Sprint "${targetSprint}" ไม่พบการ์ดที่ตรงเงื่อนไข (มีทั้งหมด ${list.length} ใบ)`;
    }
    return `Sprint "${targetSprint}" (แสดง ${sliced.length} จาก ${list.length} ใบ):\n${sliced.map(formatCompactCard).join('\n')}`;
  }

  if (toolName === 'search_cards') {
    let list = combinedItems;
    if (args.sprint) {
      const sprintRes = matchSprint(args.sprint);
      if (!sprintRes.matched) {
        return `ไม่พบ Sprint "${args.sprint}" — รายชื่อ Sprint ที่ถูกต้องคือ: ${sprintRes.available.slice(0, 20).join(', ')}`;
      }
      list = list.filter(
        (c) => (c.iterationPath ? c.iterationPath.split('\\').pop() : iterationName) === sprintRes.matched
      );
    }
    if (args.query) {
      const q = String(args.query).replace(/^#/, '').toLowerCase().trim();
      list = list.filter(
        (c) =>
          String(c.id).includes(q) ||
          String(c.title || '').toLowerCase().includes(q) ||
          String(c.description || '').toLowerCase().includes(q) ||
          (Array.isArray(c.tags) && c.tags.some((t) => String(t).toLowerCase().includes(q)))
      );
    }
    if (args.assignee) {
      const a = String(args.assignee).toLowerCase();
      list = list.filter((c) => String(c.assignedTo?.name || 'Unassigned').toLowerCase().includes(a));
    }
    if (args.state) {
      const s = String(args.state).toLowerCase();
      list = list.filter((c) => String(c.state || '').toLowerCase().includes(s));
    }
    if (args.type) {
      const t = String(args.type).toLowerCase();
      list = list.filter((c) => String(c.type || '').toLowerCase().includes(t));
    }
    const limit = Math.min(Math.max(1, Number(args.limit) || MAX_TOOL_RESULTS), MAX_TOOL_RESULTS);
    const sliced = list.slice(0, limit);
    if (sliced.length === 0) {
      return `ไม่พบการ์ดที่ตรงกับเงื่อนไขที่ค้นหา (จากทั้งหมด ${combinedItems.length} ใบ)`;
    }
    return `ผลการค้นหา (แสดง ${sliced.length} จาก ${list.length} ใบ):\n${sliced.map(formatCompactCard).join('\n')}`;
  }

  if (toolName === 'get_card_detail') {
    const idNum = Number(String(args.id || '').replace(/^#/, '').trim());
    const card = combinedItems.find((c) => Number(c.id) === idNum);
    if (!card) {
      return `ไม่พบการ์ด #${args.id || ''} ในข้อมูลที่โหลดมา (อาจอยู่นอกโปรเจกต์/ทีมที่เลือก)`;
    }
    const typeMeta = getWorkItemTypeMeta(card.type);
    const iterShort = card.iterationPath ? card.iterationPath.split('\\').pop() : iterationName;
    const desc = card.description ? String(card.description).slice(0, 1200) : '-';
    const ac = card.acceptanceCriteria ? String(card.acceptanceCriteria).slice(0, 1000) : '-';
    const getPrLinkedIds = (pr) =>
      Array.isArray(pr.linkedWorkItems)
        ? pr.linkedWorkItems.map((wi) => Number(wi.id))
        : Array.isArray(pr.linkedWorkItemIds)
        ? pr.linkedWorkItemIds.map(Number)
        : [];
    const linkedPrs = pullRequests.filter((pr) => getPrLinkedIds(pr).includes(idNum));
    const prLines =
      linkedPrs.length > 0
        ? `Pull Requests ที่ผูกอยู่ (${linkedPrs.length}):\n` +
          linkedPrs
            .map((pr) => {
              const prId = pr.pullRequestId ?? pr.id;
              const repo = pr.repository?.name || pr.repoName || '';
              const prDesc = pr.description ? ` — ${String(pr.description).replace(/\s+/g, ' ').slice(0, 220)}` : '';
              return `  • PR #${prId} [${repo}] "${pr.title}" (${pr.sourceBranch} → ${pr.targetBranch}) โดย ${pr.createdBy?.name || 'Unknown'} [${pr.isDraft ? 'Draft' : pr.status}]${prDesc}`;
            })
            .join('\n')
        : card.hasPr
        ? `Pull Request: มีการเปิด PR แล้ว (${card.prCount || 1} รายการ)`
        : 'Pull Request: ยังไม่มี PR ที่เปิดอยู่';
    return [
      `รายละเอียดการ์ด #${card.id} [${typeMeta.label || card.type}] ${card.title}`,
      `State: ${card.state} | Assignee: ${card.assignedTo?.name || 'Unassigned'} | Sprint: ${iterShort}`,
      `Effort: Plan ${formatNumber(card.plannedEffort || 0)}h / Act ${formatNumber(card.actualEffort || 0)}h / Rem ${formatNumber(card.remainingWork || 0)}h`,
      card.parentId ? `Parent: #${card.parentId}` : '',
      Array.isArray(card.tags) && card.tags.length > 0 ? `Tags: ${card.tags.join(', ')}` : '',
      prLines,
      `Description: ${desc}`,
      `Acceptance Criteria: ${ac}`,
    ]
      .filter(Boolean)
      .join('\n');
  }

  if (toolName === 'get_pull_requests') {
    const getPrLinkedIds = (pr) =>
      Array.isArray(pr.linkedWorkItems)
        ? pr.linkedWorkItems.map((wi) => Number(wi.id))
        : Array.isArray(pr.linkedWorkItemIds)
        ? pr.linkedWorkItemIds.map(Number)
        : [];
    let list = Array.isArray(pullRequests) ? [...pullRequests] : [];
    if (args.cardId) {
      const targetId = Number(String(args.cardId).replace(/^#/, '').trim());
      list = list.filter((pr) => getPrLinkedIds(pr).includes(targetId));
    }
    if (args.author) {
      const a = String(args.author).toLowerCase().trim();
      list = list.filter((pr) =>
        String(pr.createdBy?.name || '').toLowerCase().includes(a)
      );
    }
    if (args.repo) {
      const r = String(args.repo).toLowerCase().trim();
      list = list.filter((pr) =>
        String(pr.repository?.name || pr.repoName || '').toLowerCase().includes(r)
      );
    }
    if (args.query) {
      const q = String(args.query).replace(/^#/, '').toLowerCase().trim();
      list = list.filter(
        (pr) =>
          String(pr.pullRequestId ?? pr.id ?? '').includes(q) ||
          String(pr.title || '').toLowerCase().includes(q) ||
          String(pr.description || '').toLowerCase().includes(q) ||
          String(pr.repository?.name || pr.repoName || '').toLowerCase().includes(q) ||
          String(pr.sourceBranch || '').toLowerCase().includes(q) ||
          getPrLinkedIds(pr).some((wid) => String(wid).includes(q))
      );
    }
    const sliced = list.slice(0, 30);
    if (sliced.length === 0) {
      return `ไม่พบ Pull Request ที่ตรงเงื่อนไข (มี PR ที่เปิดอยู่ทั้งหมด ${pullRequests.length} รายการ)`;
    }
    return (
      `รายการ Pull Requests ที่เปิดอยู่ (แสดง ${sliced.length} จาก ${list.length} รายการ):\n` +
      sliced
        .map((pr) => {
          const prId = pr.pullRequestId ?? pr.id;
          const repo = pr.repository?.name || pr.repoName || '';
          const linkedIds = getPrLinkedIds(pr);
          const linked =
            linkedIds.length > 0
              ? linkedIds.map((wid) => `#${wid}`).join(', ')
              : 'ไม่ได้ผูกการ์ด';
          const desc = pr.description
            ? ` | รายละเอียด: ${String(pr.description).replace(/\s+/g, ' ').slice(0, 220)}`
            : '';
          return `- PR #${prId} [${repo}] ${pr.title} | ผู้สร้าง: ${pr.createdBy?.name || 'Unknown'} | Branch: ${pr.sourceBranch} → ${pr.targetBranch} | สถานะ: ${pr.isDraft ? 'Draft' : pr.status} | ผูกการ์ด: ${linked}${desc}`;
        })
        .join('\n')
    );
  }

  if (toolName === 'get_member_workload') {
    const mRes = matchMember(args.name);
    if (!mRes.matched) {
      return `ไม่พบสมาชิกชื่อ "${args.name || ''}" — รายชื่อสมาชิกในทีมคือ: ${mRes.available.slice(0, 25).join(', ')}`;
    }
    const targetName = mRes.matched;
    let targetSprint = iterationName;
    if (args.sprint) {
      const sRes = matchSprint(args.sprint);
      if (!sRes.matched) {
        return `ไม่พบ Sprint "${args.sprint}" — รายชื่อ Sprint ที่ถูกต้องคือ: ${sRes.available.slice(0, 20).join(', ')}`;
      }
      targetSprint = sRes.matched;
    }
    const memberCards = combinedItems.filter(
      (c) =>
        c.assignedTo?.name === targetName &&
        (!targetSprint || (c.iterationPath ? c.iterationPath.split('\\').pop() : iterationName) === targetSprint)
    );
    const cap = capacities.find(
      (cp) => (cp.teamMember?.displayName || cp.name) === targetName
    );
    const capHours = cap
      ? Array.isArray(cap.activities)
        ? cap.activities.reduce((s, a) => s + (a.capacityPerDay || 0), 0)
        : cap.capacityPerDay || 0
      : 0;
    const daysOff = Array.isArray(cap?.daysOff) ? cap.daysOff.length : 0;
    const sliced = memberCards.slice(0, MAX_TOOL_RESULTS);
    return [
      `ภาระงานของ ${targetName} (Sprint: ${targetSprint || 'ทั้งหมด'}): Capacity ${capHours}h/วัน, วันลา ${daysOff} วัน, การ์ดทั้งหมด ${memberCards.length} ใบ`,
      sliced.length > 0 ? sliced.map(formatCompactCard).join('\n') : 'ไม่มีการ์ดที่ได้รับมอบหมายใน Sprint นี้',
    ].join('\n');
  }

  return 'ไม่พบข้อมูลที่ร้องขอ';
}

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
    defaultModel: 'nvidia/glm-5.3-flash-nvfp4',
    defaultEndpoint: 'https://api.tokenme.limited/api/v1/chat/completions',
    keyPlaceholder: 'กรอก API Key ของผู้ให้บริการ (เช่น TokenMe API Key)',
    modelHint: 'เช่น nvidia/glm-5.3-flash-nvfp4, deepseek-chat, llama-3.3-70b-versatile',
  },
};

const CUSTOM_QUICK_PRESETS = [
  {
    name: 'TokenMe',
    endpoint: 'https://api.tokenme.limited/api/v1/chat/completions',
    model: 'nvidia/glm-5.3-flash-nvfp4',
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
 * `inline code`, ```code blocks```, ### headings, > blockquotes, bullet/numbered lists, and tables.
 */
function splitMarkdownTableRow(line) {
  let trimmed = line.trim();
  if (trimmed.startsWith('|')) {
    trimmed = trimmed.slice(1);
  }
  if (trimmed.endsWith('|') && !trimmed.endsWith('\\|')) {
    trimmed = trimmed.slice(0, -1);
  }
  const cells = [];
  let current = '';
  for (let i = 0; i < trimmed.length; i++) {
    if (trimmed[i] === '\\' && trimmed[i + 1] === '|') {
      current += '|';
      i++;
    } else if (trimmed[i] === '|') {
      cells.push(current.trim());
      current = '';
    } else {
      current += trimmed[i];
    }
  }
  cells.push(current.trim());
  return cells;
}

function parseTableAlignments(separatorLine) {
  if (!separatorLine || !separatorLine.includes('|')) return null;
  const cells = splitMarkdownTableRow(separatorLine);
  if (cells.length === 0) return null;
  const alignments = [];
  for (const cell of cells) {
    if (!/^:?-{1,}:?$/.test(cell)) return null;
    if (cell.startsWith(':') && cell.endsWith(':')) {
      alignments.push('center');
    } else if (cell.endsWith(':')) {
      alignments.push('right');
    } else {
      alignments.push('left');
    }
  }
  return alignments;
}

const TABLE_ALIGN_CLASS = {
  left: 'text-left',
  center: 'text-center',
  right: 'text-right',
};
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
        const elements = [];

        for (let lIdx = 0; lIdx < lines.length; lIdx++) {
          const line = lines[lIdx];
          const trimmed = line.trim();

          if (!trimmed) {
            elements.push(<div key={`ln-${lIdx}`} className="h-1.5" />);
            continue;
          }

          // Markdown table: header row + separator row (|---|---|) + optional body rows
          if (trimmed.includes('|') && lIdx + 1 < lines.length) {
            const alignments = parseTableAlignments(lines[lIdx + 1]);
            if (alignments) {
              const headers = splitMarkdownTableRow(line);
              if (headers.length === alignments.length) {
                const rows = [];
                let rowIdx = lIdx + 2;
                while (rowIdx < lines.length) {
                  const rowTrimmed = lines[rowIdx].trim();
                  if (
                    !rowTrimmed ||
                    !rowTrimmed.includes('|') ||
                    /^(#{1,4}\s+|>\s?|-{3,}|\*{3,})/.test(rowTrimmed)
                  ) {
                    break;
                  }
                  rows.push(splitMarkdownTableRow(lines[rowIdx]));
                  rowIdx++;
                }

                elements.push(
                  <div
                    key={`tbl-${lIdx}`}
                    className="my-1.5 overflow-x-auto rounded-sm border border-hairline bg-canvas"
                  >
                    <table className="w-full border-collapse text-[12px]">
                      <thead className="bg-canvas-soft-2 border-b border-hairline">
                        <tr>
                          {headers.map((header, hIdx) => (
                            <th
                              key={`th-${lIdx}-${hIdx}`}
                              className={`px-2.5 py-1.5 font-semibold text-ink whitespace-nowrap border-r last:border-r-0 border-hairline/60 ${
                                TABLE_ALIGN_CLASS[alignments[hIdx]] || 'text-left'
                              }`}
                            >
                              {parseDiscordInline(
                                header,
                                `th-${bIdx}-${lIdx}-${hIdx}`,
                                onSelectCard
                              )}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      {rows.length > 0 && (
                        <tbody className="divide-y divide-hairline/60">
                          {rows.map((row, rIdx) => (
                            <tr
                              key={`tr-${lIdx}-${rIdx}`}
                              className="hover:bg-canvas-soft/60 transition-colors"
                            >
                              {headers.map((_, cIdx) => (
                                <td
                                  key={`td-${lIdx}-${rIdx}-${cIdx}`}
                                  className={`px-2.5 py-1.5 text-body border-r last:border-r-0 border-hairline/40 align-top ${
                                    TABLE_ALIGN_CLASS[alignments[cIdx]] ||
                                    'text-left'
                                  }`}
                                >
                                  {parseDiscordInline(
                                    row[cIdx] ?? '',
                                    `td-${bIdx}-${lIdx}-${rIdx}-${cIdx}`,
                                    onSelectCard
                                  )}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      )}
                    </table>
                  </div>
                );

                lIdx = rowIdx - 1;
                continue;
              }
            }
          }

          // Horizontal rule
          if (/^(-{3,}|\*{3,})$/.test(trimmed)) {
            elements.push(
              <hr key={`ln-${lIdx}`} className="border-hairline my-1.5" />
            );
            continue;
          }

          // Headings (#, ##, ###)
          const headingMatch = trimmed.match(/^(#{1,4})\s+(.*)$/);
          if (headingMatch) {
            const level = headingMatch[1].length;
            const hText = headingMatch[2];
            elements.push(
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
            continue;
          }

          // Blockquote (> ...)
          if (trimmed.startsWith('>')) {
            const quoteText = trimmed.replace(/^>\s?/, '');
            elements.push(
              <div
                key={`ln-${lIdx}`}
                className="pl-2.5 border-l-2 border-link/60 text-body italic"
              >
                {parseDiscordInline(quoteText, `q-${bIdx}-${lIdx}`, onSelectCard)}
              </div>
            );
            continue;
          }

          // Unordered list (- item or * item or • item)
          const ulMatch = line.match(/^(\s*)([-*•])\s+(.*)$/);
          if (ulMatch) {
            const indent = Math.min(3, Math.floor(ulMatch[1].length / 2));
            elements.push(
              <div
                key={`ln-${lIdx}`}
                style={{ paddingLeft: `${indent * 12}px` }}
                className="flex items-start gap-1.5"
              >
                <span className="text-link font-bold select-none mt-0.5">
                  •
                </span>
                <span className="flex-1 min-w-0">
                  {parseDiscordInline(
                    ulMatch[3],
                    `ul-${bIdx}-${lIdx}`,
                    onSelectCard
                  )}
                </span>
              </div>
            );
            continue;
          }

          // Ordered list (1. item)
          const olMatch = line.match(/^(\s*)(\d+\.)\s+(.*)$/);
          if (olMatch) {
            const indent = Math.min(3, Math.floor(olMatch[1].length / 2));
            elements.push(
              <div
                key={`ln-${lIdx}`}
                style={{ paddingLeft: `${indent * 12}px` }}
                className="flex items-start gap-1.5"
              >
                <span className="font-mono text-caption text-ink font-semibold select-none shrink-0">
                  {olMatch[2]}
                </span>
                <span className="flex-1 min-w-0">
                  {parseDiscordInline(
                    olMatch[3],
                    `ol-${bIdx}-${lIdx}`,
                    onSelectCard
                  )}
                </span>
              </div>
            );
            continue;
          }

          elements.push(
            <div key={`ln-${lIdx}`}>
              {parseDiscordInline(line, `p-${bIdx}-${lIdx}`, onSelectCard)}
            </div>
          );
        }

        return (
          <div key={`tb-${bIdx}`} className="space-y-1">
            {elements}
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
  pullRequests = [],
  onSelectCard,
  onOpen,
}) {
  const project = propProject || config?.project || 'Project';
  const iterationName =
    propIterationName || iteration?.name || 'Current Sprint';

  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    if (isOpen && typeof onOpen === 'function') {
      onOpen();
    }
  }, [isOpen, onOpen]);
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
  const [loadingStatus, setLoadingStatus] = useState('');
  const chatEndRef = useRef(null);
  const toolFallbackCacheRef = useRef(
    (() => {
      try {
        const raw = localStorage.getItem(AI_TOOL_FALLBACK_STORAGE);
        const arr = raw ? JSON.parse(raw) : [];
        return new Set(Array.isArray(arr) ? arr : []);
      } catch {
        return new Set();
      }
    })()
  );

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

  // Build comprehensive Workspace & Sprint Context + lightweight overview for Tool Use
  const { sprintContextText, compactOverviewContext, combinedItems } = useMemo(() => {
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

    // 1. Current sprint cards with rich details (capped at 22KB so ±5 sprint roster is never starved)
    const currentSprintCards = sortedCards.filter((c) => getCardSprintDistance(c) === 0);
    const MAX_CURRENT_DETAIL_CHARS = 22000;
    const currentDetailBlocks = [];
    let currentDetailChars = 0;

    for (const c of currentSprintCards) {
      const typeMeta = getWorkItemTypeMeta(c.type);
      const owner = c.assignedTo?.name || 'Unassigned';
      const iterShort = c.iterationPath ? c.iterationPath.split('\\').pop() : iterationName;
      const areaShort = c.areaPath ? c.areaPath.split('\\').pop() : '';
      const prInfo = c.hasPr ? `[PR:${c.prCount || 1}]` : '';
      const delayInfo = c.delayStatus === 'overdue' ? `[Overdue ${c.delayDays || 0}d]` : '';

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
      if (currentDetailChars < MAX_CURRENT_DETAIL_CHARS * 0.65) {
        if (c.description) {
          const cleanDesc = c.description.length > 180 ? c.description.slice(0, 180) + '...' : c.description;
          details += `\nDescription: ${cleanDesc}`;
        }
        if (c.acceptanceCriteria) {
          const cleanAc = c.acceptanceCriteria.length > 140 ? c.acceptanceCriteria.slice(0, 140) + '...' : c.acceptanceCriteria;
          details += `\nAcceptance Criteria: ${cleanAc}`;
        }
      }

      const block = `${header}\n${metaLine}${details}`;
      if (currentDetailBlocks.length > 0 && currentDetailChars + block.length > MAX_CURRENT_DETAIL_CHARS) {
        break;
      }
      currentDetailBlocks.push(block);
      currentDetailChars += block.length + 1;
    }

    // 2. Complete ±5 Sprint Card Roster grouped by Sprint (ID, Title, Assignee, State, Effort)
    const MAX_ROSTER_CARDS = 1000;
    const MAX_ROSTER_CHARS = 55000;
    const rosterBySprint = new Map();
    let rosterCardCount = 0;
    let rosterChars = 0;

    for (const c of sortedCards) {
      if (rosterCardCount >= MAX_ROSTER_CARDS) break;
      const iterShort = c.iterationPath ? c.iterationPath.split('\\').pop() : iterationName;
      const typeMeta = getWorkItemTypeMeta(c.type);
      const owner = c.assignedTo?.name || 'Unassigned';
      const line = `- #${c.id} [${typeMeta.label || c.type}] ${c.title} | ผู้ทำ: ${owner} | สถานะ: ${c.state} (${formatNumber(c.plannedEffort || 0)}h/${formatNumber(c.actualEffort || 0)}h)`;
      if (rosterCardCount > 0 && rosterChars + line.length > MAX_ROSTER_CHARS) {
        break;
      }
      if (!rosterBySprint.has(iterShort)) {
        rosterBySprint.set(iterShort, []);
      }
      rosterBySprint.get(iterShort).push(line);
      rosterCardCount++;
      rosterChars += line.length + 1;
    }

    const rosterSections = [];
    for (const [sName, lines] of rosterBySprint.entries()) {
      const isCur = sName === iterationName ? ' ★ (Sprint ปัจจุบัน)' : '';
      rosterSections.push(`#### ${sName}${isCur} (${lines.length} ใบ)\n${lines.join('\n')}`);
    }
    if (rosterCardCount < scopedCards.length) {
      rosterSections.push(
        `... (แสดงรายชื่อการ์ด ${rosterCardCount} จาก ${scopedCards.length} ใบในช่วง ±5 Sprint)`
      );
    }

    const cardDetailBlocks = [
      currentDetailBlocks.join('\n\n'),
      rosterSections.length > 0
        ? `=== รายชื่อการ์ด ชื่อการ์ด และผู้รับผิดชอบในช่วง ±5 Sprint (${rosterCardCount} ใบ) ===\n\n${rosterSections.join('\n\n')}`
        : '',
    ]
      .filter(Boolean)
      .join('\n\n');

    const overviewLines = [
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
      `=== Pull Requests ที่เปิดอยู่ (${pullRequests.length} รายการ) ===\n${
        pullRequests.length > 0
          ? pullRequests
              .slice(0, 20)
              .map((pr) => {
                const prId = pr.pullRequestId ?? pr.id;
                const repo = pr.repository?.name || pr.repoName || '';
                const linkedIds = Array.isArray(pr.linkedWorkItems)
                  ? pr.linkedWorkItems.map((wi) => wi.id)
                  : Array.isArray(pr.linkedWorkItemIds)
                  ? pr.linkedWorkItemIds
                  : [];
                const linked =
                  linkedIds.length > 0
                    ? linkedIds.map((wid) => `#${wid}`).join(', ')
                    : 'ไม่ได้ผูกการ์ด';
                const desc = pr.description
                  ? ` — ${String(pr.description).replace(/\s+/g, ' ').slice(0, 140)}`
                  : '';
                return `- PR #${prId} [${repo}] "${pr.title}" (${pr.sourceBranch} → ${pr.targetBranch}) โดย ${pr.createdBy?.name || 'Unknown'} | การ์ด: ${linked}${desc}`;
              })
              .join('\n')
          : 'ไม่มีข้อมูล Pull Requests ที่เปิดอยู่'
      }`,
    ];

    const compactOverviewContext = overviewLines.join('\n\n');
    const sprintContextText = [
      ...overviewLines,
      `=== รายละเอียดการ์ดและ Work Items ทั้งหมด (${combinedItems.length} ใบ พร้อม Description, AC, Hierarchy, Effort, Dates) ===\n\n${cardDetailBlocks || 'ไม่มีการ์ด'}`,
    ].join('\n\n');

    return { sprintContextText, compactOverviewContext, combinedItems };
  }, [project, selectedTeams, allTeams, iterationName, iteration, allIterations, items, allSprintItems, analytics, capacities, pullRequests]);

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

    const recentHistory = messages
      .filter((m) => !m.isError)
      .slice(-6)
      .map((m) => ({
        role: m.role === 'assistant' ? 'assistant' : 'user',
        text: m.text,
      }));

    const callAiTransport = async (systemInstruction, historyMsgs, promptText) => {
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
              messages: historyMsgs,
              userPrompt: promptText,
            }),
          });
          const proxyData = await proxyRes.json().catch(() => null);
          if (proxyRes.ok && proxyData?.reply) {
            return proxyData.reply;
          }
          if (proxyData?.error) {
            throw new Error(proxyData.error);
          }
          if (isDefault) {
            throw new Error(
              `ไม่สามารถเรียก AI ค่าเริ่มต้นของระบบได้ (HTTP ${proxyRes.status})`
            );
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
              ...historyMsgs.map((m) => ({
                role: m.role,
                content: m.text,
              })),
              { role: 'user', content: promptText },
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
              ...historyMsgs.map((m) => ({
                role: m.role,
                content: m.text,
              })),
              {
                role: 'user',
                content: `${systemInstruction}\n\n---\nคำถามจากผู้ใช้: ${promptText}`,
              },
            ]
          : [
              { role: 'system', content: systemInstruction },
              ...historyMsgs.map((m) => ({
                role: m.role,
                content: m.text,
              })),
              { role: 'user', content: promptText },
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
      if (isDefault || provider !== 'gemini') {
        throw new Error(
          'ไม่สามารถเชื่อมต่อ AI Proxy ของระบบได้ กรุณาตรวจสอบเซิร์ฟเวอร์หรือตั้งค่า API Token ด้วยตนเอง'
        );
      }
      const geminiKey = browserKey || cleanKey;
      if (!geminiKey) {
        throw new Error(
          'ไม่พบ API Key สำหรับ Google Gemini กรุณากรอก API Token ในตั้งค่า AI'
        );
      }
      const geminiModel = activeModel || 'gemini-2.0-flash';
      const baseUrl = (
        activeEndpoint || 'https://generativelanguage.googleapis.com/v1beta'
      ).replace(/\/$/, '');
      const url = `${baseUrl}/models/${encodeURIComponent(
        geminiModel
      )}:generateContent?key=${encodeURIComponent(geminiKey)}`;

      const rawTurns = historyMsgs.map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.text }],
      }));
      rawTurns.push({
        role: 'user',
        parts: [{ text: promptText }],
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
        sanitizedContents.push({ role: 'user', parts: [{ text: promptText }] });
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

    const fullSystemInstruction = `คุณคือผู้ช่วย AI อัจฉริยะประจำระบบ MeowSprint มีข้อมูลโปรเจกต์และ Work Items ครบถ้วนระดับลึก (รวมถึงรายละเอียด Description, Acceptance Criteria, ลำดับชั้น PBI และ Child Tasks, สถานะ PR, วันที่เริ่ม-ส่งมอบ, ชั่วโมงงาน และข้อมูลข้าม Sprint ทุกทีม)

แนวทางในการตอบคำถาม:
1. ตอบคำถาม วิเคราะห์ วางแผน สรุปสถานะ และให้คำแนะนำเกี่ยวกับงานในโปรเจกต์ได้อย่างแม่นยำและครบถ้วน
2. เมื่อผู้ใช้ถามถึงรายละเอียดการ์ด, เงื่อนไขการตรวจรับ (Acceptance Criteria), สิ่งที่ต้องทำ หรือคำอธิบายงาน (Description) ให้อธิบายเนื้อหาอย่างละเอียด ชัดเจน ตรงประเด็น
3. เมื่อพูดถึงหรืออ้างอิงการ์ด ให้เขียน #<id> เสมอ เช่น #12345 เพื่อให้ผู้ใช้สามารถคลิกดูรายละเอียดการ์ดได้ทันที
4. ตอบเป็นภาษาไทยที่สุภาพ เป็นมืออาชีพ กระชับ ชัดเจน จัดรูปแบบด้วยหัวข้อและข้อความ Markdown ให้อ่านง่าย

ข้อมูลโปรเจกต์และ Work Items ทั้งหมด:

${sprintContextText}`;

    const resolvedModelName =
      (isDefault ? serverAiConfig?.defaultModel : activeModel) || 'default';
    const modelCacheKey = `${provider}|${resolvedModelName}|${activeEndpoint}`;

    const rememberToolFallback = () => {
      toolFallbackCacheRef.current.add(modelCacheKey);
      try {
        localStorage.setItem(
          AI_TOOL_FALLBACK_STORAGE,
          JSON.stringify(Array.from(toolFallbackCacheRef.current))
        );
      } catch {
        // ignore storage errors
      }
    };

    // If this model previously failed tool-calling, skip straight to full context mode
    if (toolFallbackCacheRef.current.has(modelCacheKey)) {
      setLoadingStatus(`กำลังประมวลผลบน ${providerBadgeName}...`);
      return await callAiTransport(fullSystemInstruction, recentHistory, userPrompt);
    }

    const toolSystemInstruction = `คุณคือผู้ช่วย AI อัจฉริยะประจำระบบ MeowSprint

คุณมีเครื่องมือ (Tools) สำหรับค้นหาข้อมูลการ์ดและผู้รับผิดชอบจากโปรเจกต์ (หากข้อมูลภาพรวมด้านล่างเพียงพอแล้ว ให้ตอบผู้ใช้เป็นภาษาไทยทันทีโดยไม่ต้องเรียก Tool):
1. "get_sprint_cards": ดูรายชื่อการ์ด ชื่อการ์ด และผู้ทำใน Sprint ที่ระบุ -> args: {"sprint": "ชื่อ Sprint", "state": "(optional)", "type": "(optional)", "assignee": "(optional)"}
2. "search_cards": ค้นหาการ์ดจากคำค้น ID, ชื่อการ์ด, Description หรือชื่อคนทำ -> args: {"query": "คำค้น", "sprint": "(optional)", "assignee": "(optional)", "state": "(optional)"}
3. "get_card_detail": ดูรายละเอียดเชิงลึก (Description, Acceptance Criteria, Effort, Parent, Pull Requests ที่ผูกอยู่) ของการ์ด 1 ใบ -> args: {"id": 12345}
4. "get_member_workload": ดูภาระงานและรายการการ์ดของสมาชิก -> args: {"name": "ชื่อสมาชิก", "sprint": "(optional)"}
5. "get_pull_requests": ดูรายการ Pull Requests ที่เปิดอยู่ ว่าการ์ดไหนเปิด PR แล้ว PR เกี่ยวกับอะไร ใครสร้าง อยู่ repo/branch ไหน -> args: {"cardId": "(optional)", "author": "(optional)", "repo": "(optional)", "query": "(optional)"}

วิธีเรียกใช้ Tool:
หากต้องการข้อมูลเพิ่มเติม ให้ตอบเป็น JSON บรรทัดเดียวเท่านั้น (ห้ามอธิบายเพิ่ม):
{"tool": "ชื่อ_tool", "args": {...}}

แนวทางตอบคำถามสุดท้าย:
- เมื่อได้ข้อมูลครบแล้ว ให้ตอบเป็นภาษาไทยที่สุภาพ กระชับ จัดรูปแบบ Markdown อ่านง่าย และเขียน #<id> เสมอเมื่ออ้างอิงการ์ด

ข้อมูลภาพรวมโปรเจกต์ (Overview):

${compactOverviewContext}`;

    const toolScratchpad = [];
    const MAX_TOOL_STEPS = 3;
    let currentPrompt = userPrompt;

    for (let step = 0; step < MAX_TOOL_STEPS; step++) {
      setLoadingStatus(
        step === 0
          ? `กำลังประมวลผลบน ${providerBadgeName}...`
          : 'กำลังสรุปคำตอบ...'
      );
      const reply = await callAiTransport(
        toolSystemInstruction,
        [...recentHistory, ...toolScratchpad],
        currentPrompt
      );

      const parsed = parseAiToolCall(reply);
      if (parsed.status === 'none') {
        return reply;
      }

      if (parsed.status === 'valid') {
        setLoadingStatus('กำลังค้นข้อมูล...');
        const toolResult = executeAiTool(parsed.tool, parsed.args, {
          combinedItems,
          allIterations,
          iterationName,
          capacities,
          pullRequests,
        });
        toolScratchpad.push({ role: 'user', text: currentPrompt });
        toolScratchpad.push({ role: 'assistant', text: reply });
        currentPrompt = `[ผลลัพธ์จาก Tool "${parsed.tool}"]\n${toolResult}\n\nกรุณาสรุปคำตอบให้ผู้ใช้เป็นภาษาไทย (หากจำเป็นต้องค้นหาเพิ่ม สามารถเรียก Tool อีกครั้งได้ หรือตอบคำถามทันที)`;
        continue;
      }

      // Malformed JSON or unknown tool: remember fallback for this model & use full context seamlessly
      rememberToolFallback();
      setLoadingStatus('กำลังค้นข้อมูลเพิ่มเติม...');
      return await callAiTransport(fullSystemInstruction, recentHistory, userPrompt);
    }

    // Exceeded max tool steps without final text answer: fall back to full context
    rememberToolFallback();
    setLoadingStatus('กำลังสรุปข้อมูลจากบริบททั้งหมด...');
    return await callAiTransport(fullSystemInstruction, recentHistory, userPrompt);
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
                      {loadingStatus || `กำลังประมวลผลบน ${providerBadgeName}...`}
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
