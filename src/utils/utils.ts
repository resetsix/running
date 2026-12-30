import * as mapboxPolyline from '@mapbox/polyline';
import gcoord from 'gcoord';
import { WebMercatorViewport } from '@math.gl/web-mercator';
import { chinaCities } from '@/static/city';
import {
  MAIN_COLOR,
  MUNICIPALITY_CITIES_ARR,
  NEED_FIX_MAP,
  RICH_TITLE,
  CYCLING_COLOR,
  HIKING_COLOR,
  WALKING_COLOR,
  SWIMMING_COLOR,
  INDOOR_COLOR,
  getRuntimeRunColor,
  RUN_TRAIL_COLOR,
  MAP_TILE_STYLES,
  MAP_TILE_STYLE_DARK,
  NO_MAP_DATA_FOR_RUN,
  TOTAL_FILTER_KEY,
} from './const';
import type { UIText } from './const';
import { FeatureCollection, Feature } from 'geojson';
import { getMapThemeFromCurrentTheme } from '@/hooks/useTheme';

export type Coordinate = [number, number];

export type RunIds = string[];

// Check for units environment variable
const IS_IMPERIAL = import.meta.env.VITE_USE_IMPERIAL === 'true';
export const M_TO_DIST = IS_IMPERIAL ? 1609.344 : 1000; // Meters to Mi or Km
export const M_TO_ELEV = IS_IMPERIAL ? 3.28084 : 1; // Meters to Feet or Meters
export const DIST_UNIT = IS_IMPERIAL ? 'mi' : 'km'; // Label
export const ELEV_UNIT = IS_IMPERIAL ? 'ft' : 'm'; // Label

export interface Activity {
  run_id: string;
  name: string;
  distance: number;
  moving_time: string;
  type: string;
  subtype: string;
  start_date: string;
  start_date_local: string;
  location_country?: string | null;
  summary_polyline?: string | null;
  average_heartrate?: number | null;
  elevation_gain: number | null;
  average_speed: number;
  streak: number;
}

const KEEP_GPX_DUPLICATE_NAME = 'gpx from keep';
const KEEP_DUPLICATE_MS = 5_000;
const KEEP_DUPLICATE_DISTANCE_RATIO = 0.08;
const AVERAGE_PACE_EXCLUDED_YEAR = '2026';
const AVERAGE_PACE_MAX_SECONDS_PER_KM = 9 * 60;

type LocalizedRunTitleKey =
  | 'full_marathon'
  | 'half_marathon'
  | 'late_night_run'
  | 'morning_run'
  | 'forenoon_run'
  | 'midday_run'
  | 'afternoon_run'
  | 'evening_run'
  | 'night_run'
  | 'run_generic'
  | 'run_trail'
  | 'run_treadmill'
  | 'hiking'
  | 'cycling'
  | 'walking'
  | 'swimming'
  | 'skiing';

type RunTitleLabels = Pick<UIText, 'runTitles' | 'activityTypes' | 'cityNames'>;

const titleForShow = (run: Activity): string => {
  const date = run.start_date_local.slice(0, 11);
  const distance = (run.distance / M_TO_DIST).toFixed(2);
  let name = 'Run';
  if (run.name.slice(0, 7) === 'Running') {
    name = 'run';
  }
  if (run.name) {
    name = run.name;
  }
  return `${name} ${date} ${distance} ${DIST_UNIT} ${
    !run.summary_polyline ? NO_MAP_DATA_FOR_RUN : ''
  }`;
};

const formatPace = (d: number): string => {
  if (Number.isNaN(d)) return '0';
  const pace = (M_TO_DIST / 60.0) * (1.0 / d);
  const minutes = Math.floor(pace);
  const seconds = Math.floor((pace - minutes) * 60.0);
  return `${minutes}'${seconds.toFixed(0).toString().padStart(2, '0')}"`;
};

const getActivityPaceSecondsPerKm = (
  activity: Pick<Activity, 'average_speed' | 'distance' | 'moving_time'>
): number | null => {
  if (activity.average_speed && activity.average_speed > 0) {
    return 1000 / activity.average_speed;
  }
  const timeInSeconds = convertMovingTime2Sec(activity.moving_time);
  if (activity.distance > 0 && timeInSeconds > 0) {
    return timeInSeconds / (activity.distance / 1000);
  }
  return null;
};

const shouldIncludeActivityInAveragePace = (
  activity: Pick<
    Activity,
    'start_date_local' | 'type' | 'average_speed' | 'distance' | 'moving_time'
  >
): boolean => {
  if (
    activity.start_date_local.slice(0, 4) === AVERAGE_PACE_EXCLUDED_YEAR &&
    normalizeActivitySportType(activity.type) === 'running'
  ) {
    const paceSecondsPerKm = getActivityPaceSecondsPerKm(activity);
    if (
      paceSecondsPerKm !== null &&
      paceSecondsPerKm > AVERAGE_PACE_MAX_SECONDS_PER_KM
    ) {
      return false;
    }
  }
  return true;
};

