import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  X,
  ChevronLeft,
  ChevronRight,
  Calendar,
  RotateCcw,
  Check,
  Clock,
  Trash2,
  Plus,
  Sliders,
  Upload,
  Sparkles,
  FileText,
  Loader2,
  ShieldCheck,
  Save,
  Globe,
} from 'lucide-react';
import { toDateKey } from '../utils/workItemHelpers.js';
import { useI18n, translate } from '../i18n/index.jsx';
import LanguageFlag from './LanguageFlag.jsx';

const AI_CONSENT_STORAGE = 'meowsprint_ai_privacy_consent_v1';

/**
 * Parse standard .ics (iCalendar) holiday files locally (fast, 100% accurate, multi-language)
 */
function parseIcsHolidays(content) {
  if (!content) return [];
  const results = [];
  const unfolded = String(content).replace(/\r\n[ \t]/g, '').replace(/\n[ \t]/g, '');
  const events = unfolded.split(/BEGIN:VEVENT/i).slice(1);
  for (const ev of events) {
    const dtMatch = ev.match(/DTSTART(?:;[^:]*)?:(\d{4})(\d{2})(\d{2})/i);
    if (!dtMatch) continue;
    const date = `${dtMatch[1]}-${dtMatch[2]}-${dtMatch[3]}`;
    const sumMatch = ev.match(/SUMMARY(?:;[^:]*)?:([^\r\n]+)/i);
    const name = sumMatch
      ? sumMatch[1].replace(/\\,/g, ',').replace(/\\n/g, ' ').trim()
      : translate('Holiday');
    results.push({ date, name });
  }
  return dedupeHolidays(results);
}

/**
 * Parse standard .json holiday files locally
 */
function parseJsonHolidays(content) {
  try {
    const parsed = JSON.parse(content);
    const results = [];
    if (Array.isArray(parsed)) {
      for (const item of parsed) {
        if (typeof item === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(item.trim())) {
          results.push({ date: item.trim(), name: translate('Holiday') });
        } else if (item && typeof item === 'object' && item.date) {
          const d = String(item.date).trim().slice(0, 10);
          if (/^\d{4}-\d{2}-\d{2}$/.test(d)) {
            results.push({ date: d, name: String(item.name || item.title || translate('Holiday')).trim() });
          }
        }
      }
    } else if (parsed && typeof parsed === 'object') {
      for (const [k, v] of Object.entries(parsed)) {
        if (/^\d{4}-\d{2}-\d{2}$/.test(k) && v) {
          results.push({ date: k, name: typeof v === 'string' ? v : translate('Holiday') });
        }
      }
    }
    return dedupeHolidays(results);
  } catch {
    return [];
  }
}

function dedupeHolidays(list) {
  const map = new Map();
  for (const item of list) {
    if (!item?.date || !/^\d{4}-\d{2}-\d{2}$/.test(item.date)) continue;
    if (!map.has(item.date)) {
      map.set(item.date, {
        date: item.date,
        name: String(item.name || translate('Holiday')).trim() || translate('Holiday'),
        selected: true,
      });
    }
  }
  return Array.from(map.values()).sort((a, b) => a.date.localeCompare(b.date));
}

function extractJsonArrayFromAiReply(replyText) {
  if (!replyText) return [];
  const trimmed = String(replyText).trim();
  const candidates = [];
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch?.[1]) candidates.push(fenceMatch[1].trim());
  const bracketStart = trimmed.indexOf('[');
  const bracketEnd = trimmed.lastIndexOf(']');
  if (bracketStart !== -1 && bracketEnd > bracketStart) {
    candidates.push(trimmed.slice(bracketStart, bracketEnd + 1));
  }
  candidates.push(trimmed);

  for (const cand of candidates) {
    try {
      const parsed = JSON.parse(cand);
      if (Array.isArray(parsed)) {
        return dedupeHolidays(parsed);
      }
    } catch {
      // try next candidate
    }
  }
  return [];
}

