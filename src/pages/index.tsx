import {
  Suspense,
  lazy,
  useDeferredValue,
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
import BackIcon from '@/components/BackIcon';
import { NavActions } from '@/components/Header';
import Layout from '@/components/Layout';
import LocationStat from '@/components/LocationStat';
import MapErrorBoundary from '@/components/RunMap/MapErrorBoundary';
import MapTitleBar from '@/components/RunMap/MapTitleBar';
import RunMapButtons from '@/components/RunMap/RunMapButtons';
import RunTable from '@/components/RunTable';
import type { SvgSelectSource } from '@/components/SVGStat';
import YearsStat from '@/components/YearsStat';

const RunMap = lazy(() => import('@/components/RunMap'));
const SVGStat = lazy(() => import('@/components/SVGStat'));
import useActivities from '@/hooks/useActivities';
import { useLanguage } from '@/hooks/useLanguage';
import useLabels from '@/hooks/useLabels';
import useSiteMetadata from '@/hooks/useSiteMetadata';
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
  const mapStageRef = useRef<HTMLDivElement>(null);
  const mobileHeaderSlotRef = useRef<HTMLDivElement>(null);
  const mobileHeaderRef = useRef<HTMLElement>(null);
  const leftColumnRef = useRef<HTMLDivElement>(null);
  const rightBarRef = useRef<HTMLDivElement>(null);
  const rightActionsRowRef = useRef<HTMLDivElement>(null);
  const rightActionsInnerRef = useRef<HTMLDivElement>(null);
  const rightYearsRowRef = useRef<HTMLDivElement>(null);
  const rightYearsInnerRef = useRef<HTMLDivElement>(null);
  const yearScrollRegionRef = useRef<HTMLDivElement>(null);
  const yearStatOffsetsRef = useRef<{
    items: { year: string; top: number }[];
    clientHeight: number;
    maxScrollTop: number;
  }>({ items: [], clientHeight: 0, maxScrollTop: 0 });
  const yearScrollRafRef = useRef<number | null>(null);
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
      const nextIsDesktop = window.innerWidth >= 1024;
      const nextHeight = window.innerHeight;
      setViewportMetrics((prev) => {
        if (prev.isDesktop === nextIsDesktop) {
          // Mobile browser toolbars fire resize during scroll; height is only used on desktop.
          if (!nextIsDesktop || prev.height === nextHeight) {
            return prev;
          }
        }
        return { isDesktop: nextIsDesktop, height: nextHeight };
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
    if (
      !leftColumn ||
      !viewportMetrics.isDesktop ||
      year !== TOTAL_FILTER_KEY
    ) {
      return;
    }

    let rafId: number | null = null;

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

    const scheduleCompute = () => {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        computeTotalStickyTop();
      });
    };

    computeTotalStickyTop();
    const observer = new ResizeObserver(scheduleCompute);
    observer.observe(leftColumn);
    return () => {
      observer.disconnect();
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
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

  const deferredListYear = useDeferredValue(year);
  const deferredTableRuns = useDeferredValue(tableRuns);

  const allGeoData = useMemo(() => {
    return geoJsonForRuns(activities, { simplifyMeters: 2 });
  }, [activities, themeChangeCounter]);

  const allFeatureById = useMemo(() => {
    const map = new Map<string, (typeof allGeoData.features)[number]>();
    for (const feature of allGeoData.features) {
      const id = feature.properties?.run_id;
      if (typeof id === 'string') {
        map.set(id, feature);
      }
    }
    return map;
  }, [allGeoData]);

  const geoData = useMemo(() => {
    const features: typeof allGeoData.features = [];
    for (const run of runs) {
      const existing = allFeatureById.get(run.run_id);
      if (existing) {
        features.push(existing);
      }
    }
    return {
      type: 'FeatureCollection' as const,
      features,
    };
  }, [allFeatureById, runs]);

  const adaptiveRouteView = useMemo(
    () => getAdaptiveRouteViewState(geoData, mapViewportSize, mapFitMode),
    [geoData, mapViewportSize, mapFitMode]
  );
  const bounds = adaptiveRouteView.viewState;
  const hasMapOutliers = adaptiveRouteView.hasOutliers;
  const mapOutlierCount = adaptiveRouteView.outlierCount;

  const [isBigMap, setIsBigMap] = useState(() => (bounds.zoom ?? 0) <= 3);
  const isTotal = year === TOTAL_FILTER_KEY;
  const showLocationStat = isTotal || isBigMap;

  // Keep the mobile header flow slot locked to the expanded header height so
  // collapsing the fixed header causes zero document reflow and zero scroll-anchor oscillation.
  useLayoutEffect(() => {
    if (viewportMetrics.isDesktop || isMobileCollapsed) return;
    const headerEl = mobileHeaderRef.current;
    const slotEl = mobileHeaderSlotRef.current;
    if (!headerEl || !slotEl) return;

    const syncSlotHeight = () => {
      const height = Math.ceil(headerEl.getBoundingClientRect().height);
      if (height > 0) {
        slotEl.style.height = `${height}px`;
      }
    };

    syncSlotHeight();
    const observer = new ResizeObserver(syncSlotHeight);
    observer.observe(headerEl);
    return () => observer.disconnect();
  }, [
    viewportMetrics.isDesktop,
    isMobileCollapsed,
    language,
    showLocationStat,
  ]);

  const [selectedGeoData, setSelectedGeoData] = useState<ReturnType<
    typeof geoJsonForRuns
  > | null>(null);
  const [cameraOverride, setCameraOverride] = useState<IViewState | null>(null);
  const [cameraVersion, setCameraVersion] = useState(0);

  const displayedGeoData = selectedGeoData ?? geoData;
  const targetViewState = cameraOverride ?? bounds;

  const activeYearFilter =
    selectedGeoData === null &&
    singleRunId === null &&
    currentFilter.type === 'year'
      ? currentFilter.item
      : null;

  const visibleRunIds = useMemo(
    () =>
      displayedGeoData.features
        .map((feature) => feature.properties?.run_id)
        .filter((id): id is string => typeof id === 'string'),
    [displayedGeoData]
  );

  const handleBigMapChange = useCallback((nextIsBigMap: boolean) => {
    setIsBigMap((prev) => (prev === nextIsBigMap ? prev : nextIsBigMap));
  }, []);

  useLayoutEffect(() => {
    const stage = mapStageRef.current;
    if (!stage) return;

    const rect = stage.getBoundingClientRect();
    const width = Math.round(rect.width);
    const height = Math.round(rect.height);
    if (width > 0 && height > 0) {
      setMapViewportSize((prev) =>
        Math.abs(prev.width - width) > 2 || Math.abs(prev.height - height) > 2
          ? { width, height }
          : prev
      );
    }
  }, []);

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
      setYear(y);

      if (y === TOTAL_FILTER_KEY) {
        scrollToTopOnTotalRef.current = true;
        window.scrollTo({ top: 0, behavior: 'auto' });
      } else {
        scrollToTopOnTotalRef.current = false;
      }

      setSelectedGeoData(null);
      setCameraOverride(null);
      changeByItem(y, 'year', filterYearRuns);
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
    setSelectedGeoData(null);
    setCameraOverride(null);
    if (window.location.hash) {
      window.history.pushState(null, '', window.location.pathname);
    }
    scrollToTopOnTotalRef.current = false;
    pendingRestoreScrollYRef.current = targetScrollY;
    setReturnFlashTarget(flashInfo);
    setYear(TOTAL_FILTER_KEY);
    setCurrentFilter({
      item: TOTAL_FILTER_KEY,
      type: 'year',
      func: filterYearRuns,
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
    if (year === TOTAL_FILTER_KEY && scrollToTopOnTotalRef.current) {
      scrollToTopOnTotalRef.current = false;
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, [year]);

  useLayoutEffect(() => {
    if (
      deferredListYear === TOTAL_FILTER_KEY &&
      pendingRestoreScrollYRef.current !== null
    ) {
      const targetScrollY = pendingRestoreScrollYRef.current;
      pendingRestoreScrollYRef.current = null;
      window.requestAnimationFrame(() => {
        window.scrollTo({ top: targetScrollY, behavior: 'auto' });
      });
    }
  }, [deferredListYear]);

  const hasReturnBar = returnToTotal !== null;

  // Right sticky bar progressive 2-stage scroll interaction:
  // 1) Map starts scrolling (scrollY: 0 -> pushSpan): the rising map smoothly
  //    pushes Year buttons 1:1 upward into Row 1 alongside NavActions, then
  //    keeps them docked together while the rest of the map scrolls past.
  // 2) Map disappears (listTop < actionsRowHeight): the run list header &
  //    latest run simultaneously push both NavActions and docked Year buttons
  //    1:1 out of the top viewport (zero direction-threshold flicker).
  useEffect(() => {
    let scrollFrame: number | null = null;
    let resizeFrame: number | null = null;

    let metrics: {
      actionsRowHeight: number;
      pushSpan: number;
      maxYearPush: number;
      actionsClearance: number;
      needsDynamicClearance: boolean;
      listDocTop: number;
    } | null = null;

    let prevPaddingRight = '';
    let prevYearTransform = '';
    let prevBarTransform = '';
    let prevPointerEvents = '';

    const measureMetrics = () => {
      const rightBar = rightBarRef.current;
      const actionsRow = rightActionsRowRef.current;
      const actionsInner = rightActionsInnerRef.current;
      const yearsRow = rightYearsRowRef.current;
      const yearsInner = rightYearsInnerRef.current;
      const listEl = runListRef.current;

      if (!rightBar || !actionsRow || !yearsRow) {
        metrics = null;
        return;
      }

      if (!viewportMetrics.isDesktop || !listEl) {
        metrics = null;
        if (prevBarTransform !== '') {
          rightBar.style.transform = '';
          prevBarTransform = '';
        }
        if (prevPointerEvents !== '') {
          rightBar.style.pointerEvents = '';
          prevPointerEvents = '';
        }
        if (prevYearTransform !== '') {
          yearsRow.style.transform = '';
          prevYearTransform = '';
        }
        if (prevPaddingRight !== '') {
          yearsRow.style.paddingRight = '';
          prevPaddingRight = '';
        }
        return;
      }

      const actionsRowHeight = actionsRow.offsetHeight;
      const yearsRowHeight = yearsRow.offsetHeight;
      const actionsWidth = actionsInner?.getBoundingClientRect().width ?? 0;
      const listDocTop = window.scrollY + listEl.getBoundingClientRect().top;

      const actionsCenterY = actionsInner
        ? actionsInner.offsetTop + actionsInner.offsetHeight / 2
        : actionsRowHeight / 2;
      const yearsCenterY = yearsInner
        ? actionsRowHeight + yearsInner.offsetTop + yearsInner.offsetHeight / 2
        : actionsRowHeight + yearsRowHeight / 2;
      const maxYearPush = Math.max(0, yearsCenterY - actionsCenterY);
      const pushSpan = Math.max(1, maxYearPush);

      const actionsClearance =
        actionsWidth > 0 ? Math.ceil(actionsWidth + 16) : 0;
      const buttonsWidth =
        yearsRow.querySelector('ul')?.scrollWidth ??
        yearsInner?.scrollWidth ??
        0;
      const needsDynamicClearance =
        actionsClearance > 0 &&
        yearsRow.clientWidth - actionsClearance < buttonsWidth;

      if (!needsDynamicClearance && prevPaddingRight !== '') {
        yearsRow.style.paddingRight = '';
        prevPaddingRight = '';
      }

      metrics = {
        actionsRowHeight,
        pushSpan,
        maxYearPush,
        actionsClearance,
        needsDynamicClearance,
        listDocTop,
      };
    };

    const applyScroll = () => {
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
      const yearsRow = rightYearsRowRef.current;
      if (!rightBar || !yearsRow || !metrics) return;

      const {
        actionsRowHeight,
        pushSpan,
        maxYearPush,
        actionsClearance,
        needsDynamicClearance,
        listDocTop,
      } = metrics;
      const pushProgress = Math.min(1, Math.max(0, scrollY / pushSpan));
      const yearShift = -maxYearPush * pushProgress;

      const listTop = listDocTop - scrollY;
      const barRelease =
        listTop >= actionsRowHeight
          ? 0
          : Math.max(-(actionsRowHeight + 8), listTop - actionsRowHeight);

      if (needsDynamicClearance) {
        const nextPaddingRight =
          pushProgress >= 0.4 ? `${actionsClearance}px` : '';
        if (nextPaddingRight !== prevPaddingRight) {
          yearsRow.style.paddingRight = nextPaddingRight;
          prevPaddingRight = nextPaddingRight;
        }
      }

      const nextYearTransform =
        yearShift === 0 ? '' : `translate3d(0, ${yearShift}px, 0)`;
      if (nextYearTransform !== prevYearTransform) {
        yearsRow.style.transform = nextYearTransform;
        prevYearTransform = nextYearTransform;
      }

      const nextBarTransform =
        barRelease === 0 ? '' : `translate3d(0, ${barRelease}px, 0)`;
      if (nextBarTransform !== prevBarTransform) {
        rightBar.style.transform = nextBarTransform;
        prevBarTransform = nextBarTransform;
      }

      const nextPointerEvents =
        barRelease <= -(actionsRowHeight - 4) ? 'none' : 'auto';
      if (nextPointerEvents !== prevPointerEvents) {
        rightBar.style.pointerEvents = nextPointerEvents;
        prevPointerEvents = nextPointerEvents;
      }
    };

    const scheduleScroll = () => {
      if (scrollFrame !== null) return;
      scrollFrame = window.requestAnimationFrame(() => {
        scrollFrame = null;
        applyScroll();
      });
    };

    const scheduleMeasure = () => {
      if (resizeFrame !== null) return;
      resizeFrame = window.requestAnimationFrame(() => {
        resizeFrame = null;
        measureMetrics();
        applyScroll();
      });
    };

    measureMetrics();
    applyScroll();

    const observer = new ResizeObserver(scheduleMeasure);
    if (rightActionsInnerRef.current) {
      observer.observe(rightActionsInnerRef.current);
    }
    if (rightYearsRowRef.current) {
      observer.observe(rightYearsRowRef.current);
    }
    if (mapStageRef.current) {
      observer.observe(mapStageRef.current);
    }
    if (runListRef.current) {
      observer.observe(runListRef.current);
    }

    window.addEventListener('scroll', scheduleScroll, { passive: true });
    window.addEventListener('resize', scheduleMeasure, { passive: true });
    return () => {
      observer.disconnect();
      window.removeEventListener('scroll', scheduleScroll);
      window.removeEventListener('resize', scheduleMeasure);
      if (scrollFrame !== null) window.cancelAnimationFrame(scrollFrame);
      if (resizeFrame !== null) window.cancelAnimationFrame(resizeFrame);
    };
  }, [
    isTotal,
    leftFitsViewport,
    viewportMetrics.isDesktop,
    year,
    runs.length,
    language,
    hasReturnBar,
  ]);

  // Cache [data-stat-year] section offsets once on layout/resize so sidebar scroll
  // runs zero querySelectorAll / getBoundingClientRect calls.
  useLayoutEffect(() => {
    const container = yearScrollRegionRef.current;
    if (!container || isTotal || showLocationStat) {
      yearStatOffsetsRef.current = {
        items: [],
        clientHeight: 0,
        maxScrollTop: 0,
      };
      return;
    }

    let rafId: number | null = null;
    let lastClientWidth = -1;
    let lastScrollHeight = -1;

    const measureOffsets = (forceItems: boolean) => {
      const clientWidth = container.clientWidth;
      const clientHeight = container.clientHeight;
      const scrollHeight = container.scrollHeight;

      yearStatOffsetsRef.current.clientHeight = clientHeight;
      yearStatOffsetsRef.current.maxScrollTop = Math.max(
        0,
        scrollHeight - clientHeight
      );

      if (
        !forceItems &&
        clientWidth === lastClientWidth &&
        scrollHeight === lastScrollHeight
      ) {
        return;
      }

      lastClientWidth = clientWidth;
      lastScrollHeight = scrollHeight;

      const containerRect = container.getBoundingClientRect();
      const baseScrollTop = container.scrollTop;
      const items = Array.from(
        container.querySelectorAll<HTMLElement>('[data-stat-year]')
      )
        .map((el) => ({
          year: el.dataset.statYear ?? '',
          top:
            el.getBoundingClientRect().top - containerRect.top + baseScrollTop,
        }))
        .filter((item) => item.year.length > 0);
      yearStatOffsetsRef.current.items = items;
    };

    const scheduleMeasure = () => {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        measureOffsets(false);
      });
    };

    measureOffsets(true);
    const observer = new ResizeObserver(scheduleMeasure);
    observer.observe(container);
    return () => {
      observer.disconnect();
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, [isTotal, showLocationStat, year, language, viewportMetrics.isDesktop]);

  useEffect(() => {
    return () => {
      if (yearScrollRafRef.current !== null) {
        window.cancelAnimationFrame(yearScrollRafRef.current);
      }
    };
  }, []);

  const handleYearRegionScroll = useCallback(
    (event: UIEvent<HTMLDivElement>) => {
      const container = event.currentTarget;
      if (yearScrollRafRef.current !== null) return;

      yearScrollRafRef.current = window.requestAnimationFrame(() => {
        yearScrollRafRef.current = null;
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

        const { items, clientHeight, maxScrollTop } =
          yearStatOffsetsRef.current;
        if (items.length === 0) return;

        const switchY = scrollTop + Math.min(64, clientHeight * 0.15);
        const isAtBottom = maxScrollTop - scrollTop <= 1;
        let visibleYear = isAtBottom
          ? items[items.length - 1].year
          : items[0].year;

        if (!isAtBottom) {
          for (const item of items) {
            if (item.top > switchY) break;
            visibleYear = item.year;
          }
        }

        if (visibleYear) {
          setVisibleStatYear((prev) =>
            prev === visibleYear ? prev : visibleYear
          );
        }
      });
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

      // Single run uses full-precision GPS points for animation & detail;
      // multi-run selections reuse pre-built simplified Features in O(|selectedRuns|).
      const nextSelectedGeoData =
        runIds.length === 1
          ? geoJsonForRuns([selectedRuns[0]])
          : {
              type: 'FeatureCollection' as const,
              features: selectedRuns.reduce<typeof allGeoData.features>(
                (acc, run) => {
                  const existing = allFeatureById.get(run.run_id);
                  if (existing) acc.push(existing);
                  return acc;
                },
                []
              ),
            };
      const selectedBounds = getBoundsForGeoData(
        nextSelectedGeoData,
        mapViewportSize,
        runIds.length === 1 ? 'all' : mapFitMode
      );

      setSelectedGeoData(nextSelectedGeoData);

      // For single run, trigger animation by incrementing the trigger
      if (runIds.length === 1) {
        setAnimationTrigger((prev) => prev + 1);
      }

      setCameraOverride(selectedBounds);
      setCameraVersion((v) => v + 1);
      setCustomTitle(titleForShow(lastRun));
    },
    [allFeatureById, mapFitMode, mapViewportSize, runs, tableRuns]
  );

  const handleToggleMapScope = useCallback(() => {
    setCameraOverride(null);
    setMapFitMode((prev) => (prev === 'cluster' ? 'all' : 'cluster'));
  }, []);

  const scopeToggleLabel =
    hasMapOutliers && singleRunId === null
      ? mapFitMode === 'cluster'
        ? labels.isChinese
          ? `查看全部（+${mapOutlierCount} 跨城）`
          : `Show all (+${mapOutlierCount})`
        : labels.isChinese
          ? '回到主区域'
          : 'Focus main area'
      : undefined;

  const scopeToggleTitle =
    hasMapOutliers && singleRunId === null
      ? mapFitMode === 'cluster'
        ? labels.fitMapAllTitle
        : labels.fitMapClusterTitle
      : undefined;

  const scopeExpandLabel = labels.isChinese
    ? `展开视野切换（含 ${mapOutlierCount} 条跨城轨迹）`
    : `Expand view toggle (${mapOutlierCount} distant routes)`;
  const scopeCollapseLabel = labels.isChinese ? '收起' : 'Collapse';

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

  // Clear single/subset selection override whenever filter returns to overview
  useEffect(() => {
    if (singleRunId === null) {
      setSelectedGeoData(null);
      setCameraOverride(null);
    }
  }, [runs, singleRunId]);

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
      {/* Mobile collapsible fixed header + constant-height flow slot (only mounted on non-desktop) */}
      {!viewportMetrics.isDesktop && (
        <div
          ref={mobileHeaderSlotRef}
          className={`${styles.mobileHeaderSlot} lg:hidden`}
        >
          <header
            ref={mobileHeaderRef}
            data-collapsed={isMobileCollapsed}
            className={`${styles.mobileHeader} ${isMobileCollapsed ? styles.mobileHeaderCollapsed : ''}`}
          >
            <div className={styles.mobileTopGrid}>
              <div className={styles.mobileLogo}>
                <Link to={siteUrl} className={styles.mobileLogoLink}>
                  <picture>
                    <img
                      className={styles.mobileLogoImg}
                      alt="logo"
                      src={logo}
                    />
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
        </div>
      )}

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
        {/* Desktop right sticky bar (only mounted on desktop) */}
        {viewportMetrics.isDesktop && (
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
        )}

        <div ref={mapStageRef} className={styles.mapStage}>
          <MapErrorBoundary
            fallbackTitle={
              labels.isChinese
                ? '地图加载异常，其他数据不受影响'
                : 'Map failed to load; activity data remains available'
            }
            retryLabel={labels.isChinese ? '重新加载地图' : 'Retry Map'}
          >
            <Suspense fallback={null}>
              <RunMap
                targetViewState={targetViewState}
                cameraVersion={cameraVersion}
                geoData={displayedGeoData}
                allGeoData={allGeoData}
                activeYearFilter={activeYearFilter}
                visibleRunIds={visibleRunIds}
                hasOutliers={hasMapOutliers}
                isSingleRunMode={singleRunId !== null}
                animationTrigger={animationTrigger}
                onViewportSizeChange={handleMapViewportSizeChange}
                onBigMapChange={handleBigMapChange}
                onToggleScope={
                  hasMapOutliers && singleRunId === null
                    ? handleToggleMapScope
                    : undefined
                }
                fitBoundsTitle={fitBoundsTitle}
              />
            </Suspense>
          </MapErrorBoundary>
          <MapTitleBar
            title={title}
            scopeToggleLabel={scopeToggleLabel}
            scopeToggleTitle={scopeToggleTitle}
            scopeExpandLabel={scopeExpandLabel}
            scopeCollapseLabel={scopeCollapseLabel}
            onToggleScope={
              hasMapOutliers && singleRunId === null
                ? handleToggleMapScope
                : undefined
            }
          />
        </div>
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
            {deferredListYear === TOTAL_FILTER_KEY ? (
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
                runs={deferredTableRuns}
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
    </Layout>
  );
};

export default Index;
