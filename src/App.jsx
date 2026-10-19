import React, { useState, useEffect, useMemo, useCallback } from 'react';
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
  Download,
  AlertCircle,
  Calendar,
  ArrowUpRight,
  ArrowLeftRight,
  LogOut,
} from 'lucide-react';
import TeamScheduleView, {
  DelayBadge,
  WorkItemTypeBadge,
  getWorkItemTypeMeta,
} from './components/TeamScheduleView.jsx';
import SprintCompareView from './components/SprintCompareView.jsx';
import SprintReportView from './components/SprintReportView.jsx';
import PullRequestsView from './components/PullRequestsView.jsx';
import LoginView from './components/LoginView.jsx';
import SlidingTabs from './components/SlidingTabs.jsx';
import {
  loadActiveSession,
  clearActiveSession,
  apiFetch,
  copyTextToClipboard,
} from './utils/auth.js';
import logoImg from './img/Logo.png';
import iconDarkOff from './icon/icon-dark-off.png';
import iconDarkOn from './icon/icon-dark-on.png';

const DONE_STATES = new Set(['Done', 'Closed', 'Resolved', 'Completed']);
const ACTIVE_STATES = new Set([
  'In Progress',
  'Active',
  'Code Review',
  'Committed',
  'Ready for Test',
  'Testing',
  'In Review',
]);

function getStateCategory(state) {
  if (!state) return 'todo';
  if (DONE_STATES.has(state)) return 'done';
  if (ACTIVE_STATES.has(state)) return 'active';
  if (state === 'Removed') return 'removed';
  return 'todo';
}

function getStateBadgeStyle(state) {
  const cat = getStateCategory(state);
  if (cat === 'done') {
    return 'bg-link-bg-soft text-link-deep border border-link/20';
  }
  if (state === 'Code Review' || state === 'In Review') {
    return 'bg-violet-soft text-violet-deep border border-violet/20';
  }
  if (cat === 'active') {
    return 'bg-warning-soft text-warning-deep border border-warning/25';
  }
  if (cat === 'removed') {
    return 'bg-error-soft text-error-deep border border-error/20';
  }
  return 'bg-canvas-soft-2 text-body border border-hairline';
}

function getTypeBadgeStyle(type) {
  return getWorkItemTypeMeta(type).badgeClass;
}

