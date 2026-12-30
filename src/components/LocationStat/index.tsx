import { memo } from 'react';
import YearStat from '@/components/YearStat';
import { TOTAL_FILTER_KEY } from '@/utils/const';
import CitiesStat from './CitiesStat';
import LocationSummary from './LocationSummary';
import PeriodStat from './PeriodStat';

interface ILocationStatProps {
  changeYear: (_year: string) => void;
  changeCity: (_city: string) => void;
  changeTitle: (_title: string) => void;
  flashTarget?: { type: 'city' | 'period'; key: string; nonce: number } | null;
}

const LocationStat = ({
  changeYear,
  changeCity,
  changeTitle,
  flashTarget = null,
}: ILocationStatProps) => {
  return (
    <div className="w-full pb-16 lg:w-full lg:pr-16">
      <div data-sticky-section="summary">
        <LocationSummary />
      </div>
      <div data-sticky-section="cities">
        <CitiesStat
          onClick={changeCity}
          flashKey={flashTarget?.type === 'city' ? flashTarget.key : null}
          flashNonce={flashTarget?.nonce ?? 0}
        />
      </div>
      <div data-sticky-section="period">
        <PeriodStat
          onClick={changeTitle}
          flashKey={flashTarget?.type === 'period' ? flashTarget.key : null}
          flashNonce={flashTarget?.nonce ?? 0}
        />
      </div>
      <div data-sticky-section="total">
        <YearStat year={TOTAL_FILTER_KEY} onClick={changeYear} />
      </div>
    </div>
  );
};

export default memo(LocationStat);
