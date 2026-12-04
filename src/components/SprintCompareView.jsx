import React, { useMemo } from 'react';
import {
  ArrowLeftRight,
  TrendingUp,
  TrendingDown,
  Minus,
  ChevronDown,
  Layers,
  Users,
  CheckCircle2,
  Clock,
} from 'lucide-react';
import { WorkItemTypeBadge } from './TeamScheduleView.jsx';
import CustomDropdown from './CustomDropdown.jsx';
import AnimatedCounter from './AnimatedCounter.jsx';
import { useI18n } from '../i18n/index.jsx';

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
  return 'todo';
}

function formatNumber(n) {
  if (!n && n !== 0) return '0';
  return Number.isInteger(n) ? String(n) : n.toFixed(1).replace(/\.0$/, '');
}

function summarizeSprint(items = [], capacities = []) {
  const total = items.length;
  let doneCount = 0;
  let activeCount = 0;
  let todoCount = 0;

  let plannedEffort = 0;
  let donePlannedEffort = 0;
  let actualEffort = 0;
  let remainingWork = 0;

  const byType = {};
  const byAssignee = {};

  for (const it of items) {
    const cat = getStateCategory(it.state);
    if (cat === 'done') doneCount++;
    else if (cat === 'active') activeCount++;
    else todoCount++;

    plannedEffort += it.plannedEffort || 0;
    if (cat === 'done') donePlannedEffort += it.plannedEffort || 0;
    actualEffort += it.actualEffort || 0;
    remainingWork += it.remainingWork || 0;

    if (!byType[it.type]) {
      byType[it.type] = { total: 0, done: 0, planned: 0, actual: 0 };
    }
    byType[it.type].total++;
    if (cat === 'done') byType[it.type].done++;
    byType[it.type].planned += it.plannedEffort || 0;
    byType[it.type].actual += it.actualEffort || 0;

    const assignee = it.assignedTo?.name || 'Unassigned';
    if (!byAssignee[assignee]) {
      byAssignee[assignee] = {
        name: assignee,
        total: 0,
        done: 0,
        planned: 0,
        actual: 0,
      };
    }
    byAssignee[assignee].total++;
    if (cat === 'done') byAssignee[assignee].done++;
    byAssignee[assignee].planned += it.plannedEffort || 0;
    byAssignee[assignee].actual += it.actualEffort || 0;
  }

  const completionRate = total > 0 ? Math.round((doneCount / total) * 100) : 0;
  const effortRate =
    plannedEffort > 0
      ? Math.round((donePlannedEffort / plannedEffort) * 100)
      : completionRate;

  const pbiTotal = byType['Product Backlog Item']?.total || 0;
  const pbiDone = byType['Product Backlog Item']?.done || 0;
  const bugTotal = byType['Bug']?.total || 0;
  const bugDone = byType['Bug']?.done || 0;
  const taskTotal = byType['Task']?.total || 0;
  const taskDone = byType['Task']?.done || 0;

  const dailyCapacitySum = capacities.reduce(
    (s, c) => s + (c.capacityPerDay || 0),
    0
  );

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
    effortRate,
    pbiTotal,
    pbiDone,
    bugTotal,
    bugDone,
    taskTotal,
    taskDone,
    dailyCapacitySum,
    byType,
    byAssignee,
  };
}

