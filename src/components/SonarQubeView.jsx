import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  ShieldCheck,
  ShieldAlert,
  Bug,
  Lock,
  Wrench,
  Activity,
  RefreshCw,
  ExternalLink,
  Search,
  AlertTriangle,
  AlertCircle,
  CheckCircle2,
  XCircle,
  Clock,
  FileCode2,
  Flame,
  Sparkles,
  Copy,
  Check,
  FolderGit2,
  SlidersHorizontal,
  Files,
} from 'lucide-react';
import AnimatedCounter from './AnimatedCounter.jsx';
import { apiFetch, copyTextToClipboard } from '../utils/auth.js';
import { useI18n, translate, getIntlLocale } from '../i18n/index.jsx';

function getMetricLabel(metricKey) {
  switch (metricKey) {
    case 'new_reliability_rating':
      return translate('New Reliability Rating');
    case 'reliability_rating':
      return translate('Reliability Rating');
    case 'new_security_rating':
      return translate('New Security Rating');
    case 'security_rating':
      return translate('Security Rating');
    case 'new_maintainability_rating':
      return translate('New Maintainability Rating');
    case 'sqale_rating':
      return translate('Maintainability Rating');
    case 'new_coverage':
      return translate('Coverage on New Code');
    case 'coverage':
      return translate('Coverage');
    case 'new_duplicated_lines_density':
      return translate('Duplicated Lines (New)');
    case 'duplicated_lines_density':
      return translate('Duplicated Lines');
    case 'new_security_hotspots_reviewed':
      return translate('Security Hotspots Reviewed (New)');
    case 'security_hotspots_reviewed':
      return translate('Security Hotspots Reviewed');
    case 'new_bugs':
      return translate('New Bugs');
    case 'bugs':
      return translate('Bugs');
    case 'new_vulnerabilities':
      return translate('New Vulnerabilities');
    case 'vulnerabilities':
      return translate('Vulnerabilities');
    case 'new_code_smells':
      return translate('New Code Smells');
    case 'code_smells':
      return translate('Code Smells');
    case 'new_violations':
      return translate('New Issues');
    case 'violations':
      return translate('Issues');
    default:
      return metricKey;
  }
}

function formatDurationMinutes(totalMinutes) {
  const mins = Number(totalMinutes) || 0;
  if (mins <= 0) return '0m';
  const days = Math.floor(mins / (8 * 60)); // Sonar uses 8h work day
  const remAfterDays = mins % (8 * 60);
  const hours = Math.floor(remAfterDays / 60);
  const remMins = Math.round(remAfterDays % 60);
  const parts = [];
  if (days > 0) parts.push(`${days}d`);
  if (hours > 0) parts.push(`${hours}h`);
  if (remMins > 0 && days === 0) parts.push(`${remMins}m`);
  return parts.join(' ') || '0m';
}

function formatLinesOfCode(n) {
  const num = Number(n) || 0;
  if (num >= 1000000) return `${(num / 1000000).toFixed(1)}M`;
  if (num >= 1000) return `${(num / 1000).toFixed(1)}k`;
  return String(num);
}

function formatRelativeTime(dateStr, locale) {
  if (!dateStr) return '—';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return '—';
  const diffMs = Date.now() - d.getTime();
  const diffMins = Math.floor(diffMs / 60000);
  if (diffMins < 1) return translate('Just now');
  if (diffMins < 60) return translate('{{count}}m ago', { count: diffMins });
  const diffHours = Math.floor(diffMins / 60);
  if (diffHours < 24) return translate('{{count}}h ago', { count: diffHours });
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 30) return translate('{{count}}d ago', { count: diffDays });
  return d.toLocaleDateString(locale || getIntlLocale(), {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function formatConditionValue(metricKey, value) {
  if (value === undefined || value === null || value === '') return '—';
  if (metricKey?.includes('rating')) {
    const map = { '1': 'A', '2': 'B', '3': 'C', '4': 'D', '5': 'E' };
    return map[String(value)] || String(value);
  }
  if (
    metricKey?.includes('coverage') ||
    metricKey?.includes('density') ||
    metricKey?.includes('reviewed')
  ) {
    const n = Number(value);
    return Number.isFinite(n) ? `${n.toFixed(1).replace(/\.0$/, '')}%` : `${value}%`;
  }
  return String(value);
}

function RatingBadge({ rating }) {
  const { t } = useI18n();
  const letter = rating || '—';
  const styles = {
    A: 'bg-success-soft text-success-deep border-success/40',
    B: 'bg-link-bg-soft text-link-deep border-link/30',
    C: 'bg-warning-soft text-warning-deep border-warning/40',
    D: 'bg-orange-500/15 text-orange-600 dark:text-orange-400 border-orange-500/40',
    E: 'bg-error-soft text-error-deep border-error/40',
  };
  return (
    <span
      className={`inline-flex items-center justify-center w-8 h-8 rounded-full border font-mono text-body-md-strong shrink-0 ${
        styles[letter] || 'bg-canvas-soft-2 text-mute border-hairline'
      }`}
      title={t('Rating {{letter}}', { letter })}
    >
      {letter}
    </span>
  );
}

function QualityGatePill({ status, compact = false }) {
  const { t } = useI18n();
  const s = String(status || 'NONE').toUpperCase();
  if (s === 'OK') {
    return (
      <span
        className={`inline-flex items-center gap-1.5 rounded-full bg-success-soft text-success-deep border border-success/30 font-mono font-medium shrink-0 ${
          compact ? 'px-2 py-0.5 text-[11px]' : 'px-3 py-1 text-caption-mono'
        }`}
      >
        <CheckCircle2 className={compact ? 'w-3 h-3' : 'w-3.5 h-3.5'} />
        <span>{t('PASSED')}</span>
      </span>
    );
  }
  if (s === 'ERROR') {
    return (
      <span
        className={`inline-flex items-center gap-1.5 rounded-full bg-error-soft text-error-deep border border-error/40 font-mono font-medium shrink-0 ${
          compact ? 'px-2 py-0.5 text-[11px]' : 'px-3 py-1 text-caption-mono'
        }`}
      >
        <XCircle className={compact ? 'w-3 h-3' : 'w-3.5 h-3.5'} />
        <span>{t('FAILED')}</span>
      </span>
    );
  }
  if (s === 'WARN') {
    return (
      <span
        className={`inline-flex items-center gap-1.5 rounded-full bg-warning-soft text-warning-deep border border-warning/40 font-mono font-medium shrink-0 ${
          compact ? 'px-2 py-0.5 text-[11px]' : 'px-3 py-1 text-caption-mono'
        }`}
      >
        <AlertTriangle className={compact ? 'w-3 h-3' : 'w-3.5 h-3.5'} />
        <span>{t('WARNING')}</span>
      </span>
    );
  }
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full bg-canvas-soft-2 text-mute border border-hairline font-mono shrink-0 ${
        compact ? 'px-2 py-0.5 text-[11px]' : 'px-3 py-1 text-caption-mono'
      }`}
    >
      <span>{t('N/A')}</span>
    </span>
  );
}

function SeverityBadge({ severity }) {
  const sev = String(severity || 'MAJOR').toUpperCase();
  const map = {
    BLOCKER: 'bg-error text-white border-error',
    CRITICAL: 'bg-error-soft text-error-deep border-error/40',
    MAJOR: 'bg-warning-soft text-warning-deep border-warning/40',
    MINOR: 'bg-link-bg-soft text-link-deep border-link/30',
    INFO: 'bg-canvas-soft-2 text-body border-hairline',
  };
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-full border text-[11px] font-mono font-medium uppercase shrink-0 ${
        map[sev] || map.INFO
      }`}
    >
      {sev}
    </span>
  );
}