const convertMovingTime2Sec = (moving_time: string): number => {
  if (!moving_time) {
    return 0;
  }
  // moving_time : '2 days, 12:34:56' or '12:34:56';
  const splits = moving_time.split(', ');
  const days = splits.length == 2 ? parseInt(splits[0]) : 0;
  const time = splits.splice(-1)[0];
  const [hours, minutes, seconds] = time.split(':').map(Number);
  const totalSeconds = ((days * 24 + hours) * 60 + minutes) * 60 + seconds;
  return totalSeconds;
};

const formatRunTime = (moving_time: string): string => {
  const totalSeconds = convertMovingTime2Sec(moving_time);
  const seconds = totalSeconds % 60;
  const minutes = (totalSeconds - seconds) / 60;
  if (minutes === 0) {
    return seconds + 's';
  }
  return minutes + 'min';
};

// for scroll to the map
const scrollToMap = () => {
  const mapContainer = document.getElementById('map-container');
  if (mapContainer) {
    mapContainer.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
};

const extractCities = (str: string): string[] => {
  const locations = [];
  let match;
  const pattern = /([\u4e00-\u9fa5]{2,}(市|自治州|特别行政区|盟|地区))/g;
  while ((match = pattern.exec(str)) !== null) {
    locations.push(match[0]);
  }

  return locations;
};

const extractDistricts = (str: string): string[] => {
  const locations = [];
  let match;
  const pattern = /([\u4e00-\u9fa5]{2,}(区|县))/g;
  while ((match = pattern.exec(str)) !== null) {
    locations.push(match[0]);
  }

  return locations;
};

const extractCoordinate = (str: string): [number, number] | null => {
  const pattern = /'latitude': ([-]?\d+\.\d+).*?'longitude': ([-]?\d+\.\d+)/;
  const match = str.match(pattern);

  if (match) {
    const latitude = parseFloat(match[1]);
    const longitude = parseFloat(match[2]);
    return [longitude, latitude];
  }

  return null;
};

const extractLocationField = (str: string, field: string): string => {
  const match = str.match(new RegExp(`'${field}':\\s*(None|'([^']+)')`));
  return match?.[2] ?? '';
};

const citySet = new Set(chinaCities.map((c) => c.name));
type RunLocation = {
  country: string;
  province: string;
  city: string;
  coordinate: [number, number] | null;
};
const locationCache = new Map<string, RunLocation>();
// what about oversea?
const locationForRun = (run: Activity): RunLocation => {
  if (locationCache.has(run.run_id)) {
    return locationCache.get(run.run_id)!;
  }
  let location = run.location_country;
  let [city, province, country] = ['', '', ''];
  let coordinate = null;
  if (location) {
    // Only for Chinese now
    // should filter 臺灣
    const cityMatch = extractCities(location);
    const provinceMatch = location.match(/[\u4e00-\u9fa5]{2,}(省|自治区)/);

    if (cityMatch.length > 0) {
      city = cityMatch.find((candidate) => citySet.has(candidate)) ?? '';
    }
    if (provinceMatch) {
      [province] = provinceMatch;
      // try to extract city coord from location_country info
      coordinate = extractCoordinate(location);
    }
    const l = location.split(',');
    // or to handle keep location format
    let countryMatch = l[l.length - 1].match(
      /[\u4e00-\u9fa5].*[\u4e00-\u9fa5]/
    );
    if (!countryMatch && l.length >= 3) {
      countryMatch = l[2].match(/[\u4e00-\u9fa5].*[\u4e00-\u9fa5]/);
    }
    if (countryMatch) {
      [country] = countryMatch;
    }
  }
  if (MUNICIPALITY_CITIES_ARR.includes(city)) {
    province = city;
    if (location) {
      const districtMatch = extractDistricts(location);
      if (districtMatch.length > 0) {
        city = districtMatch[districtMatch.length - 1];
      }
    }
  }

  const r = { country, province, city, coordinate };
  locationCache.set(run.run_id, r);
  return r;
};

const getDisplayLocationForRun = (run: Activity): string => {
  const { city, province, country } = locationForRun(run);

  if (city) {
    return city;
  }

  if (province) {
    return province;
  }

  if (country) {
    return country;
  }

  if (!run.location_country) {
    return '';
  }

  const fallbackLocation =
    extractLocationField(run.location_country, 'city') ||
    extractLocationField(run.location_country, 'province') ||
    extractLocationField(run.location_country, 'country');

  if (fallbackLocation) {
    return fallbackLocation;
  }

  return run.location_country
    .replace(/^\{+|\}+$/g, '')
    .replace(/'latitude':\s*[-]?\d+\.\d+,?\s*/g, '')
    .replace(/'longitude':\s*[-]?\d+\.\d+,?\s*/g, '')
    .trim();
};

const intComma = (x = '') => {
  if (x.toString().length <= 5) {
    return x;
  }
  return x.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
};

const pathCache = new Map<string, Coordinate[]>();
const simplifiedPathCache = new Map<string, Coordinate[]>();

const simplifyPathRdpMeters = (
  points: Coordinate[],
  epsilonMeters: number
): Coordinate[] => {
  const n = points.length;
  if (n <= 2 || epsilonMeters <= 0) {
    return points;
  }

  // Coordinate is [lng, lat] after pathForRun decoding.
  const cosLat = Math.cos((points[0][1] * Math.PI) / 180);
  const scaleX = 111_000 * cosLat;
  const scaleY = 111_000;
  const xs = new Float64Array(n);
  const ys = new Float64Array(n);
  for (let i = 0; i < n; i += 1) {
    xs[i] = points[i][0] * scaleX;
    ys[i] = points[i][1] * scaleY;
  }

  const keep = new Uint8Array(n);
  keep[0] = 1;
  keep[n - 1] = 1;

  const eps2 = epsilonMeters * epsilonMeters;
  const stack: [number, number][] = [[0, n - 1]];

  while (stack.length > 0) {
    const [start, end] = stack.pop()!;
    const x1 = xs[start];
    const y1 = ys[start];
    const x2 = xs[end];
    const y2 = ys[end];
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len2 = dx * dx + dy * dy;

    let maxDist2 = -1;
    let farthestIdx = -1;

    for (let i = start + 1; i < end; i += 1) {
      const px = xs[i];
      const py = ys[i];
      let dist2: number;
      if (len2 === 0) {
        const vx = px - x1;
        const vy = py - y1;
        dist2 = vx * vx + vy * vy;
      } else {
        const t = Math.max(
          0,
          Math.min(1, ((px - x1) * dx + (py - y1) * dy) / len2)
        );
        const cx = x1 + t * dx;
        const cy = y1 + t * dy;
        const vx = px - cx;
        const vy = py - cy;
        dist2 = vx * vx + vy * vy;
      }

      if (dist2 > maxDist2) {
        maxDist2 = dist2;
        farthestIdx = i;
      }
    }

    if (maxDist2 > eps2 && farthestIdx !== -1) {
      keep[farthestIdx] = 1;
      stack.push([start, farthestIdx], [farthestIdx, end]);
    }
  }

  const simplified: Coordinate[] = [];
  for (let i = 0; i < n; i += 1) {
    if (keep[i]) {
      simplified.push(points[i]);
    }
  }
  return simplified;
};

const simplifiedPathForRun = (
  run: Activity,
  epsilonMeters = 2
): Coordinate[] => {
  if (!run.summary_polyline) {
    return [];
  }
  const cacheKey = `${run.run_id}|${run.summary_polyline}|${epsilonMeters}`;
  const cached = simplifiedPathCache.get(cacheKey);
  if (cached) {
    return cached;
  }
  const simplified = simplifyPathRdpMeters(pathForRun(run), epsilonMeters);
  simplifiedPathCache.set(cacheKey, simplified);
  return simplified;
};

const pathForRun = (run: Activity): Coordinate[] => {
  if (!run.summary_polyline) {
    return [];
  }
  const cacheKey = `${run.run_id}|${run.summary_polyline}`;
  const cached = pathCache.get(cacheKey);
  if (cached) {
    return cached;
  }
  try {
    const c = mapboxPolyline.decode(run.summary_polyline);
    // reverse lat long for mapbox
    c.forEach((arr) => {
      [arr[0], arr[1]] = !NEED_FIX_MAP
        ? [arr[1], arr[0]]
        : gcoord.transform([arr[1], arr[0]], gcoord.GCJ02, gcoord.WGS84);
    });
    // try to use location city coordinate instead , if runpath is incomplete
    if (c.length === 2 && String(c[0]) === String(c[1])) {
      const { coordinate } = locationForRun(run);
      if (coordinate?.[0] && coordinate?.[1]) {
        const fallback: Coordinate[] = [coordinate, coordinate];
        pathCache.set(cacheKey, fallback);
        return fallback;
      }
    }
    pathCache.set(cacheKey, c);
    return c;
  } catch (_err) {
    return [];
  }
};

const normalizeActivitySportType = (type: string): string => {
  const rawType = type.trim();
  const normalized = rawType.toLowerCase().replace(/[\s_-]+/g, '');

  if (
    normalized === 'run' ||
    normalized === 'running' ||
    normalized === 'virtualrun'
  ) {
    return 'running';
  }

  if (normalized === 'ride' || normalized === 'cycling') {
    return 'cycling';
  }

  if (normalized === 'walk' || normalized === 'walking') {
    return 'walking';
  }

  if (normalized === 'hike' || normalized === 'hiking') {
    return 'hiking';
  }

  if (normalized === 'swim' || normalized === 'swimming') {
    return 'swimming';
  }

  if (normalized.includes('skiing') || normalized === 'ski') {
    return 'skiing';
  }

  return rawType;
};

const isGpxFromKeepActivity = (activity: Activity): boolean =>
  activity.name.trim().toLowerCase() === KEEP_GPX_DUPLICATE_NAME;

const isCanonicalKeepActivity = (activity: Activity): boolean => {
  const name = activity.name.trim().toLowerCase();
  return name.endsWith(' from keep') && name !== KEEP_GPX_DUPLICATE_NAME;
};

const dedupeKeepGpxActivities = (activities: Activity[]): Activity[] => {
  // O(N) bucketed deduplication indexed by (sportType, 5-second time bucket).
  type IndexedEntry = {
    index: number;
    activity: Activity;
    startMs: number;
    isCanonical: boolean;
    isGpx: boolean;
  };
  const deduped: Activity[] = [];
  const buckets = new Map<string, IndexedEntry[]>();

  for (const activity of activities) {
    const isCanonical = isCanonicalKeepActivity(activity);
    const isGpx = isGpxFromKeepActivity(activity);
    if (!isCanonical && !isGpx) {
      deduped.push(activity);
      continue;
    }

    const startMs = new Date(
      activity.start_date_local.replace(' ', 'T')
    ).getTime();
    if (Number.isNaN(startMs)) {
      deduped.push(activity);
      continue;
    }

    const sportType = normalizeActivitySportType(activity.type);
    const bucketId = Math.floor(startMs / KEEP_DUPLICATE_MS);
    let matched: IndexedEntry | null = null;

    for (let offset = -1; offset <= 1 && !matched; offset += 1) {
      const candidates = buckets.get(`${sportType}|${bucketId + offset}`);
      if (!candidates) continue;
      for (const candidate of candidates) {
        const isKeepPair =
          (candidate.isCanonical && isGpx) || (candidate.isGpx && isCanonical);
        if (!isKeepPair) continue;
        if (Math.abs(candidate.startMs - startMs) > KEEP_DUPLICATE_MS) continue;
        const baseline = Math.max(
          candidate.activity.distance,
          activity.distance,
          1
        );
        if (
          Math.abs(candidate.activity.distance - activity.distance) /
            baseline <=
          KEEP_DUPLICATE_DISTANCE_RATIO
        ) {
          matched = candidate;
          break;
        }
      }
    }

    if (!matched) {
      const entry: IndexedEntry = {
        index: deduped.length,
        activity,
        startMs,
        isCanonical,
        isGpx,
      };
      deduped.push(activity);
      const key = `${sportType}|${bucketId}`;
      const list = buckets.get(key);
      if (list) list.push(entry);
      else buckets.set(key, [entry]);
    } else if (isCanonical && matched.isGpx) {
      deduped[matched.index] = activity;
      matched.activity = activity;
      matched.isCanonical = true;
      matched.isGpx = false;
    }
  }

  return deduped;
};

const colorForRun = (run: Activity): string => {
  const dynamicRunColor = getRuntimeRunColor();
  const normalizedType = normalizeActivitySportType(run.type);

  switch (normalizedType) {
    case 'running': {
      if (run.type === 'VirtualRun') {
        return INDOOR_COLOR;
      }
      if (run.subtype === 'indoor' || run.subtype === 'treadmill') {
        return INDOOR_COLOR;
      }
      if (run.subtype === 'trail') {
        return RUN_TRAIL_COLOR;
      } else if (run.subtype === 'generic') {
        return dynamicRunColor;
      }
      return dynamicRunColor;
    }
    case 'cycling':
      return CYCLING_COLOR;
    case 'hiking':
      return HIKING_COLOR;
    case 'walking':
      return WALKING_COLOR;
    case 'swimming':
      return SWIMMING_COLOR;
    default:
      return MAIN_COLOR;
  }
};

const geoJsonForRuns = (
  runs: Activity[],
  options?: { simplifyMeters?: number }
): FeatureCollection => {
  const simplifyMeters = options?.simplifyMeters ?? 0;
  return {
    type: 'FeatureCollection',
    features: runs.map((run) => {
      const points =
        simplifyMeters > 0
          ? simplifiedPathForRun(run, simplifyMeters)
          : pathForRun(run);
      const color = colorForRun(run);
      return {
        type: 'Feature',
        properties: {
          run_id: run.run_id,
          year: run.start_date_local.slice(0, 4),
          color: color,
          indoor: run.subtype === 'indoor' || run.subtype === 'treadmill',
        },
        geometry: {
          type: 'LineString',
          coordinates: points,
        },
      };
    }),
  };
};

const geoJsonForMap = async (): Promise<FeatureCollection> => {
  const [{ chinaGeojson }, worldGeoJson] = await Promise.all([
    import('@/static/run_countries'),
    import('@surbowl/world-geo-json-zh/world.zh.json'),
  ]);

  return {
    type: 'FeatureCollection',
    features: [
      ...worldGeoJson.default.features,
      ...chinaGeojson.features,
    ] as Feature[],
  };
};

const getActivitySportKey = (act: Activity): LocalizedRunTitleKey | '' => {
  const normalizedType = normalizeActivitySportType(act.type);

  if (normalizedType === 'running') {
    if (act.subtype === 'generic') {
      const runDistance = act.distance / 1000;
      if (runDistance > 20 && runDistance < 40) {
        return 'half_marathon';
      }
      if (runDistance >= 40) {
        return 'full_marathon';
      }
      return 'run_generic';
    }

    if (act.subtype === 'trail') {
      return 'run_trail';
    }

    if (act.subtype === 'treadmill') {
      return 'run_treadmill';
    }

    return 'run_generic';
  }

  if (normalizedType === 'hiking') {
    return 'hiking';
  }

  if (normalizedType === 'cycling') {
    return 'cycling';
  }

  if (normalizedType === 'walking') {
    return 'walking';
  }

  if (normalizedType === 'swimming') {
    return 'swimming';
  }

  if (normalizedType === 'skiing') {
    return 'skiing';
  }

  return '';
};

const getLocalizedRunTitle = (
  titleKey: string,
  labels: RunTitleLabels
): string => {
  if (titleKey.startsWith('name:')) {
    return titleKey.slice('name:'.length);
  }

  if (titleKey.startsWith('city:')) {
    const sportMarker = '|sport:';
    const markerIndex = titleKey.indexOf(sportMarker);
    if (markerIndex === -1) {
      return titleKey.slice('city:'.length);
    }

    const city = titleKey.slice('city:'.length, markerIndex);
    const sportKey = titleKey.slice(markerIndex + sportMarker.length);
    const sportTitle = getLocalizedRunTitle(sportKey, labels);
    const cityName = labels.cityNames[city] ?? city;
    return `${cityName} ${sportTitle}`.trim();
  }

  switch (titleKey) {
    case 'full_marathon':
      return labels.runTitles.FULL_MARATHON_RUN_TITLE;
    case 'half_marathon':
      return labels.runTitles.HALF_MARATHON_RUN_TITLE;
    case 'late_night_run':
      return labels.runTitles.LATE_NIGHT_RUN_TITLE;
    case 'morning_run':
      return labels.runTitles.MORNING_RUN_TITLE;
    case 'forenoon_run':
      return labels.runTitles.FORENOON_RUN_TITLE;
    case 'midday_run':
      return labels.runTitles.MIDDAY_RUN_TITLE;
    case 'afternoon_run':
      return labels.runTitles.AFTERNOON_RUN_TITLE;
    case 'evening_run':
      return labels.runTitles.EVENING_RUN_TITLE;
    case 'night_run':
      return labels.runTitles.NIGHT_RUN_TITLE;
    case 'run_generic':
      return labels.activityTypes.RUN_GENERIC_TITLE;
    case 'run_trail':
      return labels.activityTypes.RUN_TRAIL_TITLE;
    case 'run_treadmill':
      return labels.activityTypes.RUN_TREADMILL_TITLE;
    case 'hiking':
      return labels.activityTypes.HIKING_TITLE;
    case 'cycling':
      return labels.activityTypes.CYCLING_TITLE;
    case 'walking':
      return labels.activityTypes.WALKING_TITLE;
    case 'swimming':
      return labels.activityTypes.SWIMMING_TITLE;
    case 'skiing':
      return labels.activityTypes.SKIING_TITLE;
    default:
      return titleKey;
  }
};

const titleKeyForRun = (run: Activity): string => {
  const activitySportKey = getActivitySportKey(run);

  if (activitySportKey && activitySportKey !== 'run_generic') {
    return activitySportKey;
  }

  if (RICH_TITLE) {
    if (run.name !== '') {
      return `name:${run.name}`;
    }

    const { city } = locationForRun(run);
    if (city && city.length > 0 && activitySportKey.length > 0) {
      return `city:${city}|sport:${activitySportKey}`;
    }
  }

  const runDistance = run.distance / 1000;
  const runHour = +run.start_date_local.slice(11, 13);
  if (runDistance > 20 && runDistance < 40) {
    return 'half_marathon';
  }
  if (runDistance >= 40) {
    return 'full_marathon';
  }
  if (runHour <= 4) {
    return 'late_night_run';
  }
  if (runHour <= 8) {
    return 'morning_run';
  }
  if (runHour <= 10) {
    return 'forenoon_run';
  }
  if (runHour <= 13) {
    return 'midday_run';
  }
  if (runHour <= 17) {
    return 'afternoon_run';
  }
  if (runHour <= 19) {
    return 'evening_run';
  }
  return 'night_run';
};

const titleForRun = (run: Activity, labels: RunTitleLabels): string => {
  return getLocalizedRunTitle(titleKeyForRun(run), labels);
};

export interface IViewState {
  longitude?: number;
  latitude?: number;
  zoom?: number;
}

type GeoBounds = [Coordinate, Coordinate];

export type MapViewportSize = {
  width: number;
  height: number;
};

export type MapFitMode = 'cluster' | 'all';

export type AdaptiveRouteViewResult = {
  viewState: IViewState;
  hasOutliers: boolean;
  outlierCount: number;
};

const DEFAULT_MAP_VIEWPORT: MapViewportSize = { width: 800, height: 600 };
const MAX_AUTO_ZOOM = 18;
const MIN_BOUNDS_SPAN_METERS = 100;
const CLUSTER_NEIGHBOR_RADIUS_KM = 25;
const CLUSTER_MIN_RADIUS_KM = 3.5;
const CLUSTER_MAD_MULTIPLIER = 6;

const medianNumber = (values: number[]): number => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sorted[mid]
    : (sorted[mid - 1] + sorted[mid]) / 2;
};

