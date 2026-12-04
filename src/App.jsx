import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { flushSync } from 'react-dom';
import {
  RefreshCw,
  ExternalLink,
  Copy,
  Check,
  Search,
  ChevronDown,
  ChevronRight,
  Layers,
  Users,
  Upload,
  AlertCircle,
  AlertTriangle,
  Calendar,
  ArrowUpRight,
  ArrowLeftRight,
  LogOut,
  RotateCcw,
  Lightbulb,
  LightbulbOff,
  PieChart,
  BarChart3,
  User,
  FileWarning,
  Eye,
  X,
  FolderGit2,
  GitBranch,
} from 'lucide-react';
import TeamScheduleView, {
  DelayBadge,
  WorkItemTypeBadge,
  getWorkItemTypeMeta,
} from './components/TeamScheduleView.jsx';
import SprintCompareView from './components/SprintCompareView.jsx';
import SprintReportView from './components/SprintReportView.jsx';
import PullRequestsView from './components/PullRequestsView.jsx';
import SonarQubeView from './components/SonarQubeView.jsx';
import CardStudioView from './components/CardStudioView.jsx';
import LoginView from './components/LoginView.jsx';
import SlidingTabs from './components/SlidingTabs.jsx';
import MemberProfileModal from './components/MemberProfileModal.jsx';
import AIChatBot from './components/AIChatBot.jsx';
import CustomDropdown from './components/CustomDropdown.jsx';
import AnimatedCounter from './components/AnimatedCounter.jsx';
import TabSkeletonLoader from './components/TabSkeletonLoader.jsx';
import CardDetailModal from './components/CardDetailModal.jsx';
import ConfigModal from './components/ConfigModal.jsx';
import {
  loadActiveSession,
  clearActiveSession,
  clearRememberedCreds,
  saveCsvSession,
  apiFetch,
  copyTextToClipboard,
} from './utils/auth.js';
import {
  getStateCategory,
  getDetailedStateCategory,
  getStateBadgeStyle,
  isExecuteTestTask,
  findMatchingExecuteTestTask,
  isQaReviewCard,
  getDisplayStateLabel,
  isIncompleteTaskOrBug,
  getIncompleteReasons,
  formatDateShort,
  formatNumber,
} from './utils/workItemHelpers.js';
import { parseWorkItemsFromCsv } from './utils/csvParser.js';
import logoImg from './img/Logo.png';
import SeasonalEffect from './components/SeasonalEffect.jsx';
import { useI18n, LANG_STORAGE_KEY } from './i18n/index.jsx';

/**
 * SVG Donut Chart component following the MeowSprint Design System
 */
function DonutChart({ segments = [], size = 168, strokeWidth = 22, centerLabel, centerSubLabel }) {
  const [animated, setAnimated] = useState(false);

  useEffect(() => {
    setAnimated(false);
    const rafId = requestAnimationFrame(() => {
      setAnimated(true);
    });
    return () => cancelAnimationFrame(rafId);
  }, [segments]);

  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const total = segments.reduce((sum, s) => sum + (s.value || 0), 0);

  let cumulativeOffset = 0;

  return (
    <div className="relative inline-flex items-center justify-center shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="transparent"
          stroke="var(--border-hairline)"
          strokeWidth={strokeWidth}
        />
        {total > 0 &&
          segments.map((seg, idx) => {
            if (!seg.value || seg.value <= 0) return null;
            const fraction = seg.value / total;
            const targetDashLength = fraction * circumference;
            const dashLength = animated ? targetDashLength : 0;
            const dashOffset = animated ? -cumulativeOffset : 0;
            cumulativeOffset += targetDashLength;
            return (
              <circle
                key={seg.key || idx}
                cx={size / 2}
                cy={size / 2}
                r={radius}
                fill="transparent"
                stroke={seg.color}
                strokeWidth={strokeWidth}
                strokeDasharray={`${dashLength} ${Math.max(0, circumference - dashLength)}`}
                strokeDashoffset={dashOffset}
                strokeLinecap="butt"
                style={{
                  transition: 'stroke-dasharray 700ms cubic-bezier(0.22, 1, 0.36, 1), stroke-dashoffset 700ms cubic-bezier(0.22, 1, 0.36, 1)',
                }}
              />
            );
          })}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-3 pointer-events-none">
        <span className="text-display-sm text-ink font-mono leading-none">
          {typeof centerLabel === 'number' ? <AnimatedCounter value={centerLabel} /> : centerLabel}
        </span>
        {centerSubLabel && (
          <span className="text-caption-mono uppercase text-mute mt-1">
            {centerSubLabel}
          </span>
        )}
      </div>
    </div>
  );
}

