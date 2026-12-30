import {
  Suspense,
  startTransition,
  useEffect,
  useLayoutEffect,
  useState,
  useMemo,
  useCallback,
  useRef,
  type CSSProperties,
  type UIEvent,
  type WheelEvent,
} from 'react';
import { Link } from 'react-router-dom';
import { Analytics } from '@vercel/analytics/react';
import BackIcon from '@/components/BackIcon';
import { NavActions } from '@/components/Header';
import Layout from '@/components/Layout';
import LocationStat from '@/components/LocationStat';
import RunMap from '@/components/RunMap';
import RunMapButtons from '@/components/RunMap/RunMapButtons';
import RunTable from '@/components/RunTable';
import SVGStat, { type SvgSelectSource } from '@/components/SVGStat';
import YearsStat from '@/components/YearsStat';
import useActivities from '@/hooks/useActivities';
import { useLanguage } from '@/hooks/useLanguage';
import useLabels from '@/hooks/useLabels';
import useSiteMetadata from '@/hooks/useSiteMetadata';
import { useInterval } from '@/hooks/useInterval';
import { TOTAL_FILTER_KEY } from '@/utils/const';
import {
  Activity,
  IViewState,
  MapFitMode,
  MapViewportSize,
  filterAndSortRuns,
  filterCityRuns,
  filterTitleRuns,
  filterYearRuns,
  geoJsonForRuns,
  getAdaptiveRouteViewState,
  getBoundsForGeoData,
  getLocalizedRunTitle,
  sortDateFunc,
  titleForShow,
  RunIds,
} from '@/utils/utils';
import { useThemeChangeCounter } from '@/hooks/useTheme';
import styles from './index.module.css';

type FilterType = 'year' | 'city' | 'period';

type ReturnSourceType = 'day' | 'route' | 'city' | 'period';

type ReturnToTotalContext = {
  scrollY: number;
  summaryLabel: string;
  sourceType: ReturnSourceType;
  sourceKey: string;
};

type ReturnFlashTarget = {
  type: ReturnSourceType;
  key: string;
  nonce: number;
};

const LEFT_COLLAPSE_SCROLL = 96;
const LEFT_EXPAND_SCROLL = 24;
const WINDOW_COLLAPSE_SCROLL = 80;
const WINDOW_EXPAND_SCROLL = 20;
const TOTAL_STICKY_TOP_GAP = 24;
const TOTAL_STICKY_BOTTOM_GAP = 16;

