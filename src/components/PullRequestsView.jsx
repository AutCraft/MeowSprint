import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  GitPullRequest,
  GitBranch,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Clock,
  RefreshCw,
  ExternalLink,
  Search,
  UserCheck,
  Users,
  Flame,
  ShieldAlert,
  ChevronDown,
  ChevronRight,
  PlayCircle,
  FileWarning,
} from 'lucide-react';
import { WorkItemTypeBadge } from './TeamScheduleView.jsx';
import CustomDropdown from './CustomDropdown.jsx';
import AnimatedCounter from './AnimatedCounter.jsx';
import { apiFetch } from '../utils/auth.js';
import { isDraftWorkItem } from '../utils/workItemHelpers.js';
import { useI18n, translate, getIntlLocale } from '../i18n/index.jsx';

function formatRelativeTime(dateStr) {
  if (!dateStr) return '—';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return '—';
  const diffMs = Date.now() - d.getTime();
  const diffMins = Math.floor(diffMs / 60000);
  if (diffMins < 60) return translate('{{count}}m ago', { count: Math.max(1, diffMins) });
  const diffHours = Math.floor(diffMins / 60);
  if (diffHours < 24) return translate('{{count}}h ago', { count: diffHours });
  const diffDays = Math.floor(diffHours / 24);
  return translate('{{count}}d ago', { count: diffDays });
}

function formatDateTimeShort(dateStr, locale) {
  if (!dateStr) return '—';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString(locale || getIntlLocale(), {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function PipelineHealthBadge({ health, pipelines = [] }) {
  const { t } = useI18n();
  const failedCount = pipelines.filter((p) => p.state === 'failed').length;
  const passedCount = pipelines.filter((p) => p.state === 'passed').length;

  if (health === 'failed') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-error-soft text-error-deep border border-error/40 text-caption-mono font-medium">
        <Flame className="w-3.5 h-3.5 shrink-0" />
        <span>{t('Pipeline failed ({{count}} failed)', { count: failedCount })}</span>
      </span>
    );
  }
  if (health === 'running') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-warning-soft text-warning-deep border border-warning/30 text-caption-mono font-medium">
        <PlayCircle className="w-3.5 h-3.5 shrink-0 animate-pulse" />
        <span>{t('Running pipeline...')}</span>
      </span>
    );
  }
  if (health === 'queued') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-canvas-soft-2 text-body border border-hairline text-caption-mono font-medium">
        <Clock className="w-3.5 h-3.5 shrink-0" />
        <span>{t('Pipeline queued')}</span>
      </span>
    );
  }
  if (health === 'passed') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-success-soft text-success-deep border border-success/30 text-caption-mono font-medium">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
        <span>
          {t('Pipeline passed ({{passed}}/{{total}})', {
            passed: passedCount,
            total: pipelines.length,
          })}
        </span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-canvas-soft-2 text-mute border border-hairline text-caption-mono">
      <span>{t('No pipelines linked')}</span>
    </span>
  );
}

