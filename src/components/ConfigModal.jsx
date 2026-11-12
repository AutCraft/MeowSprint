import React, { useState, useEffect, useMemo } from 'react';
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
} from 'lucide-react';
import { toDateKey } from '../utils/workItemHelpers.js';

const MONTH_NAMES_TH = [
  'มกราคม',
  'กุมภาพันธ์',
  'มีนาคม',
  'เมษายน',
  'พฤษภาคม',
  'มิถุนายน',
  'กรกฎาคม',
  'สิงหาคม',
  'กันยายน',
  'ตุลาคม',
  'พฤศจิกายน',
  'ธันวาคม',
];

const WEEKDAY_NAMES_TH = ['จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.', 'อา.'];

export default function ConfigModal({
  isOpen = true,
  onClose,
  customHolidaysMap = {},
  onToggleHolidayDate,
  onResetCustomHolidays,
  defaultHoursPerDay = 6,
  onChangeDefaultHours,
}) {
  const [currentMonthDate, setCurrentMonthDate] = useState(() => new Date());
  const [customHolidayTitle, setCustomHolidayTitle] = useState('');
  const [activeDateKey, setActiveDateKey] = useState(null);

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
            ? 'วันหยุดของทีม'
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
  }, [year, month, customHolidaysMap]);

  // List of all active custom holidays across all months
  const allCustomHolidaysList = useMemo(() => {
    return Object.entries(customHolidaysMap || {})
      .filter(([_, val]) => Boolean(val))
      .map(([key, val]) => ({
        key,
        name: typeof val === 'string' ? val : 'วันหยุดของทีม',
      }))
      .sort((a, b) => a.key.localeCompare(b.key));
  }, [customHolidaysMap]);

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
                ตั้งค่าปฏิทินวันหยุด & ประสิทธิภาพทีม (Config)
              </h2>
              <p className="text-caption text-body">
                คลิกที่วันที่ในปฏิทินเพื่อเพิ่ม/ยกเลิกวันหยุด ระบบจะจดจำและคำนวณชั่วโมง Sprint อัตโนมัติ
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xs text-mute hover:text-ink hover:bg-canvas-soft border border-hairline shrink-0"
            title="ปิดหน้าต่าง (Esc)"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="p-4 sm:p-6 overflow-y-auto space-y-6">
          {/* Working Hours Setting */}
          <div className="p-3.5 sm:p-4 rounded-md bg-canvas-soft border border-hairline flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Clock className="w-4 h-4 text-link" />
              <div>
                <span className="text-body-sm-strong text-ink block">
                  ชั่วโมงการทำงานมาตรฐานต่อวัน (Default Daily Capacity)
                </span>
                <span className="text-caption text-mute">
                  ใช้คำนวณชั่วโมงต่อวันสำหรับสมาชิกทีมทุกคน (มาตรฐานคือ 6 ชม./วัน)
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
                  {hrs}h / วัน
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
                  {MONTH_NAMES_TH[month]} {year + 543} ({year})
                </span>
                <button
                  type="button"
                  onClick={handleCurrentMonth}
                  className="px-2 py-0.5 rounded-xs text-[11px] font-mono bg-canvas-soft hover:bg-canvas-soft-2 border border-hairline text-ink"
                >
                  วันนี้
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handlePrevMonth}
                  className="p-1.5 rounded-xs bg-canvas hover:bg-canvas-soft border border-hairline text-mute hover:text-ink"
                  title="เดือนก่อนหน้า"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={handleNextMonth}
                  className="p-1.5 rounded-xs bg-canvas hover:bg-canvas-soft border border-hairline text-mute hover:text-ink"
                  title="เดือนถัดไป"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* 7-Day Grid Headers */}
            <div className="grid grid-cols-7 gap-1 text-center font-mono text-[11px] uppercase text-mute pb-1">
              {WEEKDAY_NAMES_TH.map((w, idx) => (
                <div
                  key={w}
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

                return (
                  <button
                    key={`${d.key}-${idx}`}
                    type="button"
                    disabled={!d.isCurrentMonth}
                    onClick={() => {
                      if (d.isCurrentMonth && onToggleHolidayDate) {
                        onToggleHolidayDate(d.key, !isHoliday);
                      }
                    }}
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
                          วันหยุด
                        </span>
                      ) : d.isToday ? (
                        <span className="text-link-deep font-semibold truncate block">
                          วันนี้
                        </span>
                      ) : d.isWeekend ? (
                        <span className="text-mute truncate block">ส.-อา.</span>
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
                  <span>วันหยุดที่กำหนด (Holiday)</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-canvas border border-ink" />
                  <span>วันนี้ (Today)</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-canvas-soft border border-hairline" />
                  <span>วันหยุดเสาร์-อาทิตย์</span>
                </span>
              </div>
            </div>
          </div>

          {/* List of Defined Custom Holidays */}
          <div className="p-4 sm:p-5 rounded-md bg-canvas border border-hairline space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-body-sm-strong text-ink flex items-center gap-2">
                <span>รายการวันหยุดที่จดจำไว้ ({allCustomHolidaysList.length} วัน)</span>
              </h3>

              {allCustomHolidaysList.length > 0 && onResetCustomHolidays && (
                <button
                  type="button"
                  onClick={onResetCustomHolidays}
                  className="px-2.5 py-1 rounded-xs bg-canvas-soft hover:bg-canvas-soft-2 border border-hairline text-caption-mono text-mute hover:text-error-deep inline-flex items-center gap-1.5 transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>คืนค่าเริ่มต้น</span>
                </button>
              )}
            </div>

            {allCustomHolidaysList.length === 0 ? (
              <div className="py-6 text-center text-caption-mono text-mute border border-dashed border-hairline rounded-sm">
                ยังไม่มีการกำหนดวันหยุดเพิ่มเติม (คลิกที่วันที่ในปฏิทินเพื่อกำหนดวันหยุด)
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
                      title="ลบวันหยุดนี้"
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
            <span>เสร็จสิ้น / บันทึกการตั้งค่า</span>
          </button>
        </div>
      </div>
    </div>
  );
}