const Index = () => {
  const labels = useLabels();
  const { language } = useLanguage();
  const { logo, siteTitle, siteUrl } = useSiteMetadata();
  const { activities, runningYears, latestActivityYear } = useActivities();
  const themeChangeCounter = useThemeChangeCounter();
  const [year, setYear] = useState(latestActivityYear);
  const [visibleStatYear, setVisibleStatYear] = useState(latestActivityYear);
  const [runIndex, setRunIndex] = useState(-1);
  const [customTitle, setCustomTitle] = useState('');
  // Animation states for replacing intervalIdRef
  const [isAnimating, setIsAnimating] = useState(false);
  const [currentAnimationIndex, setCurrentAnimationIndex] = useState(0);
  const [animationRuns, setAnimationRuns] = useState<Activity[]>([]);
  const [currentFilter, setCurrentFilter] = useState<{
    item: string;
    type: FilterType;
    func: (_run: Activity, _value: string) => boolean;
  }>({ item: latestActivityYear, type: 'year', func: filterYearRuns });

  // State to track if we're showing a single run from URL hash
  const [singleRunId, setSingleRunId] = useState<string | null>(null);

  // Animation trigger for single runs - increment this to force animation replay
  const [animationTrigger, setAnimationTrigger] = useState(0);
  const [mapViewportSize, setMapViewportSize] = useState<MapViewportSize>({
    width: 800,
    height: 600,
  });
  const [mapFitMode, setMapFitMode] = useState<MapFitMode>('cluster');

  const runListRef = useRef<HTMLDivElement>(null);
  const leftColumnRef = useRef<HTMLDivElement>(null);
  const rightBarRef = useRef<HTMLDivElement>(null);
  const rightActionsRowRef = useRef<HTMLDivElement>(null);
  const rightActionsInnerRef = useRef<HTMLDivElement>(null);
  const rightYearsRowRef = useRef<HTMLDivElement>(null);
  const rightYearsInnerRef = useRef<HTMLDivElement>(null);
  const yearScrollRegionRef = useRef<HTMLDivElement>(null);
  const scrollToTopOnTotalRef = useRef(false);
  const pendingRestoreScrollYRef = useRef<number | null>(null);
  const lockLeftCollapsedRef = useRef(false);
  const [listScrollRequest, setListScrollRequest] = useState(0);
  const [selectedSvgRunIds, setSelectedSvgRunIds] = useState<RunIds>([]);
  const [jumpMaxDate, setJumpMaxDate] = useState<string | null>(null);
  const [returnToTotal, setReturnToTotal] =
    useState<ReturnToTotalContext | null>(null);
  const [returnFlashTarget, setReturnFlashTarget] =
    useState<ReturnFlashTarget | null>(null);
  const [isLeftCollapsed, setIsLeftCollapsed] = useState(false);
  const [isMobileCollapsed, setIsMobileCollapsed] = useState(false);
  const [viewportMetrics, setViewportMetrics] = useState(() => ({
    isDesktop: typeof window !== 'undefined' && window.innerWidth >= 1024,
    height: typeof window !== 'undefined' ? window.innerHeight : 900,
  }));
  const [totalStickyTop, setTotalStickyTop] = useState(0);
  const [leftFitsViewport, setLeftFitsViewport] = useState(false);

  useEffect(() => {
    const updateViewport = () => {
      setViewportMetrics({
        isDesktop: window.innerWidth >= 1024,
        height: window.innerHeight,
      });
    };

    updateViewport();
    window.addEventListener('resize', updateViewport);
    return () => window.removeEventListener('resize', updateViewport);
  }, []);

  // Compute a section-aligned sticky top offset for Total ("全部") view so the
  // sticky viewport always starts cleanly at a complete section boundary without
  // slicing numbers or text in half.
  useLayoutEffect(() => {
    const leftColumn = leftColumnRef.current;
    if (!leftColumn || !viewportMetrics.isDesktop) return;

    const computeTotalStickyTop = () => {
      const columnHeight = Math.ceil(leftColumn.getBoundingClientRect().height);
      const vh = viewportMetrics.height;
      const fitsEntireColumn = columnHeight <= vh - TOTAL_STICKY_BOTTOM_GAP;
      setLeftFitsViewport(fitsEntireColumn);

      if (fitsEntireColumn) {
        setTotalStickyTop(0);
        return;
      }

      const columnRect = leftColumn.getBoundingClientRect();
      const sections = Array.from(
        leftColumn.querySelectorAll<HTMLElement>('[data-sticky-section]')
      );
      const maxVisibleHeight =
        vh - TOTAL_STICKY_TOP_GAP - TOTAL_STICKY_BOTTOM_GAP;

      for (const section of sections) {
        const offsetWithinColumn = Math.round(
          section.getBoundingClientRect().top - columnRect.top
        );
        const remainingHeight = columnHeight - offsetWithinColumn;
        if (remainingHeight <= maxVisibleHeight) {
          setTotalStickyTop(
            Math.min(0, -(offsetWithinColumn - TOTAL_STICKY_TOP_GAP))
          );
          return;
        }
      }

      setTotalStickyTop(Math.min(0, vh - columnHeight - TOTAL_STICKY_TOP_GAP));
    };

    computeTotalStickyTop();
    const observer = new ResizeObserver(computeTotalStickyTop);
    observer.observe(leftColumn);
    return () => observer.disconnect();
  }, [year, language, viewportMetrics.height, viewportMetrics.isDesktop]);

  // Parse URL hash on mount to check for run ID
  useEffect(() => {
    const hash = window.location.hash.replace('#', '');
    if (hash && hash.startsWith('run_')) {
      const runId = hash.slice('run_'.length);
      if (/^\d+$/.test(runId)) {
        setSingleRunId(runId);
      }
    }

    // Listen for hash changes (browser back/forward buttons)
    const handleHashChange = () => {
      const newHash = window.location.hash.replace('#', '');
      if (newHash && newHash.startsWith('run_')) {
        const runId = newHash.slice('run_'.length);
        if (/^\d+$/.test(runId)) {
          setSingleRunId(runId);
        }
      } else {
        // Hash was cleared, reset to normal view
        setSingleRunId(null);
      }
    };

    window.addEventListener('hashchange', handleHashChange);

    return () => {
      window.removeEventListener('hashchange', handleHashChange);
    };
  }, []);

  // Memoize expensive calculations
  const runs = useMemo(() => {
    return filterAndSortRuns(
      activities,
      currentFilter.item,
      currentFilter.func,
      sortDateFunc
    );
  }, [activities, currentFilter.item, currentFilter.func]);

  // When jumping to a specific date/route from Total view, hide records newer
  // than that date so the located run sits immediately at the top of RunTable
  // right beneath the Mapbox map.
  const tableRuns = useMemo(() => {
    if (!jumpMaxDate) return runs;
    return runs.filter(
      (run) => run.start_date_local.slice(0, 10) <= jumpMaxDate
    );
  }, [jumpMaxDate, runs]);

  const geoData = useMemo(() => {
    return geoJsonForRuns(runs);
  }, [runs, themeChangeCounter]);

  const adaptiveRouteView = useMemo(
    () => getAdaptiveRouteViewState(geoData, mapViewportSize, mapFitMode),
    [geoData, mapViewportSize, mapFitMode]
  );
  const bounds = adaptiveRouteView.viewState;
  const hasMapOutliers = adaptiveRouteView.hasOutliers;

  const [viewState, setViewState] = useState<IViewState>(() => ({
    ...bounds,
  }));
  const isTotal = year === TOTAL_FILTER_KEY;
  const showLocationStat = isTotal || (viewState.zoom ?? 0) <= 3;

  // Add state for animated geoData to handle the animation effect
  const [animatedGeoData, setAnimatedGeoData] = useState(geoData);

  // Use useInterval for animation instead of intervalIdRef
  useInterval(
    () => {
      if (!isAnimating || currentAnimationIndex >= animationRuns.length) {
        setIsAnimating(false);
        setAnimatedGeoData(geoData);
        return;
      }

      const runsNum = animationRuns.length;
      const sliceNum = runsNum >= 8 ? Math.ceil(runsNum / 8) : 1;
      const nextIndex = Math.min(currentAnimationIndex + sliceNum, runsNum);
      const tempRuns = animationRuns.slice(0, nextIndex);
      setAnimatedGeoData(geoJsonForRuns(tempRuns));
      setCurrentAnimationIndex(nextIndex);

      if (nextIndex >= runsNum) {
        setIsAnimating(false);
        setAnimatedGeoData(geoData);
      }
    },
    isAnimating ? 300 : null
  );

  // Helper function to start animation
  const startAnimation = useCallback(
    (runsToAnimate: Activity[]) => {
      if (runsToAnimate.length === 0) {
        setAnimatedGeoData(geoData);
        return;
      }

      const sliceNum =
        runsToAnimate.length >= 8 ? Math.ceil(runsToAnimate.length / 8) : 1;
      setAnimationRuns(runsToAnimate);
      setCurrentAnimationIndex(sliceNum);
      setIsAnimating(true);
    },
    [geoData]
  );

  const getMapTitle = useCallback(
    (displayItem: string, type: FilterType, rawItem: string) => {
      if (type === 'year' && rawItem === TOTAL_FILTER_KEY) {
        return labels.isChinese
          ? `${labels.totalLabel}${labels.runningHeatmapLabel}`
          : `${labels.totalLabel} ${labels.runningHeatmapLabel}`;
      }
      if (!labels.isChinese) {
        const filterLabel =
          type === 'city'
            ? labels.cityFilterLabel
            : type === 'period'
              ? labels.periodFilterLabel
              : labels.yearFilterLabel;
        return `${displayItem} ${filterLabel} ${labels.runningHeatmapLabel}`;
      }
      if (type === 'year') {
        return `${displayItem} 年${labels.runningHeatmapLabel}`;
      }
      return `${displayItem}${labels.runningHeatmapLabel}`;
    },
    [
      labels.cityFilterLabel,
      labels.isChinese,
      labels.periodFilterLabel,
      labels.runningHeatmapLabel,
      labels.totalLabel,
      labels.yearFilterLabel,
    ]
  );

  const changeByItem = useCallback(
    (
      item: string,
      type: FilterType,
      func: (_run: Activity, _value: string) => boolean
    ) => {
      if (type !== 'year') {
        setYear(latestActivityYear);
      }
      setCurrentFilter({ item, type, func });
      setMapFitMode('cluster');
      setSelectedSvgRunIds([]);
      setJumpMaxDate(null);
      setRunIndex(-1);
      setCustomTitle('');
      // Reset single run state when changing filters
      setSingleRunId(null);
      if (window.location.hash) {
        window.history.pushState(null, '', window.location.pathname);
      }
    },
    [latestActivityYear]
  );

  const changeYear = useCallback(
    (y: string) => {
      setReturnToTotal(null);
      pendingRestoreScrollYRef.current = null;
      const applyYearChange = () => {
        setYear(y);
        changeByItem(y, 'year', filterYearRuns);
        setIsAnimating(false);
      };

      if (y === TOTAL_FILTER_KEY) {
        scrollToTopOnTotalRef.current = true;
        window.scrollTo({ top: 0, behavior: 'auto' });
        startTransition(applyYearChange);
        return;
      }

      scrollToTopOnTotalRef.current = false;
      applyYearChange();
    },
    [changeByItem]
  );

  const changeCity = useCallback(
    (city: string) => {
      if (isTotal) {
        const displayCity = labels.cityNames[city] ?? city;
        setReturnToTotal({
          scrollY: window.scrollY,
          summaryLabel: displayCity,
          sourceType: 'city',
          sourceKey: city,
        });
      }
      changeByItem(city, 'city', filterCityRuns);
      setListScrollRequest((request) => request + 1);
    },
    [changeByItem, isTotal, labels.cityNames]
  );

  const changeTitle = useCallback(
    (title: string) => {
      if (isTotal) {
        setReturnToTotal({
          scrollY: window.scrollY,
          summaryLabel: getLocalizedRunTitle(title, labels),
          sourceType: 'period',
          sourceKey: title,
        });
      }
      changeByItem(title, 'period', filterTitleRuns);
      setListScrollRequest((request) => request + 1);
    },
    [changeByItem, isTotal, labels]
  );

  const handleReturnToTotal = useCallback(() => {
    const targetScrollY = returnToTotal?.scrollY ?? 0;
    const flashInfo = returnToTotal
      ? {
          type: returnToTotal.sourceType,
          key: returnToTotal.sourceKey,
          nonce: Date.now(),
        }
      : null;
    setReturnToTotal(null);
    setSelectedSvgRunIds([]);
    setJumpMaxDate(null);
    setSingleRunId(null);
    setRunIndex(-1);
    setCustomTitle('');
    setMapFitMode('cluster');
    setIsAnimating(false);
    if (window.location.hash) {
      window.history.pushState(null, '', window.location.pathname);
    }
    scrollToTopOnTotalRef.current = false;
    pendingRestoreScrollYRef.current = targetScrollY;
    setReturnFlashTarget(flashInfo);
    startTransition(() => {
      setYear(TOTAL_FILTER_KEY);
      setCurrentFilter({
        item: TOTAL_FILTER_KEY,
        type: 'year',
        func: filterYearRuns,
      });
    });
  }, [returnToTotal]);

  useEffect(() => {
    if (!returnFlashTarget) return;
    const timer = window.setTimeout(() => {
      setReturnFlashTarget(null);
    }, 2100);
    return () => window.clearTimeout(timer);
  }, [returnFlashTarget]);

  useLayoutEffect(() => {
    setVisibleStatYear(year);
    if (year === TOTAL_FILTER_KEY) {
      lockLeftCollapsedRef.current = false;
      setIsLeftCollapsed(false);
    } else if (isLeftCollapsed) {
      // Keep the collapsed left header steady when switching years so the
      // sidebar doesn't jump open; allow re-expanding on explicit upward scroll.
      lockLeftCollapsedRef.current = true;
    }
    if (yearScrollRegionRef.current) {
      yearScrollRegionRef.current.scrollTop = 0;
    }
    if (
      year === TOTAL_FILTER_KEY &&
      pendingRestoreScrollYRef.current !== null
    ) {
      const targetScrollY = pendingRestoreScrollYRef.current;
      pendingRestoreScrollYRef.current = null;
      window.requestAnimationFrame(() => {
        window.scrollTo({ top: targetScrollY, behavior: 'auto' });
      });
    } else if (year === TOTAL_FILTER_KEY && scrollToTopOnTotalRef.current) {
      scrollToTopOnTotalRef.current = false;
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, [year]);

  // Right sticky bar progressive 2-stage scroll interaction:
  // 1) Map starts scrolling (scrollY: 0 -> pushSpan): the rising map smoothly
  //    pushes Year buttons 1:1 upward into Row 1 alongside NavActions, then
  //    keeps them docked together while the rest of the map scrolls past.
  // 2) Map disappears (listTop < actionsRowHeight): the run list header &
  //    latest run simultaneously push both NavActions and docked Year buttons
  //    1:1 out of the top viewport (zero direction-threshold flicker).
  useEffect(() => {
    let frame: number | null = null;
    const syncScroll = () => {
      if (frame !== null) return;
      frame = window.requestAnimationFrame(() => {
        frame = null;
        const scrollY = Math.max(window.scrollY, 0);

        if (!viewportMetrics.isDesktop) {
          setIsMobileCollapsed((prev) => {
            if (!prev && scrollY >= WINDOW_COLLAPSE_SCROLL) return true;
            if (prev && scrollY <= WINDOW_EXPAND_SCROLL) return false;
            return prev;
          });
        } else if (isTotal) {
          if (!leftFitsViewport) {
            setIsLeftCollapsed(false);
          } else {
            setIsLeftCollapsed((prev) => {
              if (!prev && scrollY >= WINDOW_COLLAPSE_SCROLL) return true;
              if (prev && scrollY <= WINDOW_EXPAND_SCROLL) return false;
              return prev;
            });
          }
        }

        const rightBar = rightBarRef.current;
        const actionsRow = rightActionsRowRef.current;
        const actionsInner = rightActionsInnerRef.current;
        const yearsRow = rightYearsRowRef.current;
        const yearsInner = rightYearsInnerRef.current;
        const listEl = runListRef.current;
        if (!rightBar || !actionsRow || !yearsRow) return;

        if (!viewportMetrics.isDesktop || !listEl) {
          rightBar.style.transform = '';
          rightBar.style.pointerEvents = '';
          yearsRow.style.transform = '';
          yearsRow.style.paddingRight = '';
          return;
        }

        const actionsRowHeight = actionsRow.offsetHeight;
        const expandedHeight = actionsRowHeight + yearsRow.offsetHeight;
        const actionsWidth = actionsInner?.getBoundingClientRect().width ?? 0;

        // Compute exact vertical shift to align Year buttons center with NavActions center
        const actionsCenterY = actionsInner
          ? actionsInner.offsetTop + actionsInner.offsetHeight / 2
          : actionsRowHeight / 2;
        const yearsCenterY = yearsInner
          ? actionsRowHeight +
            yearsInner.offsetTop +
            yearsInner.offsetHeight / 2
          : actionsRowHeight + yearsRow.offsetHeight / 2;
        const maxYearPush = Math.max(0, yearsCenterY - actionsCenterY);

        const pushSpan = Math.max(1, expandedHeight - actionsRowHeight);
        const pushProgress = Math.min(1, Math.max(0, scrollY / pushSpan));
        const yearShift = -maxYearPush * pushProgress;

        yearsRow.style.transform =
          yearShift === 0 ? '' : `translate3d(0, ${yearShift}px, 0)`;
        yearsRow.style.paddingRight =
          pushProgress > 0
            ? `${Math.ceil(actionsWidth + 16) * pushProgress}px`
            : '';

        const listTop = listEl.getBoundingClientRect().top;
        const barRelease =
          listTop >= actionsRowHeight
            ? 0
            : Math.max(-(actionsRowHeight + 8), listTop - actionsRowHeight);

        rightBar.style.transform =
          barRelease === 0 ? '' : `translate3d(0, ${barRelease}px, 0)`;
        rightBar.style.pointerEvents =
          barRelease <= -(actionsRowHeight - 4) ? 'none' : 'auto';
      });
    };

    syncScroll();
    window.addEventListener('scroll', syncScroll, { passive: true });
    window.addEventListener('resize', syncScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', syncScroll);
      window.removeEventListener('resize', syncScroll);
      if (frame !== null) window.cancelAnimationFrame(frame);
    };
  }, [
    isTotal,
    leftFitsViewport,
    viewportMetrics.isDesktop,
    year,
    runs.length,
    language,
  ]);

  const handleYearRegionScroll = useCallback(
    (event: UIEvent<HTMLDivElement>) => {
      const container = event.currentTarget;
      const scrollTop = container.scrollTop;

      if (lockLeftCollapsedRef.current && scrollTop > LEFT_EXPAND_SCROLL) {
        lockLeftCollapsedRef.current = false;
      }

      setIsLeftCollapsed((prev) => {
        if (!prev && scrollTop >= LEFT_COLLAPSE_SCROLL) return true;
        if (
          prev &&
          !lockLeftCollapsedRef.current &&
          scrollTop <= LEFT_EXPAND_SCROLL
        ) {
          return false;
        }
        return prev;
      });

      if (showLocationStat) return;

      const containerTop = container.getBoundingClientRect().top;
      const switchLine =
        containerTop + Math.min(64, container.clientHeight * 0.15);
      const yearElements = Array.from(
        container.querySelectorAll<HTMLElement>('[data-stat-year]')
      );
      const isAtBottom =
        container.scrollHeight - scrollTop - container.clientHeight <= 1;
      let visibleYear = isAtBottom
        ? yearElements.at(-1)?.dataset.statYear
        : yearElements[0]?.dataset.statYear;

      if (!isAtBottom) {
        for (const element of yearElements) {
          if (element.getBoundingClientRect().top > switchLine) break;
          visibleYear = element.dataset.statYear;
        }
      }

      if (visibleYear) setVisibleStatYear(visibleYear);
    },
    [showLocationStat]
  );

  const handleYearRegionWheel = useCallback(
    (event: WheelEvent<HTMLDivElement>) => {
      if (
        isLeftCollapsed &&
        lockLeftCollapsedRef.current &&
        event.deltaY < 0 &&
        event.currentTarget.scrollTop <= LEFT_EXPAND_SCROLL
      ) {
        lockLeftCollapsedRef.current = false;
        setIsLeftCollapsed(false);
      }
    },
    [isLeftCollapsed]
  );

  useEffect(() => {
    if (listScrollRequest === 0 || currentFilter.type === 'year') return;

    const frame = window.requestAnimationFrame(() => {
      const target = runListRef.current;
      if (!target) return;

      window.scrollTo({
        top: Math.max(0, window.scrollY + target.getBoundingClientRect().top),
        behavior: 'auto',
      });
    });

    return () => window.cancelAnimationFrame(frame);
  }, [currentFilter.type, listScrollRequest]);

  // For RunTable compatibility - create a mock setActivity function
  const setActivity = useCallback((_newRuns: Activity[]) => {
    console.warn('setActivity called but runs are now computed from filters');
  }, []);

  const handleMapViewportSizeChange = useCallback((size: MapViewportSize) => {
    setMapViewportSize((prev) =>
      Math.abs(prev.width - size.width) > 2 ||
      Math.abs(prev.height - size.height) > 2
        ? size
        : prev
    );
  }, []);

  const locateActivity = useCallback(
    (runIds: RunIds) => {
      const ids = new Set(runIds);

      const selectedRuns = !runIds.length
        ? runs
        : runs.filter((r: Activity) => ids.has(r.run_id));

      if (!selectedRuns.length) {
        return;
      }

      const lastRun = selectedRuns.sort(sortDateFunc)[0];

      if (!lastRun) {
        return;
      }

      // Set runIndex for table highlighting when single run is selected
      if (runIds.length === 1) {
        const runId = runIds[0];
        const runIdx = tableRuns.findIndex((run) => run.run_id === runId);
        setRunIndex(runIdx);
        setSelectedSvgRunIds([runId]);
      } else if (runIds.length === 0) {
        setRunIndex(-1);
        setSelectedSvgRunIds([]);
      } else {
        setRunIndex(-1);
      }

      // Update URL hash when a single run is located
      if (runIds.length === 1) {
        const runId = runIds[0];
        const newHash = `#run_${runId}`;
        if (window.location.hash !== newHash) {
          window.history.pushState(null, '', newHash);
        }
        setSingleRunId(runId);
      } else {
        // If multiple runs or no runs, clear the hash and single run state
        if (window.location.hash) {
          window.history.pushState(null, '', window.location.pathname);
        }
        setSingleRunId(null);
      }

      // Create geoData for selected runs and calculate adaptive bounds
      const selectedGeoData = geoJsonForRuns(selectedRuns);
      const selectedBounds = getBoundsForGeoData(
        selectedGeoData,
        mapViewportSize,
        runIds.length === 1 ? 'all' : mapFitMode
      );

      // Stop any existing animation
      setIsAnimating(false);

      // Update the animated geoData immediately to trigger RunMap animation
      setAnimatedGeoData(selectedGeoData);

      // For single run, trigger animation by incrementing the trigger
      if (runIds.length === 1) {
        setAnimationTrigger((prev) => prev + 1);
      }

      // Update view state
      setViewState({
        ...selectedBounds,
      });
      setCustomTitle(titleForShow(lastRun));
    },
    [mapFitMode, mapViewportSize, runs, tableRuns]
  );

  const handleFitBounds = useCallback(() => {
    if (singleRunId !== null) {
      setViewState(
        getBoundsForGeoData(animatedGeoData, mapViewportSize, 'all')
      );
      return;
    }

    const isMovedAway =
      Math.abs((viewState.zoom ?? 0) - (bounds.zoom ?? 0)) > 0.35 ||
      Math.abs((viewState.longitude ?? 0) - (bounds.longitude ?? 0)) > 0.02 ||
      Math.abs((viewState.latitude ?? 0) - (bounds.latitude ?? 0)) > 0.02;

    if (isMovedAway || !hasMapOutliers) {
      setViewState({ ...bounds });
      return;
    }

    setMapFitMode((prev) => (prev === 'cluster' ? 'all' : 'cluster'));
  }, [
    animatedGeoData,
    bounds,
    hasMapOutliers,
    mapViewportSize,
    singleRunId,
    viewState.latitude,
    viewState.longitude,
    viewState.zoom,
  ]);

  // Auto locate activity when singleRunId is set and activities are loaded
  useEffect(() => {
    if (singleRunId !== null && activities.length > 0) {
      const targetRun = activities.find((run) => run.run_id === singleRunId);
      if (targetRun) {
        const runYear = targetRun.start_date_local.slice(0, 4);
        if (year !== runYear) {
          setYear(runYear);
          setCurrentFilter({
            item: runYear,
            type: 'year',
            func: filterYearRuns,
          });
        }
      } else {
        console.warn(`Activity with ID ${singleRunId} not found`);
        window.history.replaceState(null, '', window.location.pathname);
        setSingleRunId(null);
      }
    }
  }, [singleRunId, activities]);

  useEffect(() => {
    if (singleRunId !== null && runs.length > 0) {
      const runExistsInCurrentRuns = runs.some(
        (run) => run.run_id === singleRunId
      );
      if (runExistsInCurrentRuns) {
        locateActivity([singleRunId]);
      }
    }
  }, [runs, singleRunId, locateActivity]);

  // Update bounds when geoData / viewport size / fit mode changes
  useEffect(() => {
    if (singleRunId === null) {
      setViewState((prev) => ({
        ...prev,
        ...bounds,
      }));
    }
  }, [bounds, singleRunId]);

  // Animate geoData when runs change
  useEffect(() => {
    if (singleRunId === null) {
      startAnimation(runs);
    }
  }, [runs, startAnimation, singleRunId]);

  const handleSvgSelectRuns = useCallback(
    (runIds: RunIds, source?: SvgSelectSource) => {
      if (runIds.length === 0) {
        setSelectedSvgRunIds([]);
        setJumpMaxDate(null);
        locateActivity(runs.map((r) => r.run_id));
        return;
      }

      const targetRun = activities.find((r) => r.run_id === runIds[0]);
      if (!targetRun) return;

      const targetYear = targetRun.start_date_local.slice(0, 4);
      const dateStr = targetRun.start_date_local.slice(0, 10);
      const distKm = (targetRun.distance / 1000).toFixed(2);
      setReturnToTotal({
        scrollY: window.scrollY,
        summaryLabel:
          runIds.length === 1
            ? `${dateStr} · ${distKm} km`
            : `${dateStr} · ${runIds.length} ${labels.runOccurrencesLabel}`,
        sourceType: source?.type ?? 'route',
        sourceKey: source?.key ?? runIds[0],
      });
      setSelectedSvgRunIds(runIds);
      setJumpMaxDate(dateStr);
      setYear(targetYear);
      setCurrentFilter({
        item: targetYear,
        type: 'year',
        func: filterYearRuns,
      });
      setMapFitMode('cluster');
      setIsAnimating(false);

      if (runIds.length === 1) {
        const runId = runIds[0];
        setSingleRunId(runId);
        const newHash = `#run_${runId}`;
        if (window.location.hash !== newHash) {
          window.history.pushState(null, '', newHash);
        }
      } else {
        setSingleRunId(null);
        locateActivity(runIds);
      }

      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [activities, labels.runOccurrencesLabel, locateActivity, runs]
  );

  const currentFilterDisplayItem = useMemo(() => {
    if (currentFilter.type === 'city') {
      return labels.cityNames[currentFilter.item] ?? currentFilter.item;
    }
    if (currentFilter.type === 'period') {
      return getLocalizedRunTitle(currentFilter.item, labels);
    }
    return currentFilter.item;
  }, [currentFilter.item, currentFilter.type, labels]);

  const title = useMemo(
    () =>
      customTitle ||
      getMapTitle(
        currentFilterDisplayItem,
        currentFilter.type,
        currentFilter.item
      ),
    [
      currentFilter.item,
      currentFilter.type,
      currentFilterDisplayItem,
      customTitle,
      getMapTitle,
    ]
  );

  const descriptionContent = useMemo(
    () =>
      showLocationStat ? (
        <p className="leading-relaxed">
          {labels.locationInfoMessages[0]}
          <br />
          {labels.locationInfoMessages[1]}
          <br />
          <br />
          {labels.locationInfoMessages[2]}
        </p>
      ) : (
        <p className="leading-relaxed">
          {labels.infoMessage(runningYears.length, visibleStatYear)}
        </p>
      ),
    [labels, runningYears.length, showLocationStat, visibleStatYear]
  );

  const fitBoundsTitle = useMemo(() => {
    if (singleRunId === null && hasMapOutliers) {
      return mapFitMode === 'cluster'
        ? labels.fitMapAllTitle
        : labels.fitMapClusterTitle;
    }
    return labels.fitMapTitle;
  }, [
    hasMapOutliers,
    labels.fitMapAllTitle,
    labels.fitMapClusterTitle,
    labels.fitMapTitle,
    mapFitMode,
    singleRunId,
  ]);

  const leftColumnStyle = useMemo<CSSProperties | undefined>(() => {
    if (!viewportMetrics.isDesktop) return undefined;

    if (isTotal) {
      return { top: `${totalStickyTop}px` };
    }

    return {
      top: '0px',
      height: '100vh',
    };
  }, [isTotal, totalStickyTop, viewportMetrics.isDesktop]);

  return (
    <Layout flushBottom hideHeader>
      {/* Mobile collapsible sticky header */}
      <header
        data-collapsed={isMobileCollapsed}
        className={`${styles.mobileHeader} ${isMobileCollapsed ? styles.mobileHeaderCollapsed : ''} lg:hidden`}
      >
        <div className={styles.mobileTopGrid}>
          <div className={styles.mobileLogo}>
            <Link to={siteUrl} className={styles.mobileLogoLink}>
              <picture>
                <img className={styles.mobileLogoImg} alt="logo" src={logo} />
              </picture>
            </Link>
          </div>
          <h1 className={styles.mobileTitle}>
            <Link to={siteUrl} className={styles.leftBrandTitleLink}>
              {siteTitle}
            </Link>
          </h1>
          <div className={styles.mobileActions}>
            <NavActions />
          </div>
        </div>
        <div className={styles.mobileDesc}>{descriptionContent}</div>
        <div className={styles.mobileYearsRow}>
          <RunMapButtons changeYear={changeYear} selectedYear={year} />
        </div>
      </header>

      {/* Left 1/3 column */}
      <div
        ref={leftColumnRef}
        className={
          isTotal
            ? 'w-full lg:sticky lg:w-1/3 lg:self-start'
            : 'w-full lg:sticky lg:flex lg:w-1/3 lg:flex-col lg:self-start'
        }
        style={leftColumnStyle}
      >
        {/* Desktop left collapsible brand header: Logo + Title glide to one row smoothly, description stays visible above the red hr */}
        <div
          id="left-brand-header"
          data-collapsed={isLeftCollapsed}
          className={`${styles.leftBrandHeader} ${isLeftCollapsed ? styles.leftBrandHeaderCollapsed : ''} hidden lg:block lg:pr-16`}
        >
          <div className={styles.leftBrandVisual}>
            <Link to={siteUrl} className={styles.leftBrandLogoLink}>
              <picture>
                <img className={styles.leftBrandLogo} alt="logo" src={logo} />
              </picture>
            </Link>
            <h1 className={styles.leftBrandTitle}>
              <Link to={siteUrl} className={styles.leftBrandTitleLink}>
                {siteTitle}
              </Link>
            </h1>
          </div>
          <div className={styles.leftBrandDesc}>{descriptionContent}</div>
          <hr className={styles.leftBrandDivider} />
        </div>

        <div
          ref={yearScrollRegionRef}
          className={
            isTotal
              ? 'year-scroll-region w-full'
              : 'year-scroll-region w-full lg:min-h-0 lg:flex-1 lg:overflow-y-auto'
          }
          onScroll={isTotal ? undefined : handleYearRegionScroll}
          onWheel={isTotal ? undefined : handleYearRegionWheel}
        >
          {showLocationStat ? (
            <LocationStat
              changeYear={changeYear}
              changeCity={changeCity}
              changeTitle={changeTitle}
              flashTarget={
                returnFlashTarget &&
                (returnFlashTarget.type === 'city' ||
                  returnFlashTarget.type === 'period')
                  ? {
                      type: returnFlashTarget.type,
                      key: returnFlashTarget.key,
                      nonce: returnFlashTarget.nonce,
                    }
                  : null
              }
            />
          ) : (
            <YearsStat year={year} onClick={changeYear} />
          )}
        </div>
      </div>

      {/* Right 2/3 column */}
      <div className="w-full lg:w-2/3" id="map-container">
        {/* Desktop right sticky bar: Row 1 (NavActions) + Row 2 (Year buttons) */}
        <div
          ref={rightBarRef}
          id="right-sticky-bar"
          className={`${styles.rightStickyBar} hidden lg:block`}
        >
          <div ref={rightActionsRowRef} className={styles.rightActionsRow}>
            <div
              ref={rightActionsInnerRef}
              className={styles.rightActionsInner}
            >
              <NavActions />
            </div>
          </div>
          <div ref={rightYearsRowRef} className={styles.rightYearsRow}>
            <div ref={rightYearsInnerRef} className={styles.rightYearsInner}>
              <RunMapButtons changeYear={changeYear} selectedYear={year} />
            </div>
          </div>
        </div>

        <RunMap
          title={title}
          viewState={viewState}
          geoData={animatedGeoData}
          setViewState={setViewState}
          animationTrigger={animationTrigger}
          onViewportSizeChange={handleMapViewportSizeChange}
          onFitBounds={handleFitBounds}
          fitBoundsTitle={fitBoundsTitle}
        />
        {returnToTotal && year !== TOTAL_FILTER_KEY && (
          <div className={styles.returnBar} data-return-to-total="true">
            <span className={styles.returnSummary}>
              {labels.isChinese
                ? `已定位 · ${returnToTotal.summaryLabel}`
                : `Located · ${returnToTotal.summaryLabel}`}
            </span>
            <button
              type="button"
              className={styles.returnButton}
              onClick={handleReturnToTotal}
            >
              <BackIcon className={styles.returnButtonIcon} />
              <span>{labels.isChinese ? '返回刚才' : 'Back'}</span>
            </button>
          </div>
        )}
        <div ref={runListRef} className="scroll-mt-4">
          <Suspense
            fallback={<div className="text-center">{labels.loadingText}</div>}
          >
            {year === TOTAL_FILTER_KEY ? (
              <SVGStat
                onSelectRuns={handleSvgSelectRuns}
                selectedRunIds={selectedSvgRunIds}
                flashTarget={
                  returnFlashTarget &&
                  (returnFlashTarget.type === 'day' ||
                    returnFlashTarget.type === 'route')
                    ? {
                        type: returnFlashTarget.type,
                        key: returnFlashTarget.key,
                        nonce: returnFlashTarget.nonce,
                      }
                    : null
                }
              />
            ) : (
              <RunTable
                runs={tableRuns}
                locateActivity={locateActivity}
                setActivity={setActivity}
                runIndex={runIndex}
                setRunIndex={setRunIndex}
                selectedRunIds={selectedSvgRunIds}
              />
            )}
          </Suspense>
        </div>
      </div>
      {/* Enable Audiences in Vercel Analytics: https://vercel.com/docs/concepts/analytics/audiences/quickstart */}
      {import.meta.env.VERCEL && <Analytics />}
    </Layout>
  );
};

export default Index;