function IssueTypeBadge({ type }) {
  const { t } = useI18n();
  const issueType = String(type || 'CODE_SMELL').toUpperCase();
  if (issueType === 'BUG') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-error-soft/70 text-error-deep border border-error/30 text-[11px] font-mono shrink-0">
        <Bug className="w-3 h-3" />
        {t('Bug')}
      </span>
    );
  }
  if (issueType === 'VULNERABILITY') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-violet-soft text-violet-deep border border-violet/30 text-[11px] font-mono shrink-0">
        <Lock className="w-3 h-3" />
        {t('Vulnerability')}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-canvas-soft-2 text-body border border-hairline text-[11px] font-mono shrink-0">
      <Wrench className="w-3 h-3" />
      {t('Code Smell')}
    </span>
  );
}

function HotspotPriorityBadge({ probability }) {
  const { t } = useI18n();
  const p = String(probability || 'MEDIUM').toUpperCase();
  const styles = {
    HIGH: 'bg-error-soft text-error-deep border-error/40',
    MEDIUM: 'bg-warning-soft text-warning-deep border-warning/40',
    LOW: 'bg-link-bg-soft text-link-deep border-link/30',
  };
  const label =
    p === 'HIGH' ? t('HIGH RISK') : p === 'LOW' ? t('LOW RISK') : t('MEDIUM RISK');
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-full border text-[11px] font-mono font-medium uppercase shrink-0 ${
        styles[p] || styles.MEDIUM
      }`}
    >
      {label}
    </span>
  );
}

export default function SonarQubeView({
  configured = true,
  organization = '',
  projects = [],
  loadingProjects = false,
  projectsError = null,
  selectedProjectKey = '',
  onSelectProject,
  selectedBranch = '',
  onSelectBranch,
  onBranchesLoaded,
  periodMode = 'overall',
  refreshTick = 0,
  onRetryProjects,
}) {
  const { t, intlLocale } = useI18n();
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [detailError, setDetailError] = useState(null);
  const [detailData, setDetailData] = useState(null);

  // Issue, Hotspot & Duplication filters
  const [activeListTab, setActiveListTab] = useState('issues'); // 'issues' | 'hotspots' | 'duplications'
  const [issueTypeFilter, setIssueTypeFilter] = useState('ALL');
  const [severityFilter, setSeverityFilter] = useState('ALL');
  const [issueSearch, setIssueSearch] = useState('');
  const [copiedEnv, setCopiedEnv] = useState(false);

  const detailAbortRef = useRef(null);

  // Reset local filters when project changes
  useEffect(() => {
    setIssueTypeFilter('ALL');
    setSeverityFilter('ALL');
    setIssueSearch('');
  }, [selectedProjectKey]);

  const fetchProjectOverview = useCallback(
    async (projKey, branch, mode) => {
      if (!projKey || !configured) return;
      if (detailAbortRef.current) {
        detailAbortRef.current.abort();
      }
      const controller = new AbortController();
      detailAbortRef.current = controller;

      setLoadingDetail(true);
      setDetailError(null);
      try {
        const params = new URLSearchParams({
          action: 'overview',
          projectKey: projKey,
          mode,
        });
        if (branch) params.set('branch', branch);

        const data = await apiFetch(`/api/sonarqube?${params.toString()}`, {
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        setDetailData(data);

        if (Array.isArray(data.branches)) {
          onBranchesLoaded?.(data.branches);
        }
        if (!branch && data.branch) {
          onSelectBranch?.(data.branch);
        }
      } catch (err) {
        if (err?.name === 'AbortError' || controller.signal.aborted) return;
        setDetailError(
          err.message || t('Unable to load project details from SonarCloud')
        );
      } finally {
        if (detailAbortRef.current === controller) {
          setLoadingDetail(false);
        }
      }
    },
    [configured, onBranchesLoaded, onSelectBranch, t]
  );

  useEffect(() => {
    if (!selectedProjectKey || !configured) return;
    fetchProjectOverview(selectedProjectKey, selectedBranch, periodMode);
    return () => {
      if (detailAbortRef.current) {
        detailAbortRef.current.abort();
      }
    };
  }, [
    selectedProjectKey,
    selectedBranch,
    periodMode,
    configured,
    refreshTick,
    fetchProjectOverview,
  ]);

  const activeMetrics = useMemo(() => {
    if (!detailData?.metrics) return null;
    return periodMode === 'new'
      ? detailData.metrics.newCode
      : detailData.metrics.overall;
  }, [detailData, periodMode]);

  const filteredIssues = useMemo(() => {
    const list = detailData?.issues || [];
    const q = issueSearch.trim().toLowerCase();
    return list.filter((iss) => {
      if (issueTypeFilter !== 'ALL' && iss.type !== issueTypeFilter) return false;
      if (severityFilter !== 'ALL' && iss.severity !== severityFilter) return false;
      if (q) {
        const hay = `${iss.message} ${iss.filePath} ${iss.rule} ${iss.author}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [detailData?.issues, issueTypeFilter, severityFilter, issueSearch]);

  const filteredHotspots = useMemo(() => {
    const list = detailData?.hotspots || [];
    const q = issueSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter((hs) => {
      const hay = `${hs.message} ${hs.filePath} ${hs.securityCategory} ${hs.author}`.toLowerCase();
      return hay.includes(q);
    });
  }, [detailData?.hotspots, issueSearch]);

  const filteredDuplications = useMemo(() => {
    const list = detailData?.duplications || [];
    const q = issueSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter((f) => {
      const hay = `${f.path} ${f.name} ${f.language}`.toLowerCase();
      return hay.includes(q);
    });
  }, [detailData?.duplications, issueSearch]);

  const envSnippet = `SONARCLOUD_ORG=your-sonarcloud-org\nSONARCLOUD_TOKEN=your-sonarcloud-token\n# (Optional) Restrict to specific projects (comma-separated)\nSONARCLOUD_PROJECTS=`;

  const handleCopyEnv = async () => {
    const ok = await copyTextToClipboard(envSnippet);
    if (ok) {
      setCopiedEnv(true);
      setTimeout(() => setCopiedEnv(false), 2000);
    }
  };

  const combinedError = projectsError || detailError;

  // Setup state when SONARCLOUD_ORG / SONARCLOUD_TOKEN not configured yet on server
  if (!loadingProjects && !configured) {
    return (
      <section className="bg-canvas rounded-lg p-6 sm:p-8 shadow-level-4 border border-hairline max-w-3xl mx-auto">
        <div className="flex items-start gap-4">
          <div className="w-12 h-12 rounded-md bg-link-bg-soft border border-link/30 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-6 h-6 text-link" />
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="text-display-md text-ink">
              {t('Ready to connect SonarCloud')}
            </h2>
            <p className="text-body-sm text-body mt-1.5 leading-relaxed">
              {t('Add the environment variables below to your')}{' '}
              <code className="font-mono text-ink bg-canvas-soft px-1.5 py-0.5 rounded-xs border border-hairline">
                .env
              </code>{' '}
              {t('file or in')}{' '}
              <strong>Vercel Project Settings → Environment Variables</strong>{' '}
              {t('to start fetching code quality metrics from SonarCloud.')}
            </p>

            <div className="mt-5 rounded-md bg-canvas-soft border border-hairline overflow-hidden">
              <div className="flex items-center justify-between px-3.5 py-2 border-b border-hairline bg-canvas-soft-2/60">
                <span className="text-caption-mono uppercase text-mute">
                  {t('Environment Variables (.env / Vercel)')}
                </span>
                <button
                  type="button"
                  onClick={handleCopyEnv}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-sm bg-canvas border border-hairline hover:border-hairline-strong text-caption-mono text-ink transition-colors"
                >
                  {copiedEnv ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-success" />
                      {t('Copied')}
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      {t('Copy')}
                    </>
                  )}
                </button>
              </div>
              <pre className="p-4 text-caption-mono text-ink overflow-x-auto leading-relaxed">
                {envSnippet}
              </pre>
            </div>

            <div className="mt-5 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={onRetryProjects}
                className="h-9 px-4 rounded-sm bg-primary text-on-primary hover:bg-ink/90 text-body-sm-strong inline-flex items-center gap-2 transition-colors"
              >
                <RefreshCw className="w-4 h-4" />
                {t('Check connection again')}
              </button>
              <a
                href="https://sonarcloud.io/account/security"
                target="_blank"
                rel="noopener noreferrer"
                className="h-9 px-4 rounded-sm bg-canvas text-ink border border-hairline hover:border-hairline-strong text-body-sm-strong inline-flex items-center gap-1.5 transition-colors"
              >
                {t('Create Token on SonarCloud')}
                <ExternalLink className="w-3.5 h-3.5 text-mute" />
              </a>
            </div>
          </div>
        </div>
      </section>
    );
  }

  const failingConditions = (detailData?.qualityGate?.conditions || []).filter(
    (c) => c.status === 'ERROR' || c.status === 'WARN'
  );
  const passingConditions = (detailData?.qualityGate?.conditions || []).filter(
    (c) => c.status === 'OK'
  );

  return (
    <div className="space-y-6">
      {/* Compact Meta & Quick-Switch Project Strip */}
      {(projects.length > 1 || detailData?.dashboardUrl || organization) && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5 min-w-0">
            {organization && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-canvas border border-hairline text-caption-mono text-body shrink-0">
                SONARCLOUD · {organization}
              </span>
            )}
            {projects.length > 1 &&
              projects.slice(0, 10).map((p) => {
                const active = p.key === selectedProjectKey;
                const dotClass =
                  p.qualityGate === 'OK'
                    ? 'bg-success'
                    : p.qualityGate === 'ERROR'
                    ? 'bg-error'
                    : p.qualityGate === 'WARN'
                    ? 'bg-warning'
                    : 'bg-hairline-strong';
                return (
                  <button
                    key={p.key}
                    type="button"
                    onClick={() => onSelectProject?.(p.key)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-caption border transition-colors shrink-0 ${
                      active
                        ? 'bg-primary text-on-primary border-ink font-medium'
                        : 'bg-canvas text-body border-hairline hover:border-hairline-strong hover:text-ink'
                    }`}
                  >
                    <span className={`w-1.5 h-1.5 rounded-full ${dotClass}`} />
                    <span className="max-w-[160px] truncate">{p.name}</span>
                  </button>
                );
              })}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {detailData?.lastAnalysisDate && (
              <span className="inline-flex items-center gap-1 text-caption-mono text-mute mr-1">
                <Clock className="w-3.5 h-3.5" />
                {t('Last scan {{time}}', {
                  time: formatRelativeTime(detailData.lastAnalysisDate, intlLocale),
                })}
              </span>
            )}
            <button
              type="button"
              onClick={() =>
                selectedProjectKey
                  ? fetchProjectOverview(selectedProjectKey, selectedBranch, periodMode)
                  : onRetryProjects?.()
              }
              disabled={loadingProjects || loadingDetail}
              className="h-8 px-3 rounded-sm bg-canvas text-ink border border-hairline hover:border-hairline-strong text-caption-mono inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${
                  loadingProjects || loadingDetail ? 'animate-spin text-link' : ''
                }`}
              />
              <span>{t('Refresh')}</span>
            </button>
            {detailData?.dashboardUrl && (
              <a
                href={detailData.dashboardUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="h-8 px-3 rounded-sm bg-primary text-on-primary hover:bg-ink/90 text-caption-mono inline-flex items-center gap-1.5 transition-colors"
              >
                <span>{t('Open on SonarCloud')}</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            )}
          </div>
        </div>
      )}

      {/* Error Notice */}
      {combinedError && (
        <div className="bg-error-soft border border-error/30 text-error-deep rounded-md p-4 flex items-start gap-3">
          <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
          <div className="text-body-sm min-w-0">
            <div className="font-medium">{t('Unable to load SonarCloud data')}</div>
            <div className="font-mono text-caption mt-1 break-words">
              {combinedError}
            </div>
          </div>
        </div>
      )}

      {/* Loading Skeleton */}
      {(loadingProjects || (loadingDetail && !detailData)) && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 sm:gap-5">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="bg-canvas rounded-lg p-6 border border-hairline shadow-level-2 animate-pulse h-44"
            >
              <div className="h-3 w-28 bg-canvas-soft-2 rounded mb-4" />
              <div className="h-9 w-20 bg-canvas-soft-2 rounded mb-4" />
              <div className="h-3 w-full bg-canvas-soft-2 rounded" />
            </div>
          ))}
        </div>
      )}

      {/* Empty state if org has 0 projects */}
      {!loadingProjects && projects.length === 0 && !combinedError && (
        <div className="bg-canvas rounded-lg p-8 border border-hairline text-center">
          <FolderGit2 className="w-10 h-10 text-mute mx-auto mb-3" />
          <div className="text-body-md-strong text-ink">
            {t('No projects found in this SonarCloud organization')}
          </div>
          <p className="text-body-sm text-body mt-1">
            {t('Verify that')} <code className="font-mono">SONARCLOUD_ORG</code>{' '}
            {t('is correct and your token has Browse permissions for projects in this organization.')}
          </p>
        </div>
      )}

      {/* Main Dashboard Content */}
      {detailData && activeMetrics && (
        <div
          className={`space-y-6 transition-opacity duration-200 ${
            loadingDetail ? 'opacity-60 pointer-events-none' : 'opacity-100'
          }`}
        >
          {/* Quality Gate Status Banner */}
          <section
            className={`rounded-lg p-4 sm:p-5 border shadow-level-3 flex flex-col lg:flex-row lg:items-center justify-between gap-4 ${
              detailData.qualityGate?.status === 'ERROR'
                ? 'bg-error-soft/40 border-error/40'
                : detailData.qualityGate?.status === 'OK'
                ? 'bg-success-soft/35 border-success/35'
                : 'bg-canvas border-hairline'
            }`}
          >
            <div className="flex items-start sm:items-center gap-3.5">
              <div
                className={`w-11 h-11 rounded-md flex items-center justify-center shrink-0 border ${
                  detailData.qualityGate?.status === 'ERROR'
                    ? 'bg-error-soft text-error-deep border-error/40'
                    : detailData.qualityGate?.status === 'OK'
                    ? 'bg-success-soft text-success-deep border-success/40'
                    : 'bg-canvas-soft text-body border-hairline'
                }`}
              >
                {detailData.qualityGate?.status === 'ERROR' ? (
                  <ShieldAlert className="w-6 h-6" />
                ) : (
                  <ShieldCheck className="w-6 h-6" />
                )}
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-caption-mono uppercase text-mute">
                    {t('QUALITY GATE · {{project}}', { project: detailData.projectName })}
                  </span>
                  <QualityGatePill status={detailData.qualityGate?.status} />
                </div>
                <div className="text-body-sm text-ink mt-1">
                  {detailData.qualityGate?.status === 'OK'
                    ? t('Passed all quality gate conditions ({{count}} conditions)', {
                        count: passingConditions.length,
                      })
                    : detailData.qualityGate?.status === 'ERROR'
                    ? t('Failed {{count}} quality gate condition(s). Review the items on the right.', {
                        count: failingConditions.length,
                      })
                    : t('No Quality Gate evaluation available for this branch yet')}
                </div>
              </div>
            </div>

            {/* Condition Pills */}
            {detailData.qualityGate?.conditions?.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                {detailData.qualityGate.conditions.map((cond, idx) => {
                  const isFail = cond.status === 'ERROR' || cond.status === 'WARN';
                  const op = cond.comparator === 'LT' ? '<' : '>';
                  return (
                    <span
                      key={`${cond.metricKey}-${idx}`}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-sm border text-caption-mono ${
                        isFail
                          ? 'bg-canvas text-error-deep border-error/40 font-medium'
                          : 'bg-canvas/80 text-body border-hairline'
                      }`}
                    >
                      {isFail ? (
                        <XCircle className="w-3 h-3 text-error shrink-0" />
                      ) : (
                        <CheckCircle2 className="w-3 h-3 text-success shrink-0" />
                      )}
                      <span>
                        {getMetricLabel(cond.metricKey)}:{' '}
                        <strong className="text-ink">
                          {formatConditionValue(cond.metricKey, cond.actualValue)}
                        </strong>
                        {isFail && cond.errorThreshold !== undefined && (
                          <span className="text-mute">
                            {' '}
                            {t('(threshold {{op}} {{value}})', {
                              op: op === '<' ? '≥' : '≤',
                              value: formatConditionValue(cond.metricKey, cond.errorThreshold),
                            })}
                          </span>
                        )}
                      </span>
                    </span>
                  );
                })}
              </div>
            )}
          </section>

          {/* 4-Up Featured KPI Cards */}
          <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 sm:gap-5">
            {/* Card 1: Reliability (Bugs) */}
            <div className="bg-canvas text-ink rounded-lg p-5 sm:p-6 shadow-level-4 border border-hairline flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between gap-2 mb-3">
                  <span className="text-caption-mono uppercase text-mute flex items-center gap-1.5">
                    <Bug className="w-3.5 h-3.5 text-error" />
                    {t('RELIABILITY · BUGS')}
                  </span>
                  <RatingBadge rating={activeMetrics.reliabilityRating} />
                </div>
                <div className="flex items-baseline gap-2">
                  <span className="text-display-lg sm:text-display-xl font-mono">
                    <AnimatedCounter value={activeMetrics.bugs} />
                  </span>
                  <span className="text-body-sm text-body">
                    {periodMode === 'new' ? t('new bugs') : t('total bugs')}
                  </span>
                </div>
              </div>
              <div className="mt-4 pt-3.5 border-t border-hairline flex items-center justify-between text-caption-mono text-mute">
                <span>
                  {periodMode === 'new' ? t('OVERALL TOTAL') : t('NEW CODE')}
                </span>
                <span className="text-ink font-medium">
                  {periodMode === 'new'
                    ? t('{{count}} bugs ({{rating}})', {
                        count: detailData.metrics.overall.bugs,
                        rating: detailData.metrics.overall.reliabilityRating || '—',
                      })
                    : t('{{count}} new ({{rating}})', {
                        count: detailData.metrics.newCode.bugs,
                        rating: detailData.metrics.newCode.reliabilityRating || '—',
                      })}
                </span>
              </div>
            </div>

            {/* Card 2: Security (Vulnerabilities & Hotspots) */}
            <div className="bg-canvas text-ink rounded-lg p-5 sm:p-6 shadow-level-4 border border-hairline flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between gap-2 mb-3">
                  <span className="text-caption-mono uppercase text-mute flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5 text-violet" />
                    {t('SECURITY')}
                  </span>
                  <RatingBadge rating={activeMetrics.securityRating} />
                </div>
                <div className="flex items-baseline gap-2">
                  <span className="text-display-lg sm:text-display-xl font-mono">
                    <AnimatedCounter value={activeMetrics.vulnerabilities} />
                  </span>
                  <span className="text-body-sm text-body">{t('vulnerabilities')}</span>
                </div>
              </div>
              <div className="mt-4 pt-3.5 border-t border-hairline flex items-center justify-between text-caption-mono text-mute">
                <span>{t('SECURITY HOTSPOTS')}</span>
                <span className="text-ink font-medium">
                  {t('{{count}} items', { count: activeMetrics.securityHotspots })}
                  {activeMetrics.securityHotspotsReviewed !== null
                    ? ` ${t('({{pct}}% reviewed)', {
                        pct: Math.round(activeMetrics.securityHotspotsReviewed),
                      })}`
                    : ''}
                </span>
              </div>
            </div>

            {/* Card 3: Maintainability (Code Smells & Tech Debt) */}
            <div className="bg-canvas text-ink rounded-lg p-5 sm:p-6 shadow-level-4 border border-hairline flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between gap-2 mb-3">
                  <span className="text-caption-mono uppercase text-mute flex items-center gap-1.5">
                    <Wrench className="w-3.5 h-3.5 text-warning" />
                    {t('MAINTAINABILITY')}
                  </span>
                  <RatingBadge rating={activeMetrics.maintainabilityRating} />
                </div>
                <div className="flex items-baseline gap-2">
                  <span className="text-display-lg sm:text-display-xl font-mono">
                    <AnimatedCounter value={activeMetrics.codeSmells} />
                  </span>
                  <span className="text-body-sm text-body">{t('code smells')}</span>
                </div>
              </div>
              <div className="mt-4 pt-3.5 border-t border-hairline flex items-center justify-between text-caption-mono text-mute">
                <span>{t('TECHNICAL DEBT')}</span>
                <span className="text-ink font-medium">
                  {formatDurationMinutes(activeMetrics.techDebtMinutes)}
                </span>
              </div>
            </div>

            {/* Card 4: Coverage & Duplications */}
            <div className="bg-primary text-on-primary rounded-lg p-5 sm:p-6 shadow-level-4 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between gap-2 mb-3">
                  <span className="text-caption-mono uppercase text-mute flex items-center gap-1.5">
                    <Activity className="w-3.5 h-3.5 text-cyan" />
                    {t('COVERAGE & DUPLICATION')}
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-white/10 text-cyan text-caption-mono shrink-0">
                    {formatLinesOfCode(activeMetrics.linesOfCode)} LOC
                  </span>
                </div>
                <div className="flex items-baseline gap-2">
                  <span className="text-display-lg sm:text-display-xl font-mono">
                    {activeMetrics.coverage !== null ? (
                      <AnimatedCounter
                        value={Number(activeMetrics.coverage.toFixed(1))}
                        suffix="%"
                      />
                    ) : (
                      '—'
                    )}
                  </span>
                  <span className="text-caption-mono text-mute">{t('COVERAGE')}</span>
                </div>

                {/* Coverage Progress Bar */}
                <div className="w-full h-2 bg-white/15 rounded-full overflow-hidden mt-3">
                  <div
                    className="h-full bg-cyan transition-all duration-700"
                    style={{
                      width: `${Math.min(100, Math.max(0, activeMetrics.coverage ?? 0))}%`,
                    }}
                  />
                </div>
              </div>

              <div className="mt-4 pt-3.5 border-t border-white/15 flex items-center justify-between gap-2 text-caption-mono">
                <span className="text-mute">{t('DUPLICATED LINES')}</span>
                <span className="text-on-primary font-medium text-right">
                  {activeMetrics.duplication !== null
                    ? `${activeMetrics.duplication.toFixed(1)}%`
                    : '—'}
                  {activeMetrics.duplicatedLines > 0
                    ? ` ${t('({{count}} lines)', {
                        count: activeMetrics.duplicatedLines.toLocaleString(intlLocale),
                      })}`
                    : ''}
                </span>
              </div>
            </div>
          </section>

          {/* Actionable Open Issues & Security Hotspots Explorer */}
          <section className="bg-canvas rounded-lg shadow-level-3 border border-hairline overflow-hidden">
            <div className="p-4 sm:p-6 border-b border-hairline space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setActiveListTab('issues')}
                    className={`px-3.5 py-1.5 rounded-pill-sm text-body-sm-strong inline-flex items-center gap-2 transition-colors border ${
                      activeListTab === 'issues'
                        ? 'bg-primary text-on-primary border-ink'
                        : 'bg-canvas-soft text-body border-hairline hover:text-ink'
                    }`}
                  >
                    <Flame className="w-3.5 h-3.5" />
                    <span>{t('Open Issues')}</span>
                    <span className="px-1.5 py-0.5 rounded-full text-[11px] font-mono bg-white/15">
                      {detailData.issuesTotal}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveListTab('hotspots')}
                    className={`px-3.5 py-1.5 rounded-pill-sm text-body-sm-strong inline-flex items-center gap-2 transition-colors border ${
                      activeListTab === 'hotspots'
                        ? 'bg-primary text-on-primary border-ink'
                        : 'bg-canvas-soft text-body border-hairline hover:text-ink'
                    }`}
                  >
                    <ShieldAlert className="w-3.5 h-3.5" />
                    <span>{t('Security Hotspots')}</span>
                    <span className="px-1.5 py-0.5 rounded-full text-[11px] font-mono bg-white/15">
                      {detailData.hotspotsTotal}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveListTab('duplications')}
                    className={`px-3.5 py-1.5 rounded-pill-sm text-body-sm-strong inline-flex items-center gap-2 transition-colors border ${
                      activeListTab === 'duplications'
                        ? 'bg-primary text-on-primary border-ink'
                        : 'bg-canvas-soft text-body border-hairline hover:text-ink'
                    }`}
                  >
                    <Files className="w-3.5 h-3.5" />
                    <span>{t('Duplications')}</span>
                    <span className="px-1.5 py-0.5 rounded-full text-[11px] font-mono bg-white/15">
                      {detailData.duplicationsTotal ?? (detailData.duplications?.length || 0)}
                    </span>
                  </button>
                </div>

                {/* Search Box */}
                <div className="relative w-full sm:w-72">
                  <Search className="w-4 h-4 text-mute absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={issueSearch}
                    onChange={(e) => setIssueSearch(e.target.value)}
                    placeholder={t('Search message, file, or rule...')}
                    className="w-full h-9 pl-9 pr-3 rounded-sm bg-canvas-soft border border-hairline focus:border-ink focus:outline-none text-body-sm text-ink"
                  />
                </div>
              </div>

              {/* Filter Chips (Issues tab) */}
              {activeListTab === 'issues' && (
                <div className="flex flex-wrap items-center gap-2 text-caption-mono">
                  <span className="inline-flex items-center gap-1 text-mute mr-1">
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                    {t('TYPE:')}
                  </span>
                  {[
                    { id: 'ALL', label: t('All') },
                    { id: 'BUG', label: t('Bug') },
                    { id: 'VULNERABILITY', label: t('Vulnerability') },
                    { id: 'CODE_SMELL', label: t('Code Smell') },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setIssueTypeFilter(opt.id)}
                      className={`px-2.5 py-1 rounded-full border transition-colors ${
                        issueTypeFilter === opt.id
                          ? 'bg-link-bg-soft text-link-deep border-link/40 font-medium'
                          : 'bg-canvas-soft text-body border-hairline hover:text-ink'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}

                  <span className="h-4 w-px bg-hairline mx-1 hidden sm:inline-block" />

                  <span className="text-mute mr-1">{t('SEVERITY:')}</span>
                  {['ALL', 'BLOCKER', 'CRITICAL', 'MAJOR', 'MINOR'].map((sev) => (
                    <button
                      key={sev}
                      type="button"
                      onClick={() => setSeverityFilter(sev)}
                      className={`px-2.5 py-1 rounded-full border transition-colors ${
                        severityFilter === sev
                          ? 'bg-primary text-on-primary border-ink font-medium'
                          : 'bg-canvas-soft text-body border-hairline hover:text-ink'
                      }`}
                    >
                      {sev === 'ALL' ? t('All severities') : sev}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Issues List */}
            {activeListTab === 'issues' && (
              <div className="divide-y divide-hairline">
                {filteredIssues.length === 0 ? (
                  <div className="p-8 text-center">
                    <Sparkles className="w-8 h-8 text-success mx-auto mb-2" />
                    <div className="text-body-md-strong text-ink">
                      {detailData.issues?.length === 0
                        ? periodMode === 'new'
                          ? t('No open issues in New Code 🎉')
                          : t('No open issues in Overall Code 🎉')
                        : t('No items match the current filters')}
                    </div>
                  </div>
                ) : (
                  filteredIssues.map((iss) => (
                    <div
                      key={iss.key}
                      className="p-4 sm:px-6 hover:bg-canvas-soft/60 transition-colors flex flex-col sm:flex-row sm:items-start justify-between gap-3"
                    >
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <SeverityBadge severity={iss.severity} />
                          <IssueTypeBadge type={iss.type} />
                          {iss.effort && (
                            <span className="text-caption-mono text-mute">
                              ⏱ {iss.effort}
                            </span>
                          )}
                          {iss.rule && (
                            <span className="text-caption-mono text-mute">
                              {iss.rule}
                            </span>
                          )}
                        </div>
                        <div className="text-body-sm-strong text-ink break-words">
                          {iss.message}
                        </div>
                        <div className="flex flex-wrap items-center gap-3 text-caption-mono text-mute">
                          {iss.filePath && (
                            <span className="inline-flex items-center gap-1 min-w-0 max-w-full">
                              <FileCode2 className="w-3.5 h-3.5 shrink-0 text-link" />
                              <span className="truncate">
                                {iss.filePath}
                                {iss.line ? `:${iss.line}` : ''}
                              </span>
                            </span>
                          )}
                          {iss.author && (
                            <span>{t('by {{author}}', { author: iss.author })}</span>
                          )}
                          {iss.creationDate && (
                            <span>
                              {formatRelativeTime(iss.creationDate, intlLocale)}
                            </span>
                          )}
                        </div>
                      </div>

                      <a
                        href={iss.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="h-8 px-3 rounded-sm bg-canvas border border-hairline hover:border-ink text-caption-mono text-ink inline-flex items-center gap-1.5 shrink-0 self-start transition-colors"
                      >
                        <span>{t('View code')}</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  ))
                )}
              </div>
            )}

            {/* Security Hotspots List */}
            {activeListTab === 'hotspots' && (
              <div className="divide-y divide-hairline">
                {filteredHotspots.length === 0 ? (
                  <div className="p-8 text-center">
                    <ShieldCheck className="w-8 h-8 text-success mx-auto mb-2" />
                    <div className="text-body-md-strong text-ink">
                      {t('No Security Hotspots pending review')}
                    </div>
                  </div>
                ) : (
                  filteredHotspots.map((hs) => (
                    <div
                      key={hs.key}
                      className="p-4 sm:px-6 hover:bg-canvas-soft/60 transition-colors flex flex-col sm:flex-row sm:items-start justify-between gap-3"
                    >
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <HotspotPriorityBadge
                            probability={hs.vulnerabilityProbability}
                          />
                          {hs.securityCategory && (
                            <span className="px-2 py-0.5 rounded-full bg-canvas-soft-2 border border-hairline text-[11px] font-mono text-body">
                              {hs.securityCategory}
                            </span>
                          )}
                        </div>
                        <div className="text-body-sm-strong text-ink break-words">
                          {hs.message}
                        </div>
                        <div className="flex flex-wrap items-center gap-3 text-caption-mono text-mute">
                          {hs.filePath && (
                            <span className="inline-flex items-center gap-1 min-w-0 max-w-full">
                              <FileCode2 className="w-3.5 h-3.5 shrink-0 text-violet" />
                              <span className="truncate">
                                {hs.filePath}
                                {hs.line ? `:${hs.line}` : ''}
                              </span>
                            </span>
                          )}
                          {hs.author && (
                            <span>{t('by {{author}}', { author: hs.author })}</span>
                          )}
                          {hs.creationDate && (
                            <span>
                              {formatRelativeTime(hs.creationDate, intlLocale)}
                            </span>
                          )}
                        </div>
                      </div>

                      <a
                        href={hs.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="h-8 px-3 rounded-sm bg-canvas border border-hairline hover:border-ink text-caption-mono text-ink inline-flex items-center gap-1.5 shrink-0 self-start transition-colors"
                      >
                        <span>{t('Review')}</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  ))
                )}
              </div>
            )}

            {/* Duplications Report */}
            {activeListTab === 'duplications' && (
              <div>
                {/* Duplications Summary Strip */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-4 sm:px-6 bg-canvas-soft/70 border-b border-hairline">
                  <div className="bg-canvas rounded-md p-3 border border-hairline">
                    <div className="text-caption-mono uppercase text-mute">
                      {t('DUPLICATED DENSITY')}
                    </div>
                    <div
                      className={`text-display-sm font-mono mt-1 ${
                        (activeMetrics.duplication ?? 0) > 10
                          ? 'text-error-deep'
                          : (activeMetrics.duplication ?? 0) > 3
                          ? 'text-warning-deep'
                          : 'text-success-deep'
                      }`}
                    >
                      {activeMetrics.duplication !== null
                        ? `${activeMetrics.duplication.toFixed(1)}%`
                        : '—'}
                    </div>
                  </div>
                  <div className="bg-canvas rounded-md p-3 border border-hairline">
                    <div className="text-caption-mono uppercase text-mute">
                      {t('DUPLICATED LINES')}
                    </div>
                    <div className="text-display-sm font-mono text-ink mt-1">
                      {(activeMetrics.duplicatedLines ?? 0).toLocaleString(intlLocale)}
                    </div>
                  </div>
                  <div className="bg-canvas rounded-md p-3 border border-hairline">
                    <div className="text-caption-mono uppercase text-mute">
                      {t('DUPLICATED BLOCKS')}
                    </div>
                    <div className="text-display-sm font-mono text-ink mt-1">
                      {(detailData.metrics.overall.duplicatedBlocks ?? 0).toLocaleString(intlLocale)}
                    </div>
                  </div>
                  <div className="bg-canvas rounded-md p-3 border border-hairline">
                    <div className="text-caption-mono uppercase text-mute">
                      {t('DUPLICATED FILES')}
                    </div>
                    <div className="text-display-sm font-mono text-ink mt-1">
                      {(detailData.duplicationsTotal ?? filteredDuplications.length).toLocaleString(intlLocale)}
                    </div>
                  </div>
                </div>

                {/* File-level Duplications List */}
                <div className="divide-y divide-hairline">
                  {filteredDuplications.length === 0 ? (
                    <div className="p-8 text-center">
                      <CheckCircle2 className="w-8 h-8 text-success mx-auto mb-2" />
                      <div className="text-body-md-strong text-ink">
                        {detailData.duplications?.length === 0
                          ? periodMode === 'new'
                            ? t('No code duplications in New Code 🎉')
                            : t('No code duplications in Overall Code 🎉')
                          : t('No files match your search')}
                      </div>
                    </div>
                  ) : (
                    filteredDuplications.map((file) => {
                      const pct = Math.min(100, Math.max(0, file.duplicatedDensity || 0));
                      const barColor =
                        pct > 15
                          ? 'bg-error'
                          : pct > 5
                          ? 'bg-warning'
                          : 'bg-link';
                      const badgeColor =
                        pct > 15
                          ? 'bg-error-soft text-error-deep border-error/40'
                          : pct > 5
                          ? 'bg-warning-soft text-warning-deep border-warning/40'
                          : 'bg-link-bg-soft text-link-deep border-link/30';

                      return (
                        <div
                          key={file.key}
                          className="p-4 sm:px-6 hover:bg-canvas-soft/60 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                        >
                          <div className="min-w-0 flex-1 space-y-1.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={`inline-flex items-center px-2 py-0.5 rounded-full border text-[11px] font-mono font-medium shrink-0 ${badgeColor}`}
                              >
                                {t('{{pct}}% dup', { pct: pct.toFixed(1) })}
                              </span>
                              <span className="text-body-sm-strong text-ink truncate">
                                {file.name}
                              </span>
                              {file.language && (
                                <span className="px-2 py-0.5 rounded-full bg-canvas-soft-2 border border-hairline text-[11px] font-mono text-mute uppercase">
                                  {file.language}
                                </span>
                              )}
                            </div>

                            <div className="flex items-center gap-1.5 text-caption-mono text-mute min-w-0">
                              <FileCode2 className="w-3.5 h-3.5 shrink-0 text-link" />
                              <span className="truncate">{file.path}</span>
                            </div>

                            <div className="flex flex-wrap items-center gap-4 pt-0.5">
                              <div className="w-36 h-1.5 bg-canvas-soft-2 rounded-full overflow-hidden">
                                <div
                                  className={`h-full rounded-full ${barColor}`}
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                              <span className="text-caption-mono text-body">
                                {t('Duplicated')}{' '}
                                <strong className="text-ink">
                                  {file.duplicatedLines.toLocaleString(intlLocale)}
                                </strong>{' '}
                                {t('lines')}
                                {file.linesOfCode > 0
                                  ? ` / ${file.linesOfCode.toLocaleString(intlLocale)} LOC`
                                  : ''}
                              </span>
                              {file.duplicatedBlocks > 0 && (
                                <span className="text-caption-mono text-mute">
                                  {t('{{count}} blocks', { count: file.duplicatedBlocks })}
                                </span>
                              )}
                            </div>
                          </div>

                          <a
                            href={file.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="h-8 px-3 rounded-sm bg-canvas border border-hairline hover:border-ink text-caption-mono text-ink inline-flex items-center gap-1.5 shrink-0 self-start sm:self-center transition-colors"
                          >
                            <span>{t('View file')}</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