function DeltaPill({ current, compare, suffix = '', inverse = false }) {
  const diff = Number((current - compare).toFixed(1));
  if (diff === 0) {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-canvas-soft-2 text-mute text-caption-mono">
        <Minus className="w-3 h-3" /> 0{suffix}
      </span>
    );
  }
  const isPositive = diff > 0;
  const isGood = inverse ? !isPositive : isPositive;
  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-caption-mono font-medium ${
        isGood
          ? 'bg-link-bg-soft text-link-deep'
          : 'bg-warning-soft text-warning-deep'
      }`}
    >
      {isPositive ? (
        <TrendingUp className="w-3 h-3" />
      ) : (
        <TrendingDown className="w-3 h-3" />
      )}
      {isPositive ? `+${formatNumber(diff)}` : formatNumber(diff)}
      {suffix}
    </span>
  );
}

export default function SprintCompareView({
  iterations = [],
  primaryIterationPath,
  onChangePrimaryIteration,
  compareIterationPath,
  onChangeCompareIteration,
  primaryData,
  compareData,
  loadingCompare,
}) {
  const { t } = useI18n();
  const primaryIterObj = useMemo(
    () => iterations.find((i) => i.path === primaryIterationPath) || null,
    [iterations, primaryIterationPath]
  );
  const compareIterObj = useMemo(
    () => iterations.find((i) => i.path === compareIterationPath) || null,
    [iterations, compareIterationPath]
  );

  const statsA = useMemo(
    () => summarizeSprint(primaryData?.items || [], primaryData?.capacities || []),
    [primaryData]
  );
  const statsB = useMemo(
    () => summarizeSprint(compareData?.items || [], compareData?.capacities || []),
    [compareData]
  );

  const allTypes = useMemo(() => {
    const keys = new Set([
      ...Object.keys(statsA.byType),
      ...Object.keys(statsB.byType),
    ]);
    return Array.from(keys).sort(
      (a, b) =>
        (statsA.byType[b]?.total || 0) +
        (statsB.byType[b]?.total || 0) -
        ((statsA.byType[a]?.total || 0) + (statsB.byType[a]?.total || 0))
    );
  }, [statsA, statsB]);

  const allAssignees = useMemo(() => {
    const keys = new Set([
      ...Object.keys(statsA.byAssignee),
      ...Object.keys(statsB.byAssignee),
    ]);
    return Array.from(keys)
      .filter((k) => k !== 'Unassigned')
      .sort((a, b) => {
        const totalA =
          (statsA.byAssignee[a]?.planned || 0) +
          (statsB.byAssignee[a]?.planned || 0);
        const totalB =
          (statsA.byAssignee[b]?.planned || 0) +
          (statsB.byAssignee[b]?.planned || 0);
        return totalB - totalA;
      });
  }, [statsA, statsB]);

  const handleSwap = () => {
    if (!compareIterationPath) return;
    const oldPrimary = primaryIterationPath;
    onChangePrimaryIteration(compareIterationPath);
    onChangeCompareIteration(oldPrimary);
  };

  return (
    <section className="space-y-5 sm:space-y-8">
      {/* Selector Bar for Sprint A vs Sprint B */}
      <div className="bg-canvas rounded-lg p-4 sm:p-6 shadow-level-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 sm:gap-4 mb-4 sm:mb-5">
          <div>
            <div className="text-caption-mono uppercase text-mute">
              {t('SPRINT-TO-SPRINT BENCHMARKING')}
            </div>
            <h2 className="text-display-md text-ink mt-0.5">
              {t('Compare performance across 2 sprints.')}
            </h2>
          </div>

          <button
            onClick={handleSwap}
            className="h-9 px-4 rounded-pill bg-canvas-soft hover:bg-canvas-soft-2 border border-hairline text-body-sm-strong inline-flex items-center gap-2 self-start lg:self-auto"
          >
            <ArrowLeftRight className="w-4 h-4" />
            <span>{t('Swap sprints')}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-11 gap-3 sm:gap-4 items-center">
          {/* Primary Sprint */}
          <div className="md:col-span-5 p-3.5 sm:p-4 rounded-md bg-canvas-soft border border-ink">
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-caption-mono uppercase text-ink font-medium">
                {t('PRIMARY SPRINT')}
              </span>
              {primaryIterObj?.timeFrame === 'current' && (
                <span className="px-2 py-0.5 rounded-full bg-link-bg-soft text-link-deep text-[11px] font-mono">
                  {t('CURRENT')}
                </span>
              )}
            </div>
            <CustomDropdown
              value={primaryIterationPath}
              onChange={onChangePrimaryIteration}
              placeholder={t('Select primary sprint...')}
              options={iterations.map((it) => ({
                value: it.path,
                label: it.name,
                subtitle: it.path,
                badge: it.timeFrame === 'current' ? t('CURRENT') : null,
              }))}
            />
          </div>

          <div className="md:col-span-1 flex justify-center">
            <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-primary text-on-primary flex items-center justify-center font-mono text-caption">
              VS
            </div>
          </div>

          {/* Compare Sprint */}
          <div className="md:col-span-5 p-3.5 sm:p-4 rounded-md bg-canvas-soft border border-hairline">
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-caption-mono uppercase text-body">
                {t('COMPARE SPRINT')}
              </span>
              {compareIterObj && (
                <span className="text-[11px] font-mono text-mute">
                  {compareIterObj.timeFrame.toUpperCase()}
                </span>
              )}
            </div>
            <CustomDropdown
              value={compareIterationPath}
              onChange={onChangeCompareIteration}
              placeholder={t('Select comparison sprint...')}
              options={iterations.map((it) => ({
                value: it.path,
                label: it.name,
                subtitle: it.path,
                badge: it.timeFrame === 'current' ? t('CURRENT') : null,
              }))}
            />
          </div>
        </div>
      </div>

      {loadingCompare ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 sm:gap-6">
          {[1, 2, 3, 4].map((n) => (
            <div
              key={n}
              className="bg-canvas rounded-md p-5 sm:p-6 shadow-level-3 h-40 sm:h-44 animate-pulse"
            />
          ))}
        </div>
      ) : (
        <>
          {/* 4-Up Comparison KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 sm:gap-6">
            {/* 1. Completion Rate & Total Cards */}
            <div className="bg-canvas rounded-md p-5 sm:p-6 shadow-level-3 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-caption-mono uppercase text-mute">
                    {t('COMPLETION RATE')}
                  </span>
                  <DeltaPill
                    current={statsA.completionRate}
                    compare={statsB.completionRate}
                    suffix="%"
                  />
                </div>
                <div className="flex items-baseline gap-3 mt-2">
                  <span className="text-display-lg text-ink">
                    <AnimatedCounter value={statsA.completionRate} suffix="%" />
                  </span>
                  <span className="text-body-sm text-mute font-mono">
                    {t('vs {{value}}%', { value: statsB.completionRate })}
                  </span>
                </div>
              </div>
              <div className="mt-4 pt-4 border-t border-hairline flex items-center justify-between text-caption-mono">
                <span className="text-ink">
                  {primaryIterObj?.name}:{' '}
                  <strong>
                    {statsA.doneCount}/{statsA.total}
                  </strong>
                </span>
                <span className="text-mute">
                  {compareIterObj?.name}: {statsB.doneCount}/{statsB.total}
                </span>
              </div>
            </div>

            {/* 2. Planned Effort (Velocity Commitment) */}
            <div className="bg-primary text-on-primary rounded-md p-5 sm:p-6 shadow-level-3 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-caption-mono uppercase text-mute">
                    {t('PLANNED EFFORT')}
                  </span>
                  <DeltaPill
                    current={statsA.plannedEffort}
                    compare={statsB.plannedEffort}
                    suffix="h"
                  />
                </div>
                <div className="flex items-baseline gap-3 mt-2">
                  <span className="text-display-lg text-on-primary font-mono">
                    <AnimatedCounter value={statsA.plannedEffort} decimals={1} suffix="h" />
                  </span>
                  <span className="text-body-sm text-mute font-mono">
                    {t('vs {{hours}}h', { hours: formatNumber(statsB.plannedEffort) })}
                  </span>
                </div>
              </div>
              <div className="mt-4 pt-4 border-t border-white/15 flex items-center justify-between text-caption-mono">
                <span className="text-cyan">
                  {t('Done: {{hours}}h', { hours: formatNumber(statsA.donePlannedEffort) })}
                </span>
                <span className="text-mute">
                  {t('vs {{hours}}h', { hours: formatNumber(statsB.donePlannedEffort) })}
                </span>
              </div>
            </div>

            {/* 3. Actual Effort Logged */}
            <div className="bg-canvas rounded-md p-5 sm:p-6 shadow-level-3 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-caption-mono uppercase text-mute">
                    {t('ACTUAL EFFORT')}
                  </span>
                  <DeltaPill
                    current={statsA.actualEffort}
                    compare={statsB.actualEffort}
                    suffix="h"
                  />
                </div>
                <div className="flex items-baseline gap-3 mt-2">
                  <span className="text-display-lg text-ink font-mono">
                    <AnimatedCounter value={statsA.actualEffort} decimals={1} suffix="h" />
                  </span>
                  <span className="text-body-sm text-mute font-mono">
                    {t('vs {{hours}}h', { hours: formatNumber(statsB.actualEffort) })}
                  </span>
                </div>
              </div>
              <div className="mt-4 pt-4 border-t border-hairline flex items-center justify-between text-caption-mono">
                <span className="text-ink">
                  {t('Rem: {{hours}}h', { hours: formatNumber(statsA.remainingWork) })}
                </span>
                <span className="text-mute">
                  {t('vs Rem: {{hours}}h', { hours: formatNumber(statsB.remainingWork) })}
                </span>
              </div>
            </div>

            {/* 4. PBIs Delivered */}
            <div className="bg-canvas rounded-md p-5 sm:p-6 shadow-level-3 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-caption-mono uppercase text-mute">
                    {t('PBI DELIVERY')}
                  </span>
                  <DeltaPill
                    current={statsA.pbiDone}
                    compare={statsB.pbiDone}
                    suffix=" PBIs"
                  />
                </div>
                <div className="flex items-baseline gap-3 mt-2">
                  <span className="text-display-lg text-ink font-mono">
                    <AnimatedCounter value={statsA.pbiDone} />/{statsA.pbiTotal}
                  </span>
                  <span className="text-body-sm text-mute font-mono">
                    vs {statsB.pbiDone}/{statsB.pbiTotal}
                  </span>
                </div>
              </div>
              <div className="mt-4 pt-4 border-t border-hairline flex items-center justify-between text-caption-mono">
                <span className="text-ink">
                  {t('Tasks: {{done}}/{{total}}', { done: statsA.taskDone, total: statsA.taskTotal })}
                </span>
                <span className="text-mute">
                  vs {statsB.taskDone}/{statsB.taskTotal}
                </span>
              </div>
            </div>
          </div>

          {/* Work Item Type Side-by-Side Comparison */}
          <div className="bg-canvas rounded-md p-4 sm:p-6 shadow-level-3">
            <div className="text-caption-mono uppercase text-mute">
              {t('WORK ITEM TYPE COMPARISON')}
            </div>
            <h3 className="text-display-sm text-ink mt-0.5 mb-4 sm:mb-5">
              {t('Work item breakdown by type ({{primary}} vs {{compare}}).', {
                primary: primaryIterObj?.name || 'SP A',
                compare: compareIterObj?.name || 'SP B',
              })}
            </h3>

            <div className="overflow-x-auto">
              <table className="w-full border-collapse min-w-[580px]">
                <thead>
                  <tr className="bg-canvas-soft border-y border-hairline text-left">
                    <th className="py-2.5 px-3 text-caption-mono uppercase text-body">
                      {t('WORK ITEM TYPE')}
                    </th>
                    <th className="py-2.5 px-3 text-caption-mono uppercase text-ink text-right">
                      {t('{{name}} (DONE / TOTAL)', { name: primaryIterObj?.name || 'SP A' })}
                    </th>
                    <th className="py-2.5 px-3 text-caption-mono uppercase text-body text-right">
                      {t('{{name}} (DONE / TOTAL)', { name: compareIterObj?.name || 'SP B' })}
                    </th>
                    <th className="py-2.5 px-3 text-caption-mono uppercase text-ink text-right">
                      {t('{{name}} EFFORT (P / A)', { name: primaryIterObj?.name || 'SP A' })}
                    </th>
                    <th className="py-2.5 px-3 text-caption-mono uppercase text-body text-right">
                      {t('{{name}} EFFORT (P / A)', { name: compareIterObj?.name || 'SP B' })}
                    </th>
                    <th className="py-2.5 px-3 text-caption-mono uppercase text-body text-right">
                      {t('EFFORT DELTA')}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline text-body-sm">
                  {allTypes.map((type) => {
                    const a = statsA.byType[type] || {
                      total: 0,
                      done: 0,
                      planned: 0,
                      actual: 0,
                    };
                    const b = statsB.byType[type] || {
                      total: 0,
                      done: 0,
                      planned: 0,
                      actual: 0,
                    };
                    return (
                      <tr key={type} className="hover:bg-canvas-soft">
                        <td className="py-3 px-3 whitespace-nowrap">
                          <WorkItemTypeBadge type={type} showFull />
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-ink font-medium whitespace-nowrap">
                          {a.done} / {a.total}
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-body whitespace-nowrap">
                          {b.done} / {b.total}
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-ink whitespace-nowrap">
                          {formatNumber(a.planned)}h / {formatNumber(a.actual)}h
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-mute whitespace-nowrap">
                          {formatNumber(b.planned)}h / {formatNumber(b.actual)}h
                        </td>
                        <td className="py-3 px-3 text-right whitespace-nowrap">
                          <DeltaPill
                            current={a.planned}
                            compare={b.planned}
                            suffix="h"
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Team Member Velocity Comparison Table */}
          <div className="bg-canvas rounded-md p-4 sm:p-6 shadow-level-3">
            <div className="text-caption-mono uppercase text-mute">
              {t('INDIVIDUAL VELOCITY BENCHMARK')}
            </div>
            <h3 className="text-display-sm text-ink mt-0.5 mb-4 sm:mb-5">
              {t('Individual workload comparison between {{primary}} and {{compare}}.', {
                primary: primaryIterObj?.name || 'SP A',
                compare: compareIterObj?.name || 'SP B',
              })}
            </h3>

            <div className="overflow-x-auto">
              <table className="w-full border-collapse min-w-[580px]">
                <thead>
                  <tr className="bg-canvas-soft border-y border-hairline text-left">
                    <th className="py-2.5 px-3 text-caption-mono uppercase text-body">
                      {t('TEAM MEMBER')}
                    </th>
                    <th className="py-2.5 px-3 text-caption-mono uppercase text-ink text-right">
                      {t('{{name}} CARDS', { name: primaryIterObj?.name || 'SP A' })}
                    </th>
                    <th className="py-2.5 px-3 text-caption-mono uppercase text-body text-right">
                      {t('{{name}} CARDS', { name: compareIterObj?.name || 'SP B' })}
                    </th>
                    <th className="py-2.5 px-3 text-caption-mono uppercase text-ink text-right">
                      {t('{{name}} PLANNED / ACTUAL', { name: primaryIterObj?.name || 'SP A' })}
                    </th>
                    <th className="py-2.5 px-3 text-caption-mono uppercase text-body text-right">
                      {t('{{name}} PLANNED / ACTUAL', { name: compareIterObj?.name || 'SP B' })}
                    </th>
                    <th className="py-2.5 px-3 text-caption-mono uppercase text-body text-right">
                      {t('EFFORT DIFF')}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline text-body-sm">
                  {allAssignees.map((name) => {
                    const a = statsA.byAssignee[name] || {
                      total: 0,
                      done: 0,
                      planned: 0,
                      actual: 0,
                    };
                    const b = statsB.byAssignee[name] || {
                      total: 0,
                      done: 0,
                      planned: 0,
                      actual: 0,
                    };
                    return (
                      <tr key={name} className="hover:bg-canvas-soft">
                        <td className="py-3 px-3 font-medium text-ink whitespace-nowrap">
                          {name}
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-ink whitespace-nowrap">
                          {a.done}/{a.total}
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-mute whitespace-nowrap">
                          {b.done}/{b.total}
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-ink font-medium whitespace-nowrap">
                          {formatNumber(a.planned)}h / {formatNumber(a.actual)}h
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-mute whitespace-nowrap">
                          {formatNumber(b.planned)}h / {formatNumber(b.actual)}h
                        </td>
                        <td className="py-3 px-3 text-right whitespace-nowrap">
                          <DeltaPill
                            current={a.planned}
                            compare={b.planned}
                            suffix="h"
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