function ReviewerVoteChip({ reviewer }) {
  const { t } = useI18n();
  const { name, voteStatus, isRequired } = reviewer;

  let chipStyle = 'bg-warning-soft/70 text-warning-deep border-warning/30';
  let statusText = t('Waiting for approval');
  let Icon = Clock;

  if (voteStatus === 'approved') {
    chipStyle = 'bg-success-soft text-success-deep border-success/30';
    statusText = t('Approved');
    Icon = CheckCircle2;
  } else if (voteStatus === 'approved-suggestions') {
    chipStyle = 'bg-success-soft text-success-deep border-success/30';
    statusText = t('Approved with suggestions');
    Icon = CheckCircle2;
  } else if (voteStatus === 'waiting-for-author') {
    chipStyle = 'bg-violet-soft text-violet-deep border-violet/30';
    statusText = t('Waiting for author');
    Icon = AlertTriangle;
  } else if (voteStatus === 'rejected') {
    chipStyle = 'bg-error-soft text-error-deep border-error/40';
    statusText = t('Rejected');
    Icon = XCircle;
  }

  return (
    <div
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-sm border text-caption ${chipStyle}`}
    >
      <Icon className="w-3.5 h-3.5 shrink-0" />
      <span className="font-medium text-ink">{name}</span>
      <span className="font-mono text-[10px] opacity-90">· {statusText}</span>
      {isRequired && (
        <span className="px-1 py-0.2 rounded-xs bg-primary text-on-primary font-mono text-[9px] uppercase">
          {t('Required')}
        </span>
      )}
    </div>
  );
}

export default function PullRequestsView({
  selectedTeams = [],
  selectedTeam = '',
  sprintItems = [],
  defaultCollapsed = false,
  isCsvMode = false,
}) {
  const { t, intlLocale } = useI18n();
  const [prs, setPrs] = useState([]);
  const [totalProjectPrs, setTotalProjectPrs] = useState(0);
  const [loading, setLoading] = useState(!isCsvMode);
  const [error, setError] = useState(null);

  const [prStatusFilter, setPrStatusFilter] = useState('active'); // 'active' | 'completed'
  const [quickFilter, setQuickFilter] = useState('ALL'); // 'ALL' | 'FAILED_PIPELINE' | 'NEED_CONFIRM' | 'READY' | 'CONFLICT' | 'DRAFT'
  const [authorFilter, setAuthorFilter] = useState('ALL');
  const [reviewerFilter, setReviewerFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  // Per-PR visibility overrides: { [prId]: { confirm: bool, pipelines: bool, cards: bool } }
  const [sectionOverrides, setSectionOverrides] = useState({});

  const getPrSections = useCallback(
    (prId) => {
      const defaultVisible = !defaultCollapsed;
      const current = sectionOverrides[prId];
      return {
        confirm: current?.confirm ?? defaultVisible,
        pipelines: current?.pipelines ?? defaultVisible,
        cards: current?.cards ?? defaultVisible,
      };
    },
    [sectionOverrides, defaultCollapsed]
  );

  const togglePrSection = (prId, sectionKey) => {
    setSectionOverrides((prev) => {
      const current = getPrSections(prId);
      return {
        ...prev,
        [prId]: {
          ...current,
          [sectionKey]: !current[sectionKey],
        },
      };
    });
  };

  const setAllSectionsForPr = (prId, visible) => {
    setSectionOverrides((prev) => ({
      ...prev,
      [prId]: {
        confirm: visible,
        pipelines: visible,
        cards: visible,
      },
    }));
  };

  const setAllPrsSections = (visible) => {
    const next = {};
    for (const pr of prs) {
      next[pr.pullRequestId] = {
        confirm: visible,
        pipelines: visible,
        cards: visible,
      };
    }
    setSectionOverrides(next);
  };

  const teamsParam = useMemo(() => {
    if (Array.isArray(selectedTeams) && selectedTeams.length > 0) {
      return selectedTeams.join(',');
    }
    return selectedTeam || '';
  }, [selectedTeams, selectedTeam]);

  const extraMembersParam = useMemo(() => {
    const names = new Set();
    for (const it of sprintItems) {
      if (it.assignedTo?.name) names.add(it.assignedTo.name);
    }
    return [...names].join(',');
  }, [sprintItems]);

  const fetchPullRequests = useCallback(async () => {
    if (isCsvMode) {
      setLoading(false);
      setPrs([]);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        teams: teamsParam,
        status: prStatusFilter,
        extraMembers: extraMembersParam,
      });
      const data = await apiFetch(`/api/pull-requests?${params.toString()}`);
      setPrs(data.pullRequests || []);
      setTotalProjectPrs(data.totalProjectActivePrs || 0);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [isCsvMode, teamsParam, prStatusFilter, extraMembersParam]);

  useEffect(() => {
    fetchPullRequests();
  }, [fetchPullRequests]);

  const summary = useMemo(() => {
    const total = prs.length;
    const failedPipelines = prs.filter(
      (p) => p.pipelineHealth === 'failed'
    ).length;
    const passedPipelines = prs.filter(
      (p) => p.pipelineHealth === 'passed'
    ).length;
    const runningPipelines = prs.filter(
      (p) => p.pipelineHealth === 'running' || p.pipelineHealth === 'queued'
    ).length;
    const needConfirm = prs.filter((p) => !p.isApprovalComplete).length;
    const conflicts = prs.filter((p) => p.mergeStatus === 'conflicts').length;
    const draftCount = prs.filter(
      (p) =>
        p.isDraft ||
        p.hasDraftCards ||
        (p.linkedWorkItems || []).some((wi) => isDraftWorkItem(wi))
    ).length;
    const readyToMerge = prs.filter(
      (p) =>
        p.isApprovalComplete &&
        (p.pipelineHealth === 'passed' || p.pipelineHealth === 'none') &&
        p.mergeStatus === 'succeeded' &&
        !p.isDraft
    ).length;

    const authors = Array.from(
      new Set(prs.map((p) => p.createdBy?.name).filter(Boolean))
    ).sort();

    const reviewers = Array.from(
      new Set(
        prs.flatMap((p) => (p.reviewers || []).map((r) => r.name)).filter(Boolean)
      )
    ).sort();

    return {
      total,
      failedPipelines,
      passedPipelines,
      runningPipelines,
      needConfirm,
      conflicts,
      draftCount,
      readyToMerge,
      authors,
      reviewers,
    };
  }, [prs]);

  // Fix Reviewer & Author Filter Bug when switching between Completed (Merged) and Active tabs:
  // If the selected reviewer or author is not present in the new tab's options, reset state to 'ALL'
  useEffect(() => {
    if (
      reviewerFilter !== 'ALL' &&
      !summary.reviewers.includes(reviewerFilter)
    ) {
      setReviewerFilter('ALL');
    }
  }, [summary.reviewers, reviewerFilter]);

  useEffect(() => {
    if (authorFilter !== 'ALL' && !summary.authors.includes(authorFilter)) {
      setAuthorFilter('ALL');
    }
  }, [summary.authors, authorFilter]);

  const filteredPrs = useMemo(() => {
    return prs.filter((pr) => {
      if (quickFilter === 'FAILED_PIPELINE' && pr.pipelineHealth !== 'failed')
        return false;
      if (quickFilter === 'NEED_CONFIRM' && pr.isApprovalComplete) return false;
      if (
        quickFilter === 'READY' &&
        !(
          pr.isApprovalComplete &&
          (pr.pipelineHealth === 'passed' || pr.pipelineHealth === 'none') &&
          pr.mergeStatus === 'succeeded' &&
          !pr.isDraft
        )
      )
        return false;
      if (quickFilter === 'CONFLICT' && pr.mergeStatus !== 'conflicts')
        return false;
      if (
        quickFilter === 'DRAFT' &&
        !(
          pr.isDraft ||
          pr.hasDraftCards ||
          (pr.linkedWorkItems || []).some((wi) => isDraftWorkItem(wi))
        )
      )
        return false;

      if (authorFilter !== 'ALL' && pr.createdBy?.name !== authorFilter)
        return false;
      if (
        reviewerFilter !== 'ALL' &&
        !(pr.reviewers || []).some((r) => r.name === reviewerFilter)
      )
        return false;

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchId = String(pr.pullRequestId).includes(q);
        const matchTitle = pr.title.toLowerCase().includes(q);
        const matchRepo = (pr.repository?.name || '').toLowerCase().includes(q);
        const matchAuthor = (pr.createdBy?.name || '')
          .toLowerCase()
          .includes(q);
        const matchBranch =
          pr.sourceBranch.toLowerCase().includes(q) ||
          pr.targetBranch.toLowerCase().includes(q);
        if (
          !matchId &&
          !matchTitle &&
          !matchRepo &&
          !matchAuthor &&
          !matchBranch
        )
          return false;
      }

      return true;
    });
  }, [prs, quickFilter, authorFilter, reviewerFilter, searchQuery]);

  const isAllPrsExpanded = useMemo(() => {
    if (filteredPrs.length === 0) return false;
    return filteredPrs.every((pr) => {
      const sec = getPrSections(pr.pullRequestId);
      return sec.confirm && sec.pipelines && sec.cards;
    });
  }, [filteredPrs, getPrSections]);

  const toggleAllPrsSwitch = () => {
    setAllPrsSections(!isAllPrsExpanded);
  };

  if (isCsvMode) {
    return (
      <section className="bg-canvas rounded-md p-8 sm:p-12 shadow-level-3 border border-hairline text-center space-y-3">
        <GitPullRequest className="w-8 h-8 text-mute mx-auto" />
        <h2 className="text-display-sm text-ink">
          {t('Pull Requests require an Azure DevOps Read-Only Token.')}
        </h2>
        <p className="text-body-sm text-body max-w-lg mx-auto">
          {t('You are currently in CSV mode, which does not include Git Pull Requests or Pipelines. To view PR status, connect with a Read-Only Token from the Logout menu.')}
        </p>
      </section>
    );
  }

  return (
    <section className="space-y-4 sm:space-y-6">
      {/* Top 4 KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div
          onClick={() => setQuickFilter('ALL')}
          className="bg-canvas rounded-md p-4 sm:p-5 shadow-level-3 cursor-pointer hover:bg-canvas-soft transition-colors"
        >
          <div className="text-caption-mono uppercase text-mute flex items-center justify-between">
            <span>{t('PULL REQUESTS')}</span>
            <GitPullRequest className="w-4 h-4 text-ink" />
          </div>
          <div className="text-display-md text-ink mt-1 font-mono">
            <AnimatedCounter value={summary.total} suffix=" PRs" />
          </div>
          <div className="text-caption text-body mt-1">
            {t('Team PRs ({{projectTotal}} in project) · {{drafts}} drafts', {
              projectTotal: totalProjectPrs,
              drafts: summary.draftCount,
            })}
          </div>
        </div>

        {/* Waiting for Approval Card */}
        <div
          onClick={() =>
            setQuickFilter((f) =>
              f === 'NEED_CONFIRM' ? 'ALL' : 'NEED_CONFIRM'
            )
          }
          className="bg-primary text-on-primary rounded-md p-4 sm:p-5 shadow-level-3 cursor-pointer transition-all"
        >
          <div className="text-caption-mono uppercase text-mute flex items-center justify-between">
            <span>{t('WAITING FOR APPROVAL')}</span>
            <UserCheck className="w-4 h-4 text-cyan" />
          </div>
          <div className="text-display-md text-on-primary mt-1 font-mono">
            <AnimatedCounter value={summary.needConfirm} suffix=" PRs" />
          </div>
          <div className="text-caption text-cyan mt-1 font-mono">
            {t('Pending approval · {{ready}} ready to merge', {
              ready: summary.readyToMerge,
            })}
          </div>
        </div>

        {/* Failed Pipelines Card */}
        <div
          onClick={() =>
            setQuickFilter((f) =>
              f === 'FAILED_PIPELINE' ? 'ALL' : 'FAILED_PIPELINE'
            )
          }
          className={`rounded-md p-4 sm:p-5 shadow-level-3 cursor-pointer transition-all ${
            summary.failedPipelines > 0
              ? 'bg-error-soft/60 border border-error/40'
              : 'bg-canvas'
          }`}
        >
          <div className="text-caption-mono uppercase text-error-deep flex items-center justify-between">
            <span>{t('FAILED PIPELINES')}</span>
            <Flame className="w-4 h-4 text-error-deep" />
          </div>
          <div className="text-display-md text-error-deep mt-1 font-mono">
            <AnimatedCounter value={summary.failedPipelines} suffix=" PRs" />
          </div>
          <div className="text-caption text-body mt-1">
            {t('{{passed}} passed · {{running}} running/queued', {
              passed: summary.passedPipelines,
              running: summary.runningPipelines,
            })}
          </div>
        </div>

        {/* Merge Conflicts Card */}
        <div
          onClick={() =>
            setQuickFilter((f) => (f === 'CONFLICT' ? 'ALL' : 'CONFLICT'))
          }
          className={`rounded-md p-4 sm:p-5 shadow-level-3 cursor-pointer transition-all ${
            summary.conflicts > 0
              ? 'bg-warning-soft/60 border border-warning/40'
              : 'bg-canvas'
          }`}
        >
          <div className="text-caption-mono uppercase text-warning-deep flex items-center justify-between">
            <span>{t('MERGE CONFLICTS')}</span>
            <ShieldAlert className="w-4 h-4 text-warning-deep" />
          </div>
          <div className="text-display-md text-warning-deep mt-1 font-mono">
            <AnimatedCounter value={summary.conflicts} suffix=" PRs" />
          </div>
          <div className="text-caption text-body mt-1">
            {t('Click to filter PRs with merge conflicts')}
          </div>
        </div>
      </div>

      {/* Main Pull Requests Container */}
      <div className="bg-canvas rounded-md shadow-level-3 overflow-hidden">
        {/* Header & Filter Bar */}
        <div className="p-4 sm:p-6 border-b border-hairline space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 sm:gap-4">
            <div>
              <div className="text-caption-mono uppercase text-mute">
                {t('AZURE REPOS PULL REQUESTS & PIPELINE CHECKS')}
              </div>
              <h2 className="text-display-sm text-ink mt-0.5">
                {t('Pull Requests, required reviewers, and pipeline status ({{count}}).', {
                  count: filteredPrs.length,
                })}
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {/* Single Switch Button for Expand / Collapse All PR Sections */}
              <button
                type="button"
                role="switch"
                aria-checked={isAllPrsExpanded}
                onClick={toggleAllPrsSwitch}
                className={`h-8 px-3 rounded-pill-sm border text-caption-mono inline-flex items-center gap-2 transition-colors ${
                  isAllPrsExpanded
                    ? 'bg-primary text-on-primary border-ink font-medium'
                    : 'bg-canvas-soft hover:bg-canvas-soft-2 text-ink border-hairline'
                }`}
              >
                <span
                  className={`w-7 h-4 rounded-full p-0.5 transition-colors flex items-center ${
                    isAllPrsExpanded
                      ? 'bg-cyan justify-end'
                      : 'bg-hairline-strong justify-start'
                  }`}
                >
                  <span className="w-3 h-3 rounded-full bg-white shadow-2xs" />
                </span>
                <span>
                  {isAllPrsExpanded ? t('All expanded') : t('Expand all')}
                </span>
              </button>

              {/* Status Toggle: Active vs Completed (Scope Toggle removed as requested) */}
              <div className="inline-flex bg-canvas-soft p-1 rounded-pill-sm border border-hairline">
                <button
                  onClick={() => setPrStatusFilter('active')}
                  className={`px-3 py-1 rounded-pill-sm text-caption-mono transition-colors ${
                    prStatusFilter === 'active'
                      ? 'bg-primary text-on-primary font-medium'
                      : 'text-body hover:text-ink'
                  }`}
                >
                  {t('Active')}
                </button>
                <button
                  onClick={() => setPrStatusFilter('completed')}
                  className={`px-3 py-1 rounded-pill-sm text-caption-mono transition-colors ${
                    prStatusFilter === 'completed'
                      ? 'bg-primary text-on-primary font-medium'
                      : 'text-body hover:text-ink'
                  }`}
                >
                  {t('Completed (Merged)')}
                </button>
              </div>

              <button
                onClick={fetchPullRequests}
                disabled={loading}
                className="h-8 px-3 rounded-sm bg-canvas-soft hover:bg-canvas-soft-2 border border-hairline text-caption-mono text-ink inline-flex items-center gap-1.5"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-link' : ''}`}
                />
                <span>{t('Refresh PRs')}</span>
              </button>
            </div>
          </div>

          {/* Quick Status Filter Pills */}
          <div className="flex items-center gap-2 pt-2 border-t border-hairline overflow-x-auto no-scrollbar pb-0.5 sm:pb-0 sm:flex-wrap">
            {[
              { id: 'ALL', label: t('All ({{count}})', { count: prs.length }) },
              {
                id: 'FAILED_PIPELINE',
                label: t('💥 Failed pipelines ({{count}})', { count: summary.failedPipelines }),
              },
              {
                id: 'NEED_CONFIRM',
                label: t('⏳ Waiting for approval ({{count}})', { count: summary.needConfirm }),
              },
              {
                id: 'READY',
                label: t('✅ Approved & passing ({{count}})', { count: summary.readyToMerge }),
              },
              {
                id: 'DRAFT',
                label: t('📝 Draft PR / Draft card ({{count}})', { count: summary.draftCount }),
              },
              {
                id: 'CONFLICT',
                label: t('⚠️ Merge conflicts ({{count}})', { count: summary.conflicts }),
              },
            ].map((pill) => {
              const active = quickFilter === pill.id;
              return (
                <button
                  key={pill.id}
                  onClick={() => setQuickFilter(pill.id)}
                  className={`h-7 px-3 rounded-full text-caption-mono border transition-colors shrink-0 ${
                    active
                      ? 'bg-primary text-on-primary border-ink font-medium'
                      : 'bg-canvas-soft text-body border-hairline hover:text-ink'
                  }`}
                >
                  {pill.label}
                </button>
              );
            })}
          </div>

          {/* Search & Author / Reviewer Dropdowns */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 sm:gap-3">
            <div className="relative sm:col-span-2 lg:col-span-1">
              <Search className="w-4 h-4 text-mute absolute left-3 top-3" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t('Search PR ID, title, repo, branch, or author...')}
                className="w-full h-10 pl-9 pr-3 rounded-sm bg-canvas text-ink border border-hairline focus:border-ink focus:outline-none text-body-sm"
              />
            </div>

            <CustomDropdown
              value={authorFilter}
              onChange={setAuthorFilter}
              placeholder={t('All authors')}
              options={[
                { value: 'ALL', label: t('All Authors') },
                ...summary.authors.map((name) => ({
                  value: name,
                  label: t('Author: {{name}}', { name }),
                })),
              ]}
              className="min-w-[200px]"
            />

            <CustomDropdown
              value={reviewerFilter}
              onChange={setReviewerFilter}
              placeholder={t('All reviewers')}
              options={[
                { value: 'ALL', label: t('All Reviewers') },
                ...summary.reviewers.map((name) => ({
                  value: name,
                  label: t('Reviewer: {{name}}', { name }),
                })),
              ]}
              className="min-w-[220px]"
            />
          </div>
        </div>

        {/* Loading / Error / PR Cards List */}
        {error ? (
          <div className="p-4 sm:p-6 text-error-deep bg-error-soft/40 text-body-sm">
            {t('Failed to fetch pull requests: {{error}}', { error })}
          </div>
        ) : loading ? (
          <div className="p-4 sm:p-6 space-y-4">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="h-36 rounded-md bg-canvas-soft animate-pulse border border-hairline"
              />
            ))}
          </div>
        ) : filteredPrs.length === 0 ? (
          <div className="p-8 sm:p-12 text-center text-body-md text-mute">
            {t('No pull requests match the current filters.')}
          </div>
        ) : (
          <div className="divide-y divide-hairline">
            {filteredPrs.map((pr) => {
              const hasConflict = pr.mergeStatus === 'conflicts';
              const sections = getPrSections(pr.pullRequestId);
              const hasLinkedCards =
                pr.linkedWorkItems && pr.linkedWorkItems.length > 0;
              const draftLinkedCards = (pr.linkedWorkItems || []).filter((wi) =>
                Boolean(wi.isDraft || isDraftWorkItem(wi))
              );
              const isAnySectionOpen =
                sections.confirm ||
                sections.pipelines ||
                (hasLinkedCards && sections.cards);

              return (
                <div
                  key={pr.pullRequestId}
                  className={`p-4 sm:p-6 transition-colors ${
                    pr.pipelineHealth === 'failed'
                      ? 'bg-error-soft/15 hover:bg-error-soft/25'
                      : 'hover:bg-canvas-soft/60'
                  }`}
                >
                  {/* Top Row: Repo + PR ID + Title + Overall Pipeline Status */}
                  <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3 sm:gap-4">
                    <div className="space-y-1.5 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                        <span className="px-2 py-0.5 rounded-xs bg-primary text-on-primary font-mono text-caption font-medium">
                          {pr.repository?.name}
                        </span>
                        <a
                          href={pr.webUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="font-mono text-caption text-link hover:underline inline-flex items-center gap-1 font-medium"
                        >
                          !{pr.pullRequestId}
                          <ExternalLink className="w-3 h-3" />
                        </a>
                        {pr.isDraft && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-link-bg-soft text-link-deep border border-link/30 text-caption-mono font-semibold">
                            <FileWarning className="w-3 h-3" />
                            {t('DRAFT')}
                          </span>
                        )}
                        {draftLinkedCards.length > 0 && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-violet-soft text-violet-deep border border-violet/30 text-caption-mono font-medium">
                            <FileWarning className="w-3 h-3" />
                            {t('Has draft cards ({{count}})', {
                              count: draftLinkedCards.length,
                            })}
                          </span>
                        )}
                        {hasConflict && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-error-soft text-error-deep border border-error/40 text-caption-mono font-medium">
                            <AlertTriangle className="w-3 h-3" />
                            {t('Merge Conflict!')}
                          </span>
                        )}
                        <span className="inline-flex items-center gap-1 text-caption-mono text-body bg-canvas-soft px-2 py-0.5 rounded-xs border border-hairline max-w-full overflow-hidden">
                          <GitBranch className="w-3 h-3 text-mute shrink-0" />
                          <span
                            className="text-ink font-medium truncate max-w-[120px] sm:max-w-[220px]"
                            title={pr.sourceBranch}
                          >
                            {pr.sourceBranch}
                          </span>
                          <span className="text-mute shrink-0">→</span>
                          <span
                            className="text-ink font-medium truncate max-w-[100px] sm:max-w-[180px]"
                            title={pr.targetBranch}
                          >
                            {pr.targetBranch}
                          </span>
                        </span>
                      </div>

                      <div className="flex items-start gap-2">
                        <a
                          href={pr.webUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="text-body-md sm:text-body-lg font-semibold text-ink hover:text-link transition-colors break-words"
                        >
                          {pr.title}
                        </a>
                      </div>

                      {/* Created By & Time */}
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-body-sm text-body">
                        <span>
                          {t('Opened by:')}{' '}
                          <strong className="text-ink">
                            {pr.createdBy?.name}
                          </strong>
                        </span>
                        <span className="hidden sm:inline">·</span>
                        <span className="font-mono text-caption text-mute">
                          {formatRelativeTime(pr.creationDate)} (
                          {formatDateTimeShort(pr.creationDate, intlLocale)})
                        </span>
                      </div>
                    </div>

                    {/* Right Side: Overall Pipeline Status + Approval Summary */}
                    <div className="flex flex-wrap lg:flex-col items-center lg:items-end gap-2 shrink-0">
                      <PipelineHealthBadge
                        health={pr.pipelineHealth}
                        pipelines={pr.pipelines}
                      />

                      <div className="text-caption-mono">
                        {pr.isApprovalComplete ? (
                          <span className="inline-flex items-center gap-1 text-success-deep font-medium">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            {t('Approved ({{approved}}/{{min}})', {
                              approved: pr.approvedCount,
                              min: pr.minimumApproverCount,
                            })}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-warning-deep font-medium">
                            <Clock className="w-3.5 h-3.5" />
                            {t('Waiting for approval ({{approved}}/{{min}})', {
                              approved: pr.approvedCount,
                              min: pr.minimumApproverCount,
                            })}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* PR Description: Always visible when present */}
                  {pr.description && (
                    <div className="mt-3 p-3 sm:p-3.5 rounded-sm bg-canvas-soft border border-hairline text-body-sm text-ink whitespace-pre-wrap break-words font-sans leading-relaxed">
                      <div className="text-caption-mono uppercase text-mute mb-1">
                        {t('PR DESCRIPTION:')}
                      </div>
                      {pr.description}
                    </div>
                  )}

                  {/* Toggle Bar to Hide / Show: Reviewers, PIPELINES / BUILD CHECKS, LINKED CARDS */}
                  <div className="mt-4 pt-3 border-t border-hairline flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                      {/* Toggle 1: Reviewers */}
                      <button
                        type="button"
                        onClick={() =>
                          togglePrSection(pr.pullRequestId, 'confirm')
                        }
                        className={`h-7 px-2.5 rounded-sm border text-caption-mono inline-flex items-center gap-1.5 transition-colors ${
                          sections.confirm
                            ? 'bg-canvas-soft-2 text-ink border-hairline-strong font-medium'
                            : 'bg-canvas-soft text-body border-hairline hover:text-ink'
                        }`}
                      >
                        {sections.confirm ? (
                          <ChevronDown className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronRight className="w-3.5 h-3.5" />
                        )}
                        <Users className="w-3 h-3" />
                        <span>
                          {sections.confirm
                            ? t('Hide reviewers ({{count}})', { count: pr.reviewers.length })
                            : t('Show reviewers ({{count}})', { count: pr.reviewers.length })}
                        </span>
                      </button>

                      {/* Toggle 2: PIPELINES / BUILD CHECKS */}
                      <button
                        type="button"
                        onClick={() =>
                          togglePrSection(pr.pullRequestId, 'pipelines')
                        }
                        className={`h-7 px-2.5 rounded-sm border text-caption-mono inline-flex items-center gap-1.5 transition-colors ${
                          sections.pipelines
                            ? 'bg-canvas-soft-2 text-ink border-hairline-strong font-medium'
                            : 'bg-canvas-soft text-body border-hairline hover:text-ink'
                        }`}
                      >
                        {sections.pipelines ? (
                          <ChevronDown className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronRight className="w-3.5 h-3.5" />
                        )}
                        <span>
                          {sections.pipelines
                            ? t('Hide pipelines ({{count}})', { count: pr.pipelines.length })
                            : t('Show pipelines ({{count}})', { count: pr.pipelines.length })}
                        </span>
                      </button>

                      {/* Toggle 3: LINKED CARDS */}
                      {hasLinkedCards && (
                        <button
                          type="button"
                          onClick={() =>
                            togglePrSection(pr.pullRequestId, 'cards')
                          }
                          className={`h-7 px-2.5 rounded-sm border text-caption-mono inline-flex items-center gap-1.5 transition-colors ${
                            sections.cards
                              ? 'bg-canvas-soft-2 text-ink border-hairline-strong font-medium'
                              : 'bg-canvas-soft text-body border-hairline hover:text-ink'
                          }`}
                        >
                          {sections.cards ? (
                            <ChevronDown className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronRight className="w-3.5 h-3.5" />
                          )}
                          <span>
                            {sections.cards
                              ? t('Hide linked cards ({{count}})', {
                                  count: pr.linkedWorkItems.length,
                                })
                              : t('Show linked cards ({{count}})', {
                                  count: pr.linkedWorkItems.length,
                                })}
                          </span>
                        </button>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        setAllSectionsForPr(pr.pullRequestId, !isAnySectionOpen)
                      }
                      className="text-caption-mono text-link hover:underline inline-flex items-center gap-1"
                    >
                      {isAnySectionOpen ? t('Hide all') : t('Show all')}
                    </button>
                  </div>

                  {/* Collapsible Grid: 1) Reviewers & 2) Pipelines / Build Runs */}
                  {(sections.confirm || sections.pipelines) && (
                    <div
                      className={`mt-3 grid grid-cols-1 ${
                        sections.confirm && sections.pipelines
                          ? 'lg:grid-cols-2'
                          : ''
                      } gap-3 sm:gap-4`}
                    >
                      {/* Column 1: Reviewers */}
                      {sections.confirm && (
                        <div className="bg-canvas-soft/60 rounded-sm p-3 sm:p-3.5 border border-hairline">
                          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                            <span className="text-caption-mono uppercase text-body flex items-center gap-1.5 font-medium">
                              <Users className="w-3.5 h-3.5 text-ink" />
                              <span>
                                {t('REVIEWERS ({{count}})', { count: pr.reviewers.length })}
                              </span>
                            </span>
                            <div className="flex items-center gap-2">
                              {pr.pendingReviewers.length > 0 && (
                                <span className="text-caption-mono text-warning-deep font-medium">
                                  {t('{{count}} pending', {
                                    count: pr.pendingReviewers.length,
                                  })}
                                </span>
                              )}
                              <button
                                type="button"
                                onClick={() =>
                                  togglePrSection(pr.pullRequestId, 'confirm')
                                }
                                className="text-caption-mono text-mute hover:text-ink"
                              >
                                {t('Hide')}
                              </button>
                            </div>
                          </div>

                          {pr.reviewers.length === 0 ? (
                            <div className="text-caption text-mute">
                              {t('No reviewers assigned yet (requires at least {{min}} approval(s))', {
                                min: pr.minimumApproverCount,
                              })}
                            </div>
                          ) : (
                            <div className="flex flex-wrap gap-1.5 sm:gap-2">
                              {pr.reviewers.map((r) => (
                                <ReviewerVoteChip
                                  key={r.id || r.name}
                                  reviewer={r}
                                />
                              ))}
                            </div>
                          )}
                        </div>
                      )}

                      {/* Column 2: Pipelines & Status Checks Detail */}
                      {sections.pipelines && (
                        <div className="bg-canvas-soft/60 rounded-sm p-3 sm:p-3.5 border border-hairline">
                          <div className="flex items-center justify-between mb-2">
                            <span className="text-caption-mono uppercase text-body font-medium">
                              {t('PIPELINES / BUILD CHECKS ({{count}})', {
                                count: pr.pipelines.length,
                              })}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                togglePrSection(pr.pullRequestId, 'pipelines')
                              }
                              className="text-caption-mono text-mute hover:text-ink"
                            >
                              {t('Hide')}
                            </button>
                          </div>

                          {pr.pipelines.length === 0 ? (
                            <div className="text-caption text-mute">
                              {t('No pipelines or build policies linked to this PR')}
                            </div>
                          ) : (
                            <div className="space-y-2">
                              {pr.pipelines.map((pl) => {
                                let badgeStyle =
                                  'bg-canvas border-hairline text-body';
                                let stateLabel = t('⏳ Queued');
                                if (pl.state === 'failed') {
                                  badgeStyle =
                                    'bg-error-soft text-error-deep border-error/40';
                                  stateLabel = t('💥 Failed');
                                } else if (pl.state === 'passed') {
                                  badgeStyle =
                                    'bg-success-soft text-success-deep border-success/30';
                                  stateLabel = t('✅ Passed');
                                } else if (pl.state === 'running') {
                                  badgeStyle =
                                    'bg-warning-soft text-warning-deep border-warning/30';
                                  stateLabel = t('⏳ Running');
                                }

                                return (
                                  <div
                                    key={pl.id}
                                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 sm:gap-2 p-2 rounded-xs bg-canvas border border-hairline text-caption"
                                  >
                                    <div className="flex flex-wrap sm:flex-nowrap items-center gap-1.5 sm:gap-2 min-w-0">
                                      <span
                                        className={`px-2 py-0.5 rounded-xs border font-mono text-[11px] font-medium shrink-0 ${badgeStyle}`}
                                      >
                                        {stateLabel}
                                      </span>
                                      <span className="font-mono font-medium text-ink truncate">
                                        {pl.name}
                                      </span>
                                      {pl.buildNumber && (
                                        <span className="font-mono text-mute shrink-0">
                                          #{pl.buildNumber}
                                        </span>
                                      )}
                                    </div>

                                    {pl.webUrl && (
                                      <a
                                        href={pl.webUrl}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="font-mono text-[11px] text-link hover:underline shrink-0 inline-flex items-center gap-1 self-end sm:self-auto"
                                      >
                                        <span>{t('View pipeline')}</span>
                                        <ExternalLink className="w-3 h-3" />
                                      </a>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Collapsible Linked Work Items Row (Highlighting any Draft Card) */}
                  {hasLinkedCards && sections.cards && (
                    <div className="mt-3 p-3 rounded-sm bg-canvas-soft/60 border border-hairline flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 min-w-0">
                        <span className="text-caption-mono uppercase text-mute font-medium">
                          {t('LINKED CARDS ({{count}}):', {
                            count: pr.linkedWorkItems.length,
                          })}
                        </span>
                        {pr.linkedWorkItems.map((wi) => {
                          const isCardDraft = Boolean(
                            wi.isDraft || isDraftWorkItem(wi)
                          );
                          return (
                            <a
                              key={wi.id}
                              href={wi.webUrl}
                              target="_blank"
                              rel="noreferrer"
                              className={`inline-flex items-center gap-1.5 px-2 sm:px-2.5 py-1 rounded-xs border text-caption transition-colors max-w-full ${
                                isCardDraft
                                  ? 'bg-warning-soft/50 border-warning/40 hover:bg-warning-soft/80'
                                  : 'bg-canvas hover:bg-canvas-soft-2 border-hairline'
                              }`}
                            >
                              <WorkItemTypeBadge type={wi.type} />
                              <span className="font-mono text-link font-medium shrink-0">
                                #{wi.id}
                              </span>
                              <span className="text-ink truncate max-w-[150px] sm:max-w-[260px]">
                                {wi.title}
                              </span>
                              <span className="text-mute font-mono text-[10px] shrink-0">
                                ({wi.state})
                              </span>
                              {isCardDraft && (
                                <span className="px-1.5 py-0.2 rounded-full bg-warning text-white font-mono text-[9px] font-semibold uppercase shrink-0">
                                  {t('DRAFT')}
                                </span>
                              )}
                            </a>
                          );
                        })}
                      </div>
                      <button
                        type="button"
                        onClick={() => togglePrSection(pr.pullRequestId, 'cards')}
                        className="text-caption-mono text-mute hover:text-ink"
                      >
                        {t('Hide')}
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
