import MapboxLanguage from '@mapbox/mapbox-gl-language';
import React, {
  memo,
  useRef,
  useCallback,
  useState,
  useEffect,
  useLayoutEffect,
  useMemo,
} from 'react';
import Map, {
  Layer,
  Source,
  FullscreenControl,
  NavigationControl,
  MapRef,
} from 'react-map-gl';
type MapInstance = ReturnType<MapRef['getMap']>;
import useActivities from '@/hooks/useActivities';
import { useLanguage } from '@/hooks/useLanguage';
import {
  MAP_LAYER_LIST,
  ROAD_LABEL_DISPLAY,
  MAPBOX_TOKEN,
  PROVINCE_FILL_COLOR,
  COUNTRY_FILL_COLOR,
  USE_DASH_LINE,
  LINE_OPACITY,
  MAP_TILE_VENDOR,
  MAP_TILE_ACCESS_TOKEN,
  PRIVACY_MODE,
  LIGHTS_ON,
  TOTAL_FILTER_KEY,
  getRuntimeSingleRunColor,
} from '@/utils/const';
import {
  Coordinate,
  IViewState,
  MapViewportSize,
  geoJsonForMap,
  getMapStyle,
  isTouchDevice,
} from '@/utils/utils';
import { RouteAnimator } from '@/utils/routeAnimation';
import RunMarker from './RunMarker';
import FitBoundsControl from '@/components/RunMap/FitBoundsControl';
import LightsControl from '@/components/RunMap/LightsControl';
import { FeatureCollection } from 'geojson';
import { useMapTheme, useThemeChangeCounter } from '@/hooks/useTheme';
import './mapbox.css';
import styles from './style.module.css';

type MapStyleSource = {
  url?: string;
};

type MapStyleWithSources = {
  sources?: Record<string, MapStyleSource>;
};

type MapWithInternalStyle = MapInstance & {
  style?: {
    _loaded?: boolean;
    stylesheet?: unknown;
  };
};

type StyleLayerLike = {
  id: string;
  type?: string;
  layout?: Record<string, unknown>;
};

const isMapStyleReady = (map: MapInstance): boolean => {
  const style = (map as MapWithInternalStyle).style;
  if (!style) return false;
  if (typeof style._loaded === 'boolean') {
    return style._loaded;
  }
  return map.isStyleLoaded();
};

const getLoadedMapStyle = (
  map: MapInstance
): ReturnType<MapInstance['getStyle']> | undefined => {
  if (!isMapStyleReady(map)) return undefined;
  const style = (map as MapWithInternalStyle).style;
  if (style && style.stylesheet === undefined) {
    return undefined;
  }
  try {
    return map.getStyle();
  } catch {
    return undefined;
  }
};

const EMPTY_ANIMATED_RUN_DATA: FeatureCollection = {
  type: 'FeatureCollection',
  features: [],
};

const ROUTE_ANIMATION_CONFIG = {
  targetFps: 30,
  maxDuration: 4500,
};

const PRIVACY_EMPTY_STYLE = {
  version: 8 as const,
  sources: {},
  layers: [],
};

const ZERO_OPACITY_TRANSITION = { duration: 0, delay: 0 };

const LINE_LAYOUT = {
  'line-join': 'round' as const,
  'line-cap': 'round' as const,
};

const FULLSCREEN_BUTTON_STYLE: React.CSSProperties = {
  position: 'absolute',
  marginTop: '29.2px',
  right: '0px',
  opacity: 0.3,
};

const MAP_CANVAS_STYLE: React.CSSProperties = {
  width: '100%',
  height: '100%',
  maxWidth: '100%',
};

const NAV_CONTROL_STYLE: React.CSSProperties = { opacity: 0.3 };

const PROVINCE_PAINT = {
  'fill-color': PROVINCE_FILL_COLOR,
};

const COUNTRY_PAINT = {
  'fill-color': COUNTRY_FILL_COLOR,
  'fill-opacity': ['case', ['==', ['get', 'name'], '中国'], 0.1, 0.5] as any,
};

const isRouteLayerId = (id: string) =>
  id.startsWith('runs-') || id === 'animated-run';

const lineCoordinates = (geoData: FeatureCollection): Coordinate[] => {
  const geometry = geoData.features[0]?.geometry;
  return geometry?.type === 'LineString'
    ? (geometry.coordinates as Coordinate[])
    : [];
};

