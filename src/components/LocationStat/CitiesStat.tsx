import Stat from '@/components/Stat';
import useActivities from '@/hooks/useActivities';
import useLabels from '@/hooks/useLabels';
import { DIST_UNIT, M_TO_DIST } from '@/utils/utils';

// only support China for now
const CitiesStat = ({
  onClick,
  flashKey = null,
  flashNonce = 0,
}: {
  onClick: (_city: string) => void;
  flashKey?: string | null;
  flashNonce?: number;
}) => {
  const labels = useLabels();
  const { cities } = useActivities();

  const citiesArr = Object.entries(cities);
  citiesArr.sort((a, b) => b[1] - a[1]);
  return (
    <div className="cursor-pointer">
      <section>
        {citiesArr.map(([city, distance]) => {
          const isFlashing = flashKey === city;
          return (
            <div
              key={isFlashing ? `${city}-${flashNonce}` : city}
              data-flashing={isFlashing || undefined}
              className={isFlashing ? 'return-flash-item' : undefined}
            >
              <Stat
                value={labels.cityNames[city] ?? city}
                description={` ${(distance / M_TO_DIST).toFixed(0)} ${DIST_UNIT}`}
                citySize={3}
                onClick={() => onClick(city)}
              />
            </div>
          );
        })}
      </section>
      <hr />
    </div>
  );
};

export default CitiesStat;
