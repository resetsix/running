import { memo, useMemo } from 'react';
import useActivities from '@/hooks/useActivities';
import { useLanguage } from '@/hooks/useLanguage';
import InstantTooltipHost from '@/components/InstantTooltip';
import {
  Activity,
  DIST_UNIT,
  M_TO_DIST,
  RunIds,
  formatPace,
  getDisplayLocationForRun,
  pathForRun,
} from '@/utils/utils';
import styles from './style.module.css';

export type SvgSelectSource = {
  type: 'day' | 'route';
  key: string;
};

interface SVGStatProps {
  onSelectRuns?: (_runIds: RunIds, _source?: SvgSelectSource) => void;
  selectedRunIds?: RunIds;
  flashTarget?: { type: 'day' | 'route'; key: string; nonce: number } | null;
}

interface DayBucket {
  date: string;
  distanceM: number;
  runs: Activity[];
  runIds: RunIds;
  avgSpeed: number;
  location: string;
}

interface ActiveCell {
  date: string;
  x: number;
  y: number;
  level: 1 | 2 | 3 | 4;
  bucket: DayBucket;
}

interface YearGridData {
  year: number;
  runCount: number;
  totalDistanceM: number;
  weeksCount: number;
  showMonths: boolean;
  topOffset: number;
  monthMarkers: { month: number; weekIndex: number }[];
  emptyCellsPath: string;
  activeCells: ActiveCell[];
}

interface MilestoneRouteCardBase {
  run: Activity;
  dateLabel: string;
  distanceLabel: string;
  paceLabel: string;
  milestoneKind: 'fm' | 'hm' | null;
  svgPath: string | null;
  startPoint: [number, number] | null;
  endPoint: [number, number] | null;
}

interface PrecomputedSvgStatData {
  sourceActivities: Activity[];
  yearGrids: YearGridData[];
  totalRuns: number;
  totalDistanceKm: string;
  milestoneCards: MilestoneRouteCardBase[];
}

const CELL_SIZE = 9.5;
const CELL_GAP = 2.6;
const CELL_STEP = CELL_SIZE + CELL_GAP;
const CELL_RADIUS = 2.2;
const CELL_INNER_SPAN = Number((CELL_SIZE - CELL_RADIUS * 2).toFixed(2));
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
const MILESTONE_MIN_METERS = 10_000;
const ROUTE_VIEWBOX_W = 148;
const ROUTE_VIEWBOX_H = 84;
const ROUTE_PAD = 10;

const getIntensityLevel = (distanceM: number): 0 | 1 | 2 | 3 | 4 => {
  if (distanceM <= 0) return 0;
  if (distanceM < 5_000) return 1;
  if (distanceM < 10_000) return 2;
  if (distanceM < 20_000) return 3;
  return 4;
};

