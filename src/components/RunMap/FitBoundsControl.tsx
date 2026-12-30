import { memo, type MouseEvent } from 'react';
import styles from './style.module.css';

type FitBoundsControlProps = {
  onFit: () => void;
  title: string;
};

const FitBoundsControl = ({ onFit, title }: FitBoundsControlProps) => {
  const handleClick = (event: MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();
    onFit();
  };

  return (
    <div className={`mapboxgl-ctrl mapboxgl-ctrl-group ${styles.fitControl}`}>
      <button
        type="button"
        className={styles.fitControlButton}
        onClick={handleClick}
        title={title}
        aria-label={title}
      >
        <span
          className={`mapboxgl-ctrl-icon ${styles.fitControlIcon}`}
          aria-hidden="true"
        />
      </button>
    </div>
  );
};

export default memo(FitBoundsControl);