function formatDateShort(dateStr) {
  if (!dateStr) return '—';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('th-TH', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function formatNumber(n) {
  if (!n && n !== 0) return '0';
  return Number.isInteger(n) ? String(n) : n.toFixed(1).replace(/\.0$/, '');
}

export default function App() {
  const [session, setSession] = useState(() => loadActiveSession());
  const [config, setConfig] = useState(() => {
    const active = loadActiveSession();
    return {
      org: active?.org || '',
      project: active?.project || '',
    };
  });
  const [teams, setTeams] = useState([]);
  const [selectedTeam, setSelectedTeam] = useState(
    () => localStorage.getItem('ado_selected_team') || ''
  );
  const [iterations, setIterations] = useState([]);
  const [selectedIterationPath, setSelectedIterationPath] = useState('');
  const [compareIterationPath, setCompareIterationPath] = useState('');
  const [filterByTeamArea, setFilterByTeamArea] = useState(true);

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
  const [loadingCompare, setLoadingCompare] = useState(false);
  const [error, setError] = useState(null);

  // UI View & Filter states
  // 'overview' | 'schedule' | 'prs' | 'compare' | 'hierarchy' | 'workload' | 'table' | 'report'
  const [activeTab, setActiveTab] = useState('overview');
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [stateFilter, setStateFilter] = useState('ALL');
  const [assigneeFilter, setAssigneeFilter] = useState('ALL');
  const [expandedPbis, setExpandedPbis] = useState(() => new Set());
  const [copiedReport, setCopiedReport] = useState(false);

  // Manual Dark Mode state (persisted in localStorage, decoupled from browser)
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

  const toggleDarkMode = useCallback(() => {
    setIsDarkMode((prev) => !prev);
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (isDarkMode) {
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
  }, [isDarkMode]);

  // Dynamically update browser tab title based on MeowSprint & active Project
  useEffect(() => {
    if (session && config.project) {
      document.title = `MeowSprint · ${config.project}`;
    } else {
      document.title = 'MeowSprint';
    }
  }, [session, config.project]);

  const handleLogout = useCallback(() => {
    clearActiveSession();
    try {
      localStorage.clear();
      sessionStorage.clear();
    } catch {
      // ignore
    }
    setIsDarkMode(false);
    document.documentElement.classList.remove('dark');
    document.documentElement.setAttribute('data-theme', 'light');

    setSession(null);
    setTeams([]);
    setIterations([]);
    setSelectedIterationPath('');
    setCompareIterationPath('');
    setError(null);
  }, []);

  // 1. Load config & teams when session is active
  useEffect(() => {
    if (!session) return;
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
        if (list.length > 0 && !list.some((t) => t.name === selectedTeam)) {
          setSelectedTeam(list[0].name);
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

  // 2. Load iterations when team or session changes
  useEffect(() => {
    if (!session || !selectedTeam) return;
    localStorage.setItem('ado_selected_team', selectedTeam);
    let cancelled = false;

    async function loadTeamIterations() {
      setLoadingIterations(true);
      setError(null);
      try {
        const data = await apiFetch(
          `/api/iterations?team=${encodeURIComponent(selectedTeam)}`
        );
        if (cancelled) return;

        const list = [...(data.iterations || [])].reverse(); // newest first
        setIterations(list);

        const currentIdx = list.findIndex((i) => i.timeFrame === 'current');
        const primaryIter = currentIdx >= 0 ? list[currentIdx] : list[0];
        // Pick the previous sprint right after currentIdx as default compare sprint
        const prevIter =
          currentIdx >= 0 && list[currentIdx + 1]
            ? list[currentIdx + 1]
            : list[1] || list[0];

        if (primaryIter) {
          setSelectedIterationPath(primaryIter.path);
          setCompareIterationPath(prevIter ? prevIter.path : primaryIter.path);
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
  }, [session, selectedTeam]);

  const currentIterationObj = useMemo(
    () => iterations.find((i) => i.path === selectedIterationPath) || null,
    [iterations, selectedIterationPath]
  );

  const compareIterationObj = useMemo(
    () => iterations.find((i) => i.path === compareIterationPath) || null,
    [iterations, compareIterationPath]
  );

  // 3. Load primary sprint work items + capacities
  const fetchSprintItems = useCallback(async () => {
    if (!session || !selectedIterationPath) return;
    setLoadingItems(true);
    setError(null);
    try {
      const iterObj = iterations.find((i) => i.path === selectedIterationPath);
      const params = new URLSearchParams({
        team: selectedTeam,
        iterationPath: selectedIterationPath,
        iterationId: iterObj?.id || '',
        filterByTeamArea: String(filterByTeamArea),
      });
      const data = await apiFetch(`/api/sprint-items?${params.toString()}`);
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

      // Keep PBIs collapsed by default in Overview
      setExpandedPbis(new Set());
    } catch (err) {
      setError(err.message);
    } finally {
      setLoadingItems(false);
    }
  }, [session, selectedTeam, selectedIterationPath, filterByTeamArea, iterations]);

  useEffect(() => {
    fetchSprintItems();
  }, [fetchSprintItems]);

  // 4. Load comparison sprint work items + capacities
  const fetchCompareSprintItems = useCallback(async () => {
    if (!session || !compareIterationPath) return;
    setLoadingCompare(true);
    try {
      const iterObj = iterations.find((i) => i.path === compareIterationPath);
      const params = new URLSearchParams({
        team: selectedTeam,
        iterationPath: compareIterationPath,
        iterationId: iterObj?.id || '',
        filterByTeamArea: String(filterByTeamArea),
      });
      const data = await apiFetch(`/api/sprint-items?${params.toString()}`);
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
      setLoadingCompare(false);
    }
  }, [session, selectedTeam, compareIterationPath, filterByTeamArea, iterations]);

  useEffect(() => {
    fetchCompareSprintItems();
  }, [fetchCompareSprintItems]);

  // Derived metrics & analytics
  const analytics = useMemo(() => {
    const items = sprintData.items || [];
    const total = items.length;
    let doneCount = 0;
    let activeCount = 0;
    let todoCount = 0;

    let plannedEffort = 0;
    let donePlannedEffort = 0;
    let actualEffort = 0;
    let remainingWork = 0;

    const byType = {};
    const byState = {};
    const byAssigneeMap = new Map();

    for (const item of items) {
      const cat = getStateCategory(item.state);
      if (cat === 'done') doneCount++;
      else if (cat === 'active') activeCount++;
      else todoCount++;

      plannedEffort += item.plannedEffort || 0;
      if (cat === 'done') {
        donePlannedEffort += item.plannedEffort || 0;
      }
      actualEffort += item.actualEffort || 0;
      remainingWork += item.remainingWork || 0;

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
      byType[item.type].plannedEffort += item.plannedEffort || 0;
      byType[item.type].actualEffort += item.actualEffort || 0;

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
          todo: 0,
          plannedEffort: 0,
          actualEffort: 0,
          remainingWork: 0,
          items: [],
        });
      }
      const member = byAssigneeMap.get(assigneeKey);
      member.total++;
      if (cat === 'done') member.done++;
      else if (cat === 'active') member.active++;
      else member.todo++;
      member.plannedEffort += item.plannedEffort || 0;
      member.actualEffort += item.actualEffort || 0;
      member.remainingWork += item.remainingWork || 0;
      member.items.push(item);
    }

    const completionRate = total > 0 ? Math.round((doneCount / total) * 100) : 0;
    const effortCompletionRate =
      plannedEffort > 0
        ? Math.round((donePlannedEffort / plannedEffort) * 100)
        : completionRate;

    const pbiItems = items.filter((i) => i.type === 'Product Backlog Item');
    const pbiDone = pbiItems.filter(
      (i) => getStateCategory(i.state) === 'done'
    ).length;

    const bugItems = items.filter((i) => i.type === 'Bug');
    const bugDone = bugItems.filter(
      (i) => getStateCategory(i.state) === 'done'
    ).length;

    const testItems = items.filter((i) => i.type?.includes('Test Scenario'));
    const testDone = testItems.filter(
      (i) => getStateCategory(i.state) === 'done'
    ).length;

    const assignees = Array.from(byAssigneeMap.values()).sort((a, b) => {
      if (a.name === 'Unassigned') return 1;
      if (b.name === 'Unassigned') return -1;
      return b.total - a.total;
    });

    return {
      total,
      doneCount,
      activeCount,
      todoCount,
      completionRate,
      plannedEffort,
      donePlannedEffort,
      actualEffort,
      remainingWork,
      effortCompletionRate,
      pbiTotal: pbiItems.length,
      pbiDone,
      bugTotal: bugItems.length,
      bugDone,
      testTotal: testItems.length,
      testDone,
      byType: Object.values(byType).sort((a, b) => b.total - a.total),
      byState: Object.entries(byState)
        .map(([state, count]) => ({ state, count }))
        .sort((a, b) => b.count - a.count),
      assignees,
    };
  }, [sprintData.items]);

  // Quick summary of Compare Sprint for the Hero / Overview banner
  const compareQuickStats = useMemo(() => {
    const items = compareSprintData.items || [];
    const total = items.length;
    const done = items.filter((i) => getStateCategory(i.state) === 'done').length;
    const pct = total > 0 ? Math.round((done / total) * 100) : 0;
    const planned = items.reduce((s, i) => s + (i.plannedEffort || 0), 0);
    const actual = items.reduce((s, i) => s + (i.actualEffort || 0), 0);
    return { total, done, pct, planned, actual };
  }, [compareSprintData.items]);

  // Hierarchy tree (PBIs / Parents -> Children)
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

    for (const item of items) {
      if (isParentType(item.type)) {
        parentMap.set(Number(item.id), { ...item, isExternal: false });
        parentMap.set(String(item.id), { ...item, isExternal: false });
      }
    }
    for (const ext of extParents) {
      if (!parentMap.has(Number(ext.id))) {
        parentMap.set(Number(ext.id), { ...ext, isExternal: true });
        parentMap.set(String(ext.id), { ...ext, isExternal: true });
      }
    }

    // Also index any item in sprint or external parents that is referenced as a parent
    for (const item of items) {
      const pid = item.parentId ? Number(item.parentId) : null;
      if (pid && !parentMap.has(pid)) {
        const foundInSprint = items.find((x) => Number(x.id) === pid);
        const foundInExt = extParents.find((x) => Number(x.id) === pid);
        const pObj = foundInSprint || foundInExt || {
          id: pid,
          title: `PBI #${pid}`,
          type: 'Product Backlog Item',
          state: 'Active',
          isExternal: true,
          webUrl: item.webUrl ? item.webUrl.replace(/\d+$/, String(pid)) : null,
        };
        parentMap.set(pid, pObj);
        parentMap.set(String(pid), pObj);
      }
    }

    for (const item of items) {
      const iid = Number(item.id);
      if (parentMap.has(iid) && !item.isExternal) {
        if (!childItemsByParent.has(iid)) {
          childItemsByParent.set(iid, []);
        }
        continue;
      }

      const pid = item.parentId ? Number(item.parentId) : null;
      if (pid) {
        if (!childItemsByParent.has(pid)) {
          childItemsByParent.set(pid, []);
        }
        childItemsByParent.get(pid).push(item);
      } else {
        standaloneItems.push(item);
      }
    }

    const groups = [];
    for (const [pid, parent] of parentMap.entries()) {
      const children = childItemsByParent.get(pid) || [];
      if (parent.isExternal && children.length === 0) continue;

      const childDone = children.filter(
        (c) => getStateCategory(c.state) === 'done'
      ).length;
      const childPlanned = children.reduce(
        (acc, c) => acc + (c.plannedEffort || 0),
        0
      );
      const childActual = children.reduce(
        (acc, c) => acc + (c.actualEffort || 0),
        0
      );
      const progress =
        children.length > 0
          ? Math.round((childDone / children.length) * 100)
          : getStateCategory(parent.state) === 'done'
          ? 100
          : 0;

      groups.push({
        parent,
        children,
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
      return b.children.length - a.children.length;
    });

    return { groups, standaloneItems };
  }, [sprintData.items, sprintData.externalParents]);

  // Filtered items for Table & Search
  const filteredItems = useMemo(() => {
    return (sprintData.items || []).filter((item) => {
      if (typeFilter !== 'ALL' && item.type !== typeFilter) return false;
      if (stateFilter !== 'ALL' && item.state !== stateFilter) return false;
      if (assigneeFilter !== 'ALL') {
        const name = item.assignedTo?.name || 'Unassigned';
        if (name !== assigneeFilter) return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchId = String(item.id).includes(q);
        const matchTitle = item.title.toLowerCase().includes(q);
        const matchAssignee = (item.assignedTo?.name || '')
          .toLowerCase()
          .includes(q);
        const matchTag = item.tags.some((t) => t.toLowerCase().includes(q));
        if (!matchId && !matchTitle && !matchAssignee && !matchTag)
          return false;
      }
      return true;
    });
  }, [
    sprintData.items,
    typeFilter,
    stateFilter,
    assigneeFilter,
    searchQuery,
  ]);

  // Auto-generated Markdown Sprint Summary Report (including comparison!)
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
      `# สรุปผลงาน Sprint: ${sprintName} — Team ${selectedTeam}`,
      `> **Project:** ${config.project} (${config.org})`,
      `> **Iteration Path:** \`${selectedIterationPath}\``,
      `> **ระยะเวลา Sprint:** ${startStr} – ${endStr}`,
      '',
      `## 1. ภาพรวมความสำเร็จ (Sprint Metrics & Comparison vs ${compareName})`,
      `- **การ์ดทั้งหมด (Total Work Items):** ${analytics.total} รายการ (เทียบกับ ${compareName}: ${compareQuickStats.total} รายการ)`,
      `- **ดำเนินการเสร็จสิ้น (Completed):** ${analytics.doneCount} รายการ (${analytics.completionRate}%) vs ${compareName}: ${compareQuickStats.done} รายการ (${compareQuickStats.pct}%)`,
      `- **กำลังดำเนินการ (In Progress / Review):** ${analytics.activeCount} รายการ`,
      `- **รอดำเนินการ (To Do / New):** ${analytics.todoCount} รายการ`,
      `- **Effort รวม (Planned / Actual / Remaining):** Planned ${formatNumber(analytics.plannedEffort)} hrs · Actual ${formatNumber(analytics.actualEffort)} hrs · Remaining ${formatNumber(analytics.remainingWork)} hrs (เทียบกับ ${compareName}: Planned ${formatNumber(compareQuickStats.planned)} hrs / Actual ${formatNumber(compareQuickStats.actual)} hrs)`,
      '',
      `## 2. สัดส่วนแยกตามประเภทการ์ด (Work Item Types)`,
      ...analytics.byType.map(
        (t) =>
          `- **${t.type}:** เสร็จ ${t.done}/${t.total} ใบ (Planned: ${formatNumber(t.plannedEffort)} · Actual: ${formatNumber(t.actualEffort)})`
      ),
      '',
      `## 3. Product Backlog Items ที่ส่งมอบสำเร็จ (${completedPbis.length}/${pbis.length})`,
      ...(completedPbis.length > 0
        ? completedPbis.map(
            (p) =>
              `- [x] **#${p.id}** ${p.title} _(${p.state}${p.pbiValidatorStatus ? ` · Validator: ${p.pbiValidatorStatus}` : ''})_`
          )
        : ['- _(ยังไม่มี PBI ที่สถานะ Done ใน Sprint นี้)_']),
      '',
    ];

    if (pendingPbis.length > 0) {
      lines.push(
        `## 4. Product Backlog Items ที่อยู่ระหว่างดำเนินการ / Carry-over (${pendingPbis.length})`,
        ...pendingPbis.map(
          (p) => `- [ ] **#${p.id}** ${p.title} — **สถานะ:** \`${p.state}\``
        ),
        ''
      );
    }

    lines.push(
      `## 5. สรุปภาระงานรายบุคคล (Team Workload)`,
      `| สมาชิก (Assignee) | ทั้งหมด | เสร็จสิ้น (Done) | กำลังทำ | ค้าง | Planned Effort | Actual Effort |`,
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
    selectedTeam,
    config,
    sprintData.items,
    analytics,
    compareQuickStats,
  ]);

  const handleCopyReport = async () => {
    const ok = await copyTextToClipboard(markdownReport);
    if (ok) {
      setCopiedReport(true);
      setTimeout(() => setCopiedReport(false), 2200);
    }
  };

  const handleExportCsv = () => {
    const headers = [
      'ID',
      'Type',
      'State',
      'Title',
      'AssignedTo',
      'PlannedEffort',
      'ActualEffort',
      'RemainingWork',
      'StartDate',
      'FinishDate',
      'ParentID',
      'AreaPath',
      'IterationPath',
      'URL',
    ];
    const escapeCsv = (val) => {
      const str = String(val ?? '');
      if (str.includes(',') || str.includes('"') || str.includes('\n')) {
        return `"${str.replace(/"/g, '""')}"`;
      }
      return str;
    };
    const rows = filteredItems.map((it) =>
      [
        it.id,
        it.type,
        it.state,
        it.title,
        it.assignedTo?.name || 'Unassigned',
        it.plannedEffort,
        it.actualEffort,
        it.remainingWork,
        it.startDate || '',
        it.finishDate || '',
        it.parentId || '',
        it.areaPath,
        it.iterationPath,
        it.webUrl,
      ]
        .map(escapeCsv)
        .join(',')
    );
    const csvContent = '\uFEFF' + [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sprint-summary-${selectedTeam}-${(currentIterationObj?.name || 'sprint').replace(/\s+/g, '_')}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const toggleExpandPbi = (id) => {
    setExpandedPbis((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const overviewPbiGroups = useMemo(
    () => hierarchyGroups.groups.slice(0, 6),
    [hierarchyGroups.groups]
  );

  const isAllOverviewPbisExpanded = useMemo(
    () =>
      overviewPbiGroups.length > 0 &&
      overviewPbiGroups.every((g) => expandedPbis.has(g.parent.id)),
    [overviewPbiGroups, expandedPbis]
  );

  const toggleAllOverviewPbisSwitch = () => {
    if (isAllOverviewPbisExpanded) {
      setExpandedPbis((prev) => {
        const next = new Set(prev);
        for (const g of overviewPbiGroups) next.delete(g.parent.id);
        return next;
      });
    } else {
      setExpandedPbis((prev) => {
        const next = new Set(prev);
        for (const g of overviewPbiGroups) next.add(g.parent.id);
        return next;
      });
    }
  };

  const isAllHierarchyPbisExpanded = useMemo(
    () =>
      hierarchyGroups.groups.length > 0 &&
      hierarchyGroups.groups.every((g) => expandedPbis.has(g.parent.id)),
    [hierarchyGroups.groups, expandedPbis]
  );

  const toggleAllHierarchyPbisSwitch = () => {
    if (isAllHierarchyPbisExpanded) {
      setExpandedPbis(new Set());
    } else {
      setExpandedPbis(new Set(hierarchyGroups.groups.map((g) => g.parent.id)));
    }
  };

  const navTabs = [
    { id: 'overview', label: 'Overview' },
    { id: 'schedule', label: 'Team Schedule' },
    { id: 'prs', label: 'Pull Requests' },
    { id: 'compare', label: 'Sprint Compare' },
    { id: 'hierarchy', label: `PBIs (${hierarchyGroups.groups.length})` },
    { id: 'workload', label: `Workload (${analytics.assignees.length})` },
    { id: 'table', label: `All Cards (${analytics.total})` },
    { id: 'report', label: 'Report' },
  ];

  if (!session) {
    return (
      <LoginView
        onLoginSuccess={(newSession, initialTeams) => {
          setConfig({ org: newSession.org, project: newSession.project });
          if (initialTeams && initialTeams.length > 0) {
            setTeams(initialTeams);
            if (!initialTeams.some((t) => t.name === selectedTeam)) {
              setSelectedTeam(initialTeams[0].name);
            }
          }
          setSession(newSession);
        }}
      />
    );
  }

  return (
    <div className="min-h-screen bg-canvas-soft text-ink flex flex-col">
      {/* Sticky Top Nav-Bar + Mobile/Tablet Scrollable Tab Strip (hidden in print/PDF) */}
      <header className="sticky top-0 z-30 bg-canvas/95 backdrop-blur-md border-b border-hairline print:hidden">
        <div className="h-14 sm:h-16 px-3.5 sm:px-6 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <img
              src={logoImg}
              alt="MeowSprint Logo"
              className="w-8 h-8 sm:w-9 sm:h-9 object-contain rounded-full select-none shrink-0"
            />
            <span className="text-hairline-strong font-light text-lg shrink-0">/</span>
            <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
              <span className="text-body-sm-strong text-ink truncate max-w-[115px] xs:max-w-[160px] sm:max-w-none">
                {config.project}
              </span>
              <span className="hidden sm:inline-flex items-center px-2 py-0.5 rounded-full bg-canvas-soft border border-hairline text-caption-mono text-body truncate max-w-[140px] md:max-w-none">
                {selectedTeam}
              </span>
              {currentIterationObj && (
                <span className="hidden md:inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-link-bg-soft/60 text-link-deep text-caption-mono shrink-0">
                  <span className="w-1.5 h-1.5 rounded-full bg-link animate-pulse" />
                  {currentIterationObj.name}
                </span>
              )}
            </div>
          </div>

          {/* Center Nav Tabs (tab-ghost pills on xl+) */}
          <SlidingTabs
            tabs={navTabs}
            activeId={activeTab}
            onChange={setActiveTab}
            className="hidden xl:flex items-center gap-1 bg-canvas-soft p-1 rounded-pill-sm border border-hairline"
            tabClassName="px-3.5 py-1.5 text-body-sm"
          />

          {/* Right Nav CTAs */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              onClick={() => {
                fetchSprintItems();
                fetchCompareSprintItems();
              }}
              disabled={loadingItems}
              title="Refresh data from Azure Boards"
              className="h-8 sm:h-7 px-2.5 rounded-sm bg-canvas text-ink border border-hairline hover:border-hairline-strong text-body-sm-strong inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${loadingItems ? 'animate-spin text-link' : ''}`}
              />
              <span className="hidden sm:inline">Sync</span>
            </button>

            <button
              onClick={handleExportCsv}
              disabled={filteredItems.length === 0}
              className="h-8 sm:h-7 px-2.5 rounded-sm bg-canvas text-ink border border-hairline hover:border-hairline-strong text-body-sm-strong inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">CSV</span>
            </button>

            <button
              onClick={handleLogout}
              title={`ออกจากระบบ / เปลี่ยน Organization หรือ Token (${config.org}/${config.project})`}
              className="h-8 sm:h-7 px-2.5 rounded-sm bg-primary text-on-primary hover:bg-ink/90 text-body-sm-strong inline-flex items-center gap-1.5 transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Logout</span>
            </button>
          </div>
        </div>

        {/* Sticky Mobile & Tablet Tab Bar (< xl screens) */}
        <SlidingTabs
          tabs={navTabs}
          activeId={activeTab}
          onChange={setActiveTab}
          className="flex xl:hidden items-center gap-1.5 overflow-x-auto no-scrollbar px-3.5 sm:px-6 py-2 border-t border-hairline bg-canvas-soft/80"
          tabClassName="px-3 py-1.5 text-caption sm:text-body-sm border border-hairline"
        />
      </header>

      {/* Hero Band with Multi-Stop Mesh Gradient Backdrop (hidden in print) */}
      <section className="relative bg-canvas border-b border-hairline overflow-hidden print:hidden">
        <div className="absolute inset-0 vercel-hero-mesh pointer-events-none" />
        <div className="absolute inset-0 vercel-grid-lines pointer-events-none" />

        <div className="relative max-w-page mx-auto px-4 sm:px-6 pt-6 sm:pt-10 pb-6 sm:pb-8">
          {/* Announcement Banner Pill */}
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-canvas-soft border border-hairline mb-3 sm:mb-4 shadow-level-1 max-w-full">
            <span className="w-2 h-2 rounded-full bg-link shrink-0" />
            <span className="text-caption-mono uppercase tracking-wider text-body truncate">
              MEOWSPRINT · {config.org} / {config.project}
            </span>
          </div>

          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 sm:gap-6">
            <div className="max-w-2xl">
              <h1 className="text-display-lg sm:text-display-xl text-ink mb-2 break-words">
                MeowSprint · {config.project}.
              </h1>
              <p className="text-body-sm sm:text-body-lg text-body">
                สรุปภาพรวมการ์ดงาน ตารางเวลาทีม (Capacity & Leave), Pull Requests และเปรียบเทียบผลงานระหว่าง Sprint ของโปรเจกต์{' '}
                <span className="text-ink font-medium">{config.project}</span>
              </p>
            </div>

            {/* Sprint Dates & Timeframe Status Pill */}
            {currentIterationObj && (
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
                        ? 'bg-link-bg-soft text-link-deep font-medium'
                        : currentIterationObj.timeFrame === 'past'
                        ? 'bg-canvas-soft-2 text-body'
                        : 'bg-violet-soft text-violet-deep'
                    }`}
                  >
                    {currentIterationObj.timeFrame === 'current'
                      ? '● CURRENT SPRINT'
                      : currentIterationObj.timeFrame.toUpperCase()}
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Control Bar: 1-col on mobile, 2x2 grid on tablet (sm/md), 12-col single row on desktop (lg+) */}
          <div className="mt-5 sm:mt-7 bg-canvas rounded-lg p-3.5 sm:p-4 shadow-level-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3.5 items-end">
            {/* 1. Team Selector */}
            <div
              className={
                activeTab === 'overview' || activeTab === 'report'
                  ? 'sm:col-span-1 lg:col-span-3'
                  : 'sm:col-span-1 lg:col-span-4'
              }
            >
              <label className="block text-caption-mono uppercase text-mute mb-1.5">
                1. TEAM ({teams.length})
              </label>
              <div className="relative">
                <select
                  value={selectedTeam}
                  onChange={(e) => setSelectedTeam(e.target.value)}
                  disabled={loadingTeams}
                  className="w-full h-10 pl-3 pr-8 rounded-sm bg-canvas text-ink border border-hairline hover:border-hairline-strong focus:border-ink focus:outline-none text-body-sm appearance-none font-medium"
                >
                  {teams.map((t) => (
                    <option key={t.id} value={t.name}>
                      {t.name}
                    </option>
                  ))}
                </select>
                <ChevronDown className="w-4 h-4 text-body absolute right-2.5 top-3 pointer-events-none" />
              </div>
            </div>

            {/* 2. Primary Sprint Selector */}
            <div
              className={
                activeTab === 'overview' || activeTab === 'report'
                  ? 'sm:col-span-1 lg:col-span-4'
                  : 'sm:col-span-1 lg:col-span-5'
              }
            >
              <label className="block text-caption-mono uppercase text-ink font-medium mb-1.5">
                2. SPRINT หลัก
              </label>
              <div className="relative">
                <select
                  value={selectedIterationPath}
                  onChange={(e) => setSelectedIterationPath(e.target.value)}
                  disabled={loadingIterations || iterations.length === 0}
                  className="w-full h-10 pl-3 pr-8 rounded-sm bg-canvas text-ink border border-ink focus:outline-none text-body-sm appearance-none font-mono"
                >
                  {iterations.map((it) => (
                    <option key={it.id} value={it.path}>
                      {it.name} ({it.path})
                      {it.timeFrame === 'current' ? ' ★ Current' : ''}
                    </option>
                  ))}
                </select>
                <ChevronDown className="w-4 h-4 text-body absolute right-2.5 top-3 pointer-events-none" />
              </div>
            </div>

            {/* 3. Compare Sprint Selector (Shown in Overview & Report) */}
            {(activeTab === 'overview' || activeTab === 'report') && (
              <div className="sm:col-span-1 lg:col-span-3">
                <label className="block text-caption-mono uppercase text-mute mb-1.5">
                  3. เทียบกับ SPRINT
                </label>
                <div className="relative">
                  <select
                    value={compareIterationPath}
                    onChange={(e) => setCompareIterationPath(e.target.value)}
                    disabled={loadingIterations || iterations.length === 0}
                    className="w-full h-10 pl-3 pr-8 rounded-sm bg-canvas-soft text-ink border border-hairline hover:border-hairline-strong focus:border-ink focus:outline-none text-body-sm appearance-none font-mono"
                  >
                    {iterations.map((it) => (
                      <option key={it.id} value={it.path}>
                        {it.name}
                        {it.timeFrame === 'current' ? ' (Current)' : ''}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="w-4 h-4 text-body absolute right-2.5 top-3 pointer-events-none" />
                </div>
              </div>
            )}

            {/* Area Filter Toggle & Dark Mode Toggle */}
            <div
              className={`${
                activeTab === 'overview' || activeTab === 'report'
                  ? 'sm:col-span-1 lg:col-span-2'
                  : 'sm:col-span-2 lg:col-span-3'
              } flex flex-col justify-end`}
            >
              <label className="block text-caption-mono uppercase text-mute mb-1.5">
                {activeTab === 'overview' || activeTab === 'report'
                  ? '4. AREA FILTER'
                  : '3. AREA FILTER'}
              </label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setFilterByTeamArea((v) => !v)}
                  className={`h-10 flex-1 min-w-0 px-3 rounded-sm border text-body-sm flex items-center justify-between transition-colors ${
                    filterByTeamArea
                      ? 'bg-canvas-soft border-ink text-ink font-medium'
                      : 'bg-canvas border-hairline text-body hover:text-ink'
                  }`}
                >
                  <span className="truncate">
                    {filterByTeamArea ? `เฉพาะ ${selectedTeam}` : 'ทุกทีม'}
                  </span>
                  <span className="text-caption-mono px-1.5 py-0.5 rounded-xs bg-canvas border border-hairline ml-1 shrink-0">
                    {filterByTeamArea ? 'TEAM' : 'ALL'}
                  </span>
                </button>

                {/* Dark Mode Icon Toggle (Icon-only, no button border/frame) */}
                <button
                  type="button"
                  onClick={toggleDarkMode}
                  title={isDarkMode ? 'เปลี่ยนเป็น Light Mode' : 'เปลี่ยนเป็น Dark Mode'}
                  aria-label={isDarkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
                  className="p-0 border-0 bg-transparent shadow-none hover:opacity-70 transition-opacity cursor-pointer inline-flex items-center justify-center shrink-0 active:scale-90 focus:outline-none"
                >
                  {[iconDarkOff, iconDarkOn].map((src, i) => (
                    <img
                      key={src}
                      src={src}
                      alt=""
                      width={28}
                      height={28}
                      className={`w-7 h-7 object-contain select-none pointer-events-none dark:invert ${
                        (i === 1) === isDarkMode ? 'block' : 'hidden'
                      }`}
                    />
                  ))}
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Error Banner */}
      {error && (
        <div className="max-w-page w-full mx-auto px-4 sm:px-6 mt-4 sm:mt-6">
          <div className="bg-error-soft border border-error/30 text-error-deep rounded-md p-4 flex items-start gap-3">
            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
            <div className="text-body-sm min-w-0">
              <div className="font-medium">
                เกิดข้อผิดพลาดในการดึงข้อมูลจาก Azure DevOps
              </div>
              <div className="font-mono text-caption mt-1 break-words">{error}</div>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Container */}
      <main className="max-w-page w-full mx-auto px-3.5 sm:px-6 py-6 sm:py-10 flex-1 space-y-6 sm:space-y-10">
        {loadingItems ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="bg-canvas rounded-lg p-5 sm:p-8 shadow-level-3 h-56 sm:h-64 animate-pulse flex flex-col justify-between"
              >
                <div className="h-4 w-32 bg-canvas-soft-2 rounded-xs" />
                <div className="h-12 w-24 bg-canvas-soft-2 rounded-xs" />
                <div className="space-y-2">
                  <div className="h-3 w-full bg-canvas-soft-2 rounded-xs" />
                  <div className="h-3 w-2/3 bg-canvas-soft-2 rounded-xs" />
                </div>
              </div>
            ))}
          </div>
        ) : (
          <>
            {/* 3-Up Featured KPI Cards (shown on Overview) */}
            {activeTab === 'overview' && (
              <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6">
                {/* Card 1: Work Item Completion (with Compare badge) */}
                <div className="bg-canvas text-ink rounded-lg p-5 sm:p-6 xl:p-8 shadow-level-4 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-3">
                      <span className="text-caption-mono uppercase text-mute">
                        WORK ITEM COMPLETION
                      </span>
                      <span className="px-2.5 py-0.5 rounded-full bg-canvas-soft border border-hairline text-caption-mono text-body shrink-0">
                        {analytics.total} CARDS
                      </span>
                    </div>
                    <div className="flex flex-wrap items-baseline gap-2 sm:gap-3">
                      <span className="text-display-xl">
                        {analytics.completionRate}%
                      </span>
                      <span className="text-body-sm text-body">
                        ({analytics.doneCount} of {analytics.total} done)
                      </span>
                    </div>
                    {compareIterationObj && (
                      <div className="mt-2 text-caption-mono text-mute">
                        เทียบกับ {compareIterationObj.name}:{' '}
                        <span className="text-ink font-medium">
                          {compareQuickStats.pct}% ({compareQuickStats.done}/
                          {compareQuickStats.total})
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="my-5 sm:my-6">
                    <div className="w-full h-2.5 bg-canvas-soft-2 rounded-full overflow-hidden flex">
                      {analytics.total > 0 && (
                        <>
                          <div
                            style={{
                              width: `${(analytics.doneCount / analytics.total) * 100}%`,
                            }}
                            className="bg-link h-full transition-all duration-500"
                          />
                          <div
                            style={{
                              width: `${(analytics.activeCount / analytics.total) * 100}%`,
                            }}
                            className="bg-warning h-full transition-all duration-500"
                          />
                        </>
                      )}
                    </div>

                    <div className="grid grid-cols-3 gap-2 mt-4 pt-4 border-t border-hairline text-body-sm">
                      <div>
                        <div className="text-caption-mono text-mute">DONE</div>
                        <div className="text-display-sm text-ink mt-0.5">
                          {analytics.doneCount}
                        </div>
                      </div>
                      <div>
                        <div className="text-caption-mono text-mute">ACTIVE</div>
                        <div className="text-display-sm text-warning-deep mt-0.5">
                          {analytics.activeCount}
                        </div>
                      </div>
                      <div>
                        <div className="text-caption-mono text-mute">TO DO</div>
                        <div className="text-display-sm text-body mt-0.5">
                          {analytics.todoCount}
                        </div>
                      </div>
                    </div>
                  </div>

                  <button
                    onClick={() => setActiveTab('compare')}
                    className="w-full h-10 px-3 rounded-pill bg-canvas text-ink border border-hairline hover:border-ink text-body-sm-strong inline-flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <span className="truncate">
                      เปรียบเทียบ {currentIterationObj?.name} vs{' '}
                      {compareIterationObj?.name}
                    </span>
                    <ArrowLeftRight className="w-4 h-4 shrink-0" />
                  </button>
                </div>

                {/* Card 2: Polarity-Flipped Featured Card (#171717 primary ink background) */}
                <div className="bg-primary text-on-primary rounded-lg p-5 sm:p-6 xl:p-8 shadow-level-4 flex flex-col justify-between relative overflow-hidden">
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-3">
                      <span className="text-caption-mono uppercase text-mute">
                        EFFORT & TEAM SCHEDULE
                      </span>
                      <span className="px-2.5 py-0.5 rounded-full bg-white/10 text-cyan text-caption-mono shrink-0">
                        {analytics.effortCompletionRate}% DELIVERED
                      </span>
                    </div>
                    <div className="flex flex-wrap items-baseline gap-2 sm:gap-3">
                      <span className="text-display-xl">
                        {formatNumber(analytics.plannedEffort)}
                      </span>
                      <span className="text-body-sm text-mute font-mono">
                        PLANNED EFFORT (HRS)
                      </span>
                    </div>
                    {compareIterationObj && (
                      <div className="mt-2 text-caption-mono text-mute">
                        เทียบกับ {compareIterationObj.name}:{' '}
                        <span className="text-on-primary">
                          Planned {formatNumber(compareQuickStats.planned)}h ·
                          Actual {formatNumber(compareQuickStats.actual)}h
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="my-5 sm:my-6 space-y-4">
                    <div className="w-full h-2.5 bg-white/10 rounded-full overflow-hidden">
                      <div
                        style={{
                          width: `${Math.min(100, analytics.effortCompletionRate)}%`,
                        }}
                        className="h-full bg-cyan transition-all duration-500"
                      />
                    </div>

                    <div className="grid grid-cols-3 gap-2 pt-4 border-t border-white/15">
                      <div>
                        <div className="text-caption-mono text-mute">
                          DONE EFFORT
                        </div>
                        <div className="text-display-sm text-on-primary mt-0.5 font-mono">
                          {formatNumber(analytics.donePlannedEffort)}
                        </div>
                      </div>
                      <div>
                        <div className="text-caption-mono text-mute">
                          ACTUAL EFFORT
                        </div>
                        <div className="text-display-sm text-cyan mt-0.5 font-mono">
                          {formatNumber(analytics.actualEffort)}
                        </div>
                      </div>
                      <div>
                        <div className="text-caption-mono text-mute">
                          REMAINING
                        </div>
                        <div className="text-display-sm text-warning mt-0.5 font-mono">
                          {formatNumber(analytics.remainingWork)}
                        </div>
                      </div>
                    </div>
                  </div>

                  <button
                    onClick={() => setActiveTab('schedule')}
                    className="w-full h-10 px-3 rounded-pill bg-canvas text-ink hover:bg-canvas-soft text-body-sm-strong inline-flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <span className="truncate">เปิดตารางเวลาทีม & Capacity รายวัน</span>
                    <Calendar className="w-4 h-4 shrink-0" />
                  </button>
                </div>

                {/* Card 3: PBI & Backlog Delivery Health */}
                <div className="bg-canvas text-ink rounded-lg p-5 sm:p-6 xl:p-8 shadow-level-4 flex flex-col justify-between md:col-span-2 lg:col-span-1">
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-3">
                      <span className="text-caption-mono uppercase text-mute">
                        BACKLOG & QA DELIVERY
                      </span>
                      <span className="px-2.5 py-0.5 rounded-full bg-canvas-soft border border-hairline text-caption-mono text-body shrink-0">
                        HIERARCHY
                      </span>
                    </div>
                    <div className="flex flex-wrap items-baseline gap-2 sm:gap-3">
                      <span className="text-display-xl">
                        {analytics.pbiDone}/{analytics.pbiTotal}
                      </span>
                      <span className="text-body-sm text-body">
                        PBIs completed
                      </span>
                    </div>
                  </div>

                  <div className="my-5 sm:my-6 space-y-2.5">
                    {analytics.byType.slice(0, 4).map((t) => {
                      const pct =
                        t.total > 0 ? Math.round((t.done / t.total) * 100) : 0;
                      return (
                        <div
                          key={t.type}
                          className="flex items-center justify-between text-body-sm py-1.5 border-b border-hairline last:border-none"
                        >
                          <div className="flex items-center gap-2 truncate pr-2">
                            <WorkItemTypeBadge type={t.type} showFull />
                          </div>
                          <div className="flex items-center gap-2 shrink-0 font-mono text-caption">
                            <span className="text-ink font-medium">
                              {t.done}/{t.total}
                            </span>
                            <span className="text-mute w-10 text-right">
                              ({pct}%)
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <button
                    onClick={() => setActiveTab('hierarchy')}
                    className="w-full h-10 px-3 rounded-pill bg-primary text-on-primary hover:bg-ink/90 text-body-sm-strong inline-flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <span className="truncate">Explore PBI tree & child tasks</span>
                    <Layers className="w-4 h-4 shrink-0" />
                  </button>
                </div>
              </section>
            )}

            {/* TAB: TEAM SCHEDULE (ตารางเวลาทีม) */}
            {activeTab === 'schedule' && (
              <TeamScheduleView
                iteration={currentIterationObj}
                items={sprintData.items}
                externalParents={sprintData.externalParents}
                capacities={sprintData.capacities}
                teamDaysOff={sprintData.teamDaysOff}
                onSelectAssignee={(name) => {
                  setAssigneeFilter(name);
                  setActiveTab('table');
                }}
              />
            )}

            {/* TAB: PULL REQUESTS & PIPELINES */}
            {activeTab === 'prs' && (
              <PullRequestsView
                selectedTeam={selectedTeam}
                sprintItems={sprintData.items}
              />
            )}

            {/* TAB: SPRINT COMPARE (เปรียบเทียบ SP นี้ และ SP นั้น) */}
            {activeTab === 'compare' && (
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

            {/* TAB: OVERVIEW DETAILS */}
            {activeTab === 'overview' && (
              <div className="space-y-6 sm:space-y-10">
                {/* Breakdown by State & Work Item Type (2-Column Section) */}
                <section className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6">
                  {/* State Distribution Card */}
                  <div className="bg-canvas rounded-md p-4 sm:p-6 shadow-level-3">
                    <div className="flex items-center justify-between gap-2 mb-4">
                      <div>
                        <div className="text-caption-mono uppercase text-mute">
                          BOARD STATE DISTRIBUTION
                        </div>
                        <h2 className="text-display-sm text-ink mt-0.5">
                          สถานะของการ์ดใน Sprint.
                        </h2>
                      </div>
                      <span className="text-caption-mono text-mute shrink-0">
                        CLICK TO FILTER
                      </span>
                    </div>

                    <div className="space-y-3">
                      {analytics.byState.map(({ state, count }) => {
                        const pct =
                          analytics.total > 0
                            ? Math.round((count / analytics.total) * 100)
                            : 0;
                        return (
                          <button
                            key={state}
                            onClick={() => {
                              setStateFilter(state);
                              setActiveTab('table');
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
                                  {count}
                                </span>{' '}
                                cards ({pct}%)
                              </div>
                            </div>
                            <div className="w-full h-1.5 bg-canvas-soft-2 rounded-full overflow-hidden">
                              <div
                                style={{ width: `${pct}%` }}
                                className={`h-full transition-all ${
                                  getStateCategory(state) === 'done'
                                    ? 'bg-link'
                                    : getStateCategory(state) === 'active'
                                    ? 'bg-warning'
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
                          WORK ITEM TAXONOMY
                        </div>
                        <h2 className="text-display-sm text-ink mt-0.5">
                          สรุปแยกตามประเภทการ์ด (Task / Bug / Test / PBI).
                        </h2>
                      </div>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full border-collapse">
                        <thead>
                          <tr className="bg-canvas-soft border-y border-hairline text-left">
                            <th className="py-2 px-2.5 sm:px-3 text-caption-mono uppercase text-body">
                              TYPE (ประเภทการ์ด)
                            </th>
                            <th className="py-2 px-2.5 sm:px-3 text-caption-mono uppercase text-body text-right whitespace-nowrap">
                              DONE / TOTAL
                            </th>
                            <th className="py-2 px-2.5 sm:px-3 text-caption-mono uppercase text-body text-right">
                              PLANNED
                            </th>
                            <th className="py-2 px-2.5 sm:px-3 text-caption-mono uppercase text-body text-right">
                              ACTUAL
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
                                  setTypeFilter(row.type);
                                  setActiveTab('table');
                                }}
                                className="hover:bg-canvas-soft cursor-pointer transition-colors"
                              >
                                <td className="py-3 px-2.5 sm:px-3">
                                  <WorkItemTypeBadge type={row.type} showFull />
                                </td>
                                <td className="py-3 px-2.5 sm:px-3 text-right font-mono whitespace-nowrap">
                                  <span className="text-ink font-medium">
                                    {row.done}/{row.total}
                                  </span>{' '}
                                  <span className="text-mute text-caption">
                                    ({pct}%)
                                  </span>
                                </td>
                                <td className="py-3 px-2.5 sm:px-3 text-right font-mono text-body">
                                  {formatNumber(row.plannedEffort)}
                                </td>
                                <td className="py-3 px-2.5 sm:px-3 text-right font-mono text-ink font-medium">
                                  {formatNumber(row.actualEffort)}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </section>

                {/* Embedded Team Schedule Preview in Overview */}
                <TeamScheduleView
                  iteration={currentIterationObj}
                  items={sprintData.items}
                  externalParents={sprintData.externalParents}
                  capacities={sprintData.capacities}
                  teamDaysOff={sprintData.teamDaysOff}
                  onSelectAssignee={(name) => {
                    setAssigneeFilter(name);
                    setActiveTab('table');
                  }}
                />

                {/* Embedded Pull Requests & Pipelines Preview in Overview */}
                <PullRequestsView
                  selectedTeam={selectedTeam}
                  sprintItems={sprintData.items}
                  defaultCollapsed={true}
                />

                {/* Preview of Top PBIs & Tree in Overview */}
                <section className="bg-canvas rounded-md p-4 sm:p-6 shadow-level-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 mb-5 sm:mb-6">
                    <div>
                      <div className="text-caption-mono uppercase text-mute">
                        SPRINT DELIVERABLES
                      </div>
                      <h2 className="text-display-md text-ink mt-0.5">
                        Product Backlog Items & Child Cards (Task / Bug / Test).
                      </h2>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
                      {/* Single Switch Button for Expand / Collapse All Preview PBIs */}
                      <button
                        type="button"
                        role="switch"
                        aria-checked={isAllOverviewPbisExpanded}
                        onClick={toggleAllOverviewPbisSwitch}
                        className={`h-8 px-3 rounded-pill-sm border text-caption-mono inline-flex items-center gap-2 transition-colors ${
                          isAllOverviewPbisExpanded
                            ? 'bg-primary text-on-primary border-ink font-medium'
                            : 'bg-canvas-soft hover:bg-canvas-soft-2 text-ink border-hairline'
                        }`}
                      >
                        <span
                          className={`w-7 h-4 rounded-full p-0.5 transition-colors flex items-center ${
                            isAllOverviewPbisExpanded
                              ? 'bg-cyan justify-end'
                              : 'bg-hairline-strong justify-start'
                          }`}
                        >
                          <span className="w-3 h-3 rounded-full bg-white shadow-2xs" />
                        </span>
                        <span>
                          {isAllOverviewPbisExpanded ? 'กางดูทุก PBI อยู่' : 'กางดูทุก PBI'}
                        </span>
                      </button>
                      <button
                        onClick={() => setActiveTab('hierarchy')}
                        className="h-8 px-3.5 sm:px-4 rounded-pill bg-canvas-soft hover:bg-canvas-soft-2 text-ink border border-hairline text-body-sm-strong inline-flex items-center gap-1.5"
                      >
                        <span>
                          View full hierarchy ({hierarchyGroups.groups.length})
                        </span>
                        <ArrowUpRight className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <div className="space-y-3">
                    {hierarchyGroups.groups.slice(0, 6).map((group) => {
                      const isExpanded = expandedPbis.has(group.parent.id);
                      return (
                        <div
                          key={group.parent.id}
                          className="border border-hairline rounded-md overflow-hidden bg-canvas"
                        >
                          <div
                            onClick={() => toggleExpandPbi(group.parent.id)}
                            className="p-3.5 sm:p-4 bg-canvas-soft/60 hover:bg-canvas-soft cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3 transition-colors"
                          >
                            <div className="flex items-start sm:items-center gap-2 min-w-0">
                              {isExpanded ? (
                                <ChevronDown className="w-4 h-4 text-body shrink-0 mt-1 sm:mt-0" />
                              ) : (
                                <ChevronRight className="w-4 h-4 text-body shrink-0 mt-1 sm:mt-0" />
                              )}
                              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 min-w-0">
                                <WorkItemTypeBadge type={group.parent.type} />
                                <span className="font-mono text-caption text-ink font-medium shrink-0">
                                  #{group.parent.id}
                                </span>
                                {group.parent.isExternal && (
                                  <span className="px-2 py-0.5 rounded-full bg-canvas border border-hairline text-caption-mono text-mute shrink-0">
                                    EXTERNAL PARENT
                                  </span>
                                )}
                                <span className="text-body-sm-strong text-ink line-clamp-2 sm:truncate">
                                  {group.parent.title}
                                </span>
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-2 sm:gap-3 shrink-0 pl-6 sm:pl-0">
                              <span
                                className={`px-2.5 py-0.5 rounded-full text-caption ${getStateBadgeStyle(
                                  group.parent.state
                                )}`}
                              >
                                {group.parent.state}
                              </span>
                              <span className="text-caption-mono text-body">
                                {group.childDone}/{group.children.length} cards (
                                {group.progress}%)
                              </span>
                              <a
                                href={group.parent.webUrl}
                                target="_blank"
                                rel="noreferrer"
                                onClick={(e) => e.stopPropagation()}
                                className="text-mute hover:text-link p-1"
                                title="Open in Azure Boards"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                              </a>
                            </div>
                          </div>

                          {isExpanded && group.children.length > 0 && (
                            <div className="divide-y divide-hairline border-t border-hairline bg-canvas">
                              {group.children.map((child) => (
                                <div
                                  key={child.id}
                                  className="px-3.5 sm:px-4 py-2.5 pl-4 sm:pl-10 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 sm:gap-2 hover:bg-canvas-soft/50 text-body-sm"
                                >
                                  <div className="flex items-start sm:items-center gap-2 min-w-0">
                                    <WorkItemTypeBadge type={child.type} />
                                    <span className="font-mono text-caption text-mute shrink-0">
                                      #{child.id}
                                    </span>
                                    <a
                                      href={child.webUrl}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="text-ink hover:text-link hover:underline line-clamp-2 sm:truncate"
                                    >
                                      {child.title}
                                    </a>
                                  </div>
                                  <div className="flex flex-wrap items-center gap-2 sm:gap-3 shrink-0 pl-6 sm:pl-0">
                                    {child.assignedTo && (
                                      <span className="text-caption text-body">
                                        {child.assignedTo.name}
                                      </span>
                                    )}
                                    <span className="font-mono text-caption text-mute">
                                      {formatNumber(child.plannedEffort)}h /{' '}
                                      {formatNumber(child.actualEffort)}h
                                    </span>
                                    <span
                                      className={`px-2 py-0.5 rounded-full text-caption ${getStateBadgeStyle(
                                        child.state
                                      )}`}
                                    >
                                      {child.state}
                                    </span>
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </section>
              </div>
            )}

            {/* TAB: FULL HIERARCHY VIEW */}
            {activeTab === 'hierarchy' && (
              <section className="space-y-4 sm:space-y-6">
                <div className="bg-canvas rounded-md p-4 sm:p-6 shadow-level-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
                  <div>
                    <div className="text-caption-mono uppercase text-mute">
                      PARENT-CHILD WORK ITEM TREE
                    </div>
                    <h2 className="text-display-md text-ink mt-0.5">
                      PBIs & Child Cards Hierarchy ({hierarchyGroups.groups.length}{' '}
                      groups).
                    </h2>
                  </div>
                  <div className="flex items-center gap-2">
                    {/* Single Switch Button for Expand / Collapse All PBIs */}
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
                        {isAllHierarchyPbisExpanded ? 'กางดูทุก PBI อยู่' : 'กางดูทุก PBI'}
                      </span>
                    </button>
                  </div>
                </div>

                <div className="space-y-3">
                  {hierarchyGroups.groups.map((group) => {
                    const isExpanded = expandedPbis.has(group.parent.id);
                    return (
                      <div
                        key={group.parent.id}
                        className="bg-canvas rounded-md shadow-level-2 overflow-hidden"
                      >
                        <div
                          onClick={() => toggleExpandPbi(group.parent.id)}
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
                              <span className="font-mono text-caption text-ink font-medium shrink-0">
                                #{group.parent.id}
                              </span>
                              {group.parent.isExternal && (
                                <span className="px-2 py-0.5 rounded-full bg-canvas-soft border border-hairline text-caption-mono text-mute shrink-0">
                                  EXTERNAL PBI
                                </span>
                              )}
                              <span className="text-body-sm-strong sm:text-body-md-strong text-ink">
                                {group.parent.title}
                              </span>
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
                            <a
                              href={group.parent.webUrl}
                              target="_blank"
                              rel="noreferrer"
                              onClick={(e) => e.stopPropagation()}
                              className="text-mute hover:text-link p-1"
                            >
                              <ExternalLink className="w-4 h-4" />
                            </a>
                          </div>
                        </div>

                        {isExpanded && (
                          <div className="border-t border-hairline divide-y divide-hairline bg-canvas-soft/40">
                            {group.children.length === 0 ? (
                              <div className="px-4 sm:px-10 py-3 text-body-sm text-mute">
                                ไม่มี Child Card ย่อยภายใต้การ์ดใบนี้ใน Sprint ที่เลือก
                              </div>
                            ) : (
                              group.children.map((child) => (
                                <div
                                  key={child.id}
                                  className="px-3.5 sm:px-6 py-3 pl-4 sm:pl-11 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 sm:gap-2 hover:bg-canvas transition-colors text-body-sm"
                                >
                                  <div className="flex items-start sm:items-center gap-2 min-w-0">
                                    <WorkItemTypeBadge type={child.type} showFull />
                                    <span className="font-mono text-caption text-mute shrink-0">
                                      #{child.id}
                                    </span>
                                    <a
                                      href={child.webUrl}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="text-ink hover:text-link hover:underline line-clamp-2 sm:truncate"
                                    >
                                      {child.title}
                                    </a>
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
                                      {child.state}
                                    </span>
                                  </div>
                                </div>
                              ))
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Standalone Cards (Tasks / Bugs / Tests without a PBI Parent) */}
                {hierarchyGroups.standaloneItems.length > 0 && (
                  <div className="bg-canvas rounded-md shadow-level-2 overflow-hidden">
                    <div className="p-4 bg-canvas-soft border-b border-hairline flex items-center justify-between">
                      <div>
                        <div className="text-caption-mono uppercase text-mute">
                          STANDALONE WORK ITEMS (NO PARENT PBI)
                        </div>
                        <h3 className="text-body-md-strong text-ink mt-0.5">
                          การ์ดเดี่ยวที่ไม่ได้ผูกใต้ PBI ({hierarchyGroups.standaloneItems.length} ใบ)
                        </h3>
                      </div>
                    </div>
                    <div className="divide-y divide-hairline">
                      {hierarchyGroups.standaloneItems.map((item) => (
                        <div
                          key={item.id}
                          className="px-4 sm:px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-canvas-soft/50 text-body-sm"
                        >
                          <div className="flex items-start sm:items-center gap-2 min-w-0">
                            <WorkItemTypeBadge type={item.type} showFull />
                            <span className="font-mono text-caption text-mute shrink-0">
                              #{item.id}
                            </span>
                            <a
                              href={item.webUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="text-ink hover:text-link hover:underline line-clamp-2 sm:truncate font-medium"
                            >
                              {item.title}
                            </a>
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
                              {item.state}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </section>
            )}

            {/* TAB: TEAM WORKLOAD */}
            {activeTab === 'workload' && (
              <section className="space-y-4 sm:space-y-6">
                <div className="bg-canvas rounded-md p-4 sm:p-6 shadow-level-3">
                  <div className="text-caption-mono uppercase text-mute">
                    INDIVIDUAL CAPACITY & DELIVERY
                  </div>
                  <h2 className="text-display-md text-ink mt-0.5">
                    สรุปภาระงานและความคืบหน้ารายบุคคล ({analytics.assignees.length}{' '}
                    คน).
                  </h2>
                  <p className="text-body-sm text-body mt-1">
                    แสดงสัดส่วนการ์ดแยกตามประเภท (Task / Bug / Test / PBI) ของแต่ละคน — คลิกที่การ์ดเพื่อดูรายการทั้งหมด
                  </p>
                </div>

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
                        onClick={() => {
                          setAssigneeFilter(member.name);
                          setActiveTab('table');
                        }}
                        className="bg-canvas rounded-md p-4 sm:p-6 shadow-level-3 hover:shadow-level-4 cursor-pointer transition-all flex flex-col justify-between group"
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
                                  {member.email || 'Team Member'}
                                </div>
                              </div>
                            </div>
                            <span className="px-2.5 py-0.5 rounded-full bg-canvas-soft border border-hairline text-caption-mono text-ink shrink-0">
                              {pct}%
                            </span>
                          </div>

                          {/* Card Type Breakdown Pills (TASK / BUG / TEST / PBI) */}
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
                            {typeCounts.other > 0 && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-xs bg-canvas-soft-2 text-body border border-hairline font-mono text-[11px]">
                                OTHER {typeCounts.other}
                              </span>
                            )}
                          </div>

                          <div className="w-full h-2 bg-canvas-soft-2 rounded-full overflow-hidden flex mb-4">
                            <div
                              style={{
                                width: `${(member.done / member.total) * 100}%`,
                              }}
                              className="bg-link h-full"
                            />
                            <div
                              style={{
                                width: `${(member.active / member.total) * 100}%`,
                              }}
                              className="bg-warning h-full"
                            />
                          </div>
                        </div>

                        <div className="space-y-3 pt-3 border-t border-hairline text-body-sm">
                          <div className="grid grid-cols-3 gap-2 text-center">
                            <div className="bg-canvas-soft rounded-sm p-2">
                              <div className="text-caption-mono text-mute">
                                DONE
                              </div>
                              <div className="text-body-md-strong text-link-deep font-mono">
                                {member.done}
                              </div>
                            </div>
                            <div className="bg-canvas-soft rounded-sm p-2">
                              <div className="text-caption-mono text-mute">
                                ACTIVE
                              </div>
                              <div className="text-body-md-strong text-warning-deep font-mono">
                                {member.active}
                              </div>
                            </div>
                            <div className="bg-canvas-soft rounded-sm p-2">
                              <div className="text-caption-mono text-mute">
                                TO DO
                              </div>
                              <div className="text-body-md-strong text-body font-mono">
                                {member.todo}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center justify-between text-caption-mono text-body pt-1">
                            <span>
                              PLANNED:{' '}
                              <strong className="text-ink">
                                {formatNumber(member.plannedEffort)}h
                              </strong>
                            </span>
                            <span>
                              ACTUAL:{' '}
                              <strong className="text-ink">
                                {formatNumber(member.actualEffort)}h
                              </strong>
                            </span>
                            <span>
                              REM:{' '}
                              <strong className="text-ink">
                                {formatNumber(member.remainingWork)}h
                              </strong>
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {/* TAB: ALL CARDS DATA TABLE */}
            {activeTab === 'table' && (
              <section className="bg-canvas rounded-md shadow-level-3 overflow-hidden">
                <div className="p-4 sm:p-6 border-b border-hairline space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <div className="text-caption-mono uppercase text-mute">
                        AZURE BOARDS WORK ITEMS TABLE
                      </div>
                      <h2 className="text-display-sm text-ink mt-0.5">
                        รายการการ์ดทั้งหมด ({filteredItems.length} จาก{' '}
                        {analytics.total}).
                      </h2>
                    </div>
                    {(typeFilter !== 'ALL' ||
                      stateFilter !== 'ALL' ||
                      assigneeFilter !== 'ALL' ||
                      searchQuery) && (
                      <button
                        onClick={() => {
                          setTypeFilter('ALL');
                          setStateFilter('ALL');
                          setAssigneeFilter('ALL');
                          setSearchQuery('');
                        }}
                        className="h-8 px-3 rounded-sm bg-canvas-soft hover:bg-canvas-soft-2 border border-hairline text-caption-mono text-ink self-start sm:self-auto"
                      >
                        Reset Filters ✕
                      </button>
                    )}
                  </div>

                  {/* Quick Type Filter Pills (scrollable on mobile, wrapped on tablet/desktop) */}
                  <div className="flex sm:flex-wrap items-center gap-2 overflow-x-auto no-scrollbar pb-1 sm:pb-0">
                    <button
                      onClick={() => setTypeFilter('ALL')}
                      className={`h-7 px-3 rounded-full text-caption-mono border transition-colors shrink-0 ${
                        typeFilter === 'ALL'
                          ? 'bg-primary text-on-primary border-ink font-medium'
                          : 'bg-canvas-soft text-body border-hairline hover:text-ink'
                      }`}
                    >
                      All Types ({analytics.total})
                    </button>
                    {analytics.byType.map((t) => {
                      const active = typeFilter === t.type;
                      const meta = getWorkItemTypeMeta(t.type);
                      return (
                        <button
                          key={t.type}
                          onClick={() =>
                            setTypeFilter(active ? 'ALL' : t.type)
                          }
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
                        placeholder="ค้นหา ID, ชื่อการ์ด, ผู้รับผิดชอบ..."
                        className="w-full h-10 pl-9 pr-3 rounded-sm bg-canvas text-ink border border-hairline focus:border-ink focus:outline-none text-body-sm"
                      />
                    </div>

                    <select
                      value={typeFilter}
                      onChange={(e) => setTypeFilter(e.target.value)}
                      className="h-10 px-3 rounded-sm bg-canvas text-ink border border-hairline focus:border-ink focus:outline-none text-body-sm"
                    >
                      <option value="ALL">ทุกประเภทการ์ด (All Types)</option>
                      {analytics.byType.map((t) => (
                        <option key={t.type} value={t.type}>
                          {t.type} ({t.total})
                        </option>
                      ))}
                    </select>

                    <select
                      value={stateFilter}
                      onChange={(e) => setStateFilter(e.target.value)}
                      className="h-10 px-3 rounded-sm bg-canvas text-ink border border-hairline focus:border-ink focus:outline-none text-body-sm"
                    >
                      <option value="ALL">ทุกสถานะ (All States)</option>
                      {analytics.byState.map((s) => (
                        <option key={s.state} value={s.state}>
                          {s.state} ({s.count})
                        </option>
                      ))}
                    </select>

                    <select
                      value={assigneeFilter}
                      onChange={(e) => setAssigneeFilter(e.target.value)}
                      className="h-10 px-3 rounded-sm bg-canvas text-ink border border-hairline focus:border-ink focus:outline-none text-body-sm"
                    >
                      <option value="ALL">ทุกคน (All Assignees)</option>
                      {analytics.assignees.map((a) => (
                        <option key={a.name} value={a.name}>
                          {a.name} ({a.total})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Mobile Card List View (< md screens) */}
                <div className="md:hidden divide-y divide-hairline">
                  {filteredItems.map((item) => (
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
                          {item.state}
                        </span>
                      </div>

                      <div>
                        <a
                          href={item.webUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="text-body-sm-strong text-ink hover:text-link line-clamp-2"
                        >
                          {item.title}
                        </a>
                        {item.parentId && (
                          <div className="text-caption-mono text-mute mt-0.5">
                            Parent: #{item.parentId}
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-caption">
                        <div className="text-body">
                          <span className="text-mute">ผู้รับผิดชอบ: </span>
                          <span className="font-medium text-ink">
                            {item.assignedTo?.name || 'Unassigned'}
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
                  ))}
                  {filteredItems.length === 0 && (
                    <div className="py-12 px-4 text-center text-body-md text-mute">
                      ไม่พบรายการการ์ดที่ตรงกับเงื่อนไขการค้นหา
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
                          TYPE (ประเภทการ์ด)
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
                          DELAY / OVERDUE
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
                      {filteredItems.map((item) => (
                        <tr
                          key={item.id}
                          className={`hover:bg-canvas-soft transition-colors ${
                            item.delayStatus === 'overdue'
                              ? 'bg-error-soft/20'
                              : ''
                          }`}
                        >
                          <td className="py-2.5 px-3 font-mono text-caption whitespace-nowrap">
                            <a
                              href={item.webUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="text-link hover:underline inline-flex items-center gap-1"
                            >
                              #{item.id}
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            <WorkItemTypeBadge type={item.type} showFull />
                          </td>
                          <td className="py-2.5 px-3 max-w-md">
                            <div className="text-ink font-medium line-clamp-2">
                              {item.title}
                            </div>
                            {item.parentId && (
                              <div className="text-caption-mono text-mute mt-0.5">
                                Parent: #{item.parentId}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            <span
                              className={`px-2.5 py-0.5 rounded-full text-caption ${getStateBadgeStyle(
                                item.state
                              )}`}
                            >
                              {item.state}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap text-body">
                            {item.assignedTo?.name || (
                              <span className="text-mute">Unassigned</span>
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
                      ))}
                      {filteredItems.length === 0 && (
                        <tr>
                          <td
                            colSpan={9}
                            className="py-12 text-center text-body-md text-mute"
                          >
                            ไม่พบรายการการ์ดที่ตรงกับเงื่อนไขการค้นหา
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
            )}

            {/* VISUAL EXECUTIVE SPRINT REPORT */}
            {(activeTab === 'report' || activeTab === 'overview') && (
              <SprintReportView
                config={config}
                selectedTeam={selectedTeam}
                currentIterationObj={currentIterationObj}
                compareIterationObj={compareIterationObj}
                selectedIterationPath={selectedIterationPath}
                compareIterationPath={compareIterationPath}
                analytics={analytics}
                compareQuickStats={compareQuickStats}
                items={sprintData.items}
                teamDaysOff={sprintData.teamDaysOff}
                compareSprintData={compareSprintData}
              />
            )}
          </>
        )}
      </main>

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
          </div>
          <div className="text-caption-mono text-mute">
            CONNECTED TO {config.org} / {config.project} · REST API v7.1
          </div>
        </div>
      </footer>

      {/* Floating Copy Summary Icon Bubble (Bottom-Right, Mobile & Tablet Friendly) */}
      <button
        onClick={handleCopyReport}
        title="Copy Summary (คัดลอกสรุปภาพรวม Sprint)"
        aria-label="Copy Summary"
        className="group fixed bottom-4 right-4 sm:bottom-6 sm:right-6 z-40 w-12 h-12 rounded-full bg-primary text-on-primary hover:bg-ink/90 shadow-level-4 border border-white/10 inline-flex items-center justify-center transition-all hover:scale-105 active:scale-95 touch-manipulation print:hidden"
      >
        {copiedReport ? (
          <Check className="w-5 h-5 text-cyan" />
        ) : (
          <Copy className="w-5 h-5" />
        )}
        <span
          className={`pointer-events-none absolute right-full mr-3 whitespace-nowrap rounded-lg bg-ink px-2.5 py-1.5 text-caption font-medium text-on-primary shadow-level-3 transition-all ${
            copiedReport
              ? 'opacity-100 translate-x-0'
              : 'opacity-0 translate-x-1 sm:group-hover:opacity-100 sm:group-hover:translate-x-0'
          }`}
        >
          {copiedReport ? 'Copied! คัดลอกแล้ว' : 'Copy Summary'}
        </span>
      </button>
    </div>
  );
}
