import rawActivities from '@/static/activities.json';
import {
  Activity,
  M_TO_DIST,
  M_TO_ELEV,
  dedupeKeepGpxActivities,
  formatPace,
  locationForRun,
  normalizeActivitySportType,
  shouldIncludeActivityInAveragePace,
  titleKeyForRun,
} from '@/utils/utils';
import { COUNTRY_STANDARDIZATION } from '@/static/city';
import { TOTAL_FILTER_KEY } from '@/utils/const';
import { filterVisibleActivities } from '@/utils/activityVisibility';

export const visibleActivities = dedupeKeepGpxActivities(
  filterVisibleActivities(rawActivities as Activity[])
);
export const runningActivities = visibleActivities.filter(
  (activity) => normalizeActivitySportType(activity.type) === 'running'
);

export interface PrecomputedYearStat {
  runCount: number;
  sumDistance: number;
  sumElevationGainStr: string;
  avgPace: string;
  streak: number;
  hasHeartRate: boolean;
  avgHeartRate: string;
}

const standardizeCountryName = (country: string): string => {
  for (const [pattern, standardName] of COUNTRY_STANDARDIZATION) {
    if (country.includes(pattern)) {
      return standardName;
    }
  }
  return country;
};

type YearAccumulator = {
  runCount: number;
  distanceSum: number;
  elevationSum: number;
  maxStreak: number;
  heartRateSum: number;
  heartRateCount: number;
  paceMeters: number;
  paceSeconds: number;
};

const createYearAccumulator = (): YearAccumulator => ({
  runCount: 0,
  distanceSum: 0,
  elevationSum: 0,
  maxStreak: 0,
  heartRateSum: 0,
  heartRateCount: 0,
  paceMeters: 0,
  paceSeconds: 0,
});

const addRunToAccumulator = (acc: YearAccumulator, run: Activity) => {
  acc.runCount += 1;
  acc.distanceSum += run.distance || 0;
  acc.elevationSum += run.elevation_gain || 0;
  if (run.average_speed && shouldIncludeActivityInAveragePace(run)) {
    acc.paceMeters += run.distance || 0;
    acc.paceSeconds += (run.distance || 0) / run.average_speed;
  }
  if (run.average_heartrate) {
    acc.heartRateSum += run.average_heartrate;
    acc.heartRateCount += 1;
  }
  if (run.streak && run.streak > acc.maxStreak) {
    acc.maxStreak = run.streak;
  }
};

const finalizeYearStat = (acc: YearAccumulator): PrecomputedYearStat => ({
  runCount: acc.runCount,
  sumDistance: parseFloat((acc.distanceSum / M_TO_DIST).toFixed(1)),
  sumElevationGainStr: (acc.elevationSum * M_TO_ELEV).toFixed(0),
  avgPace: formatPace(acc.paceMeters / acc.paceSeconds),
  streak: acc.maxStreak,
  hasHeartRate: acc.heartRateCount > 0,
  avgHeartRate:
    acc.heartRateCount > 0
      ? (acc.heartRateSum / acc.heartRateCount).toFixed(0)
      : '0',
});

// Precompute all immutable activity aggregations once at module load (O(N) time, O(1) per hook call).
const PROCESSED_ACTIVITIES = (() => {
  const cities: Record<string, number> = {};
  const runPeriod: Record<string, number> = {};
  const provinces = new Set<string>();
  const countries = new Set<string>();
  const runningYears = new Set<string>();
  const allProvinces = new Set<string>();
  const allCountries = new Set<string>();
  const allYears = new Set<string>();
  const yearAccMap = new Map<string, YearAccumulator>();
  const totalAcc = createYearAccumulator();

  for (const run of visibleActivities) {
    const location = locationForRun(run);
    const { province, country } = location;

    if (province) allProvinces.add(province);
    if (country) allCountries.add(standardizeCountryName(country));
    allYears.add(run.start_date_local.slice(0, 4));
  }

  for (const run of runningActivities) {
    const location = locationForRun(run);

    const periodKey = titleKeyForRun(run);
    if (periodKey) {
      runPeriod[periodKey] = (runPeriod[periodKey] ?? 0) + 1;
    }

    const { city, province, country } = location;
    if (city.length > 1) {
      cities[city] = (cities[city] ?? 0) + run.distance;
    }
    if (province) provinces.add(province);
    if (country) countries.add(standardizeCountryName(country));

    const year = run.start_date_local.slice(0, 4);
    runningYears.add(year);

    let yearAcc = yearAccMap.get(year);
    if (!yearAcc) {
      yearAcc = createYearAccumulator();
      yearAccMap.set(year, yearAcc);
    }
    addRunToAccumulator(yearAcc, run);
    addRunToAccumulator(totalAcc, run);
  }

  const yearStatsByYear: Record<string, PrecomputedYearStat> = {
    [TOTAL_FILTER_KEY]: finalizeYearStat(totalAcc),
  };
  for (const [year, acc] of yearAccMap.entries()) {
    yearStatsByYear[year] = finalizeYearStat(acc);
  }

  const runningYearsArray = [...runningYears].sort().reverse();
  const allYearsArray = [...allYears].sort().reverse();
  const latestActivityYear = allYearsArray[0] || '';

  return {
    activities: visibleActivities,
    runningActivities,
    allYears: allYearsArray,
    runningYears: runningYearsArray,
    allCountries: [...allCountries],
    allProvinces: [...allProvinces],
    countries: [...countries],
    provinces: [...provinces],
    cities,
    runPeriod,
    latestActivityYear,
    yearStatsByYear,
  };
})();

const useActivities = () => PROCESSED_ACTIVITIES;

export default useActivities;