const approxDistanceKm = (
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number => {
  const dLat = (lat1 - lat2) * 111;
  const meanLatRad = (((lat1 + lat2) / 2) * Math.PI) / 180;
  const dLng = (lng1 - lng2) * 111 * Math.cos(meanLatRad);
  return Math.hypot(dLat, dLng);
};

const getBoundsForCoordinates = (points: Coordinate[]): GeoBounds | null => {
  if (points.length === 0) {
    return null;
  }

  let minLng = Infinity;
  let maxLng = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;
  for (const [lng, lat] of points) {
    if (lng < minLng) minLng = lng;
    if (lng > maxLng) maxLng = lng;
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
  }

  return [
    [minLng, minLat],
    [maxLng, maxLat],
  ];
};

const ensureMinimumBoundsSpan = (bounds: GeoBounds): GeoBounds => {
  const [[minLng, minLat], [maxLng, maxLat]] = bounds;
  const centerLat = (minLat + maxLat) / 2;
  const centerLng = (minLng + maxLng) / 2;
  const latDegPerMeter = 1 / 111_000;
  const cosLat = Math.max(0.1, Math.cos((centerLat * Math.PI) / 180));
  const lngDegPerMeter = 1 / (111_000 * cosLat);

  const minLatDelta = MIN_BOUNDS_SPAN_METERS * latDegPerMeter;
  const minLngDelta = MIN_BOUNDS_SPAN_METERS * lngDegPerMeter;

  const halfLat = Math.max((maxLat - minLat) / 2, minLatDelta / 2);
  const halfLng = Math.max((maxLng - minLng) / 2, minLngDelta / 2);

  return [
    [centerLng - halfLng, centerLat - halfLat],
    [centerLng + halfLng, centerLat + halfLat],
  ];
};

const getVisibleRouteBounds = (
  geoData: FeatureCollection
): GeoBounds | null => {
  const points = geoData.features.flatMap((feature) => {
    if (feature.geometry.type !== 'LineString') {
      return [];
    }
    return feature.geometry.coordinates as Coordinate[];
  });

  return getBoundsForCoordinates(points);
};

const getSafeAreaPadding = (
  width: number,
  height: number,
  spanMeters: number,
  customPadding?: number
): { top: number; right: number; bottom: number; left: number } => {
  if (typeof customPadding === 'number') {
    const safe = Math.min(
      customPadding,
      Math.floor(Math.min(width, height) * 0.35)
    );
    return { top: safe, right: safe, bottom: safe, left: safe };
  }

  const isCompact = height <= 320 || width <= 520;
  // Scale breathing room by physical route extent so small 400m track ovals
  // sit comfortably (~58-62% canvas height) instead of feeling blown up or tiny.
  const breathRatio = spanMeters < 500 ? 0.2 : spanMeters < 1500 ? 0.16 : 0.11;
  const basePadX = Math.round(width * breathRatio);
  const basePadY = Math.round(height * breathRatio);

  let top = Math.max(basePadY, isCompact ? 24 : 36);
  let bottom = Math.max(basePadY, isCompact ? 42 : 56);
  let left = Math.max(basePadX, isCompact ? 24 : 40);
  let right = Math.max(basePadX, isCompact ? 48 : 68);

  const maxTotalY = Math.floor(height * 0.62);
  if (top + bottom > maxTotalY) {
    const scaleY = maxTotalY / (top + bottom);
    top = Math.floor(top * scaleY);
    bottom = Math.floor(bottom * scaleY);
  }

  const maxTotalX = Math.floor(width * 0.62);
  if (left + right > maxTotalX) {
    const scaleX = maxTotalX / (left + right);
    left = Math.floor(left * scaleX);
    right = Math.floor(right * scaleX);
  }

  return { top, right, bottom, left };
};

const fitBoundsToViewport = (
  bounds: GeoBounds,
  viewport: MapViewportSize = DEFAULT_MAP_VIEWPORT,
  customPadding?: number
): IViewState => {
  const safeBounds = ensureMinimumBoundsSpan(bounds);
  const [[minLng, minLat], [maxLng, maxLat]] = safeBounds;
  const width = Math.max(viewport.width, 200);
  const height = Math.max(viewport.height, 180);
  const spanMeters = approxDistanceKm(minLat, minLng, maxLat, maxLng) * 1000;
  const padding = getSafeAreaPadding(width, height, spanMeters, customPadding);

  const viewState = new WebMercatorViewport({
    width,
    height,
  }).fitBounds(safeBounds, { padding });

  return {
    longitude: viewState.longitude,
    latitude: viewState.latitude,
    zoom: Math.min(viewState.zoom, MAX_AUTO_ZOOM),
  };
};

const getVisibleRouteViewState = (
  geoData: FeatureCollection,
  padding?: number,
  viewport: MapViewportSize = DEFAULT_MAP_VIEWPORT
): IViewState => {
  const visibleRouteBounds = getVisibleRouteBounds(geoData);
  if (!visibleRouteBounds) {
    return { longitude: 20, latitude: 20, zoom: 3 };
  }

  return fitBoundsToViewport(visibleRouteBounds, viewport, padding);
};

const getAdaptiveRouteViewState = (
  geoData: FeatureCollection,
  viewport: MapViewportSize = DEFAULT_MAP_VIEWPORT,
  mode: MapFitMode = 'cluster'
): AdaptiveRouteViewResult => {
  const routes: { coords: Coordinate[]; lat: number; lng: number }[] = [];

  for (const feature of geoData.features) {
    if (
      feature.geometry.type === 'LineString' &&
      feature.geometry.coordinates.length > 0
    ) {
      const coords = feature.geometry.coordinates as Coordinate[];
      let sumLng = 0;
      let sumLat = 0;
      for (const [lng, lat] of coords) {
        sumLng += lng;
        sumLat += lat;
      }
      routes.push({
        coords,
        lng: sumLng / coords.length,
        lat: sumLat / coords.length,
      });
    }
  }

  if (routes.length === 0) {
    return {
      viewState: { longitude: 20, latitude: 20, zoom: 3 },
      hasOutliers: false,
      outlierCount: 0,
    };
  }

  if (routes.length === 1) {
    const bounds = getBoundsForCoordinates(routes[0].coords);
    return {
      viewState: bounds
        ? fitBoundsToViewport(bounds, viewport)
        : { longitude: 20, latitude: 20, zoom: 3 },
      hasOutliers: false,
      outlierCount: 0,
    };
  }

  // O(N) spatial grid bucketing (~25km cell size) to find the densest city/area
  // cluster without O(N^2) pairwise checks, breaking ties by most recent route.
  const cellDeg = CLUSTER_NEIGHBOR_RADIUS_KM / 111;
  const grid = new Map<string, number[]>();
  const routeCells: [number, number][] = new Array(routes.length);

  for (let i = 0; i < routes.length; i += 1) {
    const cx = Math.floor(routes[i].lng / cellDeg);
    const cy = Math.floor(routes[i].lat / cellDeg);
    routeCells[i] = [cx, cy];
    const key = `${cx}:${cy}`;
    const bucket = grid.get(key);
    if (bucket) {
      bucket.push(i);
    } else {
      grid.set(key, [i]);
    }
  }

  let bestClusterIndices: number[] = [];
  for (let i = 0; i < routes.length; i += 1) {
    const seed = routes[i];
    const [cx, cy] = routeCells[i];
    const members: number[] = [];
    for (let dx = -1; dx <= 1; dx += 1) {
      for (let dy = -1; dy <= 1; dy += 1) {
        const bucket = grid.get(`${cx + dx}:${cy + dy}`);
        if (!bucket) continue;
        for (const j of bucket) {
          if (
            approxDistanceKm(
              seed.lat,
              seed.lng,
              routes[j].lat,
              routes[j].lng
            ) <= CLUSTER_NEIGHBOR_RADIUS_KM
          ) {
            members.push(j);
          }
        }
      }
    }
    if (members.length > bestClusterIndices.length) {
      bestClusterIndices = members;
    }
  }

  const primaryCluster = bestClusterIndices.map((idx) => routes[idx]);
  const centerLat = medianNumber(primaryCluster.map((route) => route.lat));
  const centerLng = medianNumber(primaryCluster.map((route) => route.lng));
  const primaryDistances = primaryCluster.map((route) =>
    approxDistanceKm(route.lat, route.lng, centerLat, centerLng)
  );
  const madDist = medianNumber(primaryDistances);
  const thresholdKm = Math.max(
    CLUSTER_MIN_RADIUS_KM,
    madDist * CLUSTER_MAD_MULTIPLIER
  );

  const inliers = routes.filter(
    (route) =>
      approxDistanceKm(route.lat, route.lng, centerLat, centerLng) <=
      thresholdKm
  );
  const outlierCount = routes.length - inliers.length;
  const hasOutliers = inliers.length > 0 && outlierCount > 0;
  const activeRoutes = mode === 'cluster' && hasOutliers ? inliers : routes;

  // Compute bounds in a single streaming pass (O(1) extra space, no flatMap allocation).
  let minLng = Infinity;
  let maxLng = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;
  for (const route of activeRoutes) {
    for (const [lng, lat] of route.coords) {
      if (lng < minLng) minLng = lng;
      if (lng > maxLng) maxLng = lng;
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
    }
  }
  const bounds: GeoBounds | null =
    minLng <= maxLng && minLat <= maxLat
      ? [
          [minLng, minLat],
          [maxLng, maxLat],
        ]
      : null;

  return {
    viewState: bounds
      ? fitBoundsToViewport(bounds, viewport)
      : { longitude: 20, latitude: 20, zoom: 3 },
    hasOutliers,
    outlierCount: hasOutliers ? outlierCount : 0,
  };
};

const getBoundsForGeoData = (
  geoData: FeatureCollection,
  viewport: MapViewportSize = DEFAULT_MAP_VIEWPORT,
  mode: MapFitMode = 'cluster'
): IViewState => {
  return getAdaptiveRouteViewState(geoData, viewport, mode).viewState;
};

const filterYearRuns = (run: Activity, year: string) => {
  if (run && run.start_date_local) {
    return run.start_date_local.slice(0, 4) === year;
  }
  return false;
};

const filterCityRuns = (run: Activity, city: string) => {
  if (run && run.location_country) {
    return run.location_country.includes(city);
  }
  return false;
};
const filterTitleRuns = (run: Activity, title: string) =>
  titleKeyForRun(run) === title;

const filterAndSortRuns = (
  activities: Activity[],
  item: string,
  filterFunc: (_run: Activity, _bvalue: string) => boolean,
  sortFunc: (_a: Activity, _b: Activity) => number
) => {
  let s = activities;
  if (item !== TOTAL_FILTER_KEY) {
    s = activities.filter((run) => filterFunc(run, item));
  }
  return s.sort(sortFunc);
};

const sortDateFunc = (a: Activity, b: Activity) => {
  return (
    new Date(b.start_date_local.replace(' ', 'T')).getTime() -
    new Date(a.start_date_local.replace(' ', 'T')).getTime()
  );
};
const sortDateFuncReverse = (a: Activity, b: Activity) => sortDateFunc(b, a);

const getMapStyle = (vendor: string, styleName: string, token: string) => {
  const style = (MAP_TILE_STYLES as any)[vendor][styleName];
  if (!style) {
    return MAP_TILE_STYLES.default;
  }
  if (vendor === 'maptiler' || vendor === 'stadiamaps') {
    return style + token;
  }
  return style;
};

const isTouchDevice = () => {
  if (typeof window === 'undefined') return false;
  return (
    'ontouchstart' in window ||
    navigator.maxTouchPoints > 0 ||
    window.innerWidth <= 768
  ); // Consider small screens as touch devices
};

/**
 * Determines the appropriate map theme based on current settings
 * @returns The map theme style to use
 */
const getMapTheme = (): string => {
  if (typeof window === 'undefined') return MAP_TILE_STYLE_DARK;

  // Check for explicit theme in DOM
  const dataTheme = document.documentElement.getAttribute('data-theme') as
    | 'light'
    | 'dark'
    | null;

  // Check for saved theme in localStorage
  const savedTheme = localStorage.getItem('theme') as 'light' | 'dark' | null;

  // Determine theme based on priority:
  // 1. DOM attribute
  // 2. localStorage
  // 3. Default to dark theme
  if (dataTheme) {
    return getMapThemeFromCurrentTheme(dataTheme);
  } else if (savedTheme) {
    return getMapThemeFromCurrentTheme(savedTheme);
  } else {
    return getMapThemeFromCurrentTheme('dark');
  }
};

export {
  titleForShow,
  formatPace,
  scrollToMap,
  locationForRun,
  getDisplayLocationForRun,
  intComma,
  pathForRun,
  geoJsonForRuns,
  geoJsonForMap,
  getLocalizedRunTitle,
  titleForRun,
  titleKeyForRun,
  filterYearRuns,
  filterCityRuns,
  filterTitleRuns,
  filterAndSortRuns,
  sortDateFunc,
  sortDateFuncReverse,
  getBoundsForGeoData,
  getAdaptiveRouteViewState,
  getVisibleRouteBounds,
  getVisibleRouteViewState,
  formatRunTime,
  convertMovingTime2Sec,
  getMapStyle,
  isTouchDevice,
  getMapTheme,
  normalizeActivitySportType,
  dedupeKeepGpxActivities,
  shouldIncludeActivityInAveragePace,
};