const formatDateIso = (year: number, monthIndex: number, day: number): string =>
  `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;

const formatCoord = (value: number): string =>
  Number(value.toFixed(2)).toString();

const appendRoundedRectPath = (x: number, y: number): string => {
  const startX = formatCoord(x + CELL_RADIUS);
  const startY = formatCoord(y);
  const r = CELL_RADIUS;
  const span = CELL_INNER_SPAN;
  return `M${startX} ${startY}h${span}a${r} ${r} 0 0 1 ${r} ${r}v${span}a${r} ${r} 0 0 1 -${r} ${r}h-${span}a${r} ${r} 0 0 1 -${r} -${r}v-${span}a${r} ${r} 0 0 1 ${r} -${r}z`;
};

const buildYearGrid = (
  year: number,
  dayMap: Map<string, DayBucket>,
  showMonths: boolean
): YearGridData => {
  const jan1 = new Date(year, 0, 1);
  const dec31 = new Date(year, 11, 31);
  const startDayOfWeek = (jan1.getDay() + 6) % 7; // Monday = 0
  const topOffset = showMonths ? 16 : 0;

  const emptyPathParts: string[] = [];
  const activeCells: ActiveCell[] = [];
  const monthMarkers: YearGridData['monthMarkers'] = [];
  const seenMonths = new Set<number>();

  let runCount = 0;
  let totalDistanceM = 0;
  let maxWeekIndex = 0;

  for (
    let cursor = new Date(jan1.getTime()), dayOffset = 0;
    cursor <= dec31;
    cursor.setDate(cursor.getDate() + 1), dayOffset += 1
  ) {
    const month = cursor.getMonth();
    const day = cursor.getDate();
    const absoluteSlot = startDayOfWeek + dayOffset;
    const weekIndex = Math.floor(absoluteSlot / 7);
    const dayIndex = absoluteSlot % 7;
    if (weekIndex > maxWeekIndex) maxWeekIndex = weekIndex;

    if (!seenMonths.has(month)) {
      seenMonths.add(month);
      monthMarkers.push({ month, weekIndex });
    }

    const x = weekIndex * CELL_STEP;
    const y = topOffset + dayIndex * CELL_STEP;
    const date = formatDateIso(year, month, day);
    const bucket = dayMap.get(date);
    if (bucket) {
      runCount += bucket.runs.length;
      totalDistanceM += bucket.distanceM;
      const level = getIntensityLevel(bucket.distanceM);
      activeCells.push({
        date,
        x,
        y,
        level: level === 0 ? 1 : level,
        bucket,
      });
    } else {
      emptyPathParts.push(appendRoundedRectPath(x, y));
    }
  }

  return {
    year,
    runCount,
    totalDistanceM,
    weeksCount: maxWeekIndex + 1,
    showMonths,
    topOffset,
    monthMarkers,
    emptyCellsPath: emptyPathParts.join(''),
    activeCells,
  };
};

const projectRouteToSvg = (
  run: Activity
): {
  svgPath: string | null;
  startPoint: [number, number] | null;
  endPoint: [number, number] | null;
} => {
  const coords = pathForRun(run);
  if (coords.length < 2) {
    return { svgPath: null, startPoint: null, endPoint: null };
  }

  let minLng = Infinity;
  let maxLng = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;
  for (const [lng, lat] of coords) {
    if (lng < minLng) minLng = lng;
    if (lng > maxLng) maxLng = lng;
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
  }

  const meanLatRad = (((minLat + maxLat) / 2) * Math.PI) / 180;
  const lngScale = Math.cos(meanLatRad);
  const spanX = Math.max((maxLng - minLng) * lngScale, 1e-6);
  const spanY = Math.max(maxLat - minLat, 1e-6);

  const innerW = ROUTE_VIEWBOX_W - ROUTE_PAD * 2;
  const innerH = ROUTE_VIEWBOX_H - ROUTE_PAD * 2;
  const scale = Math.min(innerW / spanX, innerH / spanY);
  const drawnW = spanX * scale;
  const drawnH = spanY * scale;
  const offsetX = ROUTE_PAD + (innerW - drawnW) / 2;
  const offsetY = ROUTE_PAD + (innerH - drawnH) / 2;

  // Downsample very dense polylines for crisp, lightweight thumbnail rendering
  const stride = Math.max(1, Math.floor(coords.length / 120));
  const projected: [number, number][] = [];
  for (let i = 0; i < coords.length; i += stride) {
    const [lng, lat] = coords[i];
    const x = offsetX + (lng - minLng) * lngScale * scale;
    const y = offsetY + (maxLat - lat) * scale;
    projected.push([Number(x.toFixed(1)), Number(y.toFixed(1))]);
  }
  const [lastLng, lastLat] = coords[coords.length - 1];
  const lastX = Number(
    (offsetX + (lastLng - minLng) * lngScale * scale).toFixed(1)
  );
  const lastY = Number((offsetY + (maxLat - lastLat) * scale).toFixed(1));
  const tail = projected[projected.length - 1];
  if (!tail || tail[0] !== lastX || tail[1] !== lastY) {
    projected.push([lastX, lastY]);
  }

  const svgPath = projected
    .map(([x, y], index) => `${index === 0 ? 'M' : 'L'}${x} ${y}`)
    .join(' ');

  return {
    svgPath,
    startPoint: projected[0] ?? null,
    endPoint: projected[projected.length - 1] ?? null,
  };
};

let cachedSvgStatData: PrecomputedSvgStatData | null = null;

const getPrecomputedSvgStatData = (
  runningActivities: Activity[],
  runningYears: string[]
): PrecomputedSvgStatData => {
  if (
    cachedSvgStatData &&
    cachedSvgStatData.sourceActivities === runningActivities
  ) {
    return cachedSvgStatData;
  }

  const dayMap = new Map<string, DayBucket>();
  let totalDistM = 0;

  for (const run of runningActivities) {
    const date = run.start_date_local.slice(0, 10);
    totalDistM += run.distance || 0;
    const existing = dayMap.get(date);
    if (existing) {
      existing.distanceM += run.distance || 0;
      existing.runs.push(run);
      existing.runIds.push(run.run_id);
    } else {
      dayMap.set(date, {
        date,
        distanceM: run.distance || 0,
        runs: [run],
        runIds: [run.run_id],
        avgSpeed: run.average_speed || 0,
        location: getDisplayLocationForRun(run),
      });
    }
  }

  for (const bucket of dayMap.values()) {
    let meters = 0;
    let seconds = 0;
    for (const r of bucket.runs) {
      if (r.average_speed > 0 && r.distance > 0) {
        meters += r.distance;
        seconds += r.distance / r.average_speed;
      }
    }
    bucket.avgSpeed = seconds > 0 ? meters / seconds : 0;
  }

  const numericYears = runningYears
    .map((y) => Number(y))
    .filter((y) => !Number.isNaN(y))
    .sort((a, b) => b - a);

  const yearGrids = numericYears.map((y, index) =>
    buildYearGrid(y, dayMap, index === 0)
  );

  const milestoneCards: MilestoneRouteCardBase[] = runningActivities
    .filter((run) => (run.distance || 0) >= MILESTONE_MIN_METERS)
    .sort((a, b) => b.start_date_local.localeCompare(a.start_date_local))
    .map((run) => {
      const distKm = run.distance / 1000;
      const milestoneKind = distKm >= 42 ? 'fm' : distKm >= 21 ? 'hm' : null;
      const { svgPath, startPoint, endPoint } = projectRouteToSvg(run);
      return {
        run,
        dateLabel: run.start_date_local.slice(0, 10).replace(/-/g, '.'),
        distanceLabel: `${(run.distance / M_TO_DIST).toFixed(1)} ${DIST_UNIT}`,
        paceLabel: run.average_speed ? formatPace(run.average_speed) : '-',
        milestoneKind,
        svgPath,
        startPoint,
        endPoint,
      };
    });

  cachedSvgStatData = {
    sourceActivities: runningActivities,
    yearGrids,
    totalRuns: runningActivities.length,
    totalDistanceKm: (totalDistM / M_TO_DIST).toFixed(1),
    milestoneCards,
  };
  return cachedSvgStatData;
};

const SVGStat = ({
  onSelectRuns,
  selectedRunIds = [],
  flashTarget = null,
}: SVGStatProps) => {
  const { runningActivities, runningYears } = useActivities();
  const { language } = useLanguage();
  const isChinese = language === 'zh-CN';

  const selectedIdSet = useMemo(
    () => new Set(selectedRunIds),
    [selectedRunIds]
  );

  const { yearGrids, totalRuns, totalDistanceKm, milestoneCards } =
    getPrecomputedSvgStatData(runningActivities, runningYears);

  const monthLabels = isChinese ? MONTH_LABELS_ZH : MONTH_LABELS_EN;
  const hasSelection = selectedRunIds.length > 0;

  const handleDayToggle = (bucket: DayBucket) => {
    if (!onSelectRuns) return;
    const isAlreadySelected =
      selectedRunIds.length === bucket.runIds.length &&
      bucket.runIds.every((id) => selectedIdSet.has(id));
    onSelectRuns(isAlreadySelected ? [] : bucket.runIds, {
      type: 'day',
      key: bucket.date,
    });
  };

  const handleRouteToggle = (runId: string) => {
    if (!onSelectRuns) return;
    const isAlreadySelected =
      selectedRunIds.length === 1 && selectedIdSet.has(runId);
    onSelectRuns(isAlreadySelected ? [] : [runId], {
      type: 'route',
      key: runId,
    });
  };

  const summaryText = isChinese
    ? `${totalRuns} 次跑步 · ${totalDistanceKm} ${DIST_UNIT}`
    : `${totalRuns} runs · ${totalDistanceKm} ${DIST_UNIT}`;

  const formatDayTooltip = (bucket: DayBucket): string =>
    [
      bucket.date,
      `${(bucket.distanceM / M_TO_DIST).toFixed(2)} ${DIST_UNIT}`,
      bucket.avgSpeed > 0
        ? `${formatPace(bucket.avgSpeed)}/${DIST_UNIT}`
        : null,
      bucket.location || null,
    ]
      .filter(Boolean)
      .join(' · ');

  return (
    <div id="svgStat" className={styles.wrapper}>
      {/* Section 1: Running Rhythm Calendar */}
      <section className={styles.section}>
        <div className={styles.sectionHeader}>
          <div className={styles.sectionTitleGroup}>
            <h2 className={styles.sectionTitle}>
              {isChinese ? '让我再奔跑一次' : 'Let Me Run Again'}
            </h2>
            <span className={styles.statusReadout}>{summaryText}</span>
          </div>
          <div className="flex items-center gap-3">
            {hasSelection && onSelectRuns && (
              <button
                type="button"
                className={styles.resetButton}
                onClick={() => onSelectRuns([])}
              >
                {isChinese ? '重置定位' : 'Reset'}
              </button>
            )}
            <div className={styles.legend} aria-hidden="true">
              <span>{isChinese ? '少' : 'Less'}</span>
              <span
                className={`${styles.legendSwatch} ${styles.legendLevel0}`}
              />
              <span
                className={`${styles.legendSwatch} ${styles.legendLevel1}`}
              />
              <span
                className={`${styles.legendSwatch} ${styles.legendLevel2}`}
              />
              <span
                className={`${styles.legendSwatch} ${styles.legendLevel3}`}
              />
              <span
                className={`${styles.legendSwatch} ${styles.legendLevel4}`}
              />
              <span>{isChinese ? '多' : 'More'}</span>
            </div>
          </div>
        </div>

        <InstantTooltipHost className={styles.yearList}>
          {yearGrids.map((grid) => {
            const svgWidth = grid.weeksCount * CELL_STEP;
            const svgHeight = grid.topOffset + 7 * CELL_STEP;

            return (
              <div key={grid.year} className={styles.yearBlock}>
                <div className={styles.yearMeta}>
                  <span className={styles.yearLabel}>{grid.year}</span>
                  <span className={styles.yearSummary}>
                    {isChinese
                      ? `${grid.runCount} 次 · ${(grid.totalDistanceM / M_TO_DIST).toFixed(1)} ${DIST_UNIT}`
                      : `${grid.runCount} runs · ${(grid.totalDistanceM / M_TO_DIST).toFixed(1)} ${DIST_UNIT}`}
                  </span>
                </div>
                <div className={styles.calendarScroll}>
                  <svg
                    className={styles.calendarSvg}
                    viewBox={`0 0 ${svgWidth} ${svgHeight}`}
                    role="img"
                    aria-label={`${grid.year} running rhythm`}
                  >
                    {grid.showMonths &&
                      grid.monthMarkers.map((marker) => (
                        <text
                          key={marker.month}
                          x={marker.weekIndex * CELL_STEP}
                          y={10}
                          className={styles.monthText}
                        >
                          {monthLabels[marker.month]}
                        </text>
                      ))}
                    {grid.emptyCellsPath && (
                      <path
                        d={grid.emptyCellsPath}
                        className={styles.cellEmpty}
                      />
                    )}
                    {grid.activeCells.map((cell) => {
                      const bucket = cell.bucket;
                      const isSelected = bucket.runIds.some((id) =>
                        selectedIdSet.has(id)
                      );
                      const isFlashing =
                        flashTarget?.type === 'day' &&
                        flashTarget.key === cell.date;
                      const levelClass =
                        cell.level === 4
                          ? styles.cellLevel4
                          : cell.level === 3
                            ? styles.cellLevel3
                            : cell.level === 2
                              ? styles.cellLevel2
                              : styles.cellLevel1;

                      const tooltip = formatDayTooltip(bucket);

                      return (
                        <rect
                          key={
                            isFlashing
                              ? `${cell.date}-${flashTarget.nonce}`
                              : cell.date
                          }
                          data-day={cell.date}
                          data-tip={tooltip}
                          aria-label={tooltip}
                          data-flashing={isFlashing || undefined}
                          x={cell.x}
                          y={cell.y}
                          width={CELL_SIZE}
                          height={CELL_SIZE}
                          rx={CELL_RADIUS}
                          className={`${styles.cellActive} ${levelClass} ${isSelected ? styles.cellSelected : ''} ${isFlashing ? styles.cellFlash : ''}`}
                          onClick={() => handleDayToggle(bucket)}
                        />
                      );
                    })}
                  </svg>
                </div>
              </div>
            );
          })}
        </InstantTooltipHost>
      </section>

      {/* Section 2: Milestone Route Gallery (10km+) */}
      {milestoneCards.length > 0 && (
        <section className={styles.section}>
          <div className={styles.sectionHeader}>
            <div className={styles.sectionTitleGroup}>
              <h2 className={styles.sectionTitle}>
                {isChinese ? '长距离轨迹' : '10km+ Routes'}
              </h2>
              <span className={styles.statusReadout}>
                {isChinese
                  ? `10 ${DIST_UNIT} 以上 · ${milestoneCards.length} 次`
                  : `Over 10 ${DIST_UNIT} · ${milestoneCards.length} runs`}
              </span>
            </div>
          </div>

          <div className={styles.routeGrid}>
            {milestoneCards.map((card) => {
              const isSelected =
                selectedRunIds.length === 1 &&
                selectedIdSet.has(card.run.run_id);
              const isFlashing =
                flashTarget?.type === 'route' &&
                flashTarget.key === card.run.run_id;
              const milestoneTag =
                card.milestoneKind === 'fm'
                  ? isChinese
                    ? '全马'
                    : 'FM'
                  : card.milestoneKind === 'hm'
                    ? isChinese
                      ? '半马'
                      : 'HM'
                    : null;

              return (
                <button
                  key={
                    isFlashing
                      ? `${card.run.run_id}-${flashTarget.nonce}`
                      : card.run.run_id
                  }
                  type="button"
                  data-milestone-run={card.run.run_id}
                  data-flashing={isFlashing || undefined}
                  className={`${styles.routeCard} ${isSelected ? styles.routeCardSelected : ''} ${isFlashing ? styles.routeCardFlash : ''}`}
                  onClick={() => handleRouteToggle(card.run.run_id)}
                >
                  <div className={styles.routeCardTop}>
                    <span>{card.dateLabel}</span>
                    {milestoneTag && (
                      <span className={styles.milestoneTag}>
                        {milestoneTag}
                      </span>
                    )}
                  </div>

                  <div className={styles.routeThumb}>
                    {card.svgPath ? (
                      <svg
                        className={styles.routeSvg}
                        viewBox={`0 0 ${ROUTE_VIEWBOX_W} ${ROUTE_VIEWBOX_H}`}
                        aria-hidden="true"
                      >
                        <path d={card.svgPath} className={styles.routePath} />
                        {card.startPoint && (
                          <circle
                            cx={card.startPoint[0]}
                            cy={card.startPoint[1]}
                            r={2.5}
                            className={styles.routeStartDot}
                          />
                        )}
                        {card.endPoint && (
                          <circle
                            cx={card.endPoint[0]}
                            cy={card.endPoint[1]}
                            r={2}
                            className={styles.routeEndDot}
                          />
                        )}
                      </svg>
                    ) : (
                      <span className={styles.routeNoGps}>
                        {isChinese ? '室内 / 无 GPS 轨迹' : 'Indoor / No GPS'}
                      </span>
                    )}
                  </div>

                  <div className={styles.routeCardBottom}>
                    <span className={styles.routeDistance}>
                      {card.distanceLabel}
                    </span>
                    <span className={styles.routePace}>{card.paceLabel}</span>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
};

export default memo(SVGStat);
