import { memo, useMemo } from 'react';
import YearStat from '@/components/YearStat';
import useActivities from '@/hooks/useActivities';
import { TOTAL_FILTER_KEY } from '@/utils/const';

const YearsStat = ({
  year,
  onClick,
}: {
  year: string;
  onClick: (_year: string) => void;
}) => {
  const { runningYears } = useActivities();
  const latestRunningYear = runningYears[0];
  const isSpecificPastYear =
    year !== TOTAL_FILTER_KEY &&
    Boolean(latestRunningYear) &&
    year !== latestRunningYear;

  const yearsArrayUpdate = useMemo(() => {
    const yearsWithRuns = [...runningYears, TOTAL_FILTER_KEY];
    if (!yearsWithRuns.includes(year)) return yearsWithRuns;

    return [year, ...yearsWithRuns.filter((item) => item !== year)];
  }, [runningYears, year]);

  return (
    <div className="w-full pb-16 lg:w-full lg:pr-16">
      <div data-year-list-boundary />
      {yearsArrayUpdate.map((yearItem) => {
        const isMuted = isSpecificPastYear && yearItem !== year;
        return (
          <div
            key={yearItem}
            data-stat-year={yearItem}
            data-muted={isMuted}
            className={
              isMuted
                ? 'opacity-40 transition-opacity duration-200 hover:opacity-80'
                : 'opacity-100'
            }
          >
            <YearStat year={yearItem} onClick={onClick} />
          </div>
        );
      })}
    </div>
  );
};

export default memo(YearsStat);
