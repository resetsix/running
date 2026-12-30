import { memo, useEffect, useState } from 'react';
import styles from './style.module.css';

interface MapTitleBarProps {
  title: string;
  scopeToggleLabel?: string;
  scopeToggleTitle?: string;
  scopeExpandLabel?: string;
  scopeCollapseLabel?: string;
  onToggleScope?: () => void;
}

const MapTitleBar = ({
  title,
  scopeToggleLabel,
  scopeToggleTitle,
  scopeExpandLabel = 'Expand scope options',
  scopeCollapseLabel = 'Collapse',
  onToggleScope,
}: MapTitleBarProps) => {
  const [isScopeExpanded, setIsScopeExpanded] = useState(false);

  useEffect(() => {
    if (!scopeToggleLabel) {
      setIsScopeExpanded(false);
    }
  }, [scopeToggleLabel]);

  return (
    <div className={styles.runTitleRow}>
      <span className={styles.runTitle}>{title}</span>
      {scopeToggleLabel && onToggleScope && (
        <span className={styles.scopeExtras}>
          <button
            type="button"
            className={`${styles.scopeToggle} ${
              isScopeExpanded ? styles.scopeToggleExpanded : ''
            }`}
            aria-expanded={isScopeExpanded}
            aria-label={isScopeExpanded ? scopeCollapseLabel : scopeExpandLabel}
            title={isScopeExpanded ? scopeCollapseLabel : scopeExpandLabel}
            onClick={(event) => {
              event.stopPropagation();
              setIsScopeExpanded((prev) => !prev);
            }}
          >
            <svg
              className={`${styles.scopeChevron} ${
                isScopeExpanded ? styles.scopeChevronExpanded : ''
              }`}
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <polyline
                points="9 18 15 12 9 6"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
          <span
            aria-hidden={!isScopeExpanded}
            className={`${styles.scopePanel} ${
              isScopeExpanded ? styles.scopePanelExpanded : ''
            }`}
          >
            <span className={styles.scopePanelOverflow}>
              <span
                className={`${styles.scopePanelInner} ${
                  isScopeExpanded ? styles.scopePanelInnerExpanded : ''
                }`}
              >
                <button
                  type="button"
                  tabIndex={isScopeExpanded ? 0 : -1}
                  className={styles.scopeAction}
                  title={scopeToggleTitle}
                  onClick={(event) => {
                    event.stopPropagation();
                    onToggleScope();
                  }}
                >
                  {scopeToggleLabel}
                </button>
              </span>
            </span>
          </span>
        </span>
      )}
    </div>
  );
};

export default memo(MapTitleBar);