export default function App() {
  const { t, intlLocale } = useI18n();
  const [session, setSession] = useState(() => loadActiveSession());
  const [config, setConfig] = useState(() => {
    const active = loadActiveSession();
    return {
      org: active?.org || '',
      project: active?.project || '',
    };
  });

  // Multi-team selection state
  const [teams, setTeams] = useState([]);
  const [selectedTeams, setSelectedTeams] = useState(() => {
    try {
      const saved = localStorage.getItem('ado_selected_teams');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
      const single = localStorage.getItem('ado_selected_team');
      if (single) return [single];
    } catch {
      // ignore
    }
    return [];
  });
  const [teamDropdownOpen, setTeamDropdownOpen] = useState(false);
  const teamDropdownRef = useRef(null);

  const [iterations, setIterations] = useState([]);
  const [selectedIterationPath, setSelectedIterationPath] = useState('');
  const [compareIterationPath, setCompareIterationPath] = useState('');

  const [sprintData, setSprintData] = useState({
    items: [],
    externalParents: [],
    capacities: [],
    teamDaysOff: [],
    totalCount: 0,
  });
  const [compareSprintData, setCompareSprintData] = useState({
    items: [],
    externalParents: [],
    capacities: [],
    teamDaysOff: [],
    totalCount: 0,
  });

  const [loadingTeams, setLoadingTeams] = useState(false);
  const [loadingIterations, setLoadingIterations] = useState(false);
  const [loadingItems, setLoadingItems] = useState(false);
  const [seasonalTriggerKey, setSeasonalTriggerKey] = useState(0);
  const [loadingCompare, setLoadingCompare] = useState(false);
  const [error, setError] = useState(null);

  // Selectable Holidays map: { 'YYYY-MM-DD': true (holiday) | false (working day override) }
  const [customHolidaysMap, setCustomHolidaysMap] = useState(() => {
    try {
      const raw = localStorage.getItem('meowsprint_custom_holidays');
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });

  const [customDailyHours, setCustomDailyHours] = useState(() => {
    try {
      const v = localStorage.getItem('meowsprint_daily_hours');
      return v ? Number(v) : 6;
    } catch {
      return 6;
    }
  });

  const handleChangeDefaultHours = useCallback((hrs) => {
    setCustomDailyHours(hrs);
    try {
      localStorage.setItem('meowsprint_daily_hours', String(hrs));
    } catch {
      // ignore
    }
  }, []);

  const handleToggleHolidayDate = useCallback((isoDate, isNowHoliday) => {
    setCustomHolidaysMap((prev) => {
      const next = { ...prev };
      if (isNowHoliday) {
        next[isoDate] = typeof isNowHoliday === 'string' ? isNowHoliday : true;
      } else {
        delete next[isoDate];
      }
      try {
        localStorage.setItem('meowsprint_custom_holidays', JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const handleImportHolidays = useCallback((entries) => {
    if (!Array.isArray(entries) || entries.length === 0) return;
    setCustomHolidaysMap((prev) => {
      const next = { ...prev };
      for (const entry of entries) {
        if (!entry?.date || !/^\d{4}-\d{2}-\d{2}$/.test(entry.date)) continue;
        next[entry.date] = entry.name ? String(entry.name).trim() : true;
      }
      try {
        localStorage.setItem('meowsprint_custom_holidays', JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const handleResetCustomHolidays = useCallback(() => {
    setCustomHolidaysMap({});
    try {
      localStorage.removeItem('meowsprint_custom_holidays');
    } catch {
      // ignore
    }
  }, []);

  // UI View & Filter states
  // 'overview' | 'schedule' | 'prs' | 'sonarqube' | 'hierarchy' | 'workload' | 'table' | 'report'
  const [activeTab, setActiveTab] = useState('overview');
  const [renderedTab, setRenderedTab] = useState('overview');
  const [reportSubTab, setReportSubTab] = useState('summary'); // 'summary' | 'compare'
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [stateFilter, setStateFilter] = useState('ALL');
  const [assigneeFilter, setAssigneeFilter] = useState('ALL');
  const [incompleteOnlyFilter, setIncompleteOnlyFilter] = useState(false);
  const [qaReviewOnlyFilter, setQaReviewOnlyFilter] = useState(false);
  const [expandedPbis, setExpandedPbis] = useState(() => new Set());
  const [expandedExecuteTests, setExpandedExecuteTests] = useState(() => new Set());
  const [copiedReport, setCopiedReport] = useState(false);
  const [selectedProfileMember, setSelectedProfileMember] = useState(null);
  const [tabSwitching, setTabSwitching] = useState(false);
  const [showConfigModal, setShowConfigModal] = useState(false);
  const [selectedCardDetail, setSelectedCardDetail] = useState(null);
  const [allWorkspaceItems, setAllWorkspaceItems] = useState([]);
  const [workspacePullRequests, setWorkspacePullRequests] = useState([]);
  const [aiConsentAccepted, setAiConsentAccepted] = useState(() => {
    try {
      return localStorage.getItem('meowsprint_ai_privacy_consent_v1') === 'accepted';
    } catch {
      return false;
    }
  });

  // SonarCloud state (used only when session.mode === 'code')
  const [sonarConfigured, setSonarConfigured] = useState(true);
  const [sonarOrganization, setSonarOrganization] = useState('');
  const [sonarProjects, setSonarProjects] = useState([]);
  const [sonarLoadingProjects, setSonarLoadingProjects] = useState(false);
  const [sonarProjectsLoaded, setSonarProjectsLoaded] = useState(false);
  const [sonarProjectsError, setSonarProjectsError] = useState(null);
  const [selectedSonarProject, setSelectedSonarProject] = useState(() => {
    try {
      return localStorage.getItem('meowsprint_sonar_selected_project_v1') || '';
    } catch {
      return '';
    }
  });
  const [selectedSonarBranch, setSelectedSonarBranch] = useState('');
  const [sonarBranches, setSonarBranches] = useState([]);
  const [sonarPeriodMode, setSonarPeriodMode] = useState('overall'); // 'overall' | 'new'
  const [sonarRefreshTick, setSonarRefreshTick] = useState(0);

  const fetchSonarProjects = useCallback(async () => {
    if (session?.mode !== 'code') return;
    setSonarLoadingProjects(true);
    setSonarProjectsError(null);
    try {
      const data = await apiFetch('/api/sonarqube?action=projects');
      if (data.configured === false) {
        setSonarConfigured(false);
        setSonarProjects([]);
        setSonarOrganization(data.organization || '');
        setSonarProjectsLoaded(true);
        return;
      }
      setSonarConfigured(true);
      setSonarOrganization(data.organization || '');
      const list = Array.isArray(data.projects) ? data.projects : [];
      setSonarProjects(list);
      setSonarProjectsLoaded(true);

      if (list.length > 0) {
        setSelectedSonarProject((prev) => {
          const valid = prev && list.some((p) => p.key === prev);
          const next = valid ? prev : list[0].key;
          try {
            localStorage.setItem('meowsprint_sonar_selected_project_v1', next);
          } catch {
            // ignore
          }
          return next;
        });
      }
    } catch (err) {
      setSonarProjectsError(
        err.message || t('Unable to load projects from SonarCloud.')
      );
      setSonarProjectsLoaded(true);
    } finally {
      setSonarLoadingProjects(false);
    }
  }, [session?.mode, t]);

  useEffect(() => {
    if (
      session?.mode === 'code' &&
      activeTab === 'sonarqube' &&
      !sonarProjectsLoaded &&
      !sonarLoadingProjects
    ) {
      fetchSonarProjects();
    }
  }, [
    session?.mode,
    activeTab,
    sonarProjectsLoaded,
    sonarLoadingProjects,
    fetchSonarProjects,
  ]);

  const handleSelectSonarProject = useCallback((newKey) => {
    setSelectedSonarProject(newKey);
    setSelectedSonarBranch('');
    setSonarBranches([]);
    try {
      localStorage.setItem('meowsprint_sonar_selected_project_v1', newKey);
    } catch {
      // ignore
    }
  }, []);

  const handleSelectCard = useCallback((cardOrId) => {
    if (!cardOrId) {
      setSelectedCardDetail(null);
      return;
    }
    if (typeof cardOrId === 'object' && cardOrId.id) {
      setSelectedCardDetail(cardOrId);
      return;
    }
    const numId = Number(cardOrId);
    const found =
      sprintData.items.find((i) => Number(i.id) === numId) ||
      compareSprintData?.items?.find((i) => Number(i.id) === numId) ||
      sprintData.externalParents.find((p) => Number(p.id) === numId) ||
      (session?.csvData?.items || []).find((i) => Number(i.id) === numId) || {
        id: numId,
        title: `Work Item #${numId}`,
        type: 'Task',
        state: 'Active',
        webUrl:
          config?.org && config?.project
            ? `https://dev.azure.com/${config.org}/${config.project}/_workitems/edit/${numId}`
            : '#',
      };
    setSelectedCardDetail(found);
  }, [sprintData, compareSprintData, session, config]);

  const tabSwitchTimerRef = useRef(null);

  const handleTabChange = useCallback((tabId) => {
    if (tabId === activeTab) return;
    // 1. Immediately update activeTab so navbar indicator glides smoothly across without main-thread blocking
    setActiveTab(tabId);
    if (tabSwitchTimerRef.current) clearTimeout(tabSwitchTimerRef.current);

    // Fallback timer: if onTransitionEnd does not fire within 350ms, switch anyway
    tabSwitchTimerRef.current = setTimeout(() => {
      setTabSwitching(true);
      setRenderedTab(tabId);
      tabSwitchTimerRef.current = setTimeout(() => {
        setTabSwitching(false);
      }, 180);
    }, 320);
  }, [activeTab]);

  const handleTabAnimationComplete = useCallback((tabId) => {
    // 2. Fired when navbar pill physically lands and finishes sliding at the target tab
    if (tabSwitchTimerRef.current) clearTimeout(tabSwitchTimerRef.current);
    setTabSwitching(true);
    setRenderedTab(tabId);
    tabSwitchTimerRef.current = setTimeout(() => {
      setTabSwitching(false);
    }, 180);
  }, []);

  const csvFileInputRef = useRef(null);

  // Close multi-team dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (teamDropdownRef.current && !teamDropdownRef.current.contains(e.target)) {
        setTeamDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Track window scroll (with hysteresis) to make the secondary tab strip compact & translucent while reading content below
  const [isHeaderScrolled, setIsHeaderScrolled] = useState(false);
  useEffect(() => {
    const onScroll = () => {
      const y = window.scrollY;
      setIsHeaderScrolled((prev) => (prev ? y > 10 : y > 32));
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // Manual Dark Mode state
  const [isDarkMode, setIsDarkMode] = useState(() => {
    try {
      if (typeof window !== 'undefined') {
        return localStorage.getItem('theme') === 'dark';
      }
    } catch {
      // ignore
    }
    return false;
  });

  const applyTheme = useCallback((dark) => {
    const root = document.documentElement;
    if (dark) {
      root.classList.add('dark');
      root.setAttribute('data-theme', 'dark');
      try {
        localStorage.setItem('theme', 'dark');
      } catch {
        // ignore
      }
    } else {
      root.classList.remove('dark');
      root.setAttribute('data-theme', 'light');
      try {
        localStorage.removeItem('theme');
      } catch {
        // ignore
      }
    }
  }, []);

  const toggleDarkMode = useCallback(
    (event) => {
      const reducedMotion =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

      if (typeof document === 'undefined' || !document.startViewTransition || reducedMotion) {
        setIsDarkMode((prev) => !prev);
        return;
      }

      const rect = event?.currentTarget?.getBoundingClientRect?.();
      const x = rect ? rect.left + rect.width / 2 : window.innerWidth / 2;
      const y = rect ? rect.top + rect.height / 2 : window.innerHeight / 2;
      const endRadius = Math.hypot(
        Math.max(x, window.innerWidth - x),
        Math.max(y, window.innerHeight - y)
      );

      const transition = document.startViewTransition(() => {
        flushSync(() => {
          setIsDarkMode((prev) => {
            const next = !prev;
            applyTheme(next);
            return next;
          });
        });
      });

      transition.ready
        .then(() => {
          document.documentElement.animate(
            {
              clipPath: [
                `circle(0px at ${x}px ${y}px)`,
                `circle(${endRadius}px at ${x}px ${y}px)`,
              ],
            },
            {
              duration: 500,
              easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
              pseudoElement: '::view-transition-new(root)',
            }
          );
        })
        .catch(() => {
          // ignore if transition is skipped/aborted
        });
    },
    [applyTheme]
  );

  useEffect(() => {
    applyTheme(isDarkMode);
  }, [isDarkMode, applyTheme]);

  useEffect(() => {
    if (session && config.project) {
      document.title = `MeowSprint · ${config.project}`;
    } else {
      document.title = 'MeowSprint';
    }
  }, [session, config.project]);

  const handleLogout = useCallback(() => {
    try {
      const savedLang = localStorage.getItem(LANG_STORAGE_KEY);
      localStorage.clear();
      sessionStorage.clear();
      if (savedLang) {
        localStorage.setItem(LANG_STORAGE_KEY, savedLang);
      }
    } catch {
      // ignore
    }
    clearActiveSession();
    clearRememberedCreds();
    setSession(null);
    setTeams([]);
    setSelectedTeams([]);
    setIterations([]);
    setSelectedIterationPath('');
    setCompareIterationPath('');
    setSprintData({
      items: [],
      externalParents: [],
      capacities: [],
      teamDaysOff: [],
      totalCount: 0,
    });
    setCompareSprintData({
      items: [],
      externalParents: [],
      capacities: [],
      teamDaysOff: [],
      totalCount: 0,
    });
    setSelectedProfileMember(null);
    setSelectedCardDetail(null);
    setActiveTab('overview');
    setRenderedTab('overview');
    setReportSubTab('summary');
    setSonarConfigured(true);
    setSonarOrganization('');
    setSonarProjects([]);
    setSonarProjectsLoaded(false);
    setSonarProjectsError(null);
    setSelectedSonarProject('');
    setSelectedSonarBranch('');
    setSonarBranches([]);
    setSonarPeriodMode('overall');
    setAiConsentAccepted(false);
    setError(null);
  }, []);

  const selectedTeamLabel = useMemo(() => {
    if (selectedTeams.length === 0) return t('No team selected');
    if (selectedTeams.length === 1) return selectedTeams[0];
    if (selectedTeams.length === teams.length && teams.length > 1) {
      return t('All teams ({{count}} teams)', { count: teams.length });
    }
    return t('{{count}} teams ({{names}})', {
      count: selectedTeams.length,
      names: selectedTeams.join(', '),
    });
  }, [selectedTeams, teams.length, t]);

  const primaryTeamName = selectedTeams[0] || '';

  const toggleSelectTeam = (teamName) => {
    setSelectedTeams((prev) => {
      const exists = prev.includes(teamName);
      let next;
      if (exists) {
        if (prev.length <= 1) return prev; // keep at least 1 team selected
        next = prev.filter((t) => t !== teamName);
      } else {
        next = [...prev, teamName];
      }
      try {
        localStorage.setItem('ado_selected_teams', JSON.stringify(next));
        localStorage.setItem('ado_selected_team', next[0] || '');
      } catch {
        // ignore
      }
      return next;
    });
  };

  const selectAllTeams = () => {
    const allNames = teams.map((t) => t.name);
    setSelectedTeams(allNames);
    try {
      localStorage.setItem('ado_selected_teams', JSON.stringify(allNames));
      localStorage.setItem('ado_selected_team', allNames[0] || '');
    } catch {
      // ignore
    }
  };

  // Re-upload CSV directly from top header when in CSV mode
  const handleReuploadCsv = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseWorkItemsFromCsv(text, file.name);
      if (!parsed.items || parsed.items.length === 0) {
        setError(t('No work items found in the uploaded CSV file.'));
        return;
      }
      const newSession = saveCsvSession(parsed);
      setConfig({ org: newSession.org, project: newSession.project });
      setTeams(parsed.teams || []);
      const defaultTeams = (parsed.teams || []).map((t) => t.name);
      setSelectedTeams(defaultTeams);
      setIterations(parsed.iterations || []);
      setSelectedIterationPath(parsed.iterations?.[0]?.path || 'CSV Sprint');
      setCompareIterationPath(
        parsed.iterations?.[1]?.path || parsed.iterations?.[0]?.path || 'CSV Sprint'
      );
      setSession(newSession);
      setError(null);
    } catch (err) {
      setError(err.message || t('Error reading CSV file.'));
    } finally {
      e.target.value = '';
    }
  };

  // 1. Load config & teams when session is active
  useEffect(() => {
    if (!session) return;

    if (session.mode === 'csv' && session.csvData) {
      const csvData = session.csvData;
      setConfig({ org: session.org, project: session.project });
      const csvTeams = csvData.teams || [{ id: 'csv-team', name: 'CSV Team' }];
      setTeams(csvTeams);
      setSelectedTeams(csvTeams.map((t) => t.name));
      const csvIters = csvData.iterations || [];
      setIterations(csvIters);
      if (csvIters.length > 0) {
        setSelectedIterationPath(csvIters[0].path);
        setCompareIterationPath(csvIters[1]?.path || csvIters[0].path);
      }
      return;
    }

    let cancelled = false;
    async function init() {
      setLoadingTeams(true);
      setError(null);
      setConfig({ org: session.org, project: session.project });
      try {
        const teamsRes = await apiFetch('/api/teams');
        if (cancelled) return;
        const list = teamsRes.teams || [];
        setTeams(list);
        if (list.length > 0) {
          setSelectedTeams((prev) => {
            const valid = prev.filter((name) => list.some((t) => t.name === name));
            return valid.length > 0 ? valid : [list[0].name];
          });
        }
      } catch (err) {
        if (!cancelled) setError(err.message);
      } finally {
        if (!cancelled) setLoadingTeams(false);
      }
    }
    init();
    return () => {
      cancelled = true;
    };
  }, [session]);

  // 2. Load iterations when primaryTeamName or session changes (ADO mode)
  useEffect(() => {
    if (!session || session.mode === 'csv' || !primaryTeamName) return;
    let cancelled = false;

    async function loadTeamIterations() {
      setLoadingIterations(true);
      setError(null);
      try {
        const data = await apiFetch(
          `/api/iterations?team=${encodeURIComponent(primaryTeamName)}`
        );
        if (cancelled) return;

        const list = [...(data.iterations || [])].reverse(); // newest first
        setIterations(list);

        const currentIdx = list.findIndex((i) => i.timeFrame === 'current');
        const primaryIter = currentIdx >= 0 ? list[currentIdx] : list[0];
        const prevIter =
          currentIdx >= 0 && list[currentIdx + 1]
            ? list[currentIdx + 1]
            : list[1] || list[0];

        if (primaryIter) {
          setSelectedIterationPath((prev) =>
            list.some((it) => it.path === prev) ? prev : primaryIter.path
          );
          setCompareIterationPath((prev) =>
            list.some((it) => it.path === prev)
              ? prev
              : prevIter
              ? prevIter.path
              : primaryIter.path
          );
        } else {
          setSelectedIterationPath('');
          setCompareIterationPath('');
          setSprintData({
            items: [],
            externalParents: [],
            capacities: [],
            teamDaysOff: [],
            totalCount: 0,
          });
        }
      } catch (err) {
        if (!cancelled) setError(err.message);
      } finally {
        if (!cancelled) setLoadingIterations(false);
      }
    }
    loadTeamIterations();
    return () => {
      cancelled = true;
    };
  }, [session, primaryTeamName]);

  const currentIterationObj = useMemo(
    () => iterations.find((i) => i.path === selectedIterationPath) || null,
    [iterations, selectedIterationPath]
  );

  const compareIterationObj = useMemo(
    () => iterations.find((i) => i.path === compareIterationPath) || null,
    [iterations, compareIterationPath]
  );

  // 3. Load primary sprint work items + capacities
  const sprintFetchAbortRef = useRef(null);
  const fetchSprintItems = useCallback(async () => {
    if (!session || !selectedIterationPath) return;

    if (session.mode === 'csv' && session.csvData) {
      const allItems = session.csvData.items || [];
      const filtered = allItems.filter((it) => {
        const matchIter =
          !selectedIterationPath ||
          it.iterationPath === selectedIterationPath ||
          iterations.length <= 1;
        const matchTeam =
          selectedTeams.length === 0 ||
          selectedTeams.length === teams.length ||
          selectedTeams.some((tName) => {
            const areaSegment =
              String(it.areaPath || '')
                .split('\\')
                .pop() || 'Default Team';
            return areaSegment === tName;
          });
        return matchIter && matchTeam;
      });
      setSprintData({
        items: filtered,
        externalParents: session.csvData.externalParents || [],
        capacities: session.csvData.capacities || [],
        teamDaysOff: session.csvData.teamDaysOff || [],
        totalCount: filtered.length,
      });
      return;
    }

    if (selectedTeams.length === 0) return;

    if (sprintFetchAbortRef.current) {
      sprintFetchAbortRef.current.abort();
    }
    const controller = new AbortController();
    sprintFetchAbortRef.current = controller;

    setLoadingItems(true);
    setError(null);
    try {
      const iterObj = iterations.find((i) => i.path === selectedIterationPath);
      const params = new URLSearchParams({
        team: selectedTeams[0],
        teams: selectedTeams.join(','),
        iterationPath: selectedIterationPath,
        iterationId: iterObj?.id || '',
        filterByTeamArea: 'true',
      });
      const data = await apiFetch(`/api/sprint-items?${params.toString()}`, {
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      const rawItems = data.items || [];
      const normalizedItems = rawItems.map((it) => ({
        ...it,
        type: it.type?.toLowerCase().includes('bug') ? 'Bug' : it.type,
      }));
      setSprintData({
        items: normalizedItems,
        externalParents: data.externalParents || [],
        capacities: data.capacities || [],
        teamDaysOff: data.teamDaysOff || [],
        totalCount: data.totalCount || 0,
      });

      setExpandedPbis(new Set());
    } catch (err) {
      if (err?.name === 'AbortError' || controller.signal.aborted) return;
      setError(err.message);
    } finally {
      if (sprintFetchAbortRef.current === controller) {
        setLoadingItems(false);
      }
    }
  }, [session, selectedTeams, teams.length, selectedIterationPath, iterations]);

  useEffect(() => {
    fetchSprintItems();
    return () => {
      if (sprintFetchAbortRef.current) {
        sprintFetchAbortRef.current.abort();
      }
    };
  }, [fetchSprintItems]);

  // Lazy-load AI context (active PRs & all-sprint items) only when the user opens AI Chatbot
  const [aiContextRequested, setAiContextRequested] = useState(false);
  const handleAiChatOpen = useCallback(() => {
    setAiContextRequested(true);
  }, []);

  // Background fetch active Pull Requests so AI Chatbot knows which cards have PRs and what each PR is about
  useEffect(() => {
    if (!aiContextRequested || !session || session.mode === 'csv' || !config.project) {
      if (!session || session.mode === 'csv') setWorkspacePullRequests([]);
      return;
    }
    const controller = new AbortController();
    (async () => {
      try {
        const params = new URLSearchParams({ status: 'active' });
        if (selectedTeams.length > 0) {
          params.set('teams', selectedTeams.join(','));
        }
        const data = await apiFetch(`/api/pull-requests?${params.toString()}`, {
          signal: controller.signal,
        });
        if (!controller.signal.aborted && Array.isArray(data?.pullRequests)) {
          setWorkspacePullRequests(data.pullRequests);
        }
      } catch {
        // non-blocking background fetch for AI context
      }
    })();
    return () => {
      controller.abort();
    };
  }, [aiContextRequested, session, config.project, selectedTeams]);

  // Auto-refresh when returning to the browser tab after being idle or when a non-429 load error occurred
  const lastHiddenAtRef = useRef(null);
  const lastAutoRefreshAtRef = useRef(0);
  useEffect(() => {
    const STALE_TAB_MS = 3 * 60 * 1000; // 3 minutes
    const AUTO_REFRESH_COOLDOWN_MS = 30 * 1000; // 30 seconds cooldown
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        lastHiddenAtRef.current = Date.now();
        return;
      }
      if (document.visibilityState === 'visible') {
        const now = Date.now();
        const hiddenMs = lastHiddenAtRef.current
          ? now - lastHiddenAtRef.current
          : 0;
        lastHiddenAtRef.current = null;

        if (!session || session.mode === 'csv') return;
        if (now - lastAutoRefreshAtRef.current < AUTO_REFRESH_COOLDOWN_MS) return;

        const isRateLimitError =
          typeof error === 'string' &&
          (error.includes('429') || error.toLowerCase().includes('too many requests'));

        // If initial bootstrap failed (no teams/iterations) and not rate-limited, reload cleanly
        if (error && !isRateLimitError && (teams.length === 0 || iterations.length === 0)) {
          lastAutoRefreshAtRef.current = now;
          window.location.reload();
          return;
        }
        if ((error && !isRateLimitError) || hiddenMs >= STALE_TAB_MS) {
          lastAutoRefreshAtRef.current = now;
          fetchSprintItems();
        }
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [session, error, teams.length, iterations.length, fetchSprintItems]);

  // Background fetch all workspace items across all sprints for AI assistant context (lazy-loaded on AI open)
  const fetchAllWorkspaceItems = useCallback(async (signal) => {
    if (!aiContextRequested || !session || selectedTeams.length === 0) return;
    if (session.mode === 'csv') {
      if (session.csvData?.items) {
        setAllWorkspaceItems(session.csvData.items);
      }
      return;
    }
    try {
      const params = new URLSearchParams({
        teams: selectedTeams.join(','),
        allSprints: 'true',
        filterByTeamArea: 'true',
      });
      const data = await apiFetch(`/api/sprint-items?${params.toString()}`, {
        signal,
      });
      if (!signal?.aborted && Array.isArray(data?.items) && data.items.length > 0) {
        const normalized = data.items.map((it) => ({
          ...it,
          type: it.type?.toLowerCase().includes('bug') ? 'Bug' : it.type,
        }));
        setAllWorkspaceItems(normalized);
      }
    } catch {
      // Background AI context fetch error is non-blocking
    }
  }, [aiContextRequested, session, selectedTeams]);

  useEffect(() => {
    if (!aiContextRequested) return;
    const controller = new AbortController();
    fetchAllWorkspaceItems(controller.signal);
    return () => controller.abort();
  }, [aiContextRequested, fetchAllWorkspaceItems]);

  // 4. Load comparison sprint work items + capacities (only when primary load finishes & tab needs it)
  const needsCompareData =
    activeTab === 'overview' || activeTab === 'report' || activeTab === 'card-studio';
  const compareFetchAbortRef = useRef(null);
  const fetchCompareSprintItems = useCallback(async () => {
    if (!session || !compareIterationPath || !needsCompareData) return;

    // Avoid duplicate API call when compare sprint is the same as the currently loaded sprint
    if (compareIterationPath === selectedIterationPath) {
      setCompareSprintData(sprintData);
      return;
    }

    if (session.mode === 'csv' && session.csvData) {
      const allItems = session.csvData.items || [];
      const filtered = allItems.filter((it) => {
        const matchIter =
          !compareIterationPath ||
          it.iterationPath === compareIterationPath ||
          iterations.length <= 1;
        return matchIter;
      });
      setCompareSprintData({
        items: filtered,
        externalParents: session.csvData.externalParents || [],
        capacities: [],
        teamDaysOff: [],
        totalCount: filtered.length,
      });
      return;
    }

    if (selectedTeams.length === 0 || loadingItems) return;

    if (compareFetchAbortRef.current) {
      compareFetchAbortRef.current.abort();
    }
    const controller = new AbortController();
    compareFetchAbortRef.current = controller;

    setLoadingCompare(true);
    try {
      const iterObj = iterations.find((i) => i.path === compareIterationPath);
      const params = new URLSearchParams({
        team: selectedTeams[0],
        teams: selectedTeams.join(','),
        iterationPath: compareIterationPath,
        iterationId: iterObj?.id || '',
        filterByTeamArea: 'true',
      });
      const data = await apiFetch(`/api/sprint-items?${params.toString()}`, {
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      const rawCompareItems = data.items || [];
      const normalizedCompareItems = rawCompareItems.map((it) => ({
        ...it,
        type: it.type?.toLowerCase().includes('bug') ? 'Bug' : it.type,
      }));
      setCompareSprintData({
        items: normalizedCompareItems,
        externalParents: data.externalParents || [],
        capacities: data.capacities || [],
        teamDaysOff: data.teamDaysOff || [],
        totalCount: data.totalCount || 0,
      });
    } catch {
      // ignore compare fetch error
    } finally {
      if (compareFetchAbortRef.current === controller) {
        setLoadingCompare(false);
      }
    }
  }, [
    session,
    selectedTeams,
    compareIterationPath,
    selectedIterationPath,
    sprintData,
    iterations,
    needsCompareData,
    loadingItems,
  ]);

  useEffect(() => {
    fetchCompareSprintItems();
    return () => {
      if (compareFetchAbortRef.current) {
        compareFetchAbortRef.current.abort();
      }
    };
  }, [fetchCompareSprintItems]);

  // Derived metrics & analytics
  const analytics = useMemo(() => {
    const items = sprintData.items || [];
    const total = items.length;
    let doneCount = 0;
    let activeCount = 0;
    let reviewCount = 0;
    let inProgressOnlyCount = 0;
    let todoCount = 0;

    let plannedEffort = 0;
    let donePlannedEffort = 0;
    let actualEffort = 0;
    let remainingWork = 0;

    const incompleteItems = [];
    const byType = {};
    const byState = {};
    const byAssigneeMap = new Map();

    for (const item of items) {
      const cat = getStateCategory(item.state);
      const detailedCat = getDetailedStateCategory(item.state);

      if (cat === 'done') doneCount++;
      else if (cat === 'active') {
        activeCount++;
        if (detailedCat === 'review') reviewCount++;
        else inProgressOnlyCount++;
      } else {
        todoCount++;
      }

      const itemPlanned = item.plannedEffort || 0;
      const itemActual = item.actualEffort || 0;
      plannedEffort += itemPlanned;
      if (cat === 'done') {
        donePlannedEffort += itemPlanned;
      } else {
        // Deduct completed work from remaining hours
        remainingWork += item.remainingWork || Math.max(0, itemPlanned - itemActual);
      }
      actualEffort += itemActual;

      // Incomplete data check: only Task & Bug missing Assignee or Planned Effort
      if (isIncompleteTaskOrBug(item)) {
        incompleteItems.push({
          ...item,
          incompleteReasons: getIncompleteReasons(item),
        });
      }

      // By Type
      if (!byType[item.type]) {
        byType[item.type] = {
          type: item.type,
          total: 0,
          done: 0,
          active: 0,
          todo: 0,
          plannedEffort: 0,
          actualEffort: 0,
        };
      }
      byType[item.type].total++;
      byType[item.type][cat === 'removed' ? 'todo' : cat]++;
      byType[item.type].plannedEffort += itemPlanned;
      byType[item.type].actualEffort += itemActual;

      // By State
      byState[item.state] = (byState[item.state] || 0) + 1;

      // By Assignee
      const assigneeKey = item.assignedTo?.name || 'Unassigned';
      if (!byAssigneeMap.has(assigneeKey)) {
        byAssigneeMap.set(assigneeKey, {
          name: assigneeKey,
          email: item.assignedTo?.email || '',
          avatar: item.assignedTo?.avatar || '',
          total: 0,
          done: 0,
          active: 0,
          review: 0,
          todo: 0,
          plannedEffort: 0,
          doneEffort: 0,
          actualEffort: 0,
          remainingWork: 0,
          items: [],
        });
      }
      const member = byAssigneeMap.get(assigneeKey);
      member.total++;
      if (cat === 'done') {
        member.done++;
        member.doneEffort += itemPlanned;
      } else if (cat === 'active') {
        member.active++;
        if (detailedCat === 'review') member.review++;
        member.remainingWork += item.remainingWork || Math.max(0, itemPlanned - itemActual);
      } else {
        member.todo++;
        member.remainingWork += item.remainingWork || itemPlanned;
      }
      member.plannedEffort += itemPlanned;
      member.actualEffort += itemActual;
      member.items.push(item);
    }

    const completionRate = total > 0 ? Math.round((doneCount / total) * 100) : 0;
    const effortCompletionRate =
      plannedEffort > 0
        ? Math.round((donePlannedEffort / plannedEffort) * 100)
        : completionRate;

    const pbiItems = items.filter(
      (i) => getWorkItemTypeMeta(i.type).category === 'pbi'
    );
    const pbiDone = pbiItems.filter(
      (i) => getStateCategory(i.state) === 'done'
    ).length;

    const bugItems = items.filter((i) => i.type === 'Bug');
    const bugDone = bugItems.filter(
      (i) => getStateCategory(i.state) === 'done'
    ).length;

    const testItems = items.filter(
      (i) => getWorkItemTypeMeta(i.type).category === 'test'
    );
    const testDone = testItems.filter(
      (i) => getStateCategory(i.state) === 'done'
    ).length;

    const taskItems = items.filter(
      (i) => getWorkItemTypeMeta(i.type).category === 'task'
    );
    const taskDone = taskItems.filter(
      (i) => getStateCategory(i.state) === 'done'
    ).length;

    const assignees = Array.from(byAssigneeMap.values()).sort((a, b) => {
      if (a.name === 'Unassigned') return 1;
      if (b.name === 'Unassigned') return -1;
      return b.plannedEffort - a.plannedEffort || b.total - a.total;
    });

    return {
      total,
      doneCount,
      activeCount,
      reviewCount,
      inProgressOnlyCount,
      todoCount,
      completionRate,
      plannedEffort,
      donePlannedEffort,
      actualEffort,
      remainingWork,
      effortCompletionRate,
      incompleteCount: incompleteItems.length,
      incompleteItems,
      pbiTotal: pbiItems.length,
      pbiDone,
      bugTotal: bugItems.length,
      bugDone,
      testTotal: testItems.length,
      testDone,
      taskTotal: taskItems.length,
      taskDone,
      byType: Object.values(byType).sort((a, b) => b.total - a.total),
      byState: Object.entries(byState)
        .map(([state, count]) => ({ state, count }))
        .sort((a, b) => b.count - a.count),
      assignees,
    };
  }, [sprintData.items]);

  // Quick summary of Compare Sprint
  const compareQuickStats = useMemo(() => {
    const items = compareSprintData.items || [];
    const total = items.length;
    const done = items.filter((i) => getStateCategory(i.state) === 'done').length;
    const pct = total > 0 ? Math.round((done / total) * 100) : 0;
    const planned = items.reduce((s, i) => s + (i.plannedEffort || 0), 0);
    const actual = items.reduce((s, i) => s + (i.actualEffort || 0), 0);
    return { total, done, pct, planned, actual };
  }, [compareSprintData.items]);

  // Hierarchy tree (PBIs -> Children + ExecuteTest -> Test Cards)
  // Fixed duplicate PBI bug by strictly keying parentMap and childItemsByParent by Number(id)
  const hierarchyGroups = useMemo(() => {
    const items = sprintData.items || [];
    const extParents = sprintData.externalParents || [];

    const parentMap = new Map();
    const childItemsByParent = new Map();
    const standaloneItems = [];

    const isParentType = (t) => {
      const lower = String(t || '').toLowerCase();
      return (
        lower.includes('backlog item') ||
        lower.includes('user story') ||
        lower.includes('requirement') ||
        lower.includes('pbi') ||
        lower.includes('feature') ||
        lower.includes('epic')
      );
    };

    // 1. Register in-sprint PBIs by Number(id) only
    for (const item of items) {
      const numId = Number(item.id);
      if (!Number.isNaN(numId) && isParentType(item.type)) {
        parentMap.set(numId, { ...item, id: numId, isExternal: false });
      }
    }

    // 2. Register external parents if not already in parentMap
    for (const ext of extParents) {
      const numId = Number(ext.id);
      if (!Number.isNaN(numId) && !parentMap.has(numId)) {
        parentMap.set(numId, { ...ext, id: numId, isExternal: true });
      }
    }

    // 3. Map ExecuteTest tasks so Test cards whose parentId is an ExecuteTest task (or same PBI) can nest under it
    const executeTestById = new Map();
    for (const item of items) {
      if (isExecuteTestTask(item)) {
        executeTestById.set(Number(item.id), item);
      }
    }

    // 4. Register any parentId referenced by non-Test child cards as a PBI parent
    for (const item of items) {
      const numId = Number(item.id);
      if (parentMap.has(numId)) continue;

      const pid = item.parentId ? Number(item.parentId) : null;
      if (!pid || Number.isNaN(pid)) continue;

      // If this item's parent is an ExecuteTest task, don't create a fake PBI for the ExecuteTest task
      if (executeTestById.has(pid)) continue;

      if (!parentMap.has(pid)) {
        const foundInSprint = items.find((x) => Number(x.id) === pid);
        const foundInExt = extParents.find((x) => Number(x.id) === pid);
        const pObj = foundInSprint
          ? { ...foundInSprint, id: pid, isExternal: false }
          : foundInExt
          ? { ...foundInExt, id: pid, isExternal: true }
          : {
              id: pid,
              title: `PBI #${pid}`,
              type: 'Product Backlog Item',
              state: 'Active',
              isExternal: true,
              webUrl: item.webUrl
                ? item.webUrl.replace(/\d+$/, String(pid))
                : null,
            };
        parentMap.set(pid, pObj);
      }
    }

    // 5. Assign children to their PBI parent
    for (const item of items) {
      const iid = Number(item.id);
      if (parentMap.has(iid)) {
        if (!childItemsByParent.has(iid)) {
          childItemsByParent.set(iid, []);
        }
        continue;
      }

      const pid = item.parentId ? Number(item.parentId) : null;
      if (pid && executeTestById.has(pid)) {
        // Its direct parent is an ExecuteTest task; place it in the same PBI group as that ExecuteTest task
        const execTask = executeTestById.get(pid);
        const pbiPid = execTask?.parentId ? Number(execTask.parentId) : null;
        if (pbiPid && parentMap.has(pbiPid)) {
          if (!childItemsByParent.has(pbiPid)) {
            childItemsByParent.set(pbiPid, []);
          }
          childItemsByParent.get(pbiPid).push(item);
        } else {
          standaloneItems.push(item);
        }
        continue;
      }

      if (pid && parentMap.has(pid)) {
        if (!childItemsByParent.has(pid)) {
          childItemsByParent.set(pid, []);
        }
        childItemsByParent.get(pid).push(item);
      } else {
        standaloneItems.push(item);
      }
    }

    // Helper to nest Test cards under ExecuteTest task within a list of cards
    const nestExecuteTestCards = (cardList) => {
      const execTasks = cardList.filter((c) => isExecuteTestTask(c));
      if (execTasks.length === 0) {
        return cardList.map((c) => ({ ...c, subTestCards: [] }));
      }
      const primaryExecTask = execTasks[0];
      const subTestsByExecId = new Map();
      for (const et of execTasks) {
        subTestsByExecId.set(Number(et.id), []);
      }

      const topLevel = [];
      for (const c of cardList) {
        if (isExecuteTestTask(c)) {
          topLevel.push(c);
          continue;
        }
        const isTestCard = getWorkItemTypeMeta(c.type).category === 'test';
        const cPid = c.parentId ? Number(c.parentId) : null;
        if (cPid && subTestsByExecId.has(cPid)) {
          subTestsByExecId.get(cPid).push(c);
        } else if (isTestCard && primaryExecTask) {
          const matchedExec =
            execTasks.length > 1
              ? findMatchingExecuteTestTask(c, execTasks)
              : null;
          const targetExec = matchedExec || primaryExecTask;
          subTestsByExecId.get(Number(targetExec.id)).push(c);
        } else {
          topLevel.push(c);
        }
      }

      return topLevel.map((c) => ({
        ...c,
        subTestCards: subTestsByExecId.get(Number(c.id)) || [],
      }));
    };

    const groups = [];
    for (const [pid, parent] of parentMap.entries()) {
      const rawChildren = childItemsByParent.get(pid) || [];
      if (parent.isExternal && rawChildren.length === 0) continue;

      const structuredChildren = nestExecuteTestCards(rawChildren);

      const childDone = rawChildren.filter(
        (c) => getStateCategory(c.state) === 'done'
      ).length;
      const childPlanned = rawChildren.reduce(
        (acc, c) => acc + (c.plannedEffort || 0),
        0
      );
      const childActual = rawChildren.reduce(
        (acc, c) => acc + (c.actualEffort || 0),
        0
      );
      const progress =
        rawChildren.length > 0
          ? Math.round((childDone / rawChildren.length) * 100)
          : getStateCategory(parent.state) === 'done'
          ? 100
          : 0;

      groups.push({
        parent,
        children: rawChildren,
        structuredChildren,
        childDone,
        childPlanned,
        childActual,
        progress,
      });
    }

    groups.sort((a, b) => {
      if (a.parent.isExternal !== b.parent.isExternal) {
        return a.parent.isExternal ? 1 : -1;
      }
      const pa = a.parent.backlogPriority;
      const pb = b.parent.backlogPriority;
      if (pa != null && pb != null && Number(pa) !== Number(pb)) {
        return Number(pa) - Number(pb);
      }
      if (pa != null && pb == null) return -1;
      if (pa == null && pb != null) return 1;
      return Number(a.parent.id) - Number(b.parent.id);
    });

    const structuredStandalone = nestExecuteTestCards(standaloneItems);

    return { groups, standaloneItems, structuredStandalone };
  }, [sprintData.items, sprintData.externalParents]);

  const qaReviewCount = useMemo(
    () => (sprintData.items || []).filter((item) => isQaReviewCard(item)).length,
    [sprintData.items]
  );

  // Filtered items for Table & Search
  const filteredItems = useMemo(() => {
    return (sprintData.items || []).filter((item) => {
      if (incompleteOnlyFilter && !isIncompleteTaskOrBug(item)) return false;
      if (qaReviewOnlyFilter && !isQaReviewCard(item)) return false;
      if (typeFilter !== 'ALL' && item.type !== typeFilter) return false;
      if (stateFilter !== 'ALL' && item.state !== stateFilter) return false;
      if (assigneeFilter !== 'ALL') {
        const name = item.assignedTo?.name || 'Unassigned';
        if (name !== assigneeFilter) return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchId = String(item.id).includes(q);
        const matchTitle = (item.title || '').toLowerCase().includes(q);
        const matchAssignee = (item.assignedTo?.name || '')
          .toLowerCase()
          .includes(q);
        const matchTag = (item.tags || []).some((t) =>
          t.toLowerCase().includes(q)
        );
        if (!matchId && !matchTitle && !matchAssignee && !matchTag)
          return false;
      }
      return true;
    });
  }, [
    sprintData.items,
    incompleteOnlyFilter,
    qaReviewOnlyFilter,
    typeFilter,
    stateFilter,
    assigneeFilter,
    searchQuery,
  ]);

  // Auto-generated Markdown Sprint Summary Report
  const markdownReport = useMemo(() => {
    const sprintName = currentIterationObj?.name || selectedIterationPath;
    const compareName = compareIterationObj?.name || compareIterationPath;
    const startStr = formatDateShort(currentIterationObj?.startDate);
    const endStr = formatDateShort(currentIterationObj?.finishDate);

    const pbis = (sprintData.items || []).filter(
      (i) => i.type === 'Product Backlog Item'
    );
    const completedPbis = pbis.filter(
      (i) => getStateCategory(i.state) === 'done'
    );
    const pendingPbis = pbis.filter(
      (i) => getStateCategory(i.state) !== 'done'
    );

    const lines = [
      t('# Sprint Summary: {{sprint}} — Team {{team}}', { sprint: sprintName, team: selectedTeamLabel }),
      t('> **Project:** {{project}} ({{org}})', { project: config.project, org: config.org }),
      t('> **Iteration Path:** `{{path}}`', { path: selectedIterationPath }),
      t('> **Sprint Period:** {{start}} – {{end}}', { start: startStr, end: endStr }),
      '',
      t('## 1. Sprint Metrics & Comparison vs {{compare}}', { compare: compareName }),
      t('- **Total Work Items:** {{total}} items (vs {{compare}}: {{compareTotal}} items)', {
        total: analytics.total,
        compare: compareName,
        compareTotal: compareQuickStats.total,
      }),
      t('- **Completed:** {{done}} items ({{pct}}%) vs {{compare}}: {{compareDone}} items ({{comparePct}}%)', {
        done: analytics.doneCount,
        pct: analytics.completionRate,
        compare: compareName,
        compareDone: compareQuickStats.done,
        comparePct: compareQuickStats.pct,
      }),
      t('- **In Review (Code Review):** {{count}} items', { count: analytics.reviewCount }),
      t('- **In Progress:** {{count}} items', { count: analytics.inProgressOnlyCount }),
      t('- **To Do / New:** {{count}} items', { count: analytics.todoCount }),
      t('- **Incomplete Cards (Task/Bug):** {{count}} items', { count: analytics.incompleteCount }),
      t('- **Total Effort (Planned / Actual / Remaining):** Planned {{planned}} hrs · Actual {{actual}} hrs · Remaining {{remaining}} hrs', {
        planned: formatNumber(analytics.plannedEffort),
        actual: formatNumber(analytics.actualEffort),
        remaining: formatNumber(analytics.remainingWork),
      }),
      '',
      t('## 2. Work Item Types Breakdown'),
      ...analytics.byType.map((row) =>
        t('- **{{type}}:** {{done}}/{{total}} done (Planned: {{planned}} · Actual: {{actual}})', {
          type: row.type,
          done: row.done,
          total: row.total,
          planned: formatNumber(row.plannedEffort),
          actual: formatNumber(row.actualEffort),
        })
      ),
      '',
      t('## 3. Completed Product Backlog Items ({{done}}/{{total}})', {
        done: completedPbis.length,
        total: pbis.length,
      }),
      ...(completedPbis.length > 0
        ? completedPbis.map(
            (p) =>
              `- [x] **#${p.id}** ${p.title} _(${p.state}${p.pbiValidatorStatus ? ` · Validator: ${p.pbiValidatorStatus}` : ''})_`
          )
        : [t('- _(No completed PBIs in this sprint yet)_')]),
      '',
    ];

    if (pendingPbis.length > 0) {
      lines.push(
        t('## 4. In-Progress / Carry-over Product Backlog Items ({{count}})', {
          count: pendingPbis.length,
        }),
        ...pendingPbis.map((p) =>
          t('- [ ] **#{{id}}** {{title}} — **State:** `{{state}}`', {
            id: p.id,
            title: p.title,
            state: p.state,
          })
        ),
        ''
      );
    }

    lines.push(
      t('## 5. Team Workload Summary'),
      t('| Assignee | Total | Done | Active | To Do | Planned Effort | Actual Effort |'),
      `|---|---:|---:|---:|---:|---:|---:|`,
      ...analytics.assignees.map(
        (m) =>
          `| ${m.name} | ${m.total} | ${m.done} | ${m.active} | ${m.todo} | ${formatNumber(m.plannedEffort)} | ${formatNumber(m.actualEffort)} |`
      )
    );

    return lines.join('\n');
  }, [
    currentIterationObj,
    compareIterationObj,
    selectedIterationPath,
    compareIterationPath,
    selectedTeamLabel,
    config,
    sprintData.items,
    analytics,
    compareQuickStats,
    t,
    intlLocale,
  ]);

  const handleCopyReport = async () => {
    const ok = await copyTextToClipboard(markdownReport);
    if (ok) {
      setCopiedReport(true);
      setTimeout(() => setCopiedReport(false), 2200);
    }
  };

  const handleExportCsv = () => {
    const exportItems = sprintData.items || [];
    if (exportItems.length === 0) return;

    const escapeCsv = (val) => {
      const str = String(val ?? '');
      if (str.includes(',') || str.includes('"') || str.includes('\n')) {
        return `"${str.replace(/"/g, '""')}"`;
      }
      return str;
    };
    const csvRow = (cols) => cols.map(escapeCsv).join(',');

    const overdueCount = exportItems.filter(
      (it) => it.delayStatus === 'overdue'
    ).length;
    const sprintPeriod = currentIterationObj
      ? `${formatDateShort(currentIterationObj.startDate)} - ${formatDateShort(currentIterationObj.finishDate)}`
      : '-';

    const summaryLines = [
      csvRow([t('=== MeowSprint Team Summary ===')]),
      csvRow([t('Project'), `${config.org ? `${config.org} / ` : ''}${config.project}`]),
      csvRow([t('Selected Teams'), selectedTeamLabel]),
      csvRow([t('Sprint'), currentIterationObj?.name || '-']),
      csvRow([t('Sprint Period'), sprintPeriod]),
      csvRow([t('Exported At'), new Date().toLocaleString(intlLocale)]),
      csvRow([]),
      csvRow([t('Work Item Overview'), t('Count'), t('Notes')]),
      csvRow([
        t('Total Cards'),
        analytics.total,
        t('Completion rate {{rate}}%', { rate: analytics.completionRate || 0 }),
      ]),
      csvRow([t('Done'), analytics.doneCount, '']),
      csvRow([t('In Review / PR'), analytics.reviewCount, '']),
      csvRow([t('In Progress'), analytics.inProgressOnlyCount, '']),
      csvRow([t('To Do'), analytics.todoCount, '']),
      csvRow([t('Overdue'), overdueCount, '']),
      csvRow([t('Incomplete Cards'), analytics.incompleteItems?.length || 0, '']),
      csvRow([]),
      csvRow([t('Effort Overview'), t('Hours (h)')]),
      csvRow([t('Planned Effort'), formatNumber(analytics.plannedEffort)]),
      csvRow([t('Actual Effort'), formatNumber(analytics.actualEffort)]),
      csvRow([t('Remaining Work'), formatNumber(analytics.remainingWork)]),
      csvRow([]),
      csvRow([t('=== Summary by Work Item Type ===')]),
      csvRow([t('Type'), t('Total'), t('Done'), t('Active'), t('To Do'), t('Planned (h)'), t('Actual (h)')]),
      ...(analytics.byType || []).map((row) =>
        csvRow([
          row.type,
          row.total,
          row.done,
          row.active,
          row.todo,
          formatNumber(row.plannedEffort),
          formatNumber(row.actualEffort),
        ])
      ),
      csvRow([]),
      csvRow([t('=== Team Workload Summary ===')]),
      csvRow([t('Member'), t('Total'), t('Done'), t('Active'), t('To Do'), t('Planned (h)'), t('Actual (h)')]),
      ...(analytics.assignees || []).map((m) =>
        csvRow([
          m.name,
          m.total,
          m.done,
          m.active,
          m.todo,
          formatNumber(m.plannedEffort),
          formatNumber(m.actualEffort),
        ])
      ),
      csvRow([]),
      csvRow([t('=== All Team Work Items ({{count}} cards) ===', { count: exportItems.length })]),
    ];

    const headers = [
      'ID',
      'Type',
      'State',
      'Title',
      'AssignedTo',
      'AssignedEmail',
      'DelayStatus',
      'DelayDays',
      'Tags',
      'PlannedEffort',
      'ActualEffort',
      'RemainingWork',
      'StartDate',
      'DueDate',
      'ActivatedDate',
      'ClosedDate',
      'HasPR',
      'PRCount',
      'ParentID',
      'AreaPath',
      'IterationPath',
      'URL',
    ];

    const rows = exportItems.map((it) =>
      csvRow([
        it.id,
        it.type,
        it.state,
        it.title,
        it.assignedTo?.name || 'Unassigned',
        it.assignedTo?.uniqueName || it.assignedTo?.email || '',
        it.delayStatus || '',
        it.delayDays ?? '',
        Array.isArray(it.tags) ? it.tags.join(', ') : it.tags || '',
        it.plannedEffort ?? 0,
        it.actualEffort ?? 0,
        it.remainingWork ?? 0,
        it.rawStartDate || it.startDayKey || it.startDate || '',
        it.rawDueDate || it.explicitDueDayKey || it.dueDayKey || it.finishDate || '',
        it.activatedDate || it.activatedDayKey || '',
        it.closedDate || it.closedDayKey || '',
        it.hasPr ? 'Yes' : 'No',
        it.prCount || 0,
        it.parentId || '',
        it.areaPath || '',
        it.iterationPath || '',
        it.webUrl || '',
      ])
    );

    const csvContent =
      '\uFEFF' + [...summaryLines, headers.map(escapeCsv).join(','), ...rows].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const safeTeamName = (selectedTeamLabel || 'team')
      .replace(/[^\p{L}\p{N}_-]+/gu, '_')
      .slice(0, 40);
    const safeSprintName = (currentIterationObj?.name || 'sprint').replace(
      /[^\p{L}\p{N}_-]+/gu,
      '_'
    );
    a.download = `sprint-summary-${safeTeamName}-${safeSprintName}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const toggleExpandPbi = (id) => {
    const numId = Number(id);
    setExpandedPbis((prev) => {
      const next = new Set(prev);
      if (next.has(numId)) next.delete(numId);
      else next.add(numId);
      return next;
    });
  };

  const toggleExpandExecuteTest = (id) => {
    const numId = Number(id);
    setExpandedExecuteTests((prev) => {
      const next = new Set(prev);
      if (next.has(numId)) next.delete(numId);
      else next.add(numId);
      return next;
    });
  };

  const isAllHierarchyPbisExpanded = useMemo(
    () =>
      hierarchyGroups.groups.length > 0 &&
      hierarchyGroups.groups.every((g) => expandedPbis.has(Number(g.parent.id))),
    [hierarchyGroups.groups, expandedPbis]
  );

  const toggleAllHierarchyPbisSwitch = () => {
    if (isAllHierarchyPbisExpanded) {
      setExpandedPbis(new Set());
    } else {
      setExpandedPbis(
        new Set(hierarchyGroups.groups.map((g) => Number(g.parent.id)))
      );
    }
  };

  const isCodeSession = session?.mode === 'code';
  const canUseCardStudio = isCodeSession && aiConsentAccepted;

  // Safety guard: never allow unauthorized sessions to stay on gated tabs
  useEffect(() => {
    const blockedSonar = !isCodeSession && (activeTab === 'sonarqube' || renderedTab === 'sonarqube');
    const blockedCardStudio = !canUseCardStudio && (activeTab === 'card-studio' || renderedTab === 'card-studio');
    if (blockedSonar || blockedCardStudio) {
      setActiveTab('overview');
      setRenderedTab('overview');
    }
  }, [isCodeSession, canUseCardStudio, activeTab, renderedTab]);

  const navTabs = useMemo(
    () => [
      { id: 'overview', label: t('Overview') },
      { id: 'schedule', label: t('Team Schedule') },
      { id: 'prs', label: t('Pull Requests') },
      ...(isCodeSession ? [{ id: 'sonarqube', label: t('SonarQube') }] : []),
      { id: 'hierarchy', label: t('PBIs ({{count}})', { count: hierarchyGroups.groups.length }) },
      { id: 'workload', label: t('Workload ({{count}})', { count: analytics.assignees.length }) },
      { id: 'table', label: t('All Cards ({{count}})', { count: analytics.total }) },
      { id: 'report', label: t('Report') },
      ...(canUseCardStudio
        ? [{ id: 'card-studio', label: t('Card Studio'), isAi: true }]
        : []),
    ],
    [isCodeSession, canUseCardStudio, hierarchyGroups.groups.length, analytics.assignees.length, analytics.total, t]
  );

  const sonarProjectOptions = useMemo(
    () =>
      sonarProjects.map((p) => ({
        value: p.key,
        label: p.name,
        subtitle: p.key !== p.name ? p.key : undefined,
        badge:
          p.qualityGate === 'OK'
            ? 'PASSED'
            : p.qualityGate === 'ERROR'
            ? 'FAILED'
            : p.qualityGate === 'WARN'
            ? 'WARN'
            : undefined,
      })),
    [sonarProjects]
  );

  const sonarBranchOptions = useMemo(
    () =>
      sonarBranches.map((b) => ({
        value: b.name,
        label: b.isMain ? `${b.name} ★ Main` : b.name,
        badge:
          b.qualityGate === 'OK'
            ? 'OK'
            : b.qualityGate === 'ERROR'
            ? 'FAIL'
            : undefined,
      })),
    [sonarBranches]
  );

  const reportSubTabs = useMemo(
    () => [
      { id: 'summary', label: t('Sprint Report') },
      { id: 'compare', label: t('Sprint Compare') },
    ],
    [t]
  );

  // Donut Chart Segments for Overview
  const statusDonutSegments = useMemo(
    () => [
      {
        key: 'done',
        label: t('Done'),
        value: analytics.doneCount,
        color: '#10b981', // Green
        badgeClass: 'bg-success-soft text-success-deep border-success/30',
        dotClass: 'bg-success',
      },
      {
        key: 'review',
        label: t('Review'),
        value: analytics.reviewCount,
        color: '#f59e0b', // Orange
        badgeClass: 'bg-warning-soft text-warning-deep border-warning/30',
        dotClass: 'bg-warning',
      },
      {
        key: 'progress',
        label: t('In Progress'),
        value: analytics.inProgressOnlyCount,
        color: '#0070f3', // Blue
        badgeClass: 'bg-link-bg-soft text-link-deep border-link/30',
        dotClass: 'bg-link',
      },
      {
        key: 'todo',
        label: t('To Do'),
        value: analytics.todoCount,
        color: '#9ca3af', // Gray
        badgeClass: 'bg-canvas-soft-2 text-body border-hairline',
        dotClass: 'bg-hairline-strong',
      },
    ],
    [
      analytics.doneCount,
      analytics.reviewCount,
      analytics.inProgressOnlyCount,
      analytics.todoCount,
      t,
    ]
  );

  const typeDonutSegments = useMemo(
    () => [
      {
        key: 'task',
        label: t('Task (Development)'),
        value: analytics.taskTotal,
        done: analytics.taskDone,
        color: '#0070f3',
        dotClass: 'bg-link',
      },
      {
        key: 'bug',
        label: t('Bug (Defect / Fix)'),
        value: analytics.bugTotal,
        done: analytics.bugDone,
        color: '#e5484d',
        dotClass: 'bg-error',
      },
      {
        key: 'test',
        label: t('Test (QA Testing)'),
        value: analytics.testTotal,
        done: analytics.testDone,
        color: '#7c3aed',
        dotClass: 'bg-violet',
      },
      {
        key: 'pbi',
        label: t('PBI (Backlog Item)'),
        value: analytics.pbiTotal,
        done: analytics.pbiDone,
        color: '#06b6d4',
        dotClass: 'bg-cyan',
      },
    ],
    [
      analytics.taskTotal,
      analytics.taskDone,
      analytics.bugTotal,
      analytics.bugDone,
      analytics.testTotal,
      analytics.testDone,
      analytics.pbiTotal,
      analytics.pbiDone,
      t,
    ]
  );

  if (!session) {
    return (
      <LoginView
        onLoginSuccess={(newSession, initialTeams) => {
          setConfig({ org: newSession.org, project: newSession.project });
          if (initialTeams && initialTeams.length > 0) {
            setTeams(initialTeams);
            setSelectedTeams([initialTeams[0].name]);
          }
          setSession(newSession);
        }}
      />
    );
  }

  const showCompareSprint = activeTab === 'overview' || activeTab === 'report';
  const darkModeToggle = (
    <button
      type="button"
      onClick={toggleDarkMode}
      title={isDarkMode ? t('Switch to Light Mode') : t('Switch to Dark Mode')}
      aria-label={isDarkMode ? t('Switch to Light Mode') : t('Switch to Dark Mode')}
      className="w-10 h-10 border border-hairline rounded-sm bg-canvas-soft hover:border-hairline-strong transition-colors cursor-pointer inline-flex items-center justify-center shrink-0 active:scale-95 focus:outline-none"
    >
      {isDarkMode ? (
        <LightbulbOff className="w-5 h-5 text-mute hover:text-ink transition-colors" />
      ) : (
        <Lightbulb className="w-5 h-5 text-warning transition-colors" />
      )}
    </button>
  );

  return (
    <div className="min-h-screen bg-canvas-soft text-ink flex flex-col">
      <SeasonalEffect
        ready={
          !loadingTeams &&
          !loadingItems &&
          (sprintData.items?.length > 0 || teams.length > 0)
        }
        triggerKey={seasonalTriggerKey}
      />
      {/* Sticky Top Nav-Bar */}
      <header className="sticky top-0 z-30 print:hidden">
        <div
          className={`h-14 sm:h-16 px-3.5 sm:px-6 flex items-center justify-between gap-2 sm:gap-3 border-b border-hairline backdrop-blur-md transition-colors duration-200 ${
            isHeaderScrolled ? 'bg-canvas/85' : 'bg-canvas/95'
          }`}
        >
          <div className="flex-1 min-[1720px]:flex-initial min-[1900px]:flex-1 flex items-center gap-2 min-w-0 overflow-hidden">
            <img
              src={logoImg}
              alt="MeowSprint Logo"
              className="w-8 h-8 sm:w-9 sm:h-9 object-contain rounded-full select-none shrink-0"
            />
            <span className="text-hairline-strong font-light text-lg shrink-0">/</span>
            <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 overflow-hidden">
              <span
                title={config.project}
                className="text-body-sm-strong text-ink truncate min-w-0 max-w-[140px] sm:max-w-[200px] xl:max-w-[160px]"
              >
                {config.project}
              </span>
              <span
                title={selectedTeamLabel}
                className="hidden sm:inline-flex items-center px-2 py-0.5 rounded-full bg-canvas-soft border border-hairline text-caption-mono text-body truncate min-w-0 max-w-[130px] lg:max-w-[180px] xl:max-w-[135px]"
              >
                {selectedTeamLabel}
              </span>
              {currentIterationObj && (
                <span
                  title={currentIterationObj.name}
                  className="hidden md:inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-link-bg-soft/60 text-link-deep text-caption-mono min-w-0 max-w-[120px] lg:max-w-[160px] xl:max-w-[115px]"
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-link animate-pulse shrink-0" />
                  <span className="truncate">{currentIterationObj.name}</span>
                </span>
              )}
            </div>
          </div>

          {/* Center Nav Tabs (inline pills on ultra-wide screens >= 1720px; scrollable if labels grow so it NEVER overlaps right CTAs) */}
          <SlidingTabs
            tabs={navTabs}
            activeId={activeTab}
            onChange={handleTabChange}
            onAnimationComplete={handleTabAnimationComplete}
            className="hidden min-[1720px]:flex min-w-0 max-w-full overflow-x-auto no-scrollbar items-center gap-0.5 bg-canvas-soft p-1 rounded-pill-sm border border-hairline"
            tabClassName="px-3 py-1.5 text-body-sm"
          />

          {/* Right Nav CTAs */}
          <div className="min-[1900px]:flex-1 flex items-center justify-end gap-1.5 sm:gap-2 shrink-0">
            {session.mode === 'csv' && (
              <>
                <input
                  ref={csvFileInputRef}
                  type="file"
                  accept=".csv,text/csv"
                  onChange={handleReuploadCsv}
                  className="hidden"
                />
                <button
                  onClick={() => csvFileInputRef.current?.click()}
                  title={t('Upload a new CSV file')}
                  className="h-8 sm:h-7 px-2.5 rounded-sm bg-canvas text-ink border border-hairline hover:border-hairline-strong text-body-sm-strong inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
                >
                  <Upload className="w-3.5 h-3.5 text-link shrink-0" />
                  <span className="hidden lg:inline">{t('Upload CSV')}</span>
                </button>
              </>
            )}

            {session.mode !== 'csv' && (
              <button
                onClick={async () => {
                  if (activeTab === 'sonarqube' && isCodeSession) {
                    await fetchSonarProjects();
                    setSonarRefreshTick((k) => k + 1);
                  } else {
                    await fetchSprintItems();
                    await fetchCompareSprintItems();
                    setSeasonalTriggerKey((k) => k + 1);
                  }
                }}
                disabled={activeTab === 'sonarqube' ? sonarLoadingProjects : loadingItems}
                title={
                  activeTab === 'sonarqube'
                    ? t('Refresh data from SonarCloud')
                    : t('Refresh data from Azure Boards')
                }
                className="h-8 sm:h-7 px-2.5 rounded-sm bg-canvas text-ink border border-hairline hover:border-hairline-strong text-body-sm-strong inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors disabled:opacity-50"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 shrink-0 ${
                    (activeTab === 'sonarqube' ? sonarLoadingProjects : loadingItems)
                      ? 'animate-spin text-link'
                      : ''
                  }`}
                />
                <span className="hidden lg:inline">{t('Sync')}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowConfigModal(true)}
              title={t('System settings & Holiday Calendar')}
              className="h-8 sm:h-7 px-2.5 rounded-sm bg-canvas hover:bg-canvas-soft-2 text-ink border border-hairline hover:border-hairline-strong text-body-sm-strong inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
            >
              <Calendar className="w-3.5 h-3.5 text-link shrink-0" />
              <span className="hidden lg:inline">{t('Settings / Holidays')}</span>
              {Object.keys(customHolidaysMap || {}).length > 0 && (
                <span className="w-1.5 h-1.5 rounded-full bg-error shrink-0" />
              )}
            </button>

            <button
              onClick={handleLogout}
              title={t('Clear all data and reset session ({{org}}/{{project}})', {
                org: config.org,
                project: config.project,
              })}
              className="h-8 sm:h-7 px-2.5 rounded-sm bg-primary text-on-primary hover:bg-ink/90 text-body-sm-strong inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden lg:inline">{t('Clear Data')}</span>
            </button>
          </div>
        </div>

        {/* Sticky Mobile, Tablet & Laptop Full-Width Tab Bar (< 1720px screens) */}
        <div
          className={`flex min-[1720px]:hidden overflow-x-auto no-scrollbar px-3.5 sm:px-6 border-b backdrop-blur-md transition-[padding,background-color,border-color,opacity] duration-200 ease-out ${
            isHeaderScrolled
              ? 'py-1 bg-canvas-soft/40 hover:bg-canvas-soft/90 border-hairline/50 opacity-75 hover:opacity-100'
              : 'py-2 bg-canvas-soft border-hairline opacity-100'
          }`}
        >
          <div className="min-w-full w-max flex items-center md:justify-center">
            <SlidingTabs
              tabs={navTabs}
              activeId={activeTab}
              onChange={handleTabChange}
              onAnimationComplete={handleTabAnimationComplete}
              className={`flex items-center gap-1.5 transition-transform duration-200 ease-out origin-center ${
                isHeaderScrolled ? 'scale-[0.94]' : 'scale-100'
              }`}
              tabClassName={`px-3.5 py-1.5 text-body-sm border transition-colors duration-200 ${
                isHeaderScrolled ? 'border-hairline/50' : 'border-hairline'
              }`}
            />
          </div>
        </div>
      </header>

      {/* Hero Band */}
      <section className="relative bg-canvas border-b border-hairline overflow-visible print:hidden">
        <div className="absolute inset-0 vercel-hero-mesh pointer-events-none" />
        <div className="absolute inset-0 vercel-grid-lines pointer-events-none" />

        <div className="relative max-w-page mx-auto px-4 sm:px-6 pt-6 sm:pt-10 pb-3 sm:pb-4">
          {/* Announcement Banner Pill (+ Right-aligned Dark Mode Toggle on Card Studio across all screen sizes) */}
          <div className="flex items-center justify-between gap-3 mb-3 sm:mb-4">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-canvas-soft border border-hairline shadow-level-1 max-w-full min-w-0">
              <span className="w-2 h-2 rounded-full bg-success shrink-0" />
              <span className="text-caption-mono uppercase tracking-wider text-body truncate">
                MEOWSPRINT · {session.mode === 'csv' ? 'CSV OFFLINE MODE' : `${config.org} / ${config.project}`}
              </span>
            </div>
            {activeTab === 'card-studio' && darkModeToggle}
          </div>

          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 sm:gap-6">
            <div className="max-w-2xl">
              <h1 className="text-display-lg sm:text-display-xl text-ink mb-2 break-words">
                MeowSprint · {config.project}.
              </h1>
              <p className="text-body-sm sm:text-body-lg text-body">
                {activeTab === 'sonarqube' ? (
                  <>
                    {t('Inspect code quality, Quality Gate, Bugs, Vulnerabilities, Coverage, and Issues from')}{' '}
                    <span className="text-ink font-medium">
                      {sonarOrganization ? `SonarCloud (${sonarOrganization})` : 'SonarCloud'}
                    </span>
                  </>
                ) : activeTab === 'card-studio' ? (
                  <>
                    {t('Convert plans and flows from')}{' '}
                    <span className="text-ink font-medium">FigJam</span>{' '}
                    {t('into structured PBIs and role-based sub-tasks ready for CSV export to Azure Boards')}
                  </>
                ) : (
                  <>
                    {t('Overview of work items, team schedule (capacity & leave), Pull Requests, and individual workload for')}{' '}
                    <span className="text-ink font-medium">{selectedTeamLabel}</span>
                  </>
                )}
              </p>
            </div>

            {/* Sprint Dates & Timeframe Status Pill */}
            {currentIterationObj && activeTab !== 'sonarqube' && activeTab !== 'card-studio' && (
              <div className="bg-canvas/90 backdrop-blur-sm rounded-md p-3.5 sm:p-4 shadow-level-2 flex flex-wrap sm:flex-nowrap items-center justify-between sm:justify-start gap-3 sm:gap-4 border border-hairline">
                <div>
                  <div className="text-caption-mono uppercase text-mute mb-1 flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-ink shrink-0" />
                    <span className="truncate">
                      SPRINT WINDOW ({currentIterationObj.name})
                    </span>
                  </div>
                  <div className="text-body-sm-strong text-ink font-mono">
                    {formatDateShort(currentIterationObj.startDate)} →{' '}
                    {formatDateShort(currentIterationObj.finishDate)}
                  </div>
                </div>
                <div className="h-8 w-px bg-hairline hidden sm:block" />
                <div>
                  <div className="text-caption-mono uppercase text-mute mb-1">
                    TIMEFRAME
                  </div>
                  <span
                    className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-caption-mono uppercase ${
                      currentIterationObj.timeFrame === 'current'
                        ? 'bg-success-soft text-success-deep font-medium'
                        : currentIterationObj.timeFrame === 'past'
                        ? 'bg-canvas-soft-2 text-body'
                        : 'bg-violet-soft text-violet-deep'
                    }`}
                  >
                    {currentIterationObj.timeFrame === 'current'
                      ? '● CURRENT SPRINT'
                      : (currentIterationObj.timeFrame || 'SPRINT').toUpperCase()}
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Control Bar: Swaps cleanly to SonarCloud controls on SonarQube tab, hidden on Card Studio */}
          {activeTab === 'card-studio' ? null : activeTab === 'sonarqube' ? (
            <div className="mt-5 sm:mt-7 bg-canvas rounded-lg p-3.5 sm:p-4 shadow-level-3 flex flex-col md:flex-row md:items-end gap-3.5">
              {/* 1. SonarCloud Project Selector */}
              <div className="flex-1 min-w-0">
                <label className="block text-caption-mono uppercase text-mute mb-1.5">
                  {t('1. SELECT SONARCLOUD PROJECT ({{count}} projects)', {
                    count: sonarProjects.length,
                  })}
                </label>
                <CustomDropdown
                  value={selectedSonarProject}
                  onChange={handleSelectSonarProject}
                  options={sonarProjectOptions}
                  searchable={true}
                  disabled={
                    sonarLoadingProjects || !sonarConfigured || sonarProjects.length === 0
                  }
                  placeholder={
                    sonarLoadingProjects
                      ? t('Loading projects...')
                      : !sonarConfigured
                      ? t('SonarCloud not configured')
                      : t('Select a project')
                  }
                  icon={FolderGit2}
                  className="w-full"
                />
              </div>

              {/* 2. SonarCloud Branch Selector */}
              <div className="flex-1 md:max-w-[260px] min-w-0">
                <label className="block text-caption-mono uppercase text-ink font-medium mb-1.5">
                  {t('2. BRANCH ({{count}})', { count: sonarBranchOptions.length })}
                </label>
                <CustomDropdown
                  value={selectedSonarBranch}
                  onChange={setSelectedSonarBranch}
                  options={sonarBranchOptions}
                  searchable={sonarBranchOptions.length > 6}
                  disabled={
                    sonarLoadingProjects ||
                    !sonarConfigured ||
                    sonarBranchOptions.length === 0
                  }
                  placeholder={t('Default Branch')}
                  icon={GitBranch}
                  className="w-full"
                />
              </div>

              {/* 3. Scope Toggle (New Code / Overall Code) + Dark Mode Toggle */}
              <div className="flex items-end gap-2.5 md:contents">
                <div className="flex-1 md:flex-none min-w-0">
                  <label className="block text-caption-mono uppercase text-mute mb-1.5">
                    {t('3. CODE SCOPE')}
                  </label>
                  <div className="h-10 p-1 rounded-sm bg-canvas-soft border border-hairline grid grid-cols-2 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setSonarPeriodMode('overall')}
                      className={`h-full px-3 rounded-xs text-caption-mono font-medium whitespace-nowrap transition-colors ${
                        sonarPeriodMode === 'overall'
                          ? 'bg-primary text-on-primary shadow-level-1'
                          : 'text-body hover:text-ink'
                      }`}
                    >
                      {t('Overall Code')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setSonarPeriodMode('new')}
                      className={`h-full px-3 rounded-xs text-caption-mono font-medium whitespace-nowrap transition-colors ${
                        sonarPeriodMode === 'new'
                          ? 'bg-primary text-on-primary shadow-level-1'
                          : 'text-body hover:text-ink'
                      }`}
                    >
                      {t('New Code')}
                    </button>
                  </div>
                </div>
                {darkModeToggle}
              </div>
            </div>
          ) : (
          <div className="mt-5 sm:mt-7 bg-canvas rounded-lg p-3.5 sm:p-4 shadow-level-3 flex flex-col md:flex-row md:items-end gap-3.5">
            {/* 1. Multi-Team Checkbox Selector */}
            <div
              ref={teamDropdownRef}
              className={`relative ${
                activeTab === 'overview' || activeTab === 'report'
                  ? 'flex-1 min-w-0'
                  : 'flex-1 min-w-0'
              }`}
            >
              <label className="block text-caption-mono uppercase text-mute mb-1.5">
                {t('1. SELECT TEAMS (MULTI-SELECT · {{selected}}/{{total}})', {
                  selected: selectedTeams.length,
                  total: teams.length,
                })}
              </label>
              <button
                type="button"
                disabled={loadingTeams || teams.length === 0}
                onClick={() => setTeamDropdownOpen((o) => !o)}
                className="w-full h-10 px-3 rounded-sm bg-canvas text-ink border border-hairline hover:border-hairline-strong focus:border-ink focus:outline-none text-body-sm font-medium flex items-center justify-between gap-2 transition-colors"
              >
                <span className="truncate text-left">{selectedTeamLabel}</span>
                <ChevronDown
                  className={`w-4 h-4 text-body shrink-0 transition-transform ${
                    teamDropdownOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {teamDropdownOpen && teams.length > 0 && (
                <div className="absolute left-0 right-0 top-full mt-1.5 z-40 bg-canvas rounded-md shadow-level-4 border border-hairline p-2 max-h-72 overflow-y-auto space-y-1">
                  <div className="flex items-center justify-between px-2 py-1.5 border-b border-hairline mb-1">
                    <span className="text-caption-mono text-mute">
                      {t('Select multiple teams to combine metrics')}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={selectAllTeams}
                        className="text-caption-mono text-link hover:underline"
                      >
                        {t('Select all')}
                      </button>
                      {selectedTeams.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setSelectedTeams([teams[0].name])}
                          className="text-caption-mono text-mute hover:text-ink"
                        >
                          {t('Reset')}
                        </button>
                      )}
                    </div>
                  </div>
                  {teams.map((team) => {
                    const checked = selectedTeams.includes(team.name);
                    return (
                      <label
                        key={team.id || team.name}
                        onClick={() => toggleSelectTeam(team.name)}
                        className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-sm cursor-pointer text-body-sm transition-colors ${
                          checked
                            ? 'bg-link-bg-soft/50 text-ink font-medium'
                            : 'hover:bg-canvas-soft text-body'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className={`w-4 h-4 rounded-xs border flex items-center justify-center shrink-0 transition-colors ${
                              checked
                                ? 'bg-primary border-ink text-on-primary'
                                : 'bg-canvas border-hairline-strong'
                            }`}
                          >
                            {checked && <Check className="w-3 h-3" />}
                          </span>
                          <span className="truncate">{team.name}</span>
                        </div>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>

            {/* 2. Primary Sprint Selector */}
            <div className="flex items-end gap-2.5 md:contents">
              <div className="flex-1 min-w-0">
                <label className="block text-caption-mono uppercase text-ink font-medium mb-1.5">
                  {t('2. PRIMARY SPRINT')}
                </label>
                <CustomDropdown
                  value={selectedIterationPath}
                  onChange={setSelectedIterationPath}
                  disabled={loadingIterations || iterations.length === 0}
                  options={iterations.map((it) => ({
                    value: it.path,
                    label: `${it.name}${it.timeFrame === 'current' ? ` ★ ${t('Current')}` : ''}`,
                  }))}
                  placeholder={t('Select primary sprint')}
                  className="w-full"
                />
              </div>
              {!showCompareSprint && darkModeToggle}
            </div>

            {/* 3. Compare Sprint Selector (Shown in Overview & Report) */}
            {showCompareSprint && (
              <div className="flex items-end gap-2.5 md:contents">
                <div className="flex-1 min-w-0">
                  <label className="block text-caption-mono uppercase text-mute mb-1.5">
                    {t('3. COMPARE WITH SPRINT')}
                  </label>
                  <CustomDropdown
                    value={compareIterationPath}
                    onChange={setCompareIterationPath}
                    disabled={loadingIterations || iterations.length === 0}
                    options={iterations.map((it) => ({
                      value: it.path,
                      label: `${it.name}${it.timeFrame === 'current' ? ` (${t('Current')})` : ''}`,
                    }))}
                    placeholder={t('Select sprint to compare')}
                    className="w-full"
                  />
                </div>
                {darkModeToggle}
              </div>
            )}
          </div>
          )}
        </div>
      </section>

      {/* Error Banner */}
      {error && (
        <div className="max-w-page w-full mx-auto px-4 sm:px-6 mt-4 sm:mt-6">
          <div className="bg-error-soft border border-error/30 text-error-deep rounded-md p-4 flex items-start justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">
              <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
              <div className="text-body-sm min-w-0">
                <div className="font-medium">{t('Failed to load data')}</div>
                <div className="font-mono text-caption mt-1 break-words">{error}</div>
              </div>
            </div>
            <button
              onClick={() => setError(null)}
              className="text-error-deep hover:opacity-75 p-1"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Main Content Container */}
      <main className="max-w-page w-full mx-auto px-3.5 sm:px-6 pt-4 sm:pt-6 pb-6 sm:pb-10 flex-1 space-y-6 sm:space-y-10">
        {(loadingItems && renderedTab !== 'sonarqube' && renderedTab !== 'card-studio') ||
        tabSwitching ? (
          <TabSkeletonLoader />
        ) : (
          <>
            {/* TAB: OVERVIEW (Cleaned up: Top KPI Cards + Incomplete Card + Pie/Donut Charts + State/Type Breakdown only) */}
            {renderedTab === 'overview' && (
              <div className="space-y-6 sm:space-y-8">
                {/* 4-Up Featured KPI Cards */}
                <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 sm:gap-5">
                  {/* Card 1: Work Item Completion */}
                  <div className="bg-canvas text-ink rounded-lg p-5 sm:p-6 shadow-level-4 flex flex-col justify-between">
                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-1.5 mb-3">
                        <span className="text-caption-mono uppercase text-mute min-w-0 truncate">
                          WORK ITEM COMPLETION
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-canvas-soft border border-hairline text-caption-mono text-body shrink-0">
                          <AnimatedCounter value={analytics.total} /> CARDS
                        </span>
                      </div>
                      <div className="flex flex-wrap items-baseline gap-2">
                        <span className="text-display-lg sm:text-display-xl font-mono">
                          <AnimatedCounter value={analytics.completionRate} suffix="%" />
                        </span>
                        <span className="text-body-sm text-body">
                          (<AnimatedCounter value={analytics.doneCount} />/
                          <AnimatedCounter value={analytics.total} /> done)
                        </span>
                      </div>
                      {compareIterationObj && (
                        <div className="mt-2 text-caption-mono text-mute">
                          {t('vs {{name}}:', { name: compareIterationObj.name })}{' '}
                          <span className="text-ink font-medium">
                            {compareQuickStats.pct}% ({compareQuickStats.done}/
                            {compareQuickStats.total})
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="my-5">
                      <div className="w-full h-2.5 bg-canvas-soft-2 rounded-full overflow-hidden">
                        {analytics.total > 0 && (
                          <div className="w-full h-full flex animate-bar-x">
                            <div
                              style={{
                                width: `${(analytics.doneCount / analytics.total) * 100}%`,
                              }}
                              className="bg-success h-full transition-all duration-700"
                              title={`Done: ${analytics.doneCount}`}
                            />
                            <div
                              style={{
                                width: `${(analytics.reviewCount / analytics.total) * 100}%`,
                              }}
                              className="bg-warning h-full transition-all duration-700"
                              title={`Code Review: ${analytics.reviewCount}`}
                            />
                            <div
                              style={{
                                width: `${(analytics.inProgressOnlyCount / analytics.total) * 100}%`,
                              }}
                              className="bg-link h-full transition-all duration-700"
                              title={`In Progress: ${analytics.inProgressOnlyCount}`}
                            />
                          </div>
                        )}
                      </div>

                      <div className="grid grid-cols-4 gap-1.5 mt-4 pt-3.5 border-t border-hairline text-caption">
                        <div>
                          <div className="text-caption-mono text-mute">DONE</div>
                          <div className="text-body-md-strong text-success-deep font-mono mt-0.5">
                            <AnimatedCounter value={analytics.doneCount} />
                          </div>
                        </div>
                        <div>
                          <div className="text-caption-mono text-mute">REVIEW</div>
                          <div className="text-body-md-strong text-warning-deep font-mono mt-0.5">
                            <AnimatedCounter value={analytics.reviewCount} />
                          </div>
                        </div>
                        <div>
                          <div className="text-caption-mono text-mute">PROG</div>
                          <div className="text-body-md-strong text-link-deep font-mono mt-0.5">
                            <AnimatedCounter value={analytics.inProgressOnlyCount} />
                          </div>
                        </div>
                        <div>
                          <div className="text-caption-mono text-mute">TO DO</div>
                          <div className="text-body-md-strong text-body font-mono mt-0.5">
                            <AnimatedCounter value={analytics.todoCount} />
                          </div>
                        </div>
                      </div>
                    </div>

                    <button
                      onClick={() => {
                        setReportSubTab('compare');
                        handleTabChange('report');
                      }}
                      className="w-full h-9 px-3 rounded-pill bg-canvas text-ink border border-hairline hover:border-ink text-caption-mono inline-flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <span className="truncate">{t('Compare Sprints')}</span>
                      <ArrowLeftRight className="w-3.5 h-3.5 shrink-0" />
                    </button>
                  </div>

                  {/* Card 2: Effort & Team Schedule */}
                  <div className="bg-primary text-on-primary rounded-lg p-5 sm:p-6 shadow-level-4 flex flex-col justify-between relative overflow-hidden">
                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-1.5 mb-3">
                        <span className="text-caption-mono uppercase text-mute min-w-0 truncate">
                          EFFORT & SCHEDULE
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-white/10 text-cyan text-caption-mono shrink-0">
                          <AnimatedCounter value={analytics.effortCompletionRate} suffix="%" /> DELIVERED
                        </span>
                      </div>
                      <div className="flex flex-wrap items-baseline gap-2">
                        <span className="text-display-lg sm:text-display-xl font-mono">
                          <AnimatedCounter value={analytics.plannedEffort} suffix="h" />
                        </span>
                        <span className="text-caption-mono text-mute">
                          PLANNED
                        </span>
                      </div>
                      {compareIterationObj && (
                        <div className="mt-2 text-caption-mono text-mute">
                          {t('vs {{name}}:', { name: compareIterationObj.name })}{' '}
                          <span className="text-on-primary">
                            {formatNumber(compareQuickStats.planned)}h /{' '}
                            {formatNumber(compareQuickStats.actual)}h
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="my-5 space-y-3.5">
                      <div className="w-full h-2.5 bg-white/10 rounded-full overflow-hidden">
                        <div
                          style={{
                            width: `${Math.min(100, analytics.effortCompletionRate)}%`,
                          }}
                          className="h-full bg-cyan transition-all duration-700 animate-bar-x"
                        />
                      </div>

                      <div className="grid grid-cols-3 gap-2 pt-3.5 border-t border-white/15">
                        <div>
                          <div className="text-caption-mono text-mute">DONE</div>
                          <div className="text-body-md-strong text-on-primary mt-0.5 font-mono">
                            <AnimatedCounter value={analytics.donePlannedEffort} suffix="h" />
                          </div>
                        </div>
                        <div>
                          <div className="text-caption-mono text-mute">ACTUAL</div>
                          <div className="text-body-md-strong text-cyan mt-0.5 font-mono">
                            <AnimatedCounter value={analytics.actualEffort} suffix="h" />
                          </div>
                        </div>
                        <div>
                          <div className="text-caption-mono text-mute">REMAIN</div>
                          <div className="text-body-md-strong text-warning mt-0.5 font-mono">
                            <AnimatedCounter value={analytics.remainingWork} suffix="h" />
                          </div>
                        </div>
                      </div>
                    </div>

                    <button
                      onClick={() => handleTabChange('schedule')}
                      className="w-full h-9 px-3 rounded-pill bg-canvas text-ink hover:bg-canvas-soft text-caption-mono font-medium inline-flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <span className="truncate">{t('Team Schedule & Leave')}</span>
                      <Calendar className="w-3.5 h-3.5 shrink-0" />
                    </button>
                  </div>

                  {/* Card 3: PBI & Backlog Delivery Health */}
                  <div className="bg-canvas text-ink rounded-lg p-5 sm:p-6 shadow-level-4 flex flex-col justify-between">
                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-1.5 mb-3">
                        <span className="text-caption-mono uppercase text-mute min-w-0 truncate">
                          BACKLOG & QA DELIVERY
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-canvas-soft border border-hairline text-caption-mono text-body shrink-0">
                          HIERARCHY
                        </span>
                      </div>
                      <div className="flex flex-wrap items-baseline gap-2">
                        <span className="text-display-lg sm:text-display-xl font-mono">
                          <AnimatedCounter value={analytics.pbiDone} />/{analytics.pbiTotal}
                        </span>
                        <span className="text-body-sm text-body">
                          PBIs Done
                        </span>
                      </div>
                    </div>

                    <div className="my-5 space-y-2">
                      {analytics.byType.slice(0, 4).map((t) => {
                        const pct =
                          t.total > 0 ? Math.round((t.done / t.total) * 100) : 0;
                        return (
                          <div
                            key={t.type}
                            className="flex items-center justify-between text-caption py-1 border-b border-hairline last:border-none"
                          >
                            <div className="flex items-center gap-1.5 truncate pr-2">
                              <WorkItemTypeBadge type={t.type} />
                              <span className="text-body truncate">{t.type}</span>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0 font-mono text-caption">
                              <span className="text-ink font-medium">
                                {t.done}/{t.total}
                              </span>
                              <span className="text-mute">({pct}%)</span>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    <button
                      onClick={() => handleTabChange('hierarchy')}
                      className="w-full h-9 px-3 rounded-pill bg-primary text-on-primary hover:bg-ink/90 text-caption-mono inline-flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <span className="truncate">{t('View PBI & Child Cards')}</span>
                      <Layers className="w-3.5 h-3.5 shrink-0" />
                    </button>
                  </div>

                  {/* Card 4: Incomplete Data Cards (Task & Bug Only) */}
                  <div
                    className={`rounded-lg p-5 sm:p-6 shadow-level-4 flex flex-col justify-between overflow-hidden min-w-0 border ${
                      analytics.incompleteCount > 0
                        ? 'bg-canvas border-warning/40 text-ink'
                        : 'bg-canvas border-hairline text-ink'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center justify-between gap-1.5 mb-3">
                        <span className="text-caption-mono uppercase text-warning-deep flex items-center gap-1.5 min-w-0">
                          <FileWarning className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">{t('INCOMPLETE TASK / BUG')}</span>
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-warning-soft text-warning-deep border border-warning/30 text-[11px] font-mono shrink-0">
                          TASK & BUG
                        </span>
                      </div>
                      <div className="flex flex-wrap items-baseline gap-2">
                        <span
                          className={`text-display-lg sm:text-display-xl font-mono ${
                            analytics.incompleteCount > 0
                              ? 'text-warning-deep'
                              : 'text-success-deep'
                          }`}
                        >
                          <AnimatedCounter value={analytics.incompleteCount} />
                        </span>
                        <span className="text-body-sm text-body">
                          {t('incomplete cards')}
                        </span>
                      </div>
                      <p className="text-caption text-mute mt-1.5 break-words">
                        {t('Counts only Task and Bug items that are Unassigned or have 0h Planned Effort')}
                      </p>
                    </div>

                    <div className="my-4 space-y-1.5 max-h-28 overflow-y-auto overflow-x-hidden">
                      {analytics.incompleteItems.length === 0 ? (
                        <div className="py-3 px-3 rounded-sm bg-success-soft/50 border border-success/20 text-caption text-success-deep font-medium text-center">
                          {t('✓ All Task and Bug cards have complete details')}
                        </div>
                      ) : (
                        analytics.incompleteItems.slice(0, 3).map((it) => (
                          <div
                            key={it.id}
                            className="flex items-center justify-between gap-1.5 text-caption bg-canvas-soft px-2 py-1.5 rounded-xs border border-hairline min-w-0"
                          >
                            <div className="flex items-center gap-1 min-w-0 flex-1">
                              <WorkItemTypeBadge type={it.type} />
                              <span className="font-mono text-ink shrink-0">
                                #{it.id}
                              </span>
                              <span className="text-body truncate min-w-0">{it.title}</span>
                            </div>
                            <span
                              className="text-[10px] font-mono text-warning-deep shrink-0 max-w-[95px] truncate"
                              title={it.incompleteReasons.join(', ')}
                            >
                              {it.incompleteReasons.join(', ')}
                            </span>
                          </div>
                        ))
                      )}
                    </div>

                    <button
                      onClick={() => {
                        setIncompleteOnlyFilter(true);
                        setTypeFilter('ALL');
                        setStateFilter('ALL');
                        setAssigneeFilter('ALL');
                        handleTabChange('table');
                      }}
                      disabled={analytics.incompleteCount === 0}
                      className="w-full h-9 px-3 rounded-pill bg-warning-soft hover:bg-warning/20 text-warning-deep border border-warning/30 text-caption-mono font-medium inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-40"
                    >
                      <span className="truncate">
                        {t('View incomplete cards ({{count}})', { count: analytics.incompleteCount })}
                      </span>
                      <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
                    </button>
                  </div>
                </section>

                {/* Pie / Donut Charts Section */}
                <section className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6">
                  {/* Donut Chart 1: Status Distribution */}
                  <div className="bg-canvas rounded-md p-5 sm:p-6 shadow-level-3 border border-hairline">
                    <div className="flex items-center justify-between gap-2 mb-5">
                      <div>
                        <div className="text-caption-mono uppercase text-mute flex items-center gap-1.5">
                          <PieChart className="w-3.5 h-3.5 text-ink" />
                          {t('STATUS PIE / DONUT CHART')}
                        </div>
                        <h2 className="text-display-sm text-ink mt-0.5">
                          {t('Work Item Status Breakdown.')}
                        </h2>
                      </div>
                      <span className="px-2.5 py-0.5 rounded-full bg-canvas-soft border border-hairline text-caption-mono text-body">
                        {t('{{pct}}% DONE', { pct: analytics.completionRate })}
                      </span>
                    </div>

                    <div className="flex flex-col sm:flex-row items-center gap-6 sm:gap-8">
                      <DonutChart
                        segments={statusDonutSegments}
                        size={172}
                        strokeWidth={24}
                        centerLabel={`${analytics.completionRate}%`}
                        centerSubLabel={t('{{done}}/{{total}} DONE', {
                          done: analytics.doneCount,
                          total: analytics.total,
                        })}
                      />

                      <div className="flex-1 w-full space-y-2.5">
                        {statusDonutSegments.map((seg) => {
                          const pct =
                            analytics.total > 0
                              ? Math.round((seg.value / analytics.total) * 100)
                              : 0;
                          return (
                            <div
                              key={seg.key}
                              className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-sm bg-canvas-soft border border-hairline"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <span
                                  className={`w-3 h-3 rounded-xs shrink-0 ${seg.dotClass}`}
                                />
                                <span className="text-body-sm font-medium text-ink truncate">
                                  {seg.label}
                                </span>
                              </div>
                              <div className="font-mono text-caption text-body shrink-0">
                                <strong className="text-ink">
                                  <AnimatedCounter value={seg.value} />
                                </strong>{' '}
                                {t('cards')} (<AnimatedCounter value={pct} suffix="%" />)
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  {/* Donut Chart 2: Work Item Type Distribution */}
                  <div className="bg-canvas rounded-md p-5 sm:p-6 shadow-level-3 border border-hairline">
                    <div className="flex items-center justify-between gap-2 mb-5">
                      <div>
                        <div className="text-caption-mono uppercase text-mute flex items-center gap-1.5">
                          <PieChart className="w-3.5 h-3.5 text-ink" />
                          {t('WORK ITEM TYPE PIE CHART')}
                        </div>
                        <h2 className="text-display-sm text-ink mt-0.5">
                          {t('Work Item Type Breakdown (Task / Bug / Test / PBI).')}
                        </h2>
                      </div>
                      <span className="px-2.5 py-0.5 rounded-full bg-canvas-soft border border-hairline text-caption-mono text-body">
                        <AnimatedCounter value={analytics.total} /> {t('ITEMS')}
                      </span>
                    </div>

                    <div className="flex flex-col sm:flex-row items-center gap-6 sm:gap-8">
                      <DonutChart
                        segments={typeDonutSegments}
                        size={172}
                        strokeWidth={24}
                        centerLabel={analytics.total}
                        centerSubLabel={t('ALL CARDS')}
                      />

                      <div className="flex-1 w-full space-y-2.5">
                        {typeDonutSegments.map((seg) => {
                          const pct =
                            analytics.total > 0
                              ? Math.round((seg.value / analytics.total) * 100)
                              : 0;
                          return (
                            <div
                              key={seg.key}
                              className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-sm bg-canvas-soft border border-hairline"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <span
                                  className={`w-3 h-3 rounded-xs shrink-0 ${seg.dotClass}`}
                                />
                                <span className="text-body-sm font-medium text-ink truncate">
                                  {seg.label}
                                </span>
                              </div>
                              <div className="font-mono text-caption text-body shrink-0">
                                <strong className="text-ink">
                                  <AnimatedCounter value={seg.value} />
                                </strong>{' '}
                                {t('cards')} (<AnimatedCounter value={pct} suffix="%" /> · {t('done')}{' '}
                                <AnimatedCounter value={seg.done} />)
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </section>

                {/* Breakdown by State & Work Item Type (2-Column Section) */}
                <section className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6">
                  {/* State Distribution Card */}
                  <div className="bg-canvas rounded-md p-4 sm:p-6 shadow-level-3">
                    <div className="flex items-center justify-between gap-2 mb-4">
                      <div>
                        <div className="text-caption-mono uppercase text-mute">
                          {t('BOARD STATE DISTRIBUTION')}
                        </div>
                        <h2 className="text-display-sm text-ink mt-0.5">
                          {t('Sprint Card States.')}
                        </h2>
                      </div>
                      <span className="text-caption-mono text-mute shrink-0">
                        {t('CLICK TO FILTER')}
                      </span>
                    </div>

                    <div className="space-y-3">
                      {analytics.byState.map(({ state, count }) => {
                        const pct =
                          analytics.total > 0
                            ? Math.round((count / analytics.total) * 100)
                            : 0;
                        const detailCat = getDetailedStateCategory(state);
                        return (
                          <button
                            key={state}
                            onClick={() => {
                              setIncompleteOnlyFilter(false);
                              setStateFilter(state);
                              handleTabChange('table');
                            }}
                            className="w-full text-left group p-2.5 rounded-sm hover:bg-canvas-soft transition-colors border border-transparent hover:border-hairline"
                          >
                            <div className="flex items-center justify-between mb-1.5">
                              <span
                                className={`px-2.5 py-0.5 rounded-full text-caption font-medium ${getStateBadgeStyle(
                                  state
                                )}`}
                              >
                                {state}
                              </span>
                              <div className="font-mono text-caption text-body">
                                <span className="text-ink font-medium">
                                  <AnimatedCounter value={count} />
                                </span>{' '}
                                {t('cards')} (<AnimatedCounter value={pct} suffix="%" />)
                              </div>
                            </div>
                            <div className="w-full h-1.5 bg-canvas-soft-2 rounded-full overflow-hidden">
                              <div
                                style={{ width: `${pct}%` }}
                                className={`h-full transition-all duration-700 animate-bar-x ${
                                  detailCat === 'done'
                                    ? 'bg-success'
                                    : detailCat === 'review'
                                    ? 'bg-warning'
                                    : detailCat === 'progress'
                                    ? 'bg-link'
                                    : 'bg-hairline-strong'
                                }`}
                              />
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Work Item Type Summary Table */}
                  <div className="bg-canvas rounded-md p-4 sm:p-6 shadow-level-3">
                    <div className="flex items-center justify-between mb-4">
                      <div>
                        <div className="text-caption-mono uppercase text-mute">
                          {t('WORK ITEM TAXONOMY')}
                        </div>
                        <h2 className="text-display-sm text-ink mt-0.5">
                          {t('Summary by Work Item Type (Task / Bug / Test / PBI).')}
                        </h2>
                      </div>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full border-collapse">
                        <thead>
                          <tr className="bg-canvas-soft border-y border-hairline text-left">
                            <th className="py-2 px-2.5 sm:px-3 text-caption-mono uppercase text-body">
                              {t('TYPE')}
                            </th>
                            <th className="py-2 px-2.5 sm:px-3 text-caption-mono uppercase text-body text-right whitespace-nowrap">
                              {t('DONE / TOTAL')}
                            </th>
                            <th className="py-2 px-2.5 sm:px-3 text-caption-mono uppercase text-body text-right">
                              {t('PLANNED')}
                            </th>
                            <th className="py-2 px-2.5 sm:px-3 text-caption-mono uppercase text-body text-right">
                              {t('ACTUAL')}
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-hairline text-body-sm">
                          {analytics.byType.map((row) => {
                            const pct =
                              row.total > 0
                                ? Math.round((row.done / row.total) * 100)
                                : 0;
                            return (
                              <tr
                                key={row.type}
                                onClick={() => {
                                  setIncompleteOnlyFilter(false);
                                  setTypeFilter(row.type);
                                  handleTabChange('table');
                                }}
                                className="hover:bg-canvas-soft cursor-pointer transition-colors"
                              >
                                <td className="py-3 px-2.5 sm:px-3">
                                  <WorkItemTypeBadge type={row.type} showFull />
                                </td>
                                <td className="py-3 px-2.5 sm:px-3 text-right font-mono whitespace-nowrap">
                                  <span className="text-ink font-medium">
                                    <AnimatedCounter value={row.done} />/
                                    <AnimatedCounter value={row.total} />
                                  </span>{' '}
                                  <span className="text-mute text-caption">
                                    (<AnimatedCounter value={pct} suffix="%" />)
                                  </span>
                                </td>
                                <td className="py-3 px-2.5 sm:px-3 text-right font-mono text-body">
                                  <AnimatedCounter value={row.plannedEffort} />
                                </td>
                                <td className="py-3 px-2.5 sm:px-3 text-right font-mono text-ink font-medium">
                                  <AnimatedCounter value={row.actualEffort} />
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </section>
              </div>
            )}

            {/* TAB: TEAM SCHEDULE */}
            {renderedTab === 'schedule' && (
              <TeamScheduleView
                iteration={currentIterationObj}
                items={sprintData.items}
                externalParents={sprintData.externalParents}
                capacities={sprintData.capacities}
                teamDaysOff={sprintData.teamDaysOff}
                customHolidaysMap={customHolidaysMap}
                onToggleHolidayDate={handleToggleHolidayDate}
                onResetCustomHolidays={handleResetCustomHolidays}
                onOpenConfigModal={() => setShowConfigModal(true)}
                onOpenMemberProfile={(member) => setSelectedProfileMember(member)}
                onSelectAssignee={(name) => {
                  setAssigneeFilter(name);
                  handleTabChange('table');
                }}
                onSelectCard={handleSelectCard}
              />
            )}

            {/* TAB: PULL REQUESTS & PIPELINES */}
            {renderedTab === 'prs' && (
              <PullRequestsView
                selectedTeam={primaryTeamName}
                selectedTeams={selectedTeams}
                sprintItems={sprintData.items}
              />
            )}

            {/* TAB: SONARQUBE / SONARCLOUD (Strictly Access Code Login Only) */}
            {renderedTab === 'sonarqube' && isCodeSession && (
              <SonarQubeView
                configured={sonarConfigured}
                organization={sonarOrganization}
                projects={sonarProjects}
                loadingProjects={sonarLoadingProjects}
                projectsError={sonarProjectsError}
                selectedProjectKey={selectedSonarProject}
                onSelectProject={handleSelectSonarProject}
                selectedBranch={selectedSonarBranch}
                onSelectBranch={setSelectedSonarBranch}
                onBranchesLoaded={setSonarBranches}
                periodMode={sonarPeriodMode}
                refreshTick={sonarRefreshTick}
                onRetryProjects={fetchSonarProjects}
              />
            )}

            {/* TAB: FULL HIERARCHY VIEW (Fixed duplicate PBIs + ExecuteTest -> Test Card nesting) */}
            {renderedTab === 'hierarchy' && (
              <section className="space-y-4 sm:space-y-6">
                <div className="bg-canvas rounded-md p-4 sm:p-6 shadow-level-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
                  <div>
                    <div className="text-caption-mono uppercase text-mute">
                      {t('PARENT-CHILD WORK ITEM TREE')}
                    </div>
                    <h2 className="text-display-md text-ink mt-0.5">
                      {t('PBIs & Child Cards Hierarchy')} (<AnimatedCounter value={hierarchyGroups.groups.length} />{' '}
                      {t('groups')}).
                    </h2>
                    <p className="text-body-sm text-body mt-1">
                      {t('Displays PBI → Task / Bug hierarchy and automatically groups Test cards under ExecuteTest tasks.')}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {qaReviewCount > 0 && (
                      <button
                        type="button"
                        onClick={() => setQaReviewOnlyFilter((v) => !v)}
                        className={`h-8 px-3 rounded-pill-sm border text-caption-mono inline-flex items-center gap-1.5 transition-colors ${
                          qaReviewOnlyFilter
                            ? 'bg-violet text-white border-violet font-medium'
                            : 'bg-violet-soft/60 hover:bg-violet-soft text-violet-deep border-violet/30'
                        }`}
                        title={t('Filter only Test cards waiting for QA review')}
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>
                          {t('QA Review')} · <AnimatedCounter value={qaReviewCount} />
                        </span>
                      </button>
                    )}
                    <button
                      type="button"
                      role="switch"
                      aria-checked={isAllHierarchyPbisExpanded}
                      onClick={toggleAllHierarchyPbisSwitch}
                      className={`h-8 px-3 rounded-pill-sm border text-caption-mono inline-flex items-center gap-2 transition-colors ${
                        isAllHierarchyPbisExpanded
                          ? 'bg-primary text-on-primary border-ink font-medium'
                          : 'bg-canvas-soft hover:bg-canvas-soft-2 text-ink border-hairline'
                      }`}
                    >
                      <span
                        className={`w-7 h-4 rounded-full p-0.5 transition-colors flex items-center ${
                          isAllHierarchyPbisExpanded
                            ? 'bg-cyan justify-end'
                            : 'bg-hairline-strong justify-start'
                        }`}
                      >
                        <span className="w-3 h-3 rounded-full bg-white shadow-2xs" />
                      </span>
                      <span>
                        {isAllHierarchyPbisExpanded ? t('All PBIs Expanded') : t('Expand All PBIs')}
                      </span>
                    </button>
                  </div>
                </div>

                <div className="space-y-3">
                  {hierarchyGroups.groups
                    .filter((group) => {
                      if (!qaReviewOnlyFilter) return true;
                      return (
                        isQaReviewCard(group.parent) ||
                        group.children.some((c) => isQaReviewCard(c))
                      );
                    })
                    .map((group) => {
                    const numParentId = Number(group.parent.id);
                    const isExpanded =
                      qaReviewOnlyFilter || expandedPbis.has(numParentId);
                    const visibleStructuredChildren = qaReviewOnlyFilter
                      ? group.structuredChildren
                          .map((child) => {
                            const matchingSubTests = (child.subTestCards || []).filter((tc) =>
                              isQaReviewCard(tc)
                            );
                            if (isQaReviewCard(child) || matchingSubTests.length > 0) {
                              return { ...child, subTestCards: matchingSubTests };
                            }
                            return null;
                          })
                          .filter(Boolean)
                      : group.structuredChildren;
                    return (
                      <div
                        key={numParentId}
                        className="bg-canvas rounded-md shadow-level-2 overflow-hidden border border-hairline"
                      >
                        <div
                          onClick={() => toggleExpandPbi(numParentId)}
                          className="p-3.5 sm:p-4 hover:bg-canvas-soft cursor-pointer flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 sm:gap-3 transition-colors"
                        >
                          <div className="flex items-start lg:items-center gap-2 min-w-0">
                            {isExpanded ? (
                              <ChevronDown className="w-4 h-4 text-body shrink-0 mt-1 lg:mt-0" />
                            ) : (
                              <ChevronRight className="w-4 h-4 text-body shrink-0 mt-1 lg:mt-0" />
                            )}
                            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 min-w-0">
                              <WorkItemTypeBadge type={group.parent.type} showFull />
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleSelectCard(group.parent);
                                }}
                                className="font-mono text-caption text-ink hover:text-link hover:underline font-medium shrink-0 text-left"
                                title={t('Open card details')}
                              >
                                #{group.parent.id}
                              </button>
                              {group.parent.isExternal && (
                                <span className="px-2 py-0.5 rounded-full bg-canvas-soft border border-hairline text-caption-mono text-mute shrink-0">
                                  EXTERNAL PBI
                                </span>
                              )}
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleSelectCard(group.parent);
                                }}
                                className="text-body-sm-strong sm:text-body-md-strong text-ink hover:text-link hover:underline text-left"
                                title={t('Open card details')}
                              >
                                {group.parent.title}
                              </button>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 sm:gap-3 shrink-0 pl-6 lg:pl-0">
                            {group.parent.pbiValidatorStatus && (
                              <span className="px-2 py-0.5 rounded-full bg-canvas-soft border border-hairline text-caption-mono text-body">
                                Validator: {group.parent.pbiValidatorStatus}
                              </span>
                            )}
                            <span className="font-mono text-caption text-body">
                              Effort: {formatNumber(group.childPlanned)}h planned /{' '}
                              {formatNumber(group.childActual)}h actual
                            </span>
                            <span className="font-mono text-caption text-ink font-medium">
                              {group.childDone}/{group.children.length} cards (
                              {group.progress}%)
                            </span>
                            <span
                              className={`px-2.5 py-0.5 rounded-full text-caption ${getStateBadgeStyle(
                                group.parent.state
                              )}`}
                            >
                              {group.parent.state}
                            </span>
                            {group.parent.webUrl && (
                              <a
                                href={group.parent.webUrl}
                                target="_blank"
                                rel="noreferrer"
                                onClick={(e) => e.stopPropagation()}
                                className="text-mute hover:text-link p-1"
                              >
                                <ExternalLink className="w-4 h-4" />
                              </a>
                            )}
                          </div>
                        </div>

                        {isExpanded && (
                          <div className="border-t border-hairline divide-y divide-hairline bg-canvas-soft/40">
                            {visibleStructuredChildren.length === 0 ? (
                              <div className="px-4 sm:px-10 py-3 text-body-sm text-mute">
                                {t('No child cards under this item in the selected sprint.')}
                              </div>
                            ) : (
                              visibleStructuredChildren.map((child) => {
                                const hasSubTests =
                                  child.subTestCards && child.subTestCards.length > 0;
                                const qaReviewSubCount = hasSubTests
                                  ? child.subTestCards.filter((tc) => isQaReviewCard(tc)).length
                                  : 0;
                                const isExecExpanded =
                                  qaReviewOnlyFilter ||
                                  !expandedExecuteTests.has(Number(child.id)); // default expanded
                                return (
                                  <React.Fragment key={child.id}>
                                    <div
                                      onClick={() => handleSelectCard(child)}
                                      className="px-3.5 sm:px-6 py-3 pl-4 sm:pl-11 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 sm:gap-2 hover:bg-canvas cursor-pointer transition-colors text-body-sm"
                                    >
                                      <div className="flex items-start sm:items-center gap-2 min-w-0">
                                        {hasSubTests && (
                                          <button
                                            type="button"
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              toggleExpandExecuteTest(child.id);
                                            }}
                                            className="p-0.5 rounded-xs hover:bg-canvas-soft-2 text-body"
                                            title={t('Show/hide nested Test cards under ExecuteTest')}
                                          >
                                            {isExecExpanded ? (
                                              <ChevronDown className="w-3.5 h-3.5" />
                                            ) : (
                                              <ChevronRight className="w-3.5 h-3.5" />
                                            )}
                                          </button>
                                        )}
                                        <WorkItemTypeBadge
                                          type={child.type}
                                          showFull
                                        />
                                        <span className="font-mono text-caption text-mute shrink-0">
                                          #{child.id}
                                        </span>
                                        <span className="text-ink hover:text-link hover:underline line-clamp-2 sm:truncate font-medium">
                                          {child.title}
                                        </span>
                                        {hasSubTests && (
                                          <span className="px-2 py-0.5 rounded-full bg-violet-soft text-violet-deep border border-violet/30 text-[10px] font-mono shrink-0">
                                            +{child.subTestCards.length} Test Cards
                                            {qaReviewSubCount > 0 && (
                                              <span className="ml-1 text-warning-deep font-semibold">
                                                · {t('{{count}} QA Review', { count: qaReviewSubCount })}
                                              </span>
                                            )}
                                          </span>
                                        )}
                                      </div>
                                      <div className="flex flex-wrap items-center gap-2 sm:gap-3 shrink-0 pl-6 sm:pl-0">
                                        <span className="text-caption text-body">
                                          {child.assignedTo?.name || 'Unassigned'}
                                        </span>
                                        <span className="font-mono text-caption text-mute">
                                          P:{formatNumber(child.plannedEffort)}h · A:
                                          {formatNumber(child.actualEffort)}h
                                        </span>
                                        <span
                                          className={`px-2.5 py-0.5 rounded-full text-caption ${getStateBadgeStyle(
                                            child.state
                                          )}`}
                                        >
                                          {getDisplayStateLabel(child)}
                                        </span>
                                        {child.webUrl && (
                                          <a
                                            href={child.webUrl}
                                            target="_blank"
                                            rel="noreferrer"
                                            onClick={(e) => e.stopPropagation()}
                                            className="text-mute hover:text-link p-1"
                                            title={t('Open in Azure DevOps')}
                                          >
                                            <ExternalLink className="w-3.5 h-3.5" />
                                          </a>
                                        )}
                                      </div>
                                    </div>

                                    {/* Nested Test Cards under ExecuteTest Task */}
                                    {hasSubTests &&
                                      isExecExpanded &&
                                      child.subTestCards.map((testCard) => (
                                        <div
                                          key={testCard.id}
                                          onClick={() => handleSelectCard(testCard)}
                                          className="px-3.5 sm:px-6 py-2.5 pl-8 sm:pl-20 bg-violet-soft/15 border-l-2 border-l-violet flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 sm:gap-2 hover:bg-canvas cursor-pointer transition-colors text-body-sm"
                                        >
                                          <div className="flex items-start sm:items-center gap-2 min-w-0">
                                            <span className="text-violet font-mono text-caption shrink-0">
                                              ↳
                                            </span>
                                            <WorkItemTypeBadge
                                              type={testCard.type}
                                              showFull
                                            />
                                            <span className="font-mono text-caption text-mute shrink-0">
                                              #{testCard.id}
                                            </span>
                                            <span className="text-ink hover:text-link hover:underline line-clamp-2 sm:truncate">
                                              {testCard.title}
                                            </span>
                                          </div>
                                          <div className="flex flex-wrap items-center gap-2 sm:gap-3 shrink-0 pl-6 sm:pl-0">
                                            <span className="text-caption text-body">
                                              {testCard.assignedTo?.name ||
                                                'Unassigned'}
                                            </span>
                                            <span className="font-mono text-caption text-mute">
                                              P:{formatNumber(testCard.plannedEffort)}h · A:
                                              {formatNumber(testCard.actualEffort)}h
                                            </span>
                                            <span
                                              className={`px-2.5 py-0.5 rounded-full text-caption ${getStateBadgeStyle(
                                                testCard.state
                                              )}`}
                                            >
                                              {getDisplayStateLabel(testCard)}
                                            </span>
                                            {testCard.webUrl && (
                                              <a
                                                href={testCard.webUrl}
                                                target="_blank"
                                                rel="noreferrer"
                                                onClick={(e) => e.stopPropagation()}
                                                className="text-mute hover:text-link p-1"
                                                title={t('Open in Azure DevOps')}
                                              >
                                                <ExternalLink className="w-3.5 h-3.5" />
                                              </a>
                                            )}
                                          </div>
                                        </div>
                                      ))}
                                  </React.Fragment>
                                );
                              })
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Standalone Cards (Tasks / Bugs / Tests without a PBI Parent) */}
                {hierarchyGroups.structuredStandalone.length > 0 && (
                  <div className="bg-canvas rounded-md shadow-level-2 overflow-hidden border border-hairline">
                    <div className="p-4 bg-canvas-soft border-b border-hairline flex items-center justify-between">
                      <div>
                        <div className="text-caption-mono uppercase text-mute">
                          {t('STANDALONE WORK ITEMS (NO PARENT PBI)')}
                        </div>
                        <h3 className="text-body-md-strong text-ink mt-0.5">
                          {t('Standalone cards without a parent PBI ({{count}})', {
                            count: hierarchyGroups.standaloneItems.length,
                          })}
                        </h3>
                      </div>
                    </div>
                    <div className="divide-y divide-hairline">
                      {hierarchyGroups.structuredStandalone
                        .map((item) => {
                          if (!qaReviewOnlyFilter) return item;
                          const matchingSubTests = (item.subTestCards || []).filter((tc) =>
                            isQaReviewCard(tc)
                          );
                          if (isQaReviewCard(item) || matchingSubTests.length > 0) {
                            return { ...item, subTestCards: matchingSubTests };
                          }
                          return null;
                        })
                        .filter(Boolean)
                        .map((item) => {
                        const hasSubTests =
                          item.subTestCards && item.subTestCards.length > 0;
                        const qaReviewSubCount = hasSubTests
                          ? item.subTestCards.filter((tc) => isQaReviewCard(tc)).length
                          : 0;
                        return (
                          <React.Fragment key={item.id}>
                            <div
                              onClick={() => handleSelectCard(item)}
                              className="px-4 sm:px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-canvas-soft/50 cursor-pointer text-body-sm"
                            >
                              <div className="flex items-start sm:items-center gap-2 min-w-0">
                                <WorkItemTypeBadge type={item.type} showFull />
                                <span className="font-mono text-caption text-mute shrink-0">
                                  #{item.id}
                                </span>
                                <span className="text-ink hover:text-link hover:underline line-clamp-2 sm:truncate font-medium">
                                  {item.title}
                                </span>
                                {hasSubTests && (
                                  <span className="px-2 py-0.5 rounded-full bg-violet-soft text-violet-deep border border-violet/30 text-[10px] font-mono shrink-0">
                                    +{item.subTestCards.length} Test Cards
                                    {qaReviewSubCount > 0 && (
                                      <span className="ml-1 text-warning-deep font-semibold">
                                        · {t('{{count}} QA Review', { count: qaReviewSubCount })}
                                      </span>
                                    )}
                                  </span>
                                )}
                              </div>
                              <div className="flex flex-wrap items-center gap-2 sm:gap-3 shrink-0">
                                <span className="text-caption text-body">
                                  {item.assignedTo?.name || 'Unassigned'}
                                </span>
                                <span className="font-mono text-caption text-mute">
                                  P:{formatNumber(item.plannedEffort)}h · A:
                                  {formatNumber(item.actualEffort)}h
                                </span>
                                <span
                                  className={`px-2.5 py-0.5 rounded-full text-caption ${getStateBadgeStyle(
                                    item.state
                                  )}`}
                                >
                                  {getDisplayStateLabel(item)}
                                </span>
                                {item.webUrl && (
                                  <a
                                    href={item.webUrl}
                                    target="_blank"
                                    rel="noreferrer"
                                    onClick={(e) => e.stopPropagation()}
                                    className="text-mute hover:text-link p-1"
                                    title={t('Open in Azure DevOps')}
                                  >
                                    <ExternalLink className="w-3.5 h-3.5" />
                                  </a>
                                )}
                              </div>
                            </div>
                            {hasSubTests &&
                              item.subTestCards.map((testCard) => (
                                <div
                                  key={testCard.id}
                                  onClick={() => handleSelectCard(testCard)}
                                  className="px-4 sm:px-5 py-2.5 pl-8 sm:pl-14 bg-violet-soft/15 border-l-2 border-l-violet flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-canvas cursor-pointer text-body-sm"
                                >
                                  <div className="flex items-start sm:items-center gap-2 min-w-0">
                                    <span className="text-violet font-mono text-caption shrink-0">
                                      ↳
                                    </span>
                                    <WorkItemTypeBadge
                                      type={testCard.type}
                                      showFull
                                    />
                                    <span className="font-mono text-caption text-mute shrink-0">
                                      #{testCard.id}
                                    </span>
                                    <span className="text-ink hover:text-link hover:underline line-clamp-2 sm:truncate">
                                      {testCard.title}
                                    </span>
                                  </div>
                                  <div className="flex flex-wrap items-center gap-2 sm:gap-3 shrink-0">
                                    <span className="text-caption text-body">
                                      {testCard.assignedTo?.name || 'Unassigned'}
                                    </span>
                                    <span className="font-mono text-caption text-mute">
                                      P:{formatNumber(testCard.plannedEffort)}h · A:
                                      {formatNumber(testCard.actualEffort)}h
                                    </span>
                                    <span
                                      className={`px-2.5 py-0.5 rounded-full text-caption ${getStateBadgeStyle(
                                        testCard.state
                                      )}`}
                                    >
                                      {getDisplayStateLabel(testCard)}
                                    </span>
                                    {testCard.webUrl && (
                                      <a
                                        href={testCard.webUrl}
                                        target="_blank"
                                        rel="noreferrer"
                                        onClick={(e) => e.stopPropagation()}
                                        className="text-mute hover:text-link p-1"
                                        title={t('Open in Azure DevOps')}
                                      >
                                        <ExternalLink className="w-3.5 h-3.5" />
                                      </a>
                                    )}
                                  </div>
                                </div>
                              ))}
                          </React.Fragment>
                        );
                      })}
                    </div>
                  </div>
                )}
              </section>
            )}

            {/* TAB: TEAM WORKLOAD (Added Bar Chart + Member Profile Modal trigger) */}
            {renderedTab === 'workload' && (
              <section className="space-y-4 sm:space-y-6">
                {/* Workload Bar Chart */}
                {analytics.assignees.length > 0 && (
                  <div className="bg-canvas rounded-md p-4 sm:p-6 shadow-level-3 border border-hairline">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
                      <div className="min-w-0">
                        <div className="text-caption-mono uppercase text-mute flex items-center gap-1.5">
                          <BarChart3 className="w-3.5 h-3.5 text-ink" />
                          {t('WORKLOAD vs CAPACITY')}
                        </div>
                        <h3 className="text-display-sm text-ink mt-0.5">
                          {t('Workload vs. Sprint Capacity')}
                        </h3>
                        <p className="text-caption text-mute mt-0.5">
                          {t('Tube outline = Full sprint capacity · Overflow above the outline is highlighted in red')}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-3 text-caption-mono">
                        <span className="inline-flex items-center gap-1.5">
                          <span className="w-3 h-3 bg-success" />
                          {t('Done')}
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <span className="w-3 h-3 bg-warning" />
                          {t('Remaining')}
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <span className="w-3 h-3 bg-error" />
                          {t('Over Capacity')}
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <span className="w-3 h-3 border-2 border-ink" />
                          {t('Capacity')}
                        </span>
                      </div>
                    </div>

                    {(() => {
                      // Count sprint working days (weekdays, respecting custom holidays)
                      let sprintWorkDays = 0;
                      const startD = currentIterationObj?.startDate
                        ? new Date(currentIterationObj.startDate)
                        : null;
                      const endD = currentIterationObj?.finishDate
                        ? new Date(currentIterationObj.finishDate)
                        : null;
                      if (startD && endD && !Number.isNaN(startD) && !Number.isNaN(endD)) {
                        const d = new Date(startD);
                        let guard = 0;
                        while (d <= endD && guard < 120) {
                          const key = d.toISOString().slice(0, 10);
                          const dow = d.getUTCDay();
                          const custom = customHolidaysMap[key];
                          const isHoliday =
                            Boolean(custom) || (custom !== false && (dow === 0 || dow === 6));
                          if (!isHoliday) sprintWorkDays++;
                          d.setUTCDate(d.getUTCDate() + 1);
                          guard++;
                        }
                      }
                      // Fallback if sprintWorkDays is 0 (e.g. CSV or missing sprint dates)
                      const effectiveWorkDays = sprintWorkDays > 0 ? sprintWorkDays : 10;
                      const capByName = new Map(
                        (sprintData.capacities || []).map((c) => [
                          c.name,
                          (c.capacityPerDay || customDailyHours || 6) * effectiveWorkDays,
                        ])
                      );
                      const rows = analytics.assignees.map((m) => {
                        const directCap = capByName.get(m.name);
                        const capacity =
                          directCap && directCap > 0
                            ? directCap
                            : effectiveWorkDays * (customDailyHours || 6); // Standard hours per working day
                        return {
                          member: m,
                          capacity,
                          planned: m.plannedEffort || 0,
                          done: m.doneEffort || 0,
                        };
                      });
                      const chartMax = Math.max(
                        1,
                        ...rows.map((r) => Math.max(r.capacity, r.planned))
                      );
                      const H = 220; // px chart height
                      const toPx = (h) => (h / chartMax) * H;

                      return (
                        <div className="overflow-x-auto pb-2">
                          <div
                            className="flex items-end gap-4 sm:gap-6 px-2 border-b border-hairline-strong min-w-max"
                            style={{ height: H + 28 }}
                          >
                            {rows.map(({ member, capacity, planned, done }) => {
                              const fill = capacity > 0 ? Math.min(planned, capacity) : planned;
                              const overflow = capacity > 0 ? Math.max(0, planned - capacity) : 0;
                              const doneInTube = Math.min(done, fill);
                              const pct = capacity > 0 ? Math.round((planned / capacity) * 100) : null;
                              return (
                                <div
                                  key={member.name}
                                  onClick={() => setSelectedProfileMember(member)}
                                  className="flex flex-col items-center justify-end h-full cursor-pointer group"
                                  title={`${member.name}\nPlanned ${formatNumber(planned)}h / Capacity ${formatNumber(capacity)}h\nDone ${formatNumber(done)}h`}
                                >
                                  <span
                                    className={`text-[11px] font-mono mb-1 ${
                                      overflow > 0 ? 'text-error-deep font-semibold' : 'text-body'
                                    }`}
                                  >
                                    {pct !== null ? (
                                      <AnimatedCounter value={pct} suffix="%" />
                                    ) : (
                                      <AnimatedCounter value={planned} suffix="h" />
                                    )}
                                  </span>
                                  <div className="relative w-10 sm:w-12" style={{ height: toPx(Math.max(capacity, planned)) }}>
                                    {/* Overflow (red) sits on top of the tube */}
                                    {overflow > 0 && (
                                      <div
                                        className="absolute left-0 right-0 bg-error animate-bar-y transition-all duration-700"
                                        style={{ bottom: toPx(capacity), height: toPx(overflow) }}
                                      />
                                    )}
                                    {/* Tube fill */}
                                    <div
                                      className="absolute left-0 right-0 bottom-0 bg-warning animate-bar-y transition-all duration-700"
                                      style={{ height: toPx(fill) }}
                                    />
                                    <div
                                      className="absolute left-0 right-0 bottom-0 bg-success animate-bar-y transition-all duration-700"
                                      style={{ height: toPx(doneInTube) }}
                                    />
                                    {/* Tube outline = capacity */}
                                    {capacity > 0 && (
                                      <div
                                        className="absolute left-0 right-0 bottom-0 border-2 border-ink group-hover:border-link pointer-events-none"
                                        style={{ height: toPx(capacity) }}
                                      />
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                          <div className="flex gap-4 sm:gap-6 px-2 pt-2 min-w-max">
                            {rows.map(({ member, capacity, planned }) => (
                              <div key={member.name} className="w-10 sm:w-12 text-center">
                                <div className="text-[10px] font-mono text-ink truncate" title={member.name}>
                                  {member.name.split(' ')[0]}
                                </div>
                                <div className="text-[9px] font-mono text-mute">
                                  {formatNumber(planned)}/{formatNumber(capacity)}h
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                )}

                {/* Member Cards Grid */}
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6">
                  {analytics.assignees.map((member) => {
                    const pct =
                      member.total > 0
                        ? Math.round((member.done / member.total) * 100)
                        : 0;
                    const typeCounts = { task: 0, bug: 0, test: 0, pbi: 0, other: 0 };
                    for (const it of member.items || []) {
                      const cat = getWorkItemTypeMeta(it.type).category;
                      if (typeCounts[cat] !== undefined) typeCounts[cat]++;
                      else typeCounts.other++;
                    }
                    return (
                      <div
                        key={member.name}
                        onClick={() => setSelectedProfileMember(member)}
                        className="bg-canvas rounded-md p-4 sm:p-6 shadow-level-3 hover:shadow-level-4 cursor-pointer transition-all flex flex-col justify-between group border border-hairline hover:border-ink/40"
                      >
                        <div>
                          <div className="flex items-center justify-between gap-3 mb-3">
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="w-10 h-10 rounded-full bg-primary text-on-primary flex items-center justify-center font-mono text-body-sm-strong shrink-0">
                                {member.name
                                  .split(' ')
                                  .map((n) => n[0])
                                  .slice(0, 2)
                                  .join('')
                                  .toUpperCase()}
                              </div>
                              <div className="min-w-0">
                                <div className="text-body-md-strong text-ink truncate group-hover:text-link transition-colors">
                                  {member.name}
                                </div>
                                <div className="text-caption-mono text-mute truncate">
                                  {member.email || t('Click to view profile & daily summary')}
                                </div>
                              </div>
                            </div>
                            <span className="px-2.5 py-0.5 rounded-full bg-success-soft border border-success/30 text-caption-mono text-success-deep shrink-0">
                              <AnimatedCounter value={pct} suffix="%" />
                            </span>
                          </div>

                          {/* Card Type Breakdown Pills */}
                          <div className="flex flex-wrap items-center gap-1.5 mb-3">
                            {typeCounts.task > 0 && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-xs bg-link-bg-soft text-link-deep border border-link/30 font-mono text-[11px] font-medium">
                                <span className="w-1.5 h-1.5 rounded-full bg-link" />
                                TASK {typeCounts.task}
                              </span>
                            )}
                            {typeCounts.bug > 0 && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-xs bg-error-soft text-error-deep border border-error/30 font-mono text-[11px] font-medium">
                                <span className="w-1.5 h-1.5 rounded-full bg-error" />
                                BUG {typeCounts.bug}
                              </span>
                            )}
                            {typeCounts.test > 0 && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-xs bg-violet-soft text-violet-deep border border-violet/30 font-mono text-[11px] font-medium">
                                <span className="w-1.5 h-1.5 rounded-full bg-violet" />
                                TEST {typeCounts.test}
                              </span>
                            )}
                            {typeCounts.pbi > 0 && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-xs bg-primary text-on-primary font-mono text-[11px] font-medium">
                                <span className="w-1.5 h-1.5 rounded-full bg-cyan" />
                                PBI {typeCounts.pbi}
                              </span>
                            )}
                          </div>

                          <div className="w-full h-2 bg-canvas-soft-2 rounded-full overflow-hidden mb-4">
                            <div className="w-full h-full flex animate-bar-x">
                              <div
                                style={{
                                  width: `${(member.done / member.total) * 100}%`,
                                }}
                                className="bg-success h-full transition-all duration-700"
                              />
                              <div
                                style={{
                                  width: `${(member.review / member.total) * 100}%`,
                                }}
                                className="bg-warning h-full transition-all duration-700"
                              />
                              <div
                                style={{
                                  width: `${((member.active - member.review) / member.total) * 100}%`,
                                }}
                                className="bg-link h-full transition-all duration-700"
                              />
                            </div>
                          </div>
                        </div>

                        <div className="space-y-3 pt-3 border-t border-hairline text-body-sm">
                          <div className="grid grid-cols-4 gap-1.5 text-center">
                            <div className="bg-canvas-soft rounded-sm p-1.5">
                              <div className="text-[10px] font-mono text-mute">
                                DONE
                              </div>
                              <div className="text-body-sm-strong text-success-deep font-mono">
                                <AnimatedCounter value={member.done} />
                              </div>
                            </div>
                            <div className="bg-canvas-soft rounded-sm p-1.5">
                              <div className="text-[10px] font-mono text-mute">
                                REVIEW
                              </div>
                              <div className="text-body-sm-strong text-warning-deep font-mono">
                                <AnimatedCounter value={member.review} />
                              </div>
                            </div>
                            <div className="bg-canvas-soft rounded-sm p-1.5">
                              <div className="text-[10px] font-mono text-mute">
                                PROG
                              </div>
                              <div className="text-body-sm-strong text-link-deep font-mono">
                                <AnimatedCounter value={member.active - member.review} />
                              </div>
                            </div>
                            <div className="bg-canvas-soft rounded-sm p-1.5">
                              <div className="text-[10px] font-mono text-mute">
                                TO DO
                              </div>
                              <div className="text-body-sm-strong text-body font-mono">
                                <AnimatedCounter value={member.todo} />
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center justify-between text-caption-mono text-body pt-1">
                            <span>
                              PLAN:{' '}
                              <strong className="text-ink">
                                {formatNumber(member.plannedEffort)}h
                              </strong>
                            </span>
                            <span>
                              DONE:{' '}
                              <strong className="text-success-deep">
                                {formatNumber(member.doneEffort)}h
                              </strong>
                            </span>
                            <span>
                              REM:{' '}
                              <strong className="text-warning-deep">
                                {formatNumber(member.remainingWork)}h
                              </strong>
                            </span>
                          </div>

                          <div className="pt-1 flex items-center justify-between gap-2">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedProfileMember(member);
                              }}
                              className="flex-1 h-8 px-2.5 rounded-sm bg-primary text-on-primary hover:bg-ink/90 text-caption-mono inline-flex items-center justify-center gap-1.5 transition-colors"
                            >
                              <User className="w-3.5 h-3.5" />
                              {t('Profile & Daily Log')}
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setAssigneeFilter(member.name);
                                handleTabChange('table');
                              }}
                              className="h-8 px-2.5 rounded-sm bg-canvas-soft hover:bg-canvas-soft-2 border border-hairline text-caption-mono text-body hover:text-ink"
                            >
                              {t('Cards Table')}
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {/* TAB: ALL CARDS DATA TABLE */}
            {renderedTab === 'table' && (
              <section className="bg-canvas rounded-md shadow-level-3 overflow-hidden">
                <div className="p-4 sm:p-6 border-b border-hairline space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <div className="text-caption-mono uppercase text-mute">
                        {t('AZURE BOARDS WORK ITEMS TABLE')}
                      </div>
                      <h2 className="text-display-sm text-ink mt-0.5">
                        {t('All Work Items')} (<AnimatedCounter value={filteredItems.length} /> {t('of')}{' '}
                        <AnimatedCounter value={analytics.total} />).
                      </h2>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {qaReviewCount > 0 && (
                        <button
                          type="button"
                          onClick={() => setQaReviewOnlyFilter((v) => !v)}
                          className={`h-8 px-3 rounded-sm border text-caption-mono inline-flex items-center gap-1.5 transition-colors ${
                            qaReviewOnlyFilter
                              ? 'bg-violet text-white border-violet font-medium'
                              : 'bg-violet-soft/60 hover:bg-violet-soft border-violet/30 text-violet-deep'
                          }`}
                        >
                          <Eye className="w-3.5 h-3.5" />
                          {t('QA Review')} (<AnimatedCounter value={qaReviewCount} />)
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setIncompleteOnlyFilter((v) => !v)}
                        className={`h-8 px-3 rounded-sm border text-caption-mono inline-flex items-center gap-1.5 transition-colors ${
                          incompleteOnlyFilter
                            ? 'bg-warning text-white border-warning font-medium'
                            : 'bg-canvas-soft hover:bg-canvas-soft-2 border-hairline text-warning-deep'
                        }`}
                      >
                        <AlertTriangle className="w-3.5 h-3.5" />
                        {t('Incomplete Cards')} (<AnimatedCounter value={analytics.incompleteCount} />)
                      </button>

                      {(typeFilter !== 'ALL' ||
                        stateFilter !== 'ALL' ||
                        assigneeFilter !== 'ALL' ||
                        incompleteOnlyFilter ||
                        qaReviewOnlyFilter ||
                        searchQuery) && (
                        <button
                          onClick={() => {
                            setTypeFilter('ALL');
                            setStateFilter('ALL');
                            setAssigneeFilter('ALL');
                            setIncompleteOnlyFilter(false);
                            setQaReviewOnlyFilter(false);
                            setSearchQuery('');
                          }}
                          className="h-8 px-3 rounded-sm bg-canvas-soft hover:bg-canvas-soft-2 border border-hairline text-caption-mono text-ink"
                        >
                          {t('Reset Filters ✕')}
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Quick Type Filter Pills */}
                  <div className="flex sm:flex-wrap items-center gap-2 overflow-x-auto no-scrollbar pb-1 sm:pb-0">
                    <button
                      onClick={() => setTypeFilter('ALL')}
                      className={`h-7 px-3 rounded-full text-caption-mono border transition-colors shrink-0 ${
                        typeFilter === 'ALL'
                          ? 'bg-primary text-on-primary border-ink font-medium'
                          : 'bg-canvas-soft text-body border-hairline hover:text-ink'
                      }`}
                    >
                      {t('All Types')} (<AnimatedCounter value={analytics.total} />)
                    </button>
                    {analytics.byType.map((t) => {
                      const active = typeFilter === t.type;
                      const meta = getWorkItemTypeMeta(t.type);
                      return (
                        <button
                          key={t.type}
                          onClick={() => setTypeFilter(active ? 'ALL' : t.type)}
                          className={`h-7 px-3 rounded-full text-caption-mono inline-flex items-center gap-1.5 border transition-colors shrink-0 ${
                            active
                              ? 'bg-primary text-on-primary border-ink font-medium'
                              : 'bg-canvas-soft text-body border-hairline hover:text-ink'
                          }`}
                        >
                          <span
                            className={`w-2 h-2 rounded-full ${meta.dotClass}`}
                          />
                          <span>
                            {meta.shortLabel} ({t.type})
                          </span>
                          <span
                            className={`px-1.5 py-0.2 rounded-full text-[10px] ${
                              active
                                ? 'bg-white/20 text-white'
                                : 'bg-canvas text-ink'
                            }`}
                          >
                            {t.total}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <div className="relative">
                      <Search className="w-4 h-4 text-mute absolute left-3 top-3" />
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder={t('Search ID, title, assignee...')}
                        className="w-full h-10 pl-9 pr-3 rounded-sm bg-canvas text-ink border border-hairline focus:border-ink focus:outline-none text-body-sm"
                      />
                    </div>

                    <CustomDropdown
                      value={typeFilter}
                      onChange={setTypeFilter}
                      options={[
                        { value: 'ALL', label: t('All Types') },
                        ...analytics.byType.map((row) => ({
                          value: row.type,
                          label: `${row.type} (${row.total})`,
                        })),
                      ]}
                      className="w-full"
                    />

                    <CustomDropdown
                      value={stateFilter}
                      onChange={setStateFilter}
                      options={[
                        { value: 'ALL', label: t('All States') },
                        ...analytics.byState.map((s) => ({
                          value: s.state,
                          label: `${s.state} (${s.count})`,
                        })),
                      ]}
                      className="w-full"
                    />

                    <CustomDropdown
                      value={assigneeFilter}
                      onChange={setAssigneeFilter}
                      options={[
                        { value: 'ALL', label: t('All Assignees') },
                        ...analytics.assignees.map((a) => ({
                          value: a.name,
                          label: `${a.name} (${a.total})`,
                        })),
                      ]}
                      className="w-full"
                    />
                  </div>
                </div>

                {/* Mobile Card List View (< md screens) */}
                <div className="md:hidden divide-y divide-hairline">
                  {filteredItems.map((item) => {
                    const incompleteReasons = getIncompleteReasons(item);
                    return (
                      <div
                        key={item.id}
                        className={`p-4 space-y-2.5 ${
                          item.delayStatus === 'overdue'
                            ? 'bg-error-soft/20'
                            : 'bg-canvas'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <WorkItemTypeBadge type={item.type} showFull />
                            <a
                              href={item.webUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="font-mono text-caption text-link hover:underline inline-flex items-center gap-1 shrink-0"
                            >
                              #{item.id}
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          </div>
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-caption shrink-0 ${getStateBadgeStyle(
                              item.state
                            )}`}
                          >
                            {getDisplayStateLabel(item)}
                          </span>
                        </div>

                        <div>
                          <div
                            onClick={() => handleSelectCard(item)}
                            className="text-body-sm-strong text-ink hover:text-link line-clamp-2 cursor-pointer"
                          >
                            {item.title}
                          </div>
                          {incompleteReasons.length > 0 && (
                            <div className="text-caption-mono text-warning-deep mt-1">
                              ⚠ {t('Incomplete: {{reasons}}', { reasons: incompleteReasons.join(', ') })}
                            </div>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-caption">
                          <div className="text-body">
                            <span className="text-mute">{t('Assignee:')} </span>
                            <span className="font-medium text-ink">
                              {item.assignedTo?.name || t('Unassigned')}
                            </span>
                          </div>
                          <DelayBadge item={item} />
                        </div>

                        <div className="flex items-center justify-between pt-2 border-t border-hairline/70 font-mono text-caption text-mute">
                          <span>
                            {formatDateShort(item.startDate)} →{' '}
                            {formatDateShort(item.dueDate)}
                          </span>
                          <span>
                            P:{' '}
                            <strong className="text-body">
                              {formatNumber(item.plannedEffort)}h
                            </strong>{' '}
                            · A:{' '}
                            <strong className="text-ink">
                              {formatNumber(item.actualEffort)}h
                            </strong>
                          </span>
                        </div>
                      </div>
                    );
                  })}
                  {filteredItems.length === 0 && (
                    <div className="py-12 px-4 text-center text-body-md text-mute">
                      {t('No work items match the current filters.')}
                    </div>
                  )}
                </div>

                {/* Tablet & Desktop Table View (md+ screens) */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full border-collapse">
                    <thead>
                      <tr className="bg-canvas-soft border-b border-hairline text-left">
                        <th className="py-2.5 px-3 text-caption-mono uppercase text-body">
                          ID
                        </th>
                        <th className="py-2.5 px-3 text-caption-mono uppercase text-body">
                          TYPE
                        </th>
                        <th className="py-2.5 px-3 text-caption-mono uppercase text-body">
                          TITLE
                        </th>
                        <th className="py-2.5 px-3 text-caption-mono uppercase text-body">
                          STATE
                        </th>
                        <th className="py-2.5 px-3 text-caption-mono uppercase text-body">
                          ASSIGNED TO
                        </th>
                        <th className="py-2.5 px-3 text-caption-mono uppercase text-body">
                          START → DUE DATE
                        </th>
                        <th className="py-2.5 px-3 text-caption-mono uppercase text-body">
                          STATUS / REVIEW / DELAY
                        </th>
                        <th className="py-2.5 px-3 text-caption-mono uppercase text-body text-right">
                          PLANNED
                        </th>
                        <th className="py-2.5 px-3 text-caption-mono uppercase text-body text-right">
                          ACTUAL
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-hairline text-body-sm">
                      {filteredItems.map((item) => {
                        const incompleteReasons = getIncompleteReasons(item);
                        return (
                          <tr
                            key={item.id}
                            className={`hover:bg-canvas-soft transition-colors ${
                              item.delayStatus === 'overdue'
                                ? 'bg-error-soft/20'
                                : ''
                            }`}
                          >
                            <td className="py-2.5 px-3 font-mono text-caption whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => handleSelectCard(item)}
                                className="text-link hover:underline font-mono text-caption font-medium"
                              >
                                #{item.id}
                              </button>
                            </td>
                            <td className="py-2.5 px-3 whitespace-nowrap">
                              <WorkItemTypeBadge type={item.type} showFull />
                            </td>
                            <td className="py-2.5 px-3 max-w-md">
                              <div
                                onClick={() => handleSelectCard(item)}
                                className="text-ink font-medium line-clamp-2 cursor-pointer hover:text-link"
                              >
                                {item.title}
                              </div>
                              <div className="flex flex-wrap items-center gap-2 mt-0.5">
                                {item.parentId && (
                                  <span className="text-caption-mono text-mute">
                                    Parent: #{item.parentId}
                                  </span>
                                )}
                                {incompleteReasons.length > 0 && (
                                  <span className="px-1.5 py-0.2 rounded-xs bg-warning-soft text-warning-deep text-[10px] font-mono">
                                    {t('Incomplete: {{reasons}}', { reasons: incompleteReasons.join(', ') })}
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="py-2.5 px-3 whitespace-nowrap">
                              <span
                                className={`px-2.5 py-0.5 rounded-full text-caption ${getStateBadgeStyle(
                                  item.state
                                )}`}
                              >
                                {getDisplayStateLabel(item)}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 whitespace-nowrap text-body">
                              {item.assignedTo?.name || (
                                <span className="text-warning-deep font-mono text-caption">
                                  Unassigned
                                </span>
                              )}
                            </td>
                            <td className="py-2.5 px-3 whitespace-nowrap font-mono text-caption text-mute">
                              {formatDateShort(item.startDate)} →{' '}
                              {formatDateShort(item.dueDate)}
                            </td>
                            <td className="py-2.5 px-3 whitespace-nowrap">
                              <DelayBadge item={item} />
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono text-body">
                              {formatNumber(item.plannedEffort)}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono text-ink font-medium">
                              {formatNumber(item.actualEffort)}
                            </td>
                          </tr>
                        );
                      })}
                      {filteredItems.length === 0 && (
                        <tr>
                          <td
                            colSpan={9}
                            className="py-12 text-center text-body-md text-mute"
                          >
                            {t('No work items match the current filters.')}
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
            )}

            {/* TAB: REPORT & SPRINT COMPARE (Sub-tabs keeping both original structures intact) */}
            {renderedTab === 'report' && (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
                  <SlidingTabs
                    tabs={reportSubTabs}
                    activeId={reportSubTab}
                    onChange={setReportSubTab}
                    className="inline-flex items-center gap-1 bg-canvas p-1 rounded-pill-sm border border-hairline shadow-level-1"
                    tabClassName="px-4 py-1.5 text-body-sm"
                  />
                  <span className="text-caption-mono text-mute">
                    {reportSubTab === 'summary'
                      ? t('Sprint summary, burndown chart, and report exports')
                      : t('Compare progress, effort, and individual performance across two sprints')}
                  </span>
                </div>

                {reportSubTab === 'summary' ? (
                  <SprintReportView
                    config={config}
                    selectedTeam={selectedTeamLabel}
                    currentIterationObj={currentIterationObj}
                    compareIterationObj={compareIterationObj}
                    selectedIterationPath={selectedIterationPath}
                    compareIterationPath={compareIterationPath}
                    analytics={analytics}
                    compareQuickStats={compareQuickStats}
                    items={sprintData.items}
                    teamDaysOff={sprintData.teamDaysOff}
                    compareSprintData={compareSprintData}
                    onExportCsv={handleExportCsv}
                  />
                ) : (
                  <SprintCompareView
                    iterations={iterations}
                    primaryIterationPath={selectedIterationPath}
                    onChangePrimaryIteration={setSelectedIterationPath}
                    compareIterationPath={compareIterationPath}
                    onChangeCompareIteration={setCompareIterationPath}
                    primaryData={sprintData}
                    compareData={compareSprintData}
                    loadingCompare={loadingCompare}
                  />
                )}
              </div>
            )}

            {/* TAB: CARD STUDIO (FigJam -> AI PBI/Sub-tasks Planner, Code Login + AI Consent Only) */}
            {renderedTab === 'card-studio' && canUseCardStudio && (
              <CardStudioView
                config={config}
                selectedTeams={selectedTeams}
                currentIterationObj={currentIterationObj}
                sprintItems={sprintData.items}
                pastSprintItems={compareSprintData.items}
              />
            )}
          </>
        )}
      </main>

      {/* Member Profile Modal */}
      {selectedProfileMember && (
        <MemberProfileModal
          member={selectedProfileMember}
          iteration={currentIterationObj}
          capacities={sprintData.capacities}
          teamDaysOff={sprintData.teamDaysOff}
          customHolidaysMap={customHolidaysMap}
          onClose={() => setSelectedProfileMember(null)}
        />
      )}

      {/* Card Detail Modal */}
      {selectedCardDetail && (
        <CardDetailModal
          item={selectedCardDetail}
          onClose={() => setSelectedCardDetail(null)}
        />
      )}

      {/* Config & Holiday Calendar Modal */}
      {showConfigModal && (
        <ConfigModal
          isOpen={true}
          customHolidaysMap={customHolidaysMap}
          onToggleHolidayDate={handleToggleHolidayDate}
          onImportHolidays={handleImportHolidays}
          onResetCustomHolidays={handleResetCustomHolidays}
          defaultHoursPerDay={customDailyHours}
          onChangeDefaultHours={handleChangeDefaultHours}
          onClose={() => setShowConfigModal(false)}
        />
      )}

      {/* Floating AI Chatbot with Full Workspace & All Iteration Context */}
      <AIChatBot
        config={config}
        selectedTeams={selectedTeams}
        allTeams={teams}
        iteration={currentIterationObj}
        allIterations={iterations}
        analytics={analytics}
        items={sprintData.items}
        allSprintItems={
          session?.mode === 'csv'
            ? session?.csvData?.items || sprintData.items
            : allWorkspaceItems.length > 0
            ? allWorkspaceItems
            : sprintData.items
        }
        capacities={sprintData.capacities}
        pullRequests={workspacePullRequests}
        onSelectCard={handleSelectCard}
        onOpen={handleAiChatOpen}
        onConsentChange={setAiConsentAccepted}
      />

      {/* Footer */}
      <footer className="bg-canvas border-t border-hairline py-6 sm:py-8 px-4 sm:px-6 mt-10 sm:mt-16 pb-20 sm:pb-8 print:hidden">
        <div className="max-w-page mx-auto flex flex-col sm:flex-row items-center justify-between gap-3 sm:gap-4 text-body-sm text-body text-center sm:text-left">
          <div className="flex items-center gap-2.5">
            <img
              src={logoImg}
              alt="MeowSprint Logo"
              className="w-6 h-6 object-contain rounded-full select-none"
            />
            <span className="font-mono text-caption text-ink font-medium">
              MeowSprint · {config.project}
            </span>
            <span className="px-2 py-0.5 rounded-full bg-link-bg-soft/70 text-link-deep text-caption-mono font-semibold border border-link/30">
              Beta 1.3
            </span>
          </div>
          <div className="text-caption-mono text-mute">
            {session.mode === 'csv'
              ? 'CSV OFFLINE WORKSPACE'
              : `CONNECTED TO ${config.org} / ${config.project} · REST API v7.1`}
          </div>
        </div>
      </footer>
    </div>
  );
}
