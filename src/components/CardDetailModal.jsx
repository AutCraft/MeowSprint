import React, { useEffect, useState } from 'react';
import {
  X,
  ExternalLink,
  Calendar,
  Clock,
  User,
  Tag,
  FolderKanban,
  GitPullRequest,
  AlertTriangle,
  CheckCircle2,
  AlertCircle,
  Eye,
  FileText,
  FlaskConical,
  ListChecks,
} from 'lucide-react';
import {
  getWorkItemTypeMeta,
  getStateBadgeStyle,
  formatDateShort,
  formatNumber,
  hasCardPr,
  isCodeReviewState,
  isQaReviewCard,
  getDisplayStateLabel,
} from '../utils/workItemHelpers.js';
import { WorkItemTypeBadge, DelayBadge } from './TeamScheduleView.jsx';

export default function CardDetailModal({ item, onClose, config }) {
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const [avatarImgError, setAvatarImgError] = useState(false);

  if (!item) return null;

  const isReview = isCodeReviewState(item.state);
  const isQaReview = isQaReviewCard(item);
  const cardHasPr = hasCardPr(item);
  const isTestCard = getWorkItemTypeMeta(item.type).category === 'test';

  const getTestResultBadgeClass = (result) => {
    const lower = String(result || '').trim().toLowerCase();
    if (!lower) return 'bg-canvas-soft-2 text-mute border border-hairline';
    if (lower.includes('pass') || lower.includes('ผ่าน')) {
      return 'bg-success-soft text-success-deep border border-success/30';
    }
    if (lower.includes('fail') || lower.includes('ไม่ผ่าน')) {
      return 'bg-error-soft text-error-deep border border-error/30';
    }
    if (lower.includes('block') || lower.includes('hold')) {
      return 'bg-warning-soft text-warning-deep border border-warning/30';
    }
    return 'bg-violet-soft text-violet-deep border border-violet/30';
  };

  const assigneeName =
    item.assignedTo?.name ||
    (typeof item.assignedTo === 'string' ? item.assignedTo : '') ||
    'Unassigned';
  const isUnassigned =
    !assigneeName ||
    assigneeName.toLowerCase() === 'unassigned' ||
    assigneeName.includes('ยังไม่กำหนด');

  const initials = isUnassigned
    ? '?'
    : assigneeName
        .split(' ')
        .filter(Boolean)
        .map((n) => n[0])
        .slice(0, 2)
        .join('')
        .toUpperCase();

  // Compute fallback Azure DevOps link if webUrl is not complete
  const azureUrl =
    item.webUrl && item.webUrl !== '#'
      ? item.webUrl
      : config?.org && config?.project
      ? `https://dev.azure.com/${encodeURIComponent(config.org)}/${encodeURIComponent(
          config.project
        )}/_workitems/edit/${item.id}`
      : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-ink/60 backdrop-blur-sm animate-in fade-in-50 duration-150"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-2xl bg-canvas rounded-lg shadow-level-4 border border-hairline overflow-hidden max-h-[90vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header Bar */}
        <div className="p-4 sm:p-5 border-b border-hairline flex items-start justify-between gap-3 bg-canvas-soft/40 shrink-0">
          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-body-sm font-bold text-link">
                #{item.id}
              </span>
              <WorkItemTypeBadge type={item.type} showFull />
              <span
                className={`px-2 py-0.5 rounded-full text-[11px] font-mono font-medium ${getStateBadgeStyle(
                  item.state
                )}`}
              >
                {getDisplayStateLabel(item)}
              </span>
              {isReview && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-warning-soft text-warning-deep border border-warning/40 text-caption-mono font-medium">
                  <Eye className="w-3 h-3" />
                  {isQaReview ? 'รอ QA ตรวจ' : cardHasPr ? 'Review (PR)' : 'Review'}
                </span>
              )}
            </div>
            <h2 className="text-body-md-strong text-ink leading-snug break-words">
              {item.title}
            </h2>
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

        {/* Scrollable Body Details */}
        <div className="p-4 sm:p-6 overflow-y-auto space-y-5 text-body-sm">
          {/* Status & Delay Banner */}
          <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-sm bg-canvas-soft border border-hairline">
            <div className="flex items-center gap-2 text-caption-mono text-mute">
              <span>สถานะความล่าช้า:</span>
              <DelayBadge item={item} />
            </div>
            {Number(item.delayDays) > 0 && item.delayStatus === 'overdue' && (
              <span className="text-caption-mono text-error-deep font-semibold flex items-center gap-1">
                <AlertTriangle className="w-3.5 h-3.5" />
                ล่าช้ากว่ากำหนด {item.delayDays} วัน
              </span>
            )}
            {cardHasPr && (
              <span className="text-caption-mono text-link font-medium flex items-center gap-1">
                <GitPullRequest className="w-3.5 h-3.5" />
                มีการเปิด Pull Request แล้ว
              </span>
            )}
          </div>

          {/* Effort Summary Grid (hidden for Test cards) OR Test Result & Type Summary (for Test cards) */}
          {isTestCard ? (
            <div>
              <div className="text-caption-mono uppercase text-mute mb-2 flex items-center gap-1.5">
                <FlaskConical className="w-3.5 h-3.5 text-violet" />
                <span>TEST RESULT & TYPE (ผลการทดสอบ)</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="p-3 rounded-sm bg-canvas-soft border border-hairline">
                  <div className="text-[10px] font-mono text-mute uppercase">
                    TEST RESULT
                  </div>
                  <div className="mt-1.5">
                    <span
                      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-caption-mono font-medium ${getTestResultBadgeClass(
                        item.testResult
                      )}`}
                    >
                      {item.testResult || 'ยังไม่ระบุผล'}
                    </span>
                  </div>
                </div>
                <div className="p-3 rounded-sm bg-canvas-soft border border-hairline">
                  <div className="text-[10px] font-mono text-mute uppercase">
                    TEST TYPE
                  </div>
                  <div className="text-body-sm-strong font-mono text-ink mt-1.5">
                    {item.testType || '—'}
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div>
              <div className="text-caption-mono uppercase text-mute mb-2">
                HOURS & EFFORT (ชั่วโมงการทำงาน)
              </div>
              <div className="grid grid-cols-3 gap-2.5">
                <div className="p-3 rounded-sm bg-canvas-soft border border-hairline">
                  <div className="text-[10px] font-mono text-mute uppercase">
                    PLANNED EFFORT
                  </div>
                  <div className="text-body-md-strong font-mono text-ink mt-0.5">
                    {formatNumber(item.plannedEffort)}h
                  </div>
                </div>
                <div className="p-3 rounded-sm bg-canvas-soft border border-hairline">
                  <div className="text-[10px] font-mono text-mute uppercase">
                    ACTUAL EFFORT
                  </div>
                  <div className="text-body-md-strong font-mono text-ink mt-0.5">
                    {formatNumber(item.actualEffort)}h
                  </div>
                </div>
                <div className="p-3 rounded-sm bg-canvas-soft border border-hairline">
                  <div className="text-[10px] font-mono text-mute uppercase">
                    REMAINING WORK
                  </div>
                  <div className="text-body-md-strong font-mono text-ink mt-0.5">
                    {formatNumber(item.remainingWork)}h
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Assignee & Dates Details Grid */}
          <div className={`grid grid-cols-1 ${isTestCard ? '' : 'sm:grid-cols-2'} gap-4`}>
            {/* Assignee */}
            <div className="space-y-1.5 p-3 rounded-sm bg-canvas border border-hairline">
              <div className="text-caption-mono uppercase text-mute flex items-center gap-1.5">
                <User className="w-3.5 h-3.5" />
                <span>ผู้รับผิดชอบ (ASSIGNED TO)</span>
              </div>
              <div className="flex items-center gap-3 pt-1">
                {item.assignedTo?.avatar && !avatarImgError ? (
                  <img
                    src={item.assignedTo.avatar}
                    alt={assigneeName}
                    onError={() => setAvatarImgError(true)}
                    className="w-10 h-10 rounded-full border border-hairline object-cover shrink-0"
                  />
                ) : (
                  <div className="w-10 h-10 rounded-full bg-primary text-on-primary flex items-center justify-center font-mono text-body-sm-strong shrink-0 shadow-2xs">
                    {initials}
                  </div>
                )}
                <div className="min-w-0">
                  <div className="text-body-sm-strong text-ink truncate">
                    {assigneeName}
                  </div>
                  {item.assignedTo?.email && (
                    <div className="text-caption text-mute font-mono truncate">
                      {item.assignedTo.email}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Dates (hidden for Test cards) */}
            {!isTestCard && (
              <div className="space-y-1.5 p-3 rounded-sm bg-canvas border border-hairline">
                <div className="text-caption-mono uppercase text-mute flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5" />
                  <span>กำหนดเวลา (SCHEDULE)</span>
                </div>
                <div className="space-y-1 text-caption-mono pt-1 text-body">
                  <div className="flex justify-between">
                    <span className="text-mute">วันเริ่มต้น:</span>
                    <span className="text-ink font-medium">
                      {formatDateShort(item.startDate || item.rawStartDate)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-mute">วันครบกำหนด (Due):</span>
                    <span className="text-ink font-medium">
                      {formatDateShort(item.dueDate || item.finishDate || item.rawFinishDate)}
                    </span>
                  </div>
                  {item.closedDate && (
                    <div className="flex justify-between">
                      <span className="text-mute">วันที่ปิด (Closed):</span>
                      <span className="text-success-deep font-medium">
                        {formatDateShort(item.closedDate)}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Test Steps (for Test cards) */}
          {isTestCard && (
            <div className="p-3.5 rounded-sm bg-canvas border border-hairline space-y-2">
              <div className="text-caption-mono uppercase text-mute flex items-center gap-1.5 font-semibold">
                <ListChecks className="w-3.5 h-3.5 text-violet" />
                <span>TEST STEPS (ขั้นตอนการทดสอบ)</span>
              </div>
              {Array.isArray(item.testSteps) && item.testSteps.length > 0 ? (
                <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                  {item.testSteps.map((step, idx) => (
                    <div
                      key={idx}
                      className="p-2.5 rounded-sm bg-canvas-soft border border-hairline space-y-1.5"
                    >
                      <div className="flex items-start gap-2">
                        <span className="px-1.5 py-0.5 rounded bg-violet-soft text-violet-deep font-mono text-[10px] font-semibold shrink-0">
                          #{idx + 1}
                        </span>
                        <div className="text-body-sm text-ink whitespace-pre-wrap leading-relaxed min-w-0">
                          {step.action || '—'}
                        </div>
                      </div>
                      {step.expected && (
                        <div className="pl-7 text-caption text-body whitespace-pre-wrap leading-relaxed border-t border-hairline/60 pt-1">
                          <span className="font-mono text-[10px] uppercase text-success-deep font-semibold mr-1.5">
                            Expected:
                          </span>
                          {step.expected}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              ) : item.testStepsText ? (
                <div className="text-body-sm text-ink whitespace-pre-wrap leading-relaxed max-h-60 overflow-y-auto pr-1">
                  {item.testStepsText}
                </div>
              ) : (
                <div className="text-caption text-mute italic">
                  ยังไม่มีข้อมูล Test Steps ในการ์ดนี้
                </div>
              )}
            </div>
          )}

          {/* Description */}
          {item.description && (
            <div className="p-3.5 rounded-sm bg-canvas border border-hairline space-y-1.5">
              <div className="text-caption-mono uppercase text-mute flex items-center gap-1.5 font-semibold">
                <FileText className="w-3.5 h-3.5 text-link" />
                <span>รายละเอียดงาน (DESCRIPTION)</span>
              </div>
              <div className="text-body-sm text-ink whitespace-pre-wrap leading-relaxed max-h-48 overflow-y-auto pr-1">
                {item.description}
              </div>
            </div>
          )}

          {/* Acceptance Criteria */}
          {item.acceptanceCriteria && (
            <div className="p-3.5 rounded-sm bg-canvas border border-hairline space-y-1.5">
              <div className="text-caption-mono uppercase text-mute flex items-center gap-1.5 font-semibold">
                <CheckCircle2 className="w-3.5 h-3.5 text-success" />
                <span>ACCEPTANCE CRITERIA (เงื่อนไขการตรวจรับ)</span>
              </div>
              <div className="text-body-sm text-ink whitespace-pre-wrap leading-relaxed max-h-40 overflow-y-auto pr-1">
                {item.acceptanceCriteria}
              </div>
            </div>
          )}

          {/* Area & Iteration Path */}
          <div className="p-3 rounded-sm bg-canvas border border-hairline space-y-2 text-caption-mono">
            <div className="flex items-center gap-1.5 text-mute uppercase">
              <FolderKanban className="w-3.5 h-3.5" />
              <span>PATHS</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-caption">
              <div>
                <span className="text-mute block text-[10px]">AREA PATH:</span>
                <span className="text-ink font-mono break-all">{item.areaPath || '—'}</span>
              </div>
              <div>
                <span className="text-mute block text-[10px]">ITERATION PATH:</span>
                <span className="text-ink font-mono break-all">{item.iterationPath || '—'}</span>
              </div>
            </div>
          </div>

          {/* Tags */}
          {Array.isArray(item.tags) && item.tags.length > 0 && (
            <div>
              <div className="text-caption-mono uppercase text-mute mb-1.5 flex items-center gap-1.5">
                <Tag className="w-3.5 h-3.5" />
                <span>TAGS</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {item.tags.map((t, idx) => (
                  <span
                    key={idx}
                    className="px-2 py-0.5 rounded-full bg-canvas-soft border border-hairline text-caption-mono text-body"
                  >
                    #{t}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="p-4 sm:p-5 border-t border-hairline bg-canvas-soft/60 flex items-center justify-end gap-3 shrink-0">
          {azureUrl ? (
            <a
              href={azureUrl}
              target="_blank"
              rel="noreferrer"
              className="h-9 px-4 rounded-sm bg-primary text-on-primary hover:bg-ink/90 text-body-sm-strong inline-flex items-center gap-2 transition-colors shadow-level-1"
            >
              <span>เปิดดู / แก้ไขใน Azure DevOps</span>
              <ExternalLink className="w-4 h-4" />
            </a>
          ) : (
            <span className="text-caption-mono text-mute">
              (โหมด CSV · ไม่ระบุ URL ต้นทาง)
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
