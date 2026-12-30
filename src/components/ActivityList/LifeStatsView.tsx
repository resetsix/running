import { useMemo } from 'react';
import BackIcon from '@/components/BackIcon';
import InstantTooltipHost from '@/components/InstantTooltip';
import {
  Activity,
  DIST_UNIT,
  M_TO_DIST,
  convertMovingTime2Sec,
  formatPace,
  normalizeActivitySportType,
  shouldIncludeActivityInAveragePace,
} from '@/utils/utils';
import styles from './LifeStatsView.module.css';

interface LifeStatsViewProps {
  activities: Activity[];
  sportType: string;
  selectedYear: string | null;
  language: 'zh-CN' | 'en';
  onSelectYear: (_year: string | null) => void;
}

const BIRTH_YEAR = 2002;
const BIRTH_MONTH = 7; // July 2002
const TOTAL_LIFE_YEARS = 100;
const YEARS_PER_ROW = 5; // Exact 5 years (60 months) per row -> clean 0/5/10/15/.../95 age axis
const MONTHS_PER_YEAR = 12;

interface MonthStats {
  distanceM: number;
  count: number;
  paceMeters: number;
  paceSeconds: number;
}

interface DayDot {
  date: string;
  monthIndex: number;
  day: number;
  distanceM: number;
  count: number;
  avgSpeed: number;
  level: 0 | 1 | 2 | 3 | 4;
}

const MONTH_LABELS_ZH = [
  '1月',
  '2月',
  '3月',
  '4月',
  '5月',
  '6月',
  '7月',
  '8月',
  '9月',
  '10月',
  '11月',
  '12月',
];
const MONTH_LABELS_EN = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

const getMonthLevel = (distanceM: number): 0 | 1 | 2 | 3 | 4 => {
  if (distanceM <= 0) return 0;
  const km = distanceM / 1000;
  if (km < 20) return 1;
  if (km < 50) return 2;
  if (km < 100) return 3;
  return 4;
};

const getDayLevel = (distanceM: number): 0 | 1 | 2 | 3 | 4 => {
  if (distanceM <= 0) return 0;
  const km = distanceM / 1000;
  if (km < 5) return 1;
  if (km < 10) return 2;
  if (km < 20) return 3;
  return 4;
};

const sportTitle = (sportType: string, isChinese: boolean): string => {
  const zh: Record<string, string> = {
    all: '全部运动',
    running: '跑步',
    walking: '步行',
    cycling: '骑行',
    hiking: '徒步',
    swimming: '游泳',
    skiing: '滑雪',
  };
  const en: Record<string, string> = {
    all: 'All Activities',
    running: 'Running',
    walking: 'Walking',
    cycling: 'Cycling',
    hiking: 'Hiking',
    swimming: 'Swimming',
    skiing: 'Skiing',
  };
  return (isChinese ? zh : en)[sportType] ?? sportType;
};

const computeLongestStreak = (dates: string[]): number => {
  if (dates.length === 0) return 0;
  const unique = Array.from(new Set(dates)).sort();
  let maxStreak = 1;
  let current = 1;
  for (let i = 1; i < unique.length; i += 1) {
    const prev = new Date(`${unique[i - 1]}T00:00:00`).getTime();
    const curr = new Date(`${unique[i]}T00:00:00`).getTime();
    if (Math.round((curr - prev) / 86_400_000) === 1) {
      current += 1;
      if (current > maxStreak) maxStreak = current;
    } else {
      current = 1;
    }
  }
  return maxStreak;
};