const supportsMapboxLanguageStyle = (
  style?: MapStyleWithSources | null
): boolean => {
  if (!style?.sources) {
    return false;
  }

  return Object.values(style.sources).some((source) => {
    const url = source.url;
    return Boolean(
      url &&
        (url.includes('mapbox.mapbox-streets-v8') ||
          /mapbox-streets-v[1-9][1-9]/.test(url))
    );
  });
};

interface IRunMapProps {
  targetViewState: IViewState;
  cameraVersion: number;
  geoData: FeatureCollection;
  allGeoData: FeatureCollection;
  /** When set to a year string (e.g. '2026') or 'Total', switches pre-bucketed year layers via GPU opacity (0ms, zero worker re-bucketing). Null activates custom visibleRunIds filter layer. */
  activeYearFilter: string | null;
  visibleRunIds: string[];
  hasOutliers: boolean;
  isSingleRunMode: boolean;
  animationTrigger?: number;
  onViewportSizeChange?: (_size: MapViewportSize) => void;
  onBigMapChange?: (_isBigMap: boolean) => void;
  onToggleScope?: () => void;
  fitBoundsTitle?: string;
}

const RunMap = ({
  targetViewState,
  cameraVersion,
  geoData,
  allGeoData,
  activeYearFilter,
  visibleRunIds,
  hasOutliers,
  isSingleRunMode,
  animationTrigger,
  onViewportSizeChange,
  onBigMapChange,
  onToggleScope,
  fitBoundsTitle = 'Fit route bounds',
}: IRunMapProps) => {
  const { language } = useLanguage();
  const isChinese = language === 'zh-CN';
  const { allCountries, allProvinces, allYears } = useActivities();
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapRef | null>(null);
  const boundMapRef = useRef<MapInstance | null>(null);
  const hasAppliedInitialCameraRef = useRef(false);
  const initialViewStateRef = useRef<IViewState>({ ...targetViewState });
  const latestTargetViewStateRef = useRef<IViewState>(targetViewState);
  latestTargetViewStateRef.current = targetViewState;

  const [mapReady, setMapReady] = useState(false);
  const [isBigMap, setIsBigMap] = useState(
    () => (targetViewState.zoom ?? 0) <= 3
  );

  const [lights, setLights] = useState(PRIVACY_MODE ? false : LIGHTS_ON);
  const latestLightsRef = useRef(lights);
  latestLightsRef.current = lights;
  const latestIsChineseRef = useRef(isChinese);
  latestIsChineseRef.current = isChinese;
  const [mapGeoData, setMapGeoData] = useState<FeatureCollection | null>(null);
  const [isLoadingMapData, setIsLoadingMapData] = useState(false);
  const [mapError, setMapError] = useState<string | null>(null);
  const mapboxLanguageControlRef = useRef<MapboxLanguage | null>(null);
  const hasWarnedMapboxLanguageRef = useRef(false);

  const currentMapTheme = useMapTheme();
  const themeChangeCounter = useThemeChangeCounter();

  const singleRunColor = useMemo(
    () => getRuntimeSingleRunColor(),
    [themeChangeCounter]
  );
  const latestSingleRunColorRef = useRef(singleRunColor);
  latestSingleRunColorRef.current = singleRunColor;

  const mapStyle = useMemo(
    () =>
      PRIVACY_MODE
        ? PRIVACY_EMPTY_STYLE
        : getMapStyle(MAP_TILE_VENDOR, currentMapTheme, MAP_TILE_ACCESS_TOKEN),
    [currentMapTheme]
  );

  const hideRoadLabels = useCallback((map: MapInstance) => {
    if (PRIVACY_MODE || ROAD_LABEL_DISPLAY || !isMapStyleReady(map)) return;
    MAP_LAYER_LIST.forEach((layerId) => {
      if (map.getLayer(layerId)) {
        map.setLayoutProperty(layerId, 'visibility', 'none');
      }
    });
    const styleJson = getLoadedMapStyle(map);
    const layers = (styleJson?.layers ?? []) as StyleLayerLike[];
    layers
      .filter(
        (layer) =>
          (layer.type === 'symbol' || layer.type === 'composite') &&
          layer.layout?.['text-field'] != null
      )
      .forEach((layer) => {
        if (map.getLayer(layer.id)) {
          map.removeLayer(layer.id);
        }
      });
  }, []);

  const ensureMapboxLanguageControl = useCallback((map: MapInstance) => {
    if (
      !latestIsChineseRef.current ||
      mapboxLanguageControlRef.current !== null ||
      MAP_TILE_VENDOR !== 'mapbox'
    ) {
      return;
    }

    const styleJson = getLoadedMapStyle(map) as MapStyleWithSources | undefined;
    if (!styleJson) return;

    if (supportsMapboxLanguageStyle(styleJson)) {
      const languageControl = new MapboxLanguage({
        defaultLanguage: 'zh-Hans',
      });
      map.addControl(languageControl);
      mapboxLanguageControlRef.current = languageControl;
    } else if (import.meta.env.DEV && !hasWarnedMapboxLanguageRef.current) {
      hasWarnedMapboxLanguageRef.current = true;
    }
  }, []);

  // Monitor map errors
  useEffect(() => {
    if (!mapReady || !mapRef.current) return;
    const map = mapRef.current.getMap();
    if (!map) return;

    let tileErrorCount = 0;
    const MAX_TILE_ERRORS = 3;

    const handleStyleError = (e: any) => {
      console.error('❌ Map style failed to load:', e);
      setMapError(
        'Map tiles failed to load. Please check your internet connection.'
      );
    };

    const handleTileError = () => {
      tileErrorCount += 1;
      if (tileErrorCount === MAX_TILE_ERRORS) {
        console.error(`❌ ${MAX_TILE_ERRORS}+ tile loading errors detected`);
      }
    };

    map.on('error', handleStyleError);
    map.on('tileerror', handleTileError);

    return () => {
      map.off('error', handleStyleError);
      map.off('tileerror', handleTileError);
    };
  }, [mapReady]);

  // Single-run route animation refs (imperative Mapbox source updates, zero React re-renders per frame)
  const routeAnimatorRef = useRef<RouteAnimator | null>(null);
  const lastRouteKeyRef = useRef<string | null>(null);
  const latestAnimatedPointsRef = useRef<Coordinate[]>([]);
  const lastSyncedAnimatedPointsRef = useRef<Coordinate[] | null>(null);
  const lastSyncedAnimatedColorRef = useRef<string | null>(null);

  const syncAnimatedRunSource = useCallback(
    (map: MapInstance, force = false) => {
      if (!isMapStyleReady(map)) return;
      const source = map.getSource('animated-run') as
        | { setData?: (_data: FeatureCollection) => void }
        | undefined;
      if (!source?.setData) return;

      const points = latestAnimatedPointsRef.current;
      const color = latestSingleRunColorRef.current;
      if (
        !force &&
        lastSyncedAnimatedPointsRef.current === points &&
        lastSyncedAnimatedColorRef.current === color
      ) {
        return;
      }

      lastSyncedAnimatedPointsRef.current = points;
      lastSyncedAnimatedColorRef.current = color;
      source.setData({
        type: 'FeatureCollection',
        features:
          points.length > 0
            ? [
                {
                  type: 'Feature',
                  properties: { color },
                  geometry: {
                    type: 'LineString',
                    coordinates: points,
                  },
                },
              ]
            : [],
      });
    },
    []
  );

  const updateAnimatedPoints = useCallback(
    (points: Coordinate[]) => {
      latestAnimatedPointsRef.current = points;
      const map = mapRef.current?.getMap();
      if (map) {
        syncAnimatedRunSource(map);
      }
    },
    [syncAnimatedRunSource]
  );

  const filterProvinces = useMemo(() => {
    const filtered = allProvinces.slice();
    filtered.unshift('in', 'name');
    return filtered;
  }, [allProvinces]);

  const filterCountries = useMemo(() => {
    const filtered = allCountries.slice();
    filtered.unshift('in', 'name');
    return filtered;
  }, [allCountries]);

  const switchLayerVisibility = useCallback(
    (map: MapInstance, lightsOn: boolean) => {
      if (PRIVACY_MODE) return;
      const styleJson = getLoadedMapStyle(map);
      if (!styleJson?.layers) return;
      styleJson.layers.forEach((it: { id: string }) => {
        if (!isRouteLayerId(it.id) && map.getLayer(it.id)) {
          map.setLayoutProperty(
            it.id,
            'visibility',
            lightsOn ? 'visible' : 'none'
          );
        }
      });
    },
    []
  );

  useEffect(() => {
    if (!mapReady || !mapRef.current) return;
    const map = mapRef.current.getMap();
    if (!map) return;
    switchLayerVisibility(map, lights);
    hideRoadLabels(map);
  }, [mapReady, lights, switchLayerVisibility, hideRoadLabels]);

  useEffect(() => {
    if (!mapReady || !isChinese || !mapRef.current) return;
    const map = mapRef.current.getMap();
    if (!map) return;
    ensureMapboxLanguageControl(map);
  }, [mapReady, isChinese, ensureMapboxLanguageControl]);

  const mapRefCallback = useCallback((ref: MapRef | null) => {
    mapRef.current = ref;
    if (ref === null) {
      if (boundMapRef.current !== null) {
        boundMapRef.current = null;
        mapboxLanguageControlRef.current = null;
        setMapReady(false);
      }
      return;
    }

    const map = ref.getMap();
    if (map && map !== boundMapRef.current) {
      boundMapRef.current = map;
      mapboxLanguageControlRef.current = null;
      setMapReady(true);

      if (!hasAppliedInitialCameraRef.current) {
        hasAppliedInitialCameraRef.current = true;
        const target = latestTargetViewStateRef.current;
        map.jumpTo({
          center: [target.longitude ?? 0, target.latitude ?? 0],
          zoom: target.zoom ?? 3,
        });
      }
    }
  }, []);

  useEffect(() => {
    onBigMapChange?.(isBigMap);
  }, [isBigMap, onBigMapChange]);

  useEffect(() => {
    if (isBigMap && isChinese && !mapGeoData && !isLoadingMapData) {
      setIsLoadingMapData(true);
      geoJsonForMap()
        .then((data) => {
          setMapGeoData(data);
          setIsLoadingMapData(false);
        })
        .catch(() => {
          setIsLoadingMapData(false);
        });
    }
  }, [isBigMap, isChinese, mapGeoData, isLoadingMapData]);

  const { isSingleRun, startLon, startLat, endLon, endLat, isIndoorRun } =
    useMemo(() => {
      const points = lineCoordinates(geoData);
      const isSingle =
        isSingleRunMode && geoData.features.length === 1 && points.length > 0;

      let sLon = 0;
      let sLat = 0;
      let eLon = 0;
      let eLat = 0;
      let indoor = false;

      if (isSingle) {
        [sLon, sLat] = points[0];
        [eLon, eLat] = points[points.length - 1];
        indoor = geoData.features[0].properties?.indoor === true;
      }

      return {
        isSingleRun: isSingle,
        startLon: sLon,
        startLat: sLat,
        endLon: eLon,
        endLat: eLat,
        isIndoorRun: indoor,
      };
    }, [geoData, isSingleRunMode]);

  const dash = useMemo(
    () => (USE_DASH_LINE && !isSingleRun && !isBigMap ? [2, 2] : [2, 0]),
    [isSingleRun, isBigMap]
  );

  const activeOutdoorOpacity =
    isSingleRun || isBigMap || !lights ? 1 : LINE_OPACITY;
  const activeIndoorOpacity =
    isSingleRun || isBigMap || !lights ? 0.6 : LINE_OPACITY * 0.6;
  const activeLineWidth = isBigMap && lights ? 1 : 2;

  // Static per-year filters (never change -> zero Mapbox Worker re-bucketing on year switch!)
  const yearLayerDefs = useMemo(
    () =>
      allYears.map((y) => ({
        year: y,
        outdoorId: `runs-year-${y}`,
        indoorId: `runs-year-indoor-${y}`,
        outdoorFilter: [
          'all',
          ['!=', ['get', 'indoor'], true],
          ['==', ['get', 'year'], y],
        ] as any,
        indoorFilter: [
          'all',
          ['==', ['get', 'indoor'], true],
          ['==', ['get', 'year'], y],
        ] as any,
      })),
    [allYears]
  );

  // Static base paint objects (initial line-opacity: 0). Opacity is switched
  // imperatively inside a single commit-phase useLayoutEffect alongside map.jumpTo
  // so react-map-gl never mutates live WebGL layers during React's render phase.
  const yearOutdoorBasePaint = useMemo(
    () => ({
      'line-color': ['get', 'color'] as any,
      'line-width': activeLineWidth,
      'line-dasharray': dash,
      'line-opacity': 0,
      'line-opacity-transition': ZERO_OPACITY_TRANSITION,
      'line-blur': 1,
    }),
    [activeLineWidth, dash]
  );

  const yearIndoorBasePaint = useMemo(
    () => ({
      'line-color': ['get', 'color'] as any,
      'line-width': activeLineWidth,
      'line-dasharray': [4, 3],
      'line-opacity': 0,
      'line-opacity-transition': ZERO_OPACITY_TRANSITION,
      'line-blur': 1,
    }),
    [activeLineWidth]
  );

  // Fallback filter layers for non-year filters (city / period / single run selection)
  const useCustomFilterLayer = activeYearFilter === null;

  const committedVisibilityRef = useRef({
    activeYearFilter,
    useCustomFilterLayer,
    activeOutdoorOpacity,
    activeIndoorOpacity,
  });
  const prevCameraKeyRef = useRef<{
    target: IViewState;
    version: number;
  } | null>(null);

  const applyLayerOpacities = useCallback(
    (map: MapInstance) => {
      if (!isMapStyleReady(map)) return;
      const {
        activeYearFilter: committedYear,
        useCustomFilterLayer: useCustom,
        activeOutdoorOpacity: outdoorOp,
        activeIndoorOpacity: indoorOp,
      } = committedVisibilityRef.current;

      const setLayerOpacityIfChanged = (
        layerId: string,
        nextOpacity: number
      ) => {
        if (!map.getLayer(layerId)) return;
        if (map.getPaintProperty(layerId, 'line-opacity') !== nextOpacity) {
          map.setPaintProperty(layerId, 'line-opacity', nextOpacity);
        }
      };

      for (const def of yearLayerDefs) {
        const isActive =
          !useCustom &&
          (committedYear === TOTAL_FILTER_KEY || committedYear === def.year);
        setLayerOpacityIfChanged(def.outdoorId, isActive ? outdoorOp : 0);
        setLayerOpacityIfChanged(def.indoorId, isActive ? indoorOp : 0);
      }

      setLayerOpacityIfChanged('runs-filtered', useCustom ? outdoorOp : 0);
      setLayerOpacityIfChanged(
        'runs-filtered-indoor',
        useCustom ? indoorOp : 0
      );
    },
    [yearLayerDefs]
  );

  // Atomic commit-phase transaction: update layer visibility and camera together
  // before WebGL renders the next frame, eliminating route/camera tearing.
  useLayoutEffect(() => {
    committedVisibilityRef.current = {
      activeYearFilter,
      useCustomFilterLayer,
      activeOutdoorOpacity,
      activeIndoorOpacity,
    };

    const cameraChanged =
      prevCameraKeyRef.current === null ||
      prevCameraKeyRef.current.target !== targetViewState ||
      prevCameraKeyRef.current.version !== cameraVersion;

    if (cameraChanged) {
      const nextIsBig = (targetViewState.zoom ?? 0) <= 3;
      setIsBigMap((prev) => (prev === nextIsBig ? prev : nextIsBig));
    }

    const map = mapRef.current?.getMap();
    if (!map) return;

    applyLayerOpacities(map);

    if (cameraChanged) {
      prevCameraKeyRef.current = {
        target: targetViewState,
        version: cameraVersion,
      };
      hasAppliedInitialCameraRef.current = true;
      map.jumpTo({
        center: [targetViewState.longitude ?? 0, targetViewState.latitude ?? 0],
        zoom: targetViewState.zoom ?? 3,
      });
    }
  }, [
    mapReady,
    activeYearFilter,
    useCustomFilterLayer,
    activeOutdoorOpacity,
    activeIndoorOpacity,
    targetViewState,
    cameraVersion,
    applyLayerOpacities,
  ]);

  // Sync style-dependent state whenever the style finishes loading or layers are added.
  useEffect(() => {
    if (!mapReady || !mapRef.current) return;
    const map = mapRef.current.getMap();
    if (!map) return;

    const handleStyleLoad = () => {
      hideRoadLabels(map);
      switchLayerVisibility(map, latestLightsRef.current);
      ensureMapboxLanguageControl(map);
      applyLayerOpacities(map);
      syncAnimatedRunSource(map, true);
    };
    const handleStyleData = () => {
      applyLayerOpacities(map);
      syncAnimatedRunSource(map);
    };

    if (isMapStyleReady(map)) {
      handleStyleLoad();
    }
    map.on('style.load', handleStyleLoad);
    map.on('styledata', handleStyleData);
    return () => {
      map.off('style.load', handleStyleLoad);
      map.off('styledata', handleStyleData);
    };
  }, [
    mapReady,
    applyLayerOpacities,
    hideRoadLabels,
    switchLayerVisibility,
    ensureMapboxLanguageControl,
    syncAnimatedRunSource,
  ]);

  useEffect(() => {
    const map = mapRef.current?.getMap();
    if (map && latestAnimatedPointsRef.current.length > 0) {
      syncAnimatedRunSource(map);
    }
  }, [singleRunColor, syncAnimatedRunSource]);

  const customOutdoorFilter = useMemo(
    (): any =>
      useCustomFilterLayer
        ? [
            'all',
            ['!=', ['get', 'indoor'], true],
            ['in', ['get', 'run_id'], ['literal', visibleRunIds]],
          ]
        : ['==', ['get', 'run_id'], '__none__'],
    [useCustomFilterLayer, visibleRunIds]
  );

  const customIndoorFilter = useMemo(
    (): any =>
      useCustomFilterLayer
        ? [
            'all',
            ['==', ['get', 'indoor'], true],
            ['in', ['get', 'run_id'], ['literal', visibleRunIds]],
          ]
        : ['==', ['get', 'run_id'], '__none__'],
    [useCustomFilterLayer, visibleRunIds]
  );

  const animatedRunPaint = useMemo(
    () => ({
      'line-color': ['get', 'color'] as any,
      'line-width': isIndoorRun ? 2 : 3,
      'line-opacity': 1,
      'line-dasharray': isIndoorRun ? [4, 3] : [2, 0],
    }),
    [isIndoorRun]
  );

  const onMove = useCallback(
    ({ viewState: next }: { viewState: IViewState }) => {
      const nextIsBig = (next.zoom ?? 0) <= 3;
      setIsBigMap((prev) => (prev === nextIsBig ? prev : nextIsBig));
    },
    []
  );

  const handleFitBoundsClick = useCallback(() => {
    const map = mapRef.current?.getMap();
    const jumpToTarget = () => {
      map?.jumpTo({
        center: [targetViewState.longitude ?? 0, targetViewState.latitude ?? 0],
        zoom: targetViewState.zoom ?? 3,
      });
      const nextIsBig = (targetViewState.zoom ?? 0) <= 3;
      setIsBigMap((prev) => (prev === nextIsBig ? prev : nextIsBig));
    };

    if (isSingleRunMode || !map) {
      jumpToTarget();
      return;
    }

    const center = map.getCenter();
    const zoom = map.getZoom();
    const isMovedAway =
      Math.abs(zoom - (targetViewState.zoom ?? 0)) > 0.35 ||
      Math.abs(center.lng - (targetViewState.longitude ?? 0)) > 0.02 ||
      Math.abs(center.lat - (targetViewState.latitude ?? 0)) > 0.02;

    if (isMovedAway || !hasOutliers) {
      jumpToTarget();
      return;
    }

    onToggleScope?.();
  }, [hasOutliers, isSingleRunMode, onToggleScope, targetViewState]);

  useEffect(() => {
    const container = mapContainerRef.current;
    if (!container) return;

    const reportSize = () => {
      const rect = container.getBoundingClientRect();
      const width = Math.round(rect.width);
      const height = Math.round(rect.height);
      if (width > 0 && height > 0) {
        onViewportSizeChange?.({ width, height });
        mapRef.current?.getMap().resize();
      }
    };

    reportSize();
    const observer = new ResizeObserver(reportSize);
    observer.observe(container);
    return () => observer.disconnect();
  }, [onViewportSizeChange]);

  useEffect(() => {
    const handleFullscreenChange = () => {
      if (mapRef.current) {
        mapRef.current.getMap().resize();
      }
    };
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
    };
  }, []);

  const startRouteAnimation = useCallback(() => {
    if (!isSingleRun) return;
    const points = lineCoordinates(geoData);
    if (!points || points.length < 2) return;

    if (routeAnimatorRef.current) {
      routeAnimatorRef.current.stop();
    }

    routeAnimatorRef.current = new RouteAnimator(
      points,
      updateAnimatedPoints,
      () => {
        routeAnimatorRef.current = null;
      },
      ROUTE_ANIMATION_CONFIG
    );

    routeAnimatorRef.current.start();
  }, [geoData, isSingleRun, updateAnimatedPoints]);

  useEffect(() => {
    if (!isSingleRun) {
      updateAnimatedPoints([]);
      lastRouteKeyRef.current = null;
      return;
    }
    const pts = lineCoordinates(geoData);
    const key = `${pts.length}-${pts[0]?.join(',')}-${pts[pts.length - 1]?.join(',')}`;
    if (key && key !== lastRouteKeyRef.current) {
      lastRouteKeyRef.current = key;
      startRouteAnimation();
    }
    return () => {
      if (routeAnimatorRef.current) {
        routeAnimatorRef.current.stop();
      }
    };
  }, [geoData, isSingleRun, startRouteAnimation, updateAnimatedPoints]);

  useEffect(() => {
    if (animationTrigger && animationTrigger > 0 && isSingleRun) {
      startRouteAnimation();
    }
  }, [animationTrigger, isSingleRun, startRouteAnimation]);

  const handleMapClick = useCallback(() => {
    if (!isSingleRun) return;
    startRouteAnimation();
  }, [isSingleRun, startRouteAnimation]);

  return (
    <div ref={mapContainerRef} className={styles.mapContainer}>
      <Map
        initialViewState={initialViewStateRef.current}
        onMove={onMove}
        onClick={handleMapClick}
        style={MAP_CANVAS_STYLE}
        mapStyle={mapStyle}
        ref={mapRefCallback}
        attributionControl={false}
        scrollZoom={false}
        cooperativeGestures={isTouchDevice()}
        mapboxAccessToken={MAPBOX_TOKEN}
        RTLTextPlugin=""
        maxTileCacheSize={256}
      >
        {mapError && (
          <div className={styles.mapErrorNotification}>
            <span>⚠️ {mapError}</span>
            <button onClick={() => window.location.reload()}>
              Reload Page
            </button>
          </div>
        )}
        {isBigMap && isChinese && mapGeoData && (
          <Source id="world-map" type="geojson" data={mapGeoData}>
            <Layer
              id="province"
              type="fill"
              paint={PROVINCE_PAINT}
              filter={filterProvinces}
            />
            <Layer
              id="countries"
              type="fill"
              paint={COUNTRY_PAINT}
              filter={filterCountries}
            />
          </Source>
        )}
        <Source
          id="data"
          type="geojson"
          data={allGeoData}
          maxzoom={18}
          tolerance={0.45}
        >
          {yearLayerDefs.flatMap((def) => [
            <Layer
              key={def.outdoorId}
              id={def.outdoorId}
              source="data"
              type="line"
              paint={yearOutdoorBasePaint}
              layout={LINE_LAYOUT}
              filter={def.outdoorFilter}
            />,
            <Layer
              key={def.indoorId}
              id={def.indoorId}
              source="data"
              type="line"
              paint={yearIndoorBasePaint}
              layout={LINE_LAYOUT}
              filter={def.indoorFilter}
            />,
          ])}
          <Layer
            id="runs-filtered"
            type="line"
            paint={yearOutdoorBasePaint}
            layout={LINE_LAYOUT}
            filter={customOutdoorFilter}
          />
          <Layer
            id="runs-filtered-indoor"
            type="line"
            paint={yearIndoorBasePaint}
            layout={LINE_LAYOUT}
            filter={customIndoorFilter}
          />
        </Source>
        {isSingleRun && (
          <Source
            id="animated-run"
            type="geojson"
            data={EMPTY_ANIMATED_RUN_DATA}
          >
            <Layer
              id="animated-run"
              type="line"
              paint={animatedRunPaint}
              layout={LINE_LAYOUT}
            />
          </Source>
        )}
        {isSingleRun && (
          <RunMarker
            startLat={startLat}
            startLon={startLon}
            endLat={endLat}
            endLon={endLon}
          />
        )}
        <FullscreenControl style={FULLSCREEN_BUTTON_STYLE} />
        {!PRIVACY_MODE && (
          <LightsControl setLights={setLights} lights={lights} />
        )}
        <FitBoundsControl onFit={handleFitBoundsClick} title={fitBoundsTitle} />
        <NavigationControl
          showCompass={false}
          position={'bottom-right'}
          style={NAV_CONTROL_STYLE}
        />
      </Map>
    </div>
  );
};

export default memo(RunMap);
