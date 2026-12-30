import { memo } from 'react';
import {
  formatPace,
  titleForRun,
  formatRunTime,
  getDisplayLocationForRun,
  Activity,
  RunIds,
} from '@/utils/utils';
import useLabels from '@/hooks/useLabels';
import { SHOW_ELEVATION_GAIN } from '@/utils/const';
import { M_TO_DIST, M_TO_ELEV } from '@/utils/utils';
import styles from './style.module.css';

interface IRunRowProperties {
  elementIndex: number;
  locateActivity: (_runIds: RunIds) => void;
  run: Activity;
  isSelected: boolean;
  setRunIndex: (_index: number) => void;
}

const RunRow = memo(
  ({
    elementIndex,
    locateActivity,
    run,
    isSelected,
    setRunIndex,
  }: IRunRowProperties) => {
    const labels = useLabels();
    const distance = (run.distance / M_TO_DIST).toFixed(2);
    const paceParts = run.average_speed ? formatPace(run.average_speed) : null;
    const heartRate = run.average_heartrate;
    const runTime = formatRunTime(run.moving_time);
    const location = getDisplayLocationForRun(run);
    const handleClick = () => {
      if (isSelected) {
        setRunIndex(-1);
        locateActivity([]);
        return;
      }
      setRunIndex(elementIndex);
      locateActivity([run.run_id]);
    };

    return (
      <tr
        data-run-id={run.run_id}
        data-selected={isSelected}
        className={`${styles.runRow} ${isSelected ? styles.selected : ''}`}
        onClick={handleClick}
      >
        <td>{titleForRun(run, labels)}</td>
        <td>{distance}</td>
        {SHOW_ELEVATION_GAIN && (
          <td>{((run.elevation_gain ?? 0) * M_TO_ELEV).toFixed(1)}</td>
        )}
        {paceParts && <td>{paceParts}</td>}
        <td>{heartRate && heartRate.toFixed(0)}</td>
        <td>{runTime}</td>
        <td className={styles.runLocation} title={location || undefined}>
          <span className={styles.runLocationText}>{location || '-'}</span>
        </td>
        <td className={styles.runDate}>{run.start_date_local}</td>
      </tr>
    );
  }
);

RunRow.displayName = 'RunRow';

export default RunRow;