const LifeStatsView = ({
  activities,
  sportType,
  selectedYear,
  language,
  onSelectYear,
}: LifeStatsViewProps) => {
  const isChinese = language === 'zh-CN';

  const filteredActivities = useMemo(() => {
    if (sportType === 'all') return activities;
    return activities.filter(
      (activity) => normalizeActivitySportType(activity.type) === sportType
    );
  }, [activities, sportType]);

  // Shared monthly lookup + active calendar years
  const { monthMap, activeYears, activeMonthCount, totalLifeDistanceKm } =
    useMemo(() => {
      const map = new Map<string, MonthStats>();
      const yearSet = new Set<number>();
      let sumDistM = 0;

      for (const act of filteredActivities) {
        const ym = act.start_date_local.slice(0, 7);
        const y = Number(act.start_date_local.slice(0, 4));
        if (!Number.isNaN(y)) yearSet.add(y);

        const dist = act.distance || 0;
        const timeS = convertMovingTime2Sec(act.moving_time);
        const includePace =
          shouldIncludeActivityInAveragePace(act) && dist > 0 && timeS > 0;
        sumDistM += dist;

        const existing = map.get(ym);
        if (existing) {
          existing.distanceM += dist;
          existing.count += 1;
          if (includePace) {
            existing.paceMeters += dist;
            existing.paceSeconds += timeS;
          }
        } else {
          map.set(ym, {
            distanceM: dist,
            count: 1,
            paceMeters: includePace ? dist : 0,
            paceSeconds: includePace ? timeS : 0,
          });
        }
      }

      const years = Array.from(yearSet).sort((a, b) => b - a);
      return {
        monthMap: map,
        activeYears: years,
        activeMonthCount: map.size,
        totalLifeDistanceKm: (sumDistM / M_TO_DIST).toFixed(1),
      };
    }, [filteredActivities]);

  // Year summary stats when a specific year is selected
  const yearSummary = useMemo(() => {
    if (!selectedYear) return null;
    const yearNum = Number(selectedYear);
    const yearActs = filteredActivities.filter(
      (a) => a.start_date_local.slice(0, 4) === selectedYear
    );

    let totalDistanceM = 0;
    let totalTimeS = 0;
    let paceDistanceM = 0;
    let paceTimeS = 0;
    let longestM = 0;
    let hrSum = 0;
    let hrCount = 0;
    let fullCount = 0;
    let halfCount = 0;
    let tenKCount = 0;

    const dayBuckets = new Map<
      string,
      {
        distanceM: number;
        count: number;
        paceMeters: number;
        paceSeconds: number;
      }
    >();
    const activeDates: string[] = [];

    for (const act of yearActs) {
      const dist = act.distance || 0;
      const timeS = convertMovingTime2Sec(act.moving_time);
      const distKm = dist / 1000;
      totalDistanceM += dist;
      totalTimeS += timeS;
      if (dist > longestM) longestM = dist;

      if (shouldIncludeActivityInAveragePace(act) && dist > 0 && timeS > 0) {
        paceDistanceM += dist;
        paceTimeS += timeS;
      }

      if (act.average_heartrate) {
        hrSum += act.average_heartrate;
        hrCount += 1;
      }

      if (distKm >= 42) fullCount += 1;
      else if (distKm >= 21) halfCount += 1;
      else if (distKm >= 10) tenKCount += 1;

      const dateStr = act.start_date_local.slice(0, 10);
      activeDates.push(dateStr);
      const prev = dayBuckets.get(dateStr);
      if (prev) {
        prev.distanceM += dist;
        prev.count += 1;
        if (act.average_speed > 0 && dist > 0) {
          prev.paceMeters += dist;
          prev.paceSeconds += dist / act.average_speed;
        }
      } else {
        dayBuckets.set(dateStr, {
          distanceM: dist,
          count: 1,
          paceMeters: act.average_speed > 0 && dist > 0 ? dist : 0,
          paceSeconds:
            act.average_speed > 0 && dist > 0 ? dist / act.average_speed : 0,
        });
      }
    }

    const firstDateStr = filteredActivities.reduce<string | null>(
      (earliest, act) => {
        const d = act.start_date_local.slice(0, 10);
        return !earliest || d < earliest ? d : earliest;
      },
      null
    );
    const daysSinceFirst = firstDateStr
      ? Math.max(
          1,
          Math.floor(
            (Date.now() - new Date(`${firstDateStr}T00:00:00`).getTime()) /
              86_400_000
          )
        )
      : null;

    const dots: DayDot[] = [];
    for (let monthIndex = 0; monthIndex < 12; monthIndex += 1) {
      const daysInMonth = new Date(yearNum, monthIndex + 1, 0).getDate();
      for (let day = 1; day <= daysInMonth; day += 1) {
        const date = `${selectedYear}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
        const bucket = dayBuckets.get(date);
        const distanceM = bucket?.distanceM ?? 0;
        const avgSpeed =
          bucket && bucket.paceSeconds > 0
            ? bucket.paceMeters / bucket.paceSeconds
            : 0;
        dots.push({
          date,
          monthIndex,
          day,
          distanceM,
          count: bucket?.count ?? 0,
          avgSpeed,
          level: getDayLevel(distanceM),
        });
      }
    }

    const avgPace =
      paceDistanceM > 0 && paceTimeS > 0
        ? formatPace(paceDistanceM / paceTimeS)
        : `0'00"`;

    const hours = Math.floor(totalTimeS / 3600);
    const mins = Math.floor((totalTimeS % 3600) / 60);

    return {
      count: yearActs.length,
      totalDistance: (totalDistanceM / M_TO_DIST).toFixed(1),
      avgPace,
      streak: computeLongestStreak(activeDates),
      durationHours: hours,
      durationMins: mins,
      longest: (longestM / M_TO_DIST).toFixed(1),
      avgHeartRate: hrCount > 0 ? Math.round(hrSum / hrCount) : null,
      daysSinceFirst,
      milestones:
        sportType === 'running'
          ? [
              { label: isChinese ? '全马' : 'Full', count: fullCount },
              { label: isChinese ? '半马' : 'Half', count: halfCount },
              { label: '10K', count: tenKCount },
            ]
          : [
              { label: '42K+', count: fullCount },
              { label: '21-42K', count: halfCount },
              { label: '10-21K', count: tenKCount },
            ],
      dots,
    };
  }, [filteredActivities, isChinese, selectedYear, sportType]);

  // Render Year Summary when a year is selected
  if (selectedYear && yearSummary) {
    const colStep = 26;
    const rowStep = 12;
    const topPad = 20;
    const leftPad = 8;
    const svgW = leftPad + 12 * colStep;
    const svgH = topPad + 31 * rowStep;
    const activeMilestones = yearSummary.milestones.filter((m) => m.count > 0);
    const countLabel =
      sportType === 'running'
        ? isChinese
          ? '跑步次数'
          : 'Runs'
        : isChinese
          ? '活动次数'
          : 'Activities';

    return (
      <div className={styles.lifeWrapper} data-life-view="year-summary">
        <div className={styles.yearPanel}>
          <div className={styles.yearPanelHeader}>
            <div className={styles.titleGroup}>
              <h2 className={styles.sectionTitle}>{selectedYear}</h2>
              <span className={styles.readout}>
                {sportTitle(sportType, isChinese)}
              </span>
            </div>
            <button
              type="button"
              className={styles.backLink}
              onClick={() => onSelectYear(null)}
            >
              <BackIcon className={styles.backLinkIcon} />
              <span>{isChinese ? '返回生涯' : 'Back to Life'}</span>
            </button>
          </div>

          <div className={styles.yearGrid}>
            <div className={styles.yearLeft}>
              {yearSummary.daysSinceFirst !== null && (
                <div className={styles.eyebrow}>
                  {isChinese
                    ? `已记录 ${yearSummary.daysSinceFirst} 天`
                    : `Active for ${yearSummary.daysSinceFirst} days`}
                </div>
              )}

              <div className={styles.statsGrid}>
                <div className={styles.statItem}>
                  <span className={styles.statLabel}>
                    {isChinese ? '总距离' : 'Distance'}
                  </span>
                  <span className={styles.statValue}>
                    {yearSummary.totalDistance}
                    <span className={styles.statUnit}>{DIST_UNIT}</span>
                  </span>
                </div>
                <div className={styles.statItem}>
                  <span className={styles.statLabel}>{countLabel}</span>
                  <span className={styles.statValue}>{yearSummary.count}</span>
                </div>
                <div className={styles.statItem}>
                  <span className={styles.statLabel}>
                    {isChinese ? '平均配速' : 'Avg Pace'}
                  </span>
                  <span className={styles.statValue}>
                    {yearSummary.avgPace}
                  </span>
                </div>
                <div className={styles.statItem}>
                  <span className={styles.statLabel}>
                    {isChinese ? '连跑' : 'Streak'}
                  </span>
                  <span className={styles.statValue}>
                    {yearSummary.streak}
                    <span className={styles.statUnit}>
                      {isChinese ? '天' : 'd'}
                    </span>
                  </span>
                </div>
                <div className={styles.statItem}>
                  <span className={styles.statLabel}>
                    {isChinese ? '时长' : 'Duration'}
                  </span>
                  <span className={styles.statValue}>
                    {yearSummary.durationHours}
                    <span className={styles.statUnit}>
                      {isChinese ? '时' : 'h'}
                    </span>
                    {yearSummary.durationMins > 0 && (
                      <>
                        {yearSummary.durationMins}
                        <span className={styles.statUnit}>
                          {isChinese ? '分' : 'm'}
                        </span>
                      </>
                    )}
                  </span>
                </div>
                <div className={styles.statItem}>
                  <span className={styles.statLabel}>
                    {isChinese ? '最远' : 'Longest'}
                  </span>
                  <span className={styles.statValue}>
                    {yearSummary.longest}
                    <span className={styles.statUnit}>{DIST_UNIT}</span>
                  </span>
                </div>
                {yearSummary.avgHeartRate !== null && (
                  <div className={styles.statItem}>
                    <span className={styles.statLabel}>
                      {isChinese ? '平均心率' : 'Avg HR'}
                    </span>
                    <span className={styles.statValue}>
                      {yearSummary.avgHeartRate}
                      <span className={styles.statUnit}>bpm</span>
                    </span>
                  </div>
                )}
              </div>

              {activeMilestones.length > 0 && (
                <div className={styles.milestonesBlock}>
                  <span className={styles.statLabel}>
                    {isChinese ? '里程碑' : 'Milestones'}
                  </span>
                  <div className={styles.milestoneList}>
                    {activeMilestones.map((m) => (
                      <span key={m.label} className={styles.milestoneBadge}>
                        <span>{m.label}</span>
                        <span className={styles.milestoneCount}>
                          {m.count}x
                        </span>
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <div className={styles.yearFooter}>
                <span>未有期</span>
                <span>追风赶月莫停留/{selectedYear}</span>
              </div>
            </div>

            <InstantTooltipHost className={styles.yearRight}>
              <svg
                className={styles.dotsSvg}
                viewBox={`0 0 ${svgW} ${svgH}`}
                role="img"
                aria-label={`${selectedYear} daily activity dots`}
              >
                {Array.from({ length: 12 }, (_, m) => (
                  <text
                    key={m}
                    x={leftPad + m * colStep + colStep / 2}
                    y={11}
                    textAnchor="middle"
                    className={styles.monthAxis}
                  >
                    {isChinese ? `${m + 1}月` : `${m + 1}`}
                  </text>
                ))}
                {yearSummary.dots.map((dot) => {
                  const cx = leftPad + dot.monthIndex * colStep + colStep / 2;
                  const cy = topPad + (dot.day - 1) * rowStep + rowStep / 2;
                  if (dot.level === 0) {
                    return (
                      <circle
                        key={dot.date}
                        cx={cx}
                        cy={cy}
                        r={3.2}
                        className={styles.dayEmpty}
                      />
                    );
                  }
                  const levelClass =
                    dot.level === 4
                      ? styles.molL4
                      : dot.level === 3
                        ? styles.molL3
                        : dot.level === 2
                          ? styles.molL2
                          : styles.molL1;
                  const tooltip = `${dot.date} · ${(dot.distanceM / M_TO_DIST).toFixed(2)} ${DIST_UNIT}${
                    dot.avgSpeed > 0
                      ? ` · ${formatPace(dot.avgSpeed)}/${DIST_UNIT}`
                      : ''
                  }`;
                  return (
                    <circle
                      key={dot.date}
                      cx={cx}
                      cy={cy}
                      r={3.6}
                      data-tip={tooltip}
                      aria-label={tooltip}
                      className={`${styles.dayActive} ${levelClass}`}
                    />
                  );
                })}
              </svg>
            </InstantTooltipHost>
          </div>
        </div>
      </div>
    );
  }

  // Decade-aligned 100-year Life Horizon geometry:
  // 20 rows × 5 calendar years/row (each year = 12 months), grouped in 10-year pairs
  const now = new Date();
  const currentYmKey = now.getFullYear() * 12 + now.getMonth();
  const rowCount = TOTAL_LIFE_YEARS / YEARS_PER_ROW; // 20 rows (0–4 .. 95–99)
  const cellStep = 9.2;
  const yearGap = 7.5;
  const yearBlockW = MONTHS_PER_YEAR * cellStep;
  const leftAxisW = 58;
  const topAxisH = 20;
  const rowStep = 13.5;
  const decadeGap = 6;
  const horizonW =
    leftAxisW + YEARS_PER_ROW * yearBlockW + (YEARS_PER_ROW - 1) * yearGap + 6;
  const horizonH =
    topAxisH + rowCount * rowStep + (rowCount / 2 - 1) * decadeGap + 4;
  const monthHeaders = isChinese ? MONTH_LABELS_ZH : MONTH_LABELS_EN;

  return (
    <div className={styles.lifeWrapper} data-life-view="month-of-life">
      {/* Part A: Calendar-Accurate Active Years × 12 Months Matrix */}
      <section className={styles.section}>
        <div className={styles.sectionHeader}>
          <div className={styles.titleGroup}>
            <h2 className={styles.sectionTitle}>
              {isChinese
                ? `年度月历 · ${sportTitle(sportType, true)}`
                : `Yearly Calendar · ${sportTitle(sportType, false)}`}
            </h2>
            <span className={styles.readout}>
              {isChinese
                ? `${activeYears.length} 个年份 · ${activeMonthCount} 个活跃月 · 累计 ${totalLifeDistanceKm} ${DIST_UNIT}`
                : `${activeYears.length} years · ${activeMonthCount} active months · ${totalLifeDistanceKm} ${DIST_UNIT}`}
            </span>
          </div>
          <div className={styles.legend} aria-hidden="true">
            <span>{isChinese ? '少' : 'Less'}</span>
            <span className={`${styles.swatch} ${styles.swatchFuture}`} />
            <span className={`${styles.swatch} ${styles.swatchL1}`} />
            <span className={`${styles.swatch} ${styles.swatchL2}`} />
            <span className={`${styles.swatch} ${styles.swatchL3}`} />
            <span className={`${styles.swatch} ${styles.swatchL4}`} />
            <span>{isChinese ? '多' : 'More'}</span>
          </div>
        </div>

        <InstantTooltipHost className={styles.matrixScroll}>
          <table className={styles.monthMatrix}>
            <thead>
              <tr>
                <th>{isChinese ? '年份' : 'Year'}</th>
                {monthHeaders.map((label) => (
                  <th key={label}>{label}</th>
                ))}
                <th>{isChinese ? '年度合计' : 'Total'}</th>
              </tr>
            </thead>
            <tbody>
              {activeYears.map((y) => {
                let yearDistM = 0;
                let yearCount = 0;
                return (
                  <tr
                    key={y}
                    className={styles.matrixYearRow}
                    onClick={() => onSelectYear(String(y))}
                  >
                    <td className={styles.matrixYearLabel}>{y}</td>
                    {Array.from({ length: 12 }, (_, mIdx) => {
                      const key = `${y}-${String(mIdx + 1).padStart(2, '0')}`;
                      const stats = monthMap.get(key);
                      const distM = stats?.distanceM ?? 0;
                      const count = stats?.count ?? 0;
                      yearDistM += distM;
                      yearCount += count;
                      const level = getMonthLevel(distM);
                      const levelClass =
                        level === 4
                          ? styles.matrixCellL4
                          : level === 3
                            ? styles.matrixCellL3
                            : level === 2
                              ? styles.matrixCellL2
                              : level === 1
                                ? styles.matrixCellL1
                                : styles.matrixCellEmpty;
                      const kmVal = distM / M_TO_DIST;
                      const displayVal =
                        distM > 0
                          ? kmVal >= 10
                            ? kmVal.toFixed(0)
                            : kmVal.toFixed(1)
                          : '';
                      const paceStr =
                        stats && stats.paceSeconds > 0
                          ? ` · ${formatPace(stats.paceMeters / stats.paceSeconds)}/${DIST_UNIT}`
                          : '';
                      const tooltip =
                        distM > 0
                          ? isChinese
                            ? `${key} · ${count} 次 · ${kmVal.toFixed(1)} ${DIST_UNIT}${paceStr}`
                            : `${key} · ${count}x · ${kmVal.toFixed(1)} ${DIST_UNIT}${paceStr}`
                          : key;

                      return (
                        <td
                          key={key}
                          className={`${styles.matrixCell} ${levelClass}`}
                          data-tip={tooltip}
                          aria-label={tooltip}
                        >
                          {displayVal}
                        </td>
                      );
                    })}
                    <td className={styles.matrixTotal}>
                      {(yearDistM / M_TO_DIST).toFixed(1)} {DIST_UNIT} ·{' '}
                      {yearCount}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </InstantTooltipHost>
      </section>

      {/* Part B: Clean Decade-Aligned 100-Year Life Horizon (Exact 5 years/row, 12-month year groups) */}
      <section className={styles.section}>
        <div className={styles.sectionHeader}>
          <div className={styles.titleGroup}>
            <h2 className={styles.sectionTitle}>
              {isChinese ? '百年刻度' : '100-Year Horizon'}
            </h2>
            <span className={styles.readout}>
              {isChinese
                ? `始于 ${BIRTH_YEAR}.${String(BIRTH_MONTH).padStart(2, '0')} · 每行 5 岁，两行十年 · 每格 1 个月`
                : `Since ${BIRTH_YEAR}.${String(BIRTH_MONTH).padStart(2, '0')} · 5 yrs/row, grouped by decade · 1 cell = 1 month`}
            </span>
          </div>
          <div className={styles.legend} aria-hidden="true">
            <span>{isChinese ? '已过' : 'Past'}</span>
            <span className={`${styles.swatch} ${styles.swatchPast}`} />
            <span>{isChinese ? '未到' : 'Ahead'}</span>
            <span className={`${styles.swatch} ${styles.swatchFuture}`} />
          </div>
        </div>

        <InstantTooltipHost className={styles.matrixScroll}>
          <svg
            className={styles.horizonSvg}
            viewBox={`0 0 ${horizonW} ${horizonH}`}
            role="img"
            aria-label="100-year life horizon"
          >
            <text
              x={leftAxisW - 8}
              y={11}
              textAnchor="end"
              className={styles.horizonYearColLabel}
            >
              {isChinese ? '岁数' : 'Age'}
            </text>
            {Array.from({ length: YEARS_PER_ROW }, (_, yCol) => (
              <text
                key={yCol}
                x={leftAxisW + yCol * (yearBlockW + yearGap) + yearBlockW / 2}
                y={11}
                textAnchor="middle"
                className={styles.horizonYearColLabel}
              >
                {`${yCol} / ${yCol + YEARS_PER_ROW}`}
              </text>
            ))}

            {Array.from({ length: rowCount }, (_, row) => {
              const startAge = row * YEARS_PER_ROW;
              const endAge = startAge + YEARS_PER_ROW - 1;
              const decadeIndex = Math.floor(row / 2);
              const cy =
                topAxisH +
                row * rowStep +
                decadeIndex * decadeGap +
                rowStep / 2;
              const isDecadeStart = row % 2 === 0;

              return (
                <g key={row}>
                  <text
                    x={leftAxisW - 8}
                    y={cy + 3}
                    textAnchor="end"
                    className={
                      isDecadeStart ? styles.ageLabel : styles.ageLabelMinor
                    }
                  >
                    {isChinese
                      ? `${startAge}–${endAge}岁`
                      : `${startAge}–${endAge}`}
                  </text>
                  {Array.from({ length: YEARS_PER_ROW }, (_, yOffset) => {
                    const age = startAge + yOffset;
                    const blockX = leftAxisW + yOffset * (yearBlockW + yearGap);

                    return Array.from({ length: MONTHS_PER_YEAR }, (_, m) => {
                      const monthIdx = age * 12 + m;
                      const calYear =
                        BIRTH_YEAR +
                        Math.floor((BIRTH_MONTH - 1 + monthIdx) / 12);
                      const calMonth = ((BIRTH_MONTH - 1 + monthIdx) % 12) + 1;
                      const ymKey = calYear * 12 + (calMonth - 1);
                      const isPast = ymKey <= currentYmKey;
                      const isCurrentMonth = ymKey === currentYmKey;
                      const key = `${calYear}-${String(calMonth).padStart(2, '0')}`;
                      const stats = monthMap.get(key);
                      const distM = stats?.distanceM ?? 0;
                      const level = getMonthLevel(distM);
                      const cx = blockX + m * cellStep + cellStep / 2;
                      const tooltip =
                        distM > 0
                          ? isChinese
                            ? `${key}（${age}岁）· ${stats?.count ?? 0} 次 · ${(distM / M_TO_DIST).toFixed(1)} ${DIST_UNIT}`
                            : `${key} (Age ${age}) · ${stats?.count ?? 0}x · ${(distM / M_TO_DIST).toFixed(1)} ${DIST_UNIT}`
                          : isChinese
                            ? `${key}（${age}岁）`
                            : `${key} (Age ${age})`;

                      const levelClass =
                        level === 4
                          ? styles.molL4
                          : level === 3
                            ? styles.molL3
                            : level === 2
                              ? styles.molL2
                              : level === 1
                                ? styles.molL1
                                : isPast
                                  ? styles.molPast
                                  : styles.molFuture;

                      return (
                        <g key={key}>
                          <rect
                            x={cx - 3.2}
                            y={cy - 3.2}
                            width={6.4}
                            height={6.4}
                            rx={1.5}
                            data-tip={tooltip}
                            aria-label={tooltip}
                            className={`${level > 0 ? styles.molActive : ''} ${levelClass}`}
                            onClick={
                              level > 0
                                ? () => onSelectYear(String(calYear))
                                : undefined
                            }
                          />
                          {isCurrentMonth && (
                            <rect
                              x={cx - 4.4}
                              y={cy - 4.4}
                              width={8.8}
                              height={8.8}
                              rx={2.2}
                              className={styles.molNowRing}
                            />
                          )}
                        </g>
                      );
                    });
                  })}
                </g>
              );
            })}
          </svg>
        </InstantTooltipHost>
      </section>
    </div>
  );
};

export default LifeStatsView;
