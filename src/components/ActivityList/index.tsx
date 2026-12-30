import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import styles from './style.module.css';
import { useLanguage } from '@/hooks/useLanguage';
import useLabels from '@/hooks/useLabels';
import { visibleActivities } from '@/hooks/useActivities';
import { SHOW_ELEVATION_GAIN } from '@/utils/const';
import {
  Activity,
  DIST_UNIT,
  M_TO_DIST,
  normalizeActivitySportType,
  shouldIncludeActivityInAveragePace,
} from '@/utils/utils';
import BackIcon from '@/components/BackIcon';
import InstantTooltipHost from '@/components/InstantTooltip';
import RoutePreview from '@/components/RoutePreview';
import LifeStatsView from './LifeStatsView';

interface ActivitySummary {
  totalDistance: number;
  totalTime: number;
  paceDistance: number;
  paceTime: number;
  totalElevationGain: number;
  count: number;
  dailyDistances: number[];
  maxDistance: number;
  maxSpeed: number;
  location: string;
  totalHeartRate: number;
  heartRateCount: number;
  activities: Activity[];
}

interface ActivityGroups {
  [key: string]: ActivitySummary;
}

type IntervalType = 'year' | 'month' | 'week' | 'day' | 'life';
type SportTypeOption = { value: string; label: string };
type IntervalOption = { value: IntervalType; label: string };