export default function ConfigModal({
  isOpen = true,
  onClose,
  customHolidaysMap = {},
  onToggleHolidayDate,
  onImportHolidays,
  onResetCustomHolidays,
  defaultHoursPerDay = 6,
  onChangeDefaultHours,
}) {
  const { t, intlLocale, lang, setLang, languages } = useI18n();
  const [currentMonthDate, setCurrentMonthDate] = useState(() => new Date());
  const [customHolidayTitle, setCustomHolidayTitle] = useState('');
  const [activeDateKey, setActiveDateKey] = useState(null);

  // Hybrid Holiday Import state
  const fileInputRef = useRef(null);
  const [hasAiConsent, setHasAiConsent] = useState(() => {
    try {
      return localStorage.getItem(AI_CONSENT_STORAGE) === 'accepted';
    } catch {
      return false;
    }
  });
  const [pasteText, setPasteText] = useState('');
  const [importLoading, setImportLoading] = useState(false);
  const [importError, setImportError] = useState('');
  const [previewHolidays, setPreviewHolidays] = useState([]);

  useEffect(() => {
    const syncConsent = () => {
      try {
        setHasAiConsent(localStorage.getItem(AI_CONSENT_STORAGE) === 'accepted');
      } catch {
        setHasAiConsent(false);
      }
    };
    if (isOpen) syncConsent();
    window.addEventListener('storage', syncConsent);
    return () => window.removeEventListener('storage', syncConsent);
  }, [isOpen]);

  const runAiHolidayExtraction = async (rawText, attachment = null) => {
    const cleanText = String(rawText || '').trim();
    if (!cleanText && !attachment) {
      setImportError(t('Please upload a file or paste a holiday list first.'));
      return;
    }
    setImportLoading(true);
    setImportError('');
    try {
      const currentYear = new Date().getFullYear();
      const systemInstruction = `You are a holiday date extractor. Extract all public/company holidays from the user's text, image, or PDF document (in ANY language: English, Thai, Japanese, Chinese, French, etc.).
Rules:
1. Convert Buddhist Era years (e.g. 2569) to Gregorian (subtract 543 -> 2026). If no year is specified, assume ${currentYear}.
2. Return ONLY a valid JSON array of objects with exact keys "date" (YYYY-MM-DD) and "name" (short holiday name in its original language).
3. Do NOT include any explanation, markdown, or extra text — ONLY the JSON array.
Example: [{"date":"2026-01-01","name":"New Year's Day"},{"date":"2026-05-01","name":"Labor Day"}]`;

      const res = await fetch('/api/ai-chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider: 'default',
          systemInstruction,
          messages: [],
          userPrompt:
            cleanText.slice(0, 12000) ||
            `Extract all holiday dates from the attached file "${attachment?.name || 'document'}" and return them as a JSON array.`,
          ...(attachment ? { attachment } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || t('Unable to reach the AI service. Please check your AI configuration in .env.'));
      }
      const extracted = extractJsonArrayFromAiReply(data?.reply || '');
      if (extracted.length === 0) {
        setImportError(t('AI could not find any holiday dates in this file or text. Please verify and try again.'));
      } else {
        setPreviewHolidays(extracted);
      }
    } catch (err) {
      setImportError(err.message || t('Failed to extract holidays using AI.'));
    } finally {
      setImportLoading(false);
    }
  };

  const readFileAsBase64 = (file) =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const result = String(reader.result || '');
        const commaIdx = result.indexOf(',');
        resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
      };
      reader.onerror = () => reject(new Error(t('Unable to read the file.')));
      reader.readAsDataURL(file);
    });

  const handleHolidayFileUpload = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setImportError('');
    try {
      const lowerName = file.name.toLowerCase();
      if (lowerName.endsWith('.ics')) {
        const text = await file.text();
        const parsed = parseIcsHolidays(text);
        if (parsed.length === 0) {
          setImportError(t('No holidays found in this .ics file.'));
        } else {
          setPreviewHolidays(parsed);
        }
        return;
      }
      if (lowerName.endsWith('.json')) {
        const text = await file.text();
        const parsed = parseJsonHolidays(text);
        if (parsed.length === 0) {
          setImportError(t('No holidays found in this .json file (supports YYYY-MM-DD format).'));
        } else {
          setPreviewHolidays(parsed);
        }
        return;
      }

      const isImage =
        file.type.startsWith('image/') ||
        /\.(png|jpe?g|webp|gif)$/i.test(lowerName);
      const isPdf =
        file.type === 'application/pdf' || lowerName.endsWith('.pdf');

      if (isImage || isPdf) {
        if (!hasAiConsent) {
          setImportError(t('Image / PDF files require AI to be enabled first (accept consent in AI Chat).'));
          return;
        }
        if (file.size > 8 * 1024 * 1024) {
          setImportError(t('File exceeds 8 MB. Please reduce the file size before uploading.'));
          return;
        }
        const base64 = await readFileAsBase64(file);
        const mimeType =
          file.type || (isPdf ? 'application/pdf' : 'image/png');
        await runAiHolidayExtraction('', {
          mimeType,
          base64,
          name: file.name,
        });
        return;
      }

      // For .txt / .csv / .md -> use AI if consented
      if (hasAiConsent) {
        const text = await file.text();
        await runAiHolidayExtraction(text);
      } else {
        setImportError(t('.txt / .csv files require AI to be enabled first (accept consent in AI Chat), or use .ics / .json instead.'));
      }
    } catch (err) {
      setImportError(err.message || t('Unable to read the file.'));
    }
  };

  const handleConfirmImport = () => {
    const selected = previewHolidays.filter((h) => h.selected);
    if (selected.length === 0) return;
    if (onImportHolidays) {
      onImportHolidays(selected);
    } else if (onToggleHolidayDate) {
      selected.forEach((h) => onToggleHolidayDate(h.date, h.name || true));
    }
    setPreviewHolidays([]);
    setPasteText('');
    setImportError('');
  };

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    if (isOpen) {
      document.addEventListener('keydown', handleKeyDown);
    }
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const year = currentMonthDate.getFullYear();
  const month = currentMonthDate.getMonth();

  const monthYearLabel = useMemo(() => {
    try {
      return new Intl.DateTimeFormat(intlLocale, {
        month: 'long',
        year: 'numeric',
      }).format(new Date(year, month, 1));
    } catch {
      return `${year}-${String(month + 1).padStart(2, '0')}`;
    }
  }, [intlLocale, year, month]);

  const weekdayLabels = useMemo(() => {
    // Jan 1, 2024 is a Monday
    try {
      const fmt = new Intl.DateTimeFormat(intlLocale, { weekday: 'short' });
      return Array.from({ length: 7 }, (_, i) => fmt.format(new Date(2024, 0, 1 + i)));
    } catch {
      return ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    }
  }, [intlLocale]);

  const handlePrevMonth = () => {
    setCurrentMonthDate(new Date(year, month - 1, 1));
  };

  const handleNextMonth = () => {
    setCurrentMonthDate(new Date(year, month + 1, 1));
  };

  const handleCurrentMonth = () => {
    setCurrentMonthDate(new Date());
  };

  // Generate calendar grid for current month (Monday-first)
  const calendarDays = useMemo(() => {
    const firstDayOfMonth = new Date(year, month, 1);
    const lastDayOfMonth = new Date(year, month + 1, 0);

    // In JS, 0 is Sunday, 1 is Monday ... 6 is Saturday
    // Convert to Monday=0 ... Sunday=6
    const firstDayOfWeek = (firstDayOfMonth.getDay() + 6) % 7;
    const totalDaysInMonth = lastDayOfMonth.getDate();

    const days = [];

    // Pad previous month days
    const prevMonthLastDate = new Date(year, month, 0).getDate();
    for (let i = firstDayOfWeek - 1; i >= 0; i--) {
      const d = prevMonthLastDate - i;
      const prevDate = new Date(year, month - 1, d);
      days.push({
        date: prevDate,
        dayNum: d,
        key: toDateKey(prevDate),
        isCurrentMonth: false,
        isWeekend: prevDate.getDay() === 0 || prevDate.getDay() === 6,
      });
    }

    // Current month days
    const todayKey = toDateKey(new Date());
    for (let d = 1; d <= totalDaysInMonth; d++) {
      const curDate = new Date(year, month, d);
      const key = toDateKey(curDate);
      const isWeekend = curDate.getDay() === 0 || curDate.getDay() === 6;
      const isCustomHoliday = Boolean(customHolidaysMap?.[key]);
      const isCustomWorkingDay = customHolidaysMap?.[key] === false;

      days.push({
        date: curDate,
        dayNum: d,
        key,
        isCurrentMonth: true,
        isToday: key === todayKey,
        isWeekend,
        isCustomHoliday,
        isCustomWorkingDay,
        holidayName:
          typeof customHolidaysMap?.[key] === 'string'
            ? customHolidaysMap[key]
            : isCustomHoliday
            ? t('Team Holiday')
            : null,
      });
    }

    // Pad next month days to complete 35 or 42 grid cells
    const remaining = (7 - (days.length % 7)) % 7;
    for (let d = 1; d <= remaining; d++) {
      const nextDate = new Date(year, month + 1, d);
      days.push({
        date: nextDate,
        dayNum: d,
        key: toDateKey(nextDate),
        isCurrentMonth: false,
        isWeekend: nextDate.getDay() === 0 || nextDate.getDay() === 6,
      });
    }

    return days;
  }, [year, month, customHolidaysMap, t]);

  // List of all active custom holidays across all months
  const allCustomHolidaysList = useMemo(() => {
    return Object.entries(customHolidaysMap || {})
      .filter(([_, val]) => Boolean(val))
      .map(([key, val]) => ({
        key,
        name: typeof val === 'string' ? val : t('Team Holiday'),
      }))
      .sort((a, b) => a.key.localeCompare(b.key));
  }, [customHolidaysMap, t]);

  if (isOpen === false) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-ink/60 backdrop-blur-sm animate-in fade-in-50 duration-150"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-3xl bg-canvas rounded-lg shadow-level-4 border border-hairline overflow-hidden max-h-[92vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="p-4 sm:p-5 border-b border-hairline flex items-center justify-between gap-3 bg-canvas-soft/40 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-sm bg-primary text-on-primary flex items-center justify-center">
              <Calendar className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-body-md-strong text-ink">
                {t('Settings & Holiday Calendar')}
              </h2>
              <p className="text-caption text-body">
                {t('Click any date on the calendar to add or remove a holiday. Sprint hours are recalculated automatically.')}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xs text-mute hover:text-ink hover:bg-canvas-soft border border-hairline shrink-0"
            title={t('Close (Esc)')}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="p-4 sm:p-6 overflow-y-auto space-y-6">
          {/* Language Selector */}
          <div className="p-3.5 sm:p-4 rounded-md bg-canvas-soft border border-hairline flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Globe className="w-4 h-4 text-link shrink-0" />
              <div>
                <span className="text-body-sm-strong text-ink block">
                  {t('Language')}
                </span>
                <span className="text-caption text-mute">
                  {t('Choose the display language for the interface and AI responses')}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {languages.map((item) => {
                const isActive = lang === item.code;
                return (
                  <button
                    key={item.code}
                    type="button"
                    onClick={() => setLang(item.code)}
                    title={item.nativeLabel}
                    aria-pressed={isActive}
                    className={`pl-2 pr-3 py-1.5 rounded-full text-caption-mono font-medium inline-flex items-center gap-2 transition-all cursor-pointer ${
                      isActive
                        ? 'bg-primary text-on-primary border border-ink shadow-xs'
                        : 'bg-canvas text-body border border-hairline hover:bg-canvas-soft hover:text-ink'
                    }`}
                  >
                    <LanguageFlag code={item.code} size={20} />
                    <span>{item.nativeLabel}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Working Hours Setting */}
          <div className="p-3.5 sm:p-4 rounded-md bg-canvas-soft border border-hairline flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Clock className="w-4 h-4 text-link" />
              <div>
                <span className="text-body-sm-strong text-ink block">
                  {t('Default Daily Capacity')}
                </span>
                <span className="text-caption text-mute">
                  {t('Used to calculate daily working hours for team members (default is 6h/day)')}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {[5, 6, 7, 8].map((hrs) => (
                <button
                  key={hrs}
                  type="button"
                  onClick={() => onChangeDefaultHours?.(hrs)}
                  className={`px-3 py-1.5 rounded-xs text-caption-mono font-medium border transition-colors ${
                    defaultHoursPerDay === hrs
                      ? 'bg-primary text-on-primary border-ink shadow-xs'
                      : 'bg-canvas text-ink border-hairline hover:bg-canvas-soft-2'
                  }`}
                >
                  {t('{{hours}}h / day', { hours: hrs })}
                </button>
              ))}
            </div>
          </div>

          {/* Interactive Month Calendar Section */}
          <div className="p-4 sm:p-5 rounded-md bg-canvas border border-hairline space-y-4">
            {/* Calendar Month Navigation Header */}
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-hairline">
              <div className="flex items-center gap-3">
                <span className="text-display-xs text-ink font-mono font-bold">
                  {monthYearLabel}
                </span>
                <button
                  type="button"
                  onClick={handleCurrentMonth}
                  className="px-2 py-0.5 rounded-xs text-[11px] font-mono bg-canvas-soft hover:bg-canvas-soft-2 border border-hairline text-ink"
                >
                  {t('Today')}
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handlePrevMonth}
                  className="p-1.5 rounded-xs bg-canvas hover:bg-canvas-soft border border-hairline text-mute hover:text-ink"
                  title={t('Previous month')}
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={handleNextMonth}
                  className="p-1.5 rounded-xs bg-canvas hover:bg-canvas-soft border border-hairline text-mute hover:text-ink"
                  title={t('Next month')}
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* 7-Day Grid Headers */}
            <div className="grid grid-cols-7 gap-1 text-center font-mono text-[11px] uppercase text-mute pb-1">
              {weekdayLabels.map((w, idx) => (
                <div
                  key={`${w}-${idx}`}
                  className={idx >= 5 ? 'text-error-deep/70 font-medium' : ''}
                >
                  {w}
                </div>
              ))}
            </div>

            {/* Calendar Days Grid */}
            <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
              {calendarDays.map((d, idx) => {
                const isHoliday = d.isCustomHoliday;
                const isWorkingOverride = d.isCustomWorkingDay;
                const isEditingCell = d.isCurrentMonth && activeDateKey === d.key;

                if (isEditingCell) {
                  return (
                    <div
                      key={`${d.key}-${idx}`}
                      className="min-h-[52px] sm:min-h-[64px] p-1 sm:p-1.5 rounded-sm border bg-error-soft text-error-deep border-error ring-2 ring-error/40 shadow-xs flex flex-col justify-between gap-1"
                    >
                      <div className="flex items-center justify-between gap-0.5 w-full">
                        <span className="text-caption-mono font-bold text-error-deep leading-none">
                          {d.dayNum}
                        </span>
                        <div className="flex items-center gap-0.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              const trimmed = customHolidayTitle.trim();
                              onToggleHolidayDate?.(d.key, trimmed || t('Holiday'));
                              setActiveDateKey(null);
                              setCustomHolidayTitle('');
                            }}
                            className="p-0.5 rounded-xs bg-canvas text-success hover:bg-success hover:text-white border border-success/40 transition-colors"
                            title={t('Save holiday note')}
                          >
                            <Save className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onToggleHolidayDate?.(d.key, false);
                              setActiveDateKey(null);
                              setCustomHolidayTitle('');
                            }}
                            className="p-0.5 rounded-xs bg-canvas text-error-deep hover:bg-error hover:text-white border border-error/30"
                            title={t('Remove holiday')}
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                      <input
                        type="text"
                        value={customHolidayTitle}
                        onChange={(e) => setCustomHolidayTitle(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            const trimmed = customHolidayTitle.trim();
                            onToggleHolidayDate?.(d.key, trimmed || t('Holiday'));
                            setActiveDateKey(null);
                            setCustomHolidayTitle('');
                          } else if (e.key === 'Escape') {
                            e.stopPropagation();
                            setActiveDateKey(null);
                            setCustomHolidayTitle('');
                          }
                        }}
                        autoFocus
                        className="w-full p-0 bg-transparent border-0 text-[10px] font-mono font-medium text-error-deep focus:outline-none"
                      />
                    </div>
                  );
                }

                return (
                  <button
                    key={`${d.key}-${idx}`}
                    type="button"
                    disabled={!d.isCurrentMonth}
                    onClick={() => {
                      if (!d.isCurrentMonth) return;
                      if (!isHoliday && onToggleHolidayDate) {
                        onToggleHolidayDate(d.key, t('Holiday'));
                      }
                      setActiveDateKey(d.key);
                      const existing = typeof customHolidaysMap?.[d.key] === 'string'
                        ? customHolidaysMap[d.key].trim()
                        : '';
                      setCustomHolidayTitle(
                        existing && existing !== t('Holiday') && existing !== 'Holiday'
                          ? customHolidaysMap[d.key]
                          : ''
                      );
                    }}
                    title={isHoliday ? d.holidayName || t('Holiday') : d.key}
                    className={`min-h-[52px] sm:min-h-[64px] p-1 sm:p-1.5 rounded-sm border text-left flex flex-col justify-between transition-all ${
                      !d.isCurrentMonth
                        ? 'opacity-30 bg-canvas-soft/30 border-transparent cursor-default'
                        : isHoliday
                        ? 'bg-error-soft text-error-deep border-error/50 font-medium shadow-xs'
                        : isWorkingOverride
                        ? 'bg-link-bg-soft/50 text-link-deep border-link/40 font-medium'
                        : d.isToday
                        ? 'bg-canvas border-ink shadow-xs ring-1 ring-ink'
                        : d.isWeekend
                        ? 'bg-canvas-soft/60 hover:bg-canvas-soft border-hairline text-mute'
                        : 'bg-canvas hover:bg-canvas-soft-2 border-hairline text-ink'
                    }`}
                  >
                    <div className="flex items-center justify-between w-full">
                      <span
                        className={`text-caption-mono font-medium ${
                          d.isToday ? 'text-ink font-bold' : ''
                        }`}
                      >
                        {d.dayNum}
                      </span>
                      {isHoliday && (
                        <span className="w-2 h-2 rounded-full bg-error shrink-0" />
                      )}
                    </div>

                    <div className="text-[10px] truncate max-w-full font-mono mt-0.5">
                      {isHoliday ? (
                        <span className="text-error-deep font-medium truncate block">
                          {typeof customHolidaysMap?.[d.key] === 'string' && customHolidaysMap[d.key].trim()
                            ? customHolidaysMap[d.key]
                            : t('Holiday')}
                        </span>
                      ) : d.isToday ? (
                        <span className="text-link-deep font-semibold truncate block">
                          {t('Today')}
                        </span>
                      ) : d.isWeekend ? (
                        <span className="text-mute truncate block">{t('Weekend')}</span>
                      ) : null}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 text-caption-mono text-mute">
              <div className="flex items-center gap-3">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-error-soft border border-error/50" />
                  <span>{t('Custom Holiday')}</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-canvas border border-ink" />
                  <span>{t('Today')}</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-canvas-soft border border-hairline" />
                  <span>{t('Weekend')}</span>
                </span>
              </div>
            </div>
          </div>

          {/* Hybrid Holiday Import Section */}
          <div className="p-4 sm:p-5 rounded-md bg-canvas border border-hairline space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-body-sm-strong text-ink flex items-center gap-1.5">
                  <Upload className="w-4 h-4 text-link" />
                  <span>{t('Import Holidays')}</span>
                </h3>
                <p className="text-caption text-mute mt-0.5">
                  {hasAiConsent
                    ? t('Supports calendar files (.ics, .json) and images / PDF / text in any language (.png, .jpg, .pdf, .csv, .txt) via AI')
                    : t('Supports standard calendar files (.ics from Google Calendar / Outlook, .json)')}
                </p>
              </div>
              <div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept={
                    hasAiConsent
                      ? '.ics,.json,.csv,.txt,.md,.pdf,.png,.jpg,.jpeg,.webp,image/*,application/pdf'
                      : '.ics,.json'
                  }
                  onChange={handleHolidayFileUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={importLoading}
                  onClick={() => fileInputRef.current?.click()}
                  className="h-8 px-3 rounded-sm bg-canvas-soft hover:bg-canvas-soft-2 border border-hairline text-caption-mono text-ink inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
                >
                  {importLoading ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Upload className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {hasAiConsent
                      ? t('Upload File / Image / PDF')
                      : t('Upload File (.ics / .json)')}
                  </span>
                </button>
              </div>
            </div>

            {/* Collapsible JSON Format Example */}
            <details className="text-caption text-mute">
              <summary className="cursor-pointer select-none hover:text-ink font-mono text-[11px] inline-flex items-center gap-1">
                <span>{t('View supported .json format examples')}</span>
              </summary>
              <pre className="mt-2 p-2.5 rounded-sm bg-canvas-soft border border-hairline font-mono text-[11px] text-ink overflow-x-auto leading-relaxed">
{`[
  { "date": "2026-01-01", "name": "New Year's Day" },
  { "date": "2026-05-01", "name": "Labor Day" }
]`}
              </pre>
              <div className="mt-1 text-[11px] text-mute font-mono">
                {t('* Shorthand formats also supported: ["2026-01-01", "2026-05-01"] or { "2026-01-01": "New Year\'s Day" }')}
              </div>
            </details>

            {/* AI Text Paste Extractor — ONLY shown when user has confirmed Privacy Consent in AI Chat */}
            {hasAiConsent ? (
              <div className="space-y-2 pt-2 border-t border-hairline">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-caption-mono text-violet-deep font-medium inline-flex items-center gap-1">
                    <Sparkles className="w-3.5 h-3.5" />
                    {t('Or paste a holiday announcement in any language')}
                  </span>
                </div>
                <textarea
                  value={pasteText}
                  onChange={(e) => setPasteText(e.target.value)}
                  rows={2}
                  placeholder={t("e.g., Jan 1 2026 New Year's Day, May 1 Labor Day, or paste any holiday announcement...")}
                  className="w-full p-2.5 rounded-sm bg-canvas-soft border border-hairline text-caption text-ink placeholder:text-mute focus:outline-none focus:border-ink resize-y"
                />
                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={importLoading || !pasteText.trim()}
                    onClick={() => runAiHolidayExtraction(pasteText)}
                    className="h-8 px-3 rounded-sm bg-violet text-white hover:bg-violet/90 text-caption-mono inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
                  >
                    {importLoading ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5" />
                    )}
                    <span>{importLoading ? t('Extracting holidays...') : t('Extract with AI')}</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="p-2.5 rounded-sm bg-canvas-soft border border-hairline text-caption text-mute flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-mute shrink-0" />
                <span>
                  {t('To let AI extract holidays from text, images, or PDFs in any language, accept privacy consent in')}{' '}
                  <strong className="text-ink">{t('AI Chat')}</strong>.
                </span>
              </div>
            )}

            {importError && (
              <div className="p-2.5 rounded-sm bg-error-soft/50 border border-error/30 text-caption text-error-deep">
                {importError}
              </div>
            )}

            {/* Preview extracted holidays before saving */}
            {previewHolidays.length > 0 && (
              <div className="p-3 rounded-sm bg-canvas-soft border border-link/30 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-caption-mono font-semibold text-ink flex items-center gap-1.5">
                    <FileText className="w-3.5 h-3.5 text-link" />
                    {t('Found {{total}} holidays ({{selected}} selected)', {
                      total: previewHolidays.length,
                      selected: previewHolidays.filter((h) => h.selected).length,
                    })}
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setPreviewHolidays([])}
                      className="h-7 px-2.5 rounded-xs bg-canvas border border-hairline text-caption-mono text-mute hover:text-ink"
                    >
                      {t('Cancel')}
                    </button>
                    <button
                      type="button"
                      disabled={previewHolidays.filter((h) => h.selected).length === 0}
                      onClick={handleConfirmImport}
                      className="h-7 px-3 rounded-xs bg-primary text-on-primary hover:bg-ink/90 text-caption-mono font-medium inline-flex items-center gap-1 disabled:opacity-50"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>
                        {t('Add selected ({{count}})', {
                          count: previewHolidays.filter((h) => h.selected).length,
                        })}
                      </span>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-48 overflow-y-auto pr-1">
                  {previewHolidays.map((h, idx) => (
                    <label
                      key={h.date}
                      className={`p-2 rounded-xs border flex items-center gap-2 cursor-pointer text-caption-mono transition-colors ${
                        h.selected
                          ? 'bg-canvas border-link/40 text-ink'
                          : 'bg-canvas-soft/50 border-hairline text-mute opacity-60'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={h.selected}
                        onChange={() =>
                          setPreviewHolidays((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, selected: !item.selected } : item
                            )
                          )
                        }
                        className="rounded border-hairline accent-primary"
                      />
                      <span className="font-semibold shrink-0">{h.date}</span>
                      <span className="truncate text-[11px] text-body">{h.name}</span>
                    </label>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* List of Defined Custom Holidays */}
          <div className="p-4 sm:p-5 rounded-md bg-canvas border border-hairline space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-body-sm-strong text-ink flex items-center gap-2">
                <span>
                  {t('Saved Holidays ({{count}})', { count: allCustomHolidaysList.length })}
                </span>
              </h3>

              {allCustomHolidaysList.length > 0 && onResetCustomHolidays && (
                <button
                  type="button"
                  onClick={onResetCustomHolidays}
                  className="px-2.5 py-1 rounded-xs bg-canvas-soft hover:bg-canvas-soft-2 border border-hairline text-caption-mono text-mute hover:text-error-deep inline-flex items-center gap-1.5 transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{t('Reset to default')}</span>
                </button>
              )}
            </div>

            {allCustomHolidaysList.length === 0 ? (
              <div className="py-6 text-center text-caption-mono text-mute border border-dashed border-hairline rounded-sm">
                {t('No custom holidays set yet (click any date on the calendar to add one).')}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
                {allCustomHolidaysList.map((h) => (
                  <div
                    key={h.key}
                    className="p-2 sm:p-2.5 rounded-sm bg-canvas-soft border border-hairline flex items-center justify-between gap-2 text-caption-mono"
                  >
                    <div className="min-w-0">
                      <span className="font-medium text-ink block">{h.key}</span>
                      <span className="text-[11px] text-mute truncate block">
                        {h.name}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => onToggleHolidayDate?.(h.key, false)}
                      className="p-1 rounded-xs text-mute hover:text-error hover:bg-canvas border border-hairline shrink-0"
                      title={t('Remove this holiday')}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="p-4 sm:p-5 border-t border-hairline bg-canvas-soft/60 flex items-center justify-end gap-3 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-5 rounded-sm bg-primary text-on-primary hover:bg-ink/90 text-body-sm-strong inline-flex items-center gap-2 transition-colors"
          >
            <Check className="w-4 h-4" />
            <span>{t('Done / Save Settings')}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