const ChevronDownIcon = () => (
  <svg
    aria-hidden="true"
    viewBox="0 0 20 20"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
  >
    <path
      d="M5 7.5L10 12.5L15 7.5"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

const SportTypeIcon = ({ type }: { type: string }) => {
  switch (type) {
    case 'running':
      return (
        <svg aria-hidden="true" viewBox="0 0 64 64" fill="none">
          <path
            fill="#a8d600"
            d="M7.6 13.2s1.7-2.2 9.2 1.2c5.9 2.7-10.4 10.4-12 7.2c-1-1.9 2.8-8.4 2.8-8.4"
          />
          <path
            fill="#5b636b"
            d="M52 38.1c-9.2-6.4-18.8-25.4-20-25.4c-3.4 0-5.6 1.3-5.6 1.3l21.9 31.8c0 .1 4.9-6.9 3.7-7.7"
          />
          <path
            fill="#333"
            d="M56.5 41.1c-1.4-1.2-5.4-2-6.5-3.1c-4.2-4.6-13-12.7-20.5-26.4c-2.7-5.1-15.2 3.8-15.2 3.8l21.8 34.7c.2 0 25.6-4.7 20.4-9"
          />
          <path
            fill="#5b636b"
            d="M36.9 47.9c1.3-1.1 1.2-7.1.1-8.6c-6.8-9.8-18-24.6-22.4-24.6c-4.6 0-5.4 6.2-8 6.2c-2.2 0 .9-7.8.9-7.8c-4.2 4.7-4.9 19.7-4.9 19.7s17.8 29.3 34.3 15.1"
          />
          <path
            fill="#69727a"
            d="M22.2 49.6c4.6-10.7 24.4.1 34.3-8.5c1.6.2 4.8 5.7 4.8 5.7s-3.6 14.4-39.1 2.8"
          />
          <path
            fill="#d0d0d0"
            d="M2.7 31c-1 0-.8 6.9 0 8c5.3 6.6 10.8 8.3 18.1 17.1C29.6 66.6 62 61.6 62 52.6c0-7.4-.9-6.7-.9-6.7c-2.3 6-22.8 7.3-30.3 5.7C14.3 48.2 3.8 31 2.7 31"
          />
        </svg>
      );
    case 'walking':
      return (
        <svg aria-hidden="true" viewBox="0 0 20 20" fill="none">
          <circle cx="10.5" cy="3.5" r="1.6" fill="currentColor" />
          <path
            d="M10 5.8L8.8 10.2L6.8 15.5M10 6.2L12.6 9.5M8.9 10.2L12.2 12.6L13.2 16"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'cycling':
      return (
        <svg aria-hidden="true" viewBox="0 0 20 20" fill="none">
          <circle
            cx="5"
            cy="14"
            r="3"
            stroke="currentColor"
            strokeWidth="1.5"
          />
          <circle
            cx="15"
            cy="14"
            r="3"
            stroke="currentColor"
            strokeWidth="1.5"
          />
          <path
            d="M5 14L8.5 8H12.5L15 14M8.5 8L10.5 14H5"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'hiking':
      return (
        <svg aria-hidden="true" viewBox="0 0 20 20" fill="none">
          <circle cx="11.2" cy="3.4" r="1.6" fill="currentColor" />
          <path
            d="M10.2 5.5L8.7 9.6L6 12.8M10.3 5.5L13.1 8.1L15.5 7.2M8.8 9.6L10.2 15M10.2 9.7L12.5 12.2M4.7 15.6H15.5"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'swimming':
      return (
        <svg aria-hidden="true" viewBox="0 0 20 20" fill="none">
          <circle cx="8.1" cy="6" r="1.6" fill="currentColor" />
          <path
            d="M9.6 7.1L12.9 8.2L15 6.9M3 13C4.5 12 5.5 12 7 13C8.5 14 9.5 14 11 13C12.5 12 13.5 12 15 13C16.5 14 17.5 14 18 13.5"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'skiing':
      return (
        <svg aria-hidden="true" viewBox="0 0 20 20" fill="none">
          <circle cx="10.9" cy="3.5" r="1.6" fill="currentColor" />
          <path
            d="M10.3 5.7L8.7 9.3L6.1 11.6M10.3 5.7L12.8 8.5L15.3 7.4M4 15.4L13.8 14.7"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'all':
    default:
      return (
        <svg aria-hidden="true" viewBox="0 0 20 20" fill="none">
          <rect
            x="3.2"
            y="3.2"
            width="5.3"
            height="5.3"
            rx="1.1"
            stroke="currentColor"
            strokeWidth="1.6"
          />
          <rect
            x="11.5"
            y="3.2"
            width="5.3"
            height="5.3"
            rx="1.1"
            stroke="currentColor"
            strokeWidth="1.6"
          />
          <rect
            x="3.2"
            y="11.5"
            width="5.3"
            height="5.3"
            rx="1.1"
            stroke="currentColor"
            strokeWidth="1.6"
          />
          <rect
            x="11.5"
            y="11.5"
            width="5.3"
            height="5.3"
            rx="1.1"
            stroke="currentColor"
            strokeWidth="1.6"
          />
        </svg>
      );
  }
};

const convertTimeToSeconds = (time: string): number => {
  const [hours, minutes, seconds] = time.split(':').map(Number);
  return hours * 3600 + minutes * 60 + seconds;
};

const formatCompactPace = (speedKmPerHour: number): string => {
  if (speedKmPerHour <= 0) return '—';
  const pace = 60 / speedKmPerHour;
  const totalSeconds = Math.round(pace * 60);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}'${seconds < 10 ? '0' : ''}${seconds}"`;
};

const getBucketSlots = (period: string, interval: IntervalType): number[] => {
  if (interval === 'month') {
    const [year, month] = period.split('-').map(Number);
    const daysInMonth = new Date(year, month, 0).getDate();
    return Array.from({ length: daysInMonth }, (_, i) => i + 1);
  }
  if (interval === 'week') {
    return Array.from({ length: 7 }, (_, i) => i + 1);
  }
  if (interval === 'year') {
    return Array.from({ length: 12 }, (_, i) => i + 1);
  }
  return [];
};

const ActivityList: React.FC = () => {
  const { language } = useLanguage();
  const isChinese = language === 'zh-CN';
  const labels = useLabels();
  const activities = visibleActivities;
  const [interval, setInterval] = useState<IntervalType>('month');
  const [sportType, setSportType] = useState<string>('all');
  const [isSportTypeMenuOpen, setIsSportTypeMenuOpen] = useState(false);
  const [isIntervalMenuOpen, setIsIntervalMenuOpen] = useState(false);
  const [selectedYear, setSelectedYear] = useState<string | null>(null);
  const [expandedPeriod, setExpandedPeriod] = useState<string | null>(null);
  const sportTypeMenuRef = useRef<HTMLDivElement | null>(null);
  const intervalMenuRef = useRef<HTMLDivElement | null>(null);
  const filterContainerRef = useRef<HTMLDivElement | null>(null);
  const [stickyHeaderHeight, setStickyHeaderHeight] = useState(75);

  useEffect(() => {
    const el = filterContainerRef.current;
    if (!el) return;
    const syncHeight = () => {
      setStickyHeaderHeight(Math.ceil(el.getBoundingClientRect().height));
    };
    syncHeight();
    const observer = new ResizeObserver(syncHeight);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const normalizedSportType = useMemo(
    () => (sportType === 'all' ? 'all' : normalizeActivitySportType(sportType)),
    [sportType]
  );

  const sportTypeOptions = useMemo(() => {
    const sportTypeSet = new Set(
      activities.map((activity) => normalizeActivitySportType(activity.type))
    );
    const preferredOrder = [
      'running',
      'cycling',
      'walking',
      'hiking',
      'swimming',
      'skiing',
    ];
    return [
      'all',
      ...preferredOrder.filter((type) => sportTypeSet.has(type)),
      ...[...sportTypeSet].filter((type) => !preferredOrder.includes(type)),
    ];
  }, [activities]);

  const intervalOptions = useMemo<IntervalOption[]>(
    () => [
      { value: 'year', label: labels.activityTotal.YEARLY_TITLE },
      { value: 'month', label: labels.activityTotal.MONTHLY_TITLE },
      { value: 'week', label: labels.activityTotal.WEEKLY_TITLE },
      { value: 'day', label: labels.activityTotal.DAILY_TITLE },
      { value: 'life', label: labels.lifeLabel },
    ],
    [labels]
  );

  const availableYears = useMemo(() => {
    const years = new Set<string>();
    activities.forEach((activity) => {
      if (
        normalizedSportType !== 'all' &&
        normalizeActivitySportType(activity.type) !== normalizedSportType
      ) {
        return;
      }
      years.add(activity.start_date_local.slice(0, 4));
    });
    return Array.from(years).sort((a, b) => Number(b) - Number(a));
  }, [activities, normalizedSportType]);

  useEffect(() => {
    if (selectedYear && !availableYears.includes(selectedYear)) {
      setSelectedYear(null);
    }
  }, [availableYears, selectedYear]);

  useEffect(() => {
    setExpandedPeriod(null);
    setIsSportTypeMenuOpen(false);
    setIsIntervalMenuOpen(false);
  }, [interval, normalizedSportType]);

  useEffect(() => {
    if (interval !== 'life') return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault();
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      const currentIndex = selectedYear
        ? availableYears.indexOf(selectedYear)
        : -1;
      if (e.key === 'ArrowLeft') {
        if (currentIndex === -1) {
          setSelectedYear(availableYears[availableYears.length - 1]);
        } else if (currentIndex > 0) {
          setSelectedYear(availableYears[currentIndex - 1]);
        } else if (currentIndex === 0) {
          setSelectedYear(null);
        }
      } else if (e.key === 'ArrowRight') {
        if (currentIndex === -1) {
          setSelectedYear(availableYears[0]);
        } else if (currentIndex < availableYears.length - 1) {
          setSelectedYear(availableYears[currentIndex + 1]);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [interval, selectedYear, availableYears]);

  useEffect(() => {
    const handlePointerDown = (event: MouseEvent) => {
      if (
        sportTypeMenuRef.current &&
        !sportTypeMenuRef.current.contains(event.target as Node)
      ) {
        setIsSportTypeMenuOpen(false);
      }
      if (
        intervalMenuRef.current &&
        !intervalMenuRef.current.contains(event.target as Node)
      ) {
        setIsIntervalMenuOpen(false);
      }
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsSportTypeMenuOpen(false);
        setIsIntervalMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleEscape);
    };
  }, []);

  const navigate = useNavigate();

  const currentSportTypeLabel =
    labels.sportTypeLabels[normalizedSportType] ?? normalizedSportType;
  const currentIntervalLabel =
    intervalOptions.find((option) => option.value === interval)?.label ??
    interval;

  const sportTypeDropdownOptions = useMemo<SportTypeOption[]>(
    () =>
      sportTypeOptions.map((type) => ({
        value: type,
        label: labels.sportTypeLabels[type] ?? type,
      })),
    [labels.sportTypeLabels, sportTypeOptions]
  );

  const dataList = useMemo(() => {
    if (interval === 'life') return [];
    const grouped = (activities as Activity[])
      .filter((activity) => {
        if (normalizedSportType === 'all') return true;
        return (
          normalizeActivitySportType(activity.type) === normalizedSportType
        );
      })
      .reduce((acc: ActivityGroups, activity) => {
        const date = new Date(activity.start_date_local);
        let key: string;
        let index: number;
        switch (interval) {
          case 'year':
            key = date.getFullYear().toString();
            index = date.getMonth();
            break;
          case 'month':
            key = `${date.getFullYear()}-${(date.getMonth() + 1).toString().padStart(2, '0')}`;
            index = date.getDate() - 1;
            break;
          case 'week': {
            const currentDate = new Date(date.valueOf());
            currentDate.setDate(
              currentDate.getDate() + 4 - (currentDate.getDay() || 7)
            );
            const yearStart = new Date(currentDate.getFullYear(), 0, 1);
            const weekNum = Math.ceil(
              ((currentDate.getTime() - yearStart.getTime()) / 86400000 + 1) / 7
            );
            key = `${currentDate.getFullYear()}-W${weekNum.toString().padStart(2, '0')}`;
            index = (date.getDay() + 6) % 7;
            break;
          }
          case 'day':
            key = activity.start_date_local.slice(0, 10);
            index = 0;
            break;
          default:
            key = date.getFullYear().toString();
            index = 0;
        }

        if (!acc[key]) {
          acc[key] = {
            totalDistance: 0,
            totalTime: 0,
            paceDistance: 0,
            paceTime: 0,
            totalElevationGain: 0,
            count: 0,
            dailyDistances: [],
            maxDistance: 0,
            maxSpeed: 0,
            location: '',
            totalHeartRate: 0,
            heartRateCount: 0,
            activities: [],
          };
        }

        const distance = activity.distance / M_TO_DIST;
        const timeInSeconds = convertTimeToSeconds(activity.moving_time);
        const speed = timeInSeconds > 0 ? distance / (timeInSeconds / 3600) : 0;

        acc[key].totalDistance += distance;
        acc[key].totalTime += timeInSeconds;
        if (shouldIncludeActivityInAveragePace(activity)) {
          acc[key].paceDistance += distance;
          acc[key].paceTime += timeInSeconds;
        }
        if (SHOW_ELEVATION_GAIN && activity.elevation_gain) {
          acc[key].totalElevationGain += activity.elevation_gain;
        }
        if (activity.average_heartrate) {
          acc[key].totalHeartRate += activity.average_heartrate;
          acc[key].heartRateCount += 1;
        }
        acc[key].count += 1;
        if (interval === 'day') acc[key].activities.push(activity);
        acc[key].dailyDistances[index] =
          (acc[key].dailyDistances[index] || 0) + distance;
        if (distance > acc[key].maxDistance) acc[key].maxDistance = distance;
        if (speed > acc[key].maxSpeed) acc[key].maxSpeed = speed;
        if (interval === 'day')
          acc[key].location = activity.location_country || '';

        return acc;
      }, {} as ActivityGroups);

    return Object.entries(grouped)
      .sort(([a], [b]) => {
        if (interval === 'day') {
          return new Date(b).getTime() - new Date(a).getTime();
        }
        if (interval === 'week') {
          const [yearA, weekA] = a.split('-W').map(Number);
          const [yearB, weekB] = b.split('-W').map(Number);
          return yearB - yearA || weekB - weekA;
        }
        const [yearA, monthA = 0] = a.split('-').map(Number);
        const [yearB, monthB = 0] = b.split('-').map(Number);
        return yearB - yearA || monthB - monthA;
      })
      .map(([period, summary]) => ({ period, summary }));
  }, [activities, interval, normalizedSportType]);

  // Shared scale across all periods so months/years/weeks are directly comparable
  const { maxPeriodDistance, peakPeriod, chronologicalTrend } = useMemo(() => {
    let maxDist = 0;
    let peak = '';
    for (const item of dataList) {
      if (item.summary.totalDistance > maxDist) {
        maxDist = item.summary.totalDistance;
        peak = item.period;
      }
    }
    return {
      maxPeriodDistance: maxDist,
      peakPeriod: peak,
      chronologicalTrend: [...dataList].reverse(),
    };
  }, [dataList]);

  const formatDuration = (seconds: number): string => {
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = Math.floor(seconds % 60);
    if (h > 0) {
      return isChinese ? `${h}h ${m}m` : `${h}h ${m}m`;
    }
    return isChinese ? `${m}m ${s}s` : `${m}m ${s}s`;
  };

  const formatSlotTooltip = (
    slot: number,
    dist: number,
    currentInterval: IntervalType
  ): string => {
    const distStr = `${dist.toFixed(2)} ${DIST_UNIT}`;
    if (currentInterval === 'year') {
      return isChinese ? `${slot}月 · ${distStr}` : `M${slot} · ${distStr}`;
    }
    if (currentInterval === 'week') {
      const zh = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];
      const en = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
      return `${(isChinese ? zh : en)[slot - 1] ?? ''} · ${distStr}`;
    }
    return isChinese ? `${slot}日 · ${distStr}` : `Day ${slot} · ${distStr}`;
  };

  const scrollToPeriodRow = (period: string) => {
    setExpandedPeriod(period);
    window.requestAnimationFrame(() => {
      const el = document.querySelector<HTMLElement>(
        `[data-summary-period="${period}"]`
      );
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  };

  const isDayInterval = interval === 'day';
  const showTrendStrip =
    ['year', 'month', 'week'].includes(interval) &&
    chronologicalTrend.length > 1;
  const trendSvgW = 960;
  const trendSvgH = 88;
  const trendPlotH = 60;
  const trendTopPad = 8;

  return (
    <div
      className={styles.activityList}
      style={
        {
          '--summary-sticky-top': `${stickyHeaderHeight}px`,
        } as React.CSSProperties
      }
    >
      <div className={styles.pageInner}>
        <div
          ref={filterContainerRef}
          className={styles.filterContainer}
          data-summary-sticky-bar="true"
        >
          <button
            type="button"
            className={styles.smallHomeButton}
            onClick={() => navigate('/')}
          >
            <BackIcon className={styles.homeLinkIcon} />
            <span>{isChinese ? '首页' : 'Home'}</span>
          </button>

          <div className={styles.filterControls}>
            <div
              className={`${styles.filterDropdown} ${styles.filterDropdownWithIcon}`}
              ref={sportTypeMenuRef}
            >
              <button
                type="button"
                className={styles.filterDropdownButton}
                onClick={() => {
                  setIsSportTypeMenuOpen((open) => !open);
                  setIsIntervalMenuOpen(false);
                }}
                aria-haspopup="listbox"
                aria-expanded={isSportTypeMenuOpen}
                aria-controls="sport-type-menu"
              >
                <span className={styles.filterDropdownButtonContent}>
                  <span className={styles.filterDropdownIcon}>
                    <SportTypeIcon type={normalizedSportType} />
                  </span>
                  <span className={styles.filterDropdownLabel}>
                    {currentSportTypeLabel}
                  </span>
                </span>
                <span
                  className={`${styles.filterDropdownChevron} ${isSportTypeMenuOpen ? styles.filterDropdownChevronOpen : ''}`}
                >
                  <ChevronDownIcon />
                </span>
              </button>
              {isSportTypeMenuOpen && (
                <div
                  className={styles.filterDropdownMenu}
                  id="sport-type-menu"
                  role="listbox"
                >
                  {sportTypeDropdownOptions.map((option) => {
                    const isSelected = normalizedSportType === option.value;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        className={`${styles.filterDropdownItem} ${isSelected ? styles.filterDropdownItemSelected : ''}`}
                        onClick={() => {
                          setSportType(option.value);
                          setIsSportTypeMenuOpen(false);
                        }}
                      >
                        <span className={styles.filterDropdownItemMain}>
                          <span className={styles.filterDropdownCheck}>
                            {isSelected ? '✓' : ''}
                          </span>
                          <span className={styles.filterDropdownIcon}>
                            <SportTypeIcon type={option.value} />
                          </span>
                          <span className={styles.filterDropdownLabel}>
                            {option.label}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className={styles.filterDropdown} ref={intervalMenuRef}>
              <button
                type="button"
                className={styles.filterDropdownButton}
                onClick={() => {
                  setIsIntervalMenuOpen((open) => !open);
                  setIsSportTypeMenuOpen(false);
                }}
                aria-haspopup="listbox"
                aria-expanded={isIntervalMenuOpen}
                aria-controls="interval-menu"
              >
                <span className={styles.filterDropdownButtonContent}>
                  <span className={styles.filterDropdownLabel}>
                    {currentIntervalLabel}
                  </span>
                </span>
                <span
                  className={`${styles.filterDropdownChevron} ${isIntervalMenuOpen ? styles.filterDropdownChevronOpen : ''}`}
                >
                  <ChevronDownIcon />
                </span>
              </button>
              {isIntervalMenuOpen && (
                <div
                  className={styles.filterDropdownMenu}
                  id="interval-menu"
                  role="listbox"
                >
                  {intervalOptions.map((option) => {
                    const isSelected = interval === option.value;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        className={`${styles.filterDropdownItem} ${isSelected ? styles.filterDropdownItemSelected : ''}`}
                        onClick={() => {
                          setInterval(option.value);
                          setIsIntervalMenuOpen(false);
                        }}
                      >
                        <span className={styles.filterDropdownItemMain}>
                          <span className={styles.filterDropdownCheck}>
                            {isSelected ? '✓' : ''}
                          </span>
                          <span className={styles.filterDropdownLabel}>
                            {option.label}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>

        {interval === 'life' && (
          <div className={styles.lifeContainer}>
            <div className={styles.yearSelector}>
              {availableYears.map((year) => (
                <button
                  key={year}
                  type="button"
                  className={`${styles.yearButton} ${selectedYear === year ? styles.yearButtonActive : ''}`}
                  onClick={() =>
                    setSelectedYear(selectedYear === year ? null : year)
                  }
                >
                  {year}
                </button>
              ))}
            </div>
            <LifeStatsView
              activities={activities}
              sportType={normalizedSportType}
              selectedYear={selectedYear}
              language={language}
              onSelectYear={setSelectedYear}
            />
          </div>
        )}

        {interval !== 'life' && (
          <>
            {dataList.length === 0 ? (
              <div className={styles.emptyState}>{labels.noRouteData}</div>
            ) : (
              <>
                {/* Shared-Scale Trend Overview Strip */}
                {showTrendStrip && (
                  <section
                    className={styles.trendStrip}
                    data-summary-trend="true"
                  >
                    <div className={styles.trendHeader}>
                      <span className={styles.trendTitle}>
                        {isChinese
                          ? `${currentIntervalLabel}度趋势`
                          : `${currentIntervalLabel} Trend`}
                      </span>
                      <span className={styles.trendMeta}>
                        {isChinese
                          ? `${chronologicalTrend.length} 个周期 · 峰值 ${maxPeriodDistance.toFixed(1)} ${DIST_UNIT} (${peakPeriod})`
                          : `${chronologicalTrend.length} periods · Peak ${maxPeriodDistance.toFixed(1)} ${DIST_UNIT} (${peakPeriod})`}
                      </span>
                    </div>
                    <InstantTooltipHost>
                      <svg
                        className={styles.trendSvg}
                        viewBox={`0 0 ${trendSvgW} ${trendSvgH}`}
                        role="img"
                        aria-label="Period distance trend"
                      >
                        <line
                          x1={0}
                          y1={trendTopPad + trendPlotH}
                          x2={trendSvgW}
                          y2={trendTopPad + trendPlotH}
                          className={styles.trendBaseline}
                        />
                        {chronologicalTrend.map((item, idx) => {
                          const step = trendSvgW / chronologicalTrend.length;
                          const bw = Math.max(3, Math.min(24, step * 0.65));
                          const x = idx * step + (step - bw) / 2;
                          const ratio =
                            maxPeriodDistance > 0
                              ? item.summary.totalDistance / maxPeriodDistance
                              : 0;
                          const h = Math.max(3, ratio * trendPlotH);
                          const y = trendTopPad + trendPlotH - h;
                          const isPeak = item.period === peakPeriod;
                          const isActive = expandedPeriod === item.period;
                          const avgSpd = item.summary.paceTime
                            ? item.summary.paceDistance /
                              (item.summary.paceTime / 3600)
                            : 0;
                          const tip = `${item.period} · ${item.summary.totalDistance.toFixed(2)} ${DIST_UNIT} · ${item.summary.count}${isChinese ? '次' : 'x'} · ${formatCompactPace(avgSpd)}`;

                          return (
                            <rect
                              key={item.period}
                              x={x}
                              y={y}
                              width={bw}
                              height={h}
                              rx={1.5}
                              data-tip={tip}
                              aria-label={tip}
                              className={`${styles.trendBar} ${isPeak ? styles.trendBarPeak : ''} ${isActive ? styles.trendBarActive : ''}`}
                              onClick={() => scrollToPeriodRow(item.period)}
                            />
                          );
                        })}
                        <text
                          x={0}
                          y={trendSvgH - 2}
                          textAnchor="start"
                          className={styles.trendAxisText}
                        >
                          {chronologicalTrend[0]?.period}
                        </text>
                        {chronologicalTrend.length > 2 && (
                          <text
                            x={trendSvgW / 2}
                            y={trendSvgH - 2}
                            textAnchor="middle"
                            className={styles.trendAxisText}
                          >
                            {
                              chronologicalTrend[
                                Math.floor(chronologicalTrend.length / 2)
                              ]?.period
                            }
                          </text>
                        )}
                        <text
                          x={trendSvgW}
                          y={trendSvgH - 2}
                          textAnchor="end"
                          className={styles.trendAxisText}
                        >
                          {
                            chronologicalTrend[chronologicalTrend.length - 1]
                              ?.period
                          }
                        </text>
                      </svg>
                    </InstantTooltipHost>
                  </section>
                )}

                {/* Fixed-Column Editorial Rhythm List */}
                <div
                  className={`${styles.listHeader} ${isDayInterval ? styles.listHeaderDay : ''}`}
                >
                  <span>{isChinese ? '周期' : 'Period'}</span>
                  <span>{labels.activityTotal.TOTAL_DISTANCE_TITLE}</span>
                  {!isDayInterval && (
                    <span className={styles.colRight}>
                      {isChinese ? '次数' : 'Count'}
                    </span>
                  )}
                  <span className={styles.colRight}>
                    {labels.activityTotal.AVERAGE_SPEED_TITLE}
                  </span>
                  <span className={styles.colRight}>
                    {labels.activityTotal.TOTAL_TIME_TITLE}
                  </span>
                  <span className={styles.colRight}>
                    {isChinese ? '心率' : 'BPM'}
                  </span>
                  <span className={styles.colRight}>
                    {isDayInterval
                      ? isChinese
                        ? '路线'
                        : 'Route'
                      : isChinese
                        ? '分布'
                        : 'Rhythm'}
                  </span>
                </div>

                <div data-summary-list="true">
                  {dataList.map(({ period, summary }) => {
                    const isExpanded = expandedPeriod === period;
                    const avgSpeed = summary.paceTime
                      ? summary.paceDistance / (summary.paceTime / 3600)
                      : 0;
                    const avgHr =
                      summary.heartRateCount > 0
                        ? Math.round(
                            summary.totalHeartRate / summary.heartRateCount
                          )
                        : null;
                    const scalePct =
                      maxPeriodDistance > 0
                        ? Math.max(
                            2,
                            (summary.totalDistance / maxPeriodDistance) * 100
                          )
                        : 0;
                    const isPeak = period === peakPeriod;
                    const slots = isDayInterval
                      ? []
                      : getBucketSlots(period, interval);
                    const slotValues = slots.map(
                      (slot) => summary.dailyDistances[slot - 1] || 0
                    );
                    const slotMax = Math.max(0, ...slotValues);

                    return (
                      <div
                        key={period}
                        data-summary-period={period}
                        className={styles.periodRowWrap}
                      >
                        <button
                          type="button"
                          className={`${styles.periodRow} ${isDayInterval ? styles.periodRowDay : ''} ${isExpanded ? styles.periodRowExpanded : ''}`}
                          onClick={() =>
                            setExpandedPeriod(isExpanded ? null : period)
                          }
                          aria-expanded={isExpanded}
                        >
                          <span className={styles.periodLabel}>{period}</span>

                          <span className={styles.distanceCell}>
                            <span className={styles.distanceValue}>
                              {summary.totalDistance.toFixed(2)}
                              <span className={styles.distanceUnit}>
                                {DIST_UNIT}
                              </span>
                            </span>
                            <span className={styles.scaleTrack}>
                              <span
                                className={`${styles.scaleFill} ${isPeak ? styles.scaleFillPeak : ''}`}
                                style={{ width: `${scalePct}%` }}
                              />
                            </span>
                          </span>

                          {!isDayInterval && (
                            <span
                              className={`${styles.mutedCell} ${styles.colRight}`}
                            >
                              {summary.count}
                            </span>
                          )}

                          <span
                            className={`${styles.mutedCell} ${styles.colRight}`}
                          >
                            {formatCompactPace(avgSpeed)}
                          </span>

                          <span
                            className={`${styles.mutedCell} ${styles.colRight}`}
                          >
                            {formatDuration(summary.totalTime)}
                          </span>

                          <span
                            className={`${styles.mutedCell} ${styles.colRight}`}
                          >
                            {avgHr !== null ? (
                              avgHr
                            ) : (
                              <span className={styles.emptyDash}>—</span>
                            )}
                          </span>

                          <span className={styles.sparklineCell}>
                            {isDayInterval ? (
                              summary.activities.some(
                                (a) => a.summary_polyline
                              ) ? (
                                <span className={styles.routeBadge}>
                                  {isChinese ? '轨迹' : 'Map'}
                                </span>
                              ) : (
                                <span className={styles.emptyDash}>—</span>
                              )
                            ) : (
                              <svg
                                className={styles.miniSparkSvg}
                                viewBox="0 0 112 24"
                                aria-hidden="true"
                              >
                                <line
                                  x1={0}
                                  y1={23}
                                  x2={112}
                                  y2={23}
                                  className={styles.miniSparkBase}
                                />
                                {slotValues.map((val, idx) => {
                                  if (val <= 0 || slotMax <= 0) return null;
                                  const step = 112 / slotValues.length;
                                  const bw = Math.max(
                                    1.8,
                                    Math.min(7, step * 0.65)
                                  );
                                  const x = idx * step + (step - bw) / 2;
                                  const h = Math.max(2.5, (val / slotMax) * 20);
                                  return (
                                    <rect
                                      key={idx}
                                      x={x}
                                      y={22 - h}
                                      width={bw}
                                      height={h}
                                      rx={1}
                                      className={
                                        val === slotMax
                                          ? styles.miniSparkBarPeak
                                          : styles.miniSparkBar
                                      }
                                    />
                                  );
                                })}
                              </svg>
                            )}
                          </span>
                        </button>

                        {isExpanded && (
                          <div
                            className={styles.detailDrawer}
                            data-detail-drawer={period}
                          >
                            {isDayInterval ? (
                              <div className={styles.dayDetailLayout}>
                                <div className={styles.dayRouteBox}>
                                  <RoutePreview
                                    activities={summary.activities}
                                  />
                                </div>
                                <div className={styles.dayActivityList}>
                                  {summary.activities.map((act) => (
                                    <div
                                      key={act.run_id}
                                      className={styles.dayActivityItem}
                                    >
                                      <span>
                                        {act.start_date_local.slice(11, 16)}
                                      </span>
                                      <span>
                                        {(act.distance / M_TO_DIST).toFixed(2)}{' '}
                                        {DIST_UNIT}
                                      </span>
                                      <span>{act.moving_time}</span>
                                      {act.average_heartrate && (
                                        <span>
                                          {Math.round(act.average_heartrate)}{' '}
                                          bpm
                                        </span>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              </div>
                            ) : (
                              <>
                                <div className={styles.detailMetaRow}>
                                  <span className={styles.detailMetaItem}>
                                    <span className={styles.detailMetaLabel}>
                                      {labels.activityTotal.MAX_DISTANCE_TITLE}
                                    </span>
                                    <span className={styles.detailMetaValue}>
                                      {summary.maxDistance.toFixed(2)}{' '}
                                      {DIST_UNIT}
                                    </span>
                                  </span>
                                  <span className={styles.detailMetaItem}>
                                    <span className={styles.detailMetaLabel}>
                                      {labels.activityTotal.MAX_SPEED_TITLE}
                                    </span>
                                    <span className={styles.detailMetaValue}>
                                      {formatCompactPace(summary.maxSpeed)}
                                    </span>
                                  </span>
                                  <span className={styles.detailMetaItem}>
                                    <span className={styles.detailMetaLabel}>
                                      {
                                        labels.activityTotal
                                          .AVERAGE_DISTANCE_TITLE
                                      }
                                    </span>
                                    <span className={styles.detailMetaValue}>
                                      {(
                                        summary.totalDistance / summary.count
                                      ).toFixed(2)}{' '}
                                      {DIST_UNIT}
                                    </span>
                                  </span>
                                  {SHOW_ELEVATION_GAIN && (
                                    <span className={styles.detailMetaItem}>
                                      <span className={styles.detailMetaLabel}>
                                        {
                                          labels.activityTotal
                                            .TOTAL_ELEVATION_GAIN_TITLE
                                        }
                                      </span>
                                      <span className={styles.detailMetaValue}>
                                        {summary.totalElevationGain.toFixed(0)}{' '}
                                        m
                                      </span>
                                    </span>
                                  )}
                                </div>

                                <InstantTooltipHost>
                                  <svg
                                    className={styles.detailChartSvg}
                                    viewBox="0 0 840 96"
                                    role="img"
                                    aria-label={`${period} breakdown`}
                                  >
                                    <line
                                      x1={0}
                                      y1={76}
                                      x2={840}
                                      y2={76}
                                      className={styles.trendBaseline}
                                    />
                                    {slots.map((slot, idx) => {
                                      const val = slotValues[idx] || 0;
                                      const step = 840 / slots.length;
                                      const bw = Math.max(
                                        6,
                                        Math.min(28, step * 0.56)
                                      );
                                      const x = idx * step + (step - bw) / 2;
                                      const h =
                                        val > 0 && slotMax > 0
                                          ? Math.max(4, (val / slotMax) * 66)
                                          : 2;
                                      const y = 76 - h;
                                      const isBarPeak =
                                        val > 0 && val === slotMax;
                                      const slotTip =
                                        val > 0
                                          ? formatSlotTooltip(
                                              slot,
                                              val,
                                              interval
                                            )
                                          : undefined;
                                      return (
                                        <g key={slot}>
                                          <rect
                                            x={x}
                                            y={y}
                                            width={bw}
                                            height={h}
                                            rx={1.5}
                                            data-tip={slotTip}
                                            aria-label={slotTip}
                                            className={
                                              val <= 0
                                                ? styles.detailBarEmpty
                                                : isBarPeak
                                                  ? styles.detailBarPeak
                                                  : styles.detailBar
                                            }
                                          />
                                          {(interval !== 'month' ||
                                            slot === 1 ||
                                            slot % 5 === 0 ||
                                            slot === slots.length) && (
                                            <text
                                              x={x + bw / 2}
                                              y={91}
                                              textAnchor="middle"
                                              className={styles.trendAxisText}
                                            >
                                              {interval === 'year'
                                                ? isChinese
                                                  ? `${slot}月`
                                                  : `${slot}`
                                                : interval === 'week'
                                                  ? (isChinese
                                                      ? [
                                                          '一',
                                                          '二',
                                                          '三',
                                                          '四',
                                                          '五',
                                                          '六',
                                                          '日',
                                                        ]
                                                      : [
                                                          'M',
                                                          'T',
                                                          'W',
                                                          'T',
                                                          'F',
                                                          'S',
                                                          'S',
                                                        ])[slot - 1]
                                                  : slot}
                                            </text>
                                          )}
                                        </g>
                                      );
                                    })}
                                  </svg>
                                </InstantTooltipHost>
                              </>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
};

export default ActivityList;
