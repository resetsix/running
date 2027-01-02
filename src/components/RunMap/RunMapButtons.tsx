import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import useActivities from '@/hooks/useActivities';
import useLabels from '@/hooks/useLabels';
import { TOTAL_FILTER_KEY } from '@/utils/const';
import styles from './style.module.css';

const RunnerTotalIcon = () => (
  <svg
    className={styles.totalIcon}
    viewBox="0 0 26 24"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
  >
    {/* Subtle trailing wind lines — revealed only on unselected hover ("人静而风动") */}
    <line
      x1="8.2"
      y1="8.6"
      x2="1.6"
      y2="8.6"
      className={styles.windLineTop}
      stroke="currentColor"
      strokeWidth="1.2"
      strokeLinecap="round"
    />
    <line
      x1="6.4"
      y1="12.6"
      x2="1.0"
      y2="12.6"
      className={styles.windLineBottom}
      stroke="currentColor"
      strokeWidth="1.2"
      strokeLinecap="round"
    />
    <g transform="translate(2, 0)">
      <circle cx="16.3" cy="4.2" r="2.2" fill="currentColor" />
      <path
        fill="currentColor"
        d="M14.5 7.0C15.1 7.0 15.6 7.3 15.9 7.8L16.7 9.9L19.6 9.3C20.2 9.2 20.6 9.6 20.6 10.1C20.6 10.6 20.3 11.0 19.8 11.1L16.2 11.7C15.6 11.8 15.1 11.5 14.9 10.9L14.2 9.3L12.7 11.8L16.7 13.7C17.4 14.1 17.7 14.9 17.4 15.7L15.7 20.4C15.5 20.9 14.9 21.2 14.4 21.0C13.9 20.8 13.6 20.2 13.8 19.7L15.1 15.5L11.3 14.1L8.7 16.5C8.4 16.8 8.0 17.0 7.6 17.0L4.0 17.4C3.4 17.5 2.9 17.0 2.9 16.4C2.9 15.9 3.3 15.5 3.8 15.4L7.1 14.9L9.8 12.1L12.0 8.9L9.7 8.9L7.4 11.0C7.0 11.4 6.4 11.3 6.0 10.9C5.7 10.5 5.7 9.9 6.1 9.5L8.7 7.3C9.1 7.0 9.5 6.9 9.9 6.9L14.5 7.0Z"
      />
    </g>
  </svg>
);

const RunMapButtons = ({
  changeYear,
  selectedYear,
}: {
  changeYear: (_year: string) => void;
  selectedYear: string;
}) => {
  const labels = useLabels();
  const { allYears } = useActivities();
  const yearsButtons = useMemo(
    () => [...allYears, TOTAL_FILTER_KEY],
    [allYears]
  );

  const toolbarRef = useRef<HTMLDivElement | null>(null);
  const listRef = useRef<HTMLUListElement | null>(null);
  const itemRefs = useRef<Record<string, HTMLElement | null>>({});
  const hasMeasuredRef = useRef(false);
  const [indicator, setIndicator] = useState<{
    x: number;
    width: number;
    animate: boolean;
  } | null>(null);

  const syncIndicator = useCallback(
    (animate: boolean, scrollActiveIntoView = false) => {
      const listEl = listRef.current;
      const activeEl = itemRefs.current[selectedYear];
      if (!listEl || !activeEl) return;

      const listRect = listEl.getBoundingClientRect();
      const targetEl =
        activeEl.querySelector<HTMLElement>('[data-tab-label="true"]') ??
        activeEl;
      const targetRect = targetEl.getBoundingClientRect();
      if (targetRect.width <= 0) return;

      const nextX = targetRect.left - listRect.left;
      const nextWidth = targetRect.width;

      setIndicator((prev) =>
        prev &&
        Math.abs(prev.x - nextX) < 0.5 &&
        Math.abs(prev.width - nextWidth) < 0.5
          ? prev
          : {
              x: nextX,
              width: nextWidth,
              animate,
            }
      );

      if (scrollActiveIntoView) {
        const toolbarEl = toolbarRef.current;
        if (toolbarEl && toolbarEl.scrollWidth > toolbarEl.clientWidth + 1) {
          const toolbarRect = toolbarEl.getBoundingClientRect();
          const activeRect = activeEl.getBoundingClientRect();
          if (activeRect.right > toolbarRect.right) {
            toolbarEl.scrollTo({
              left:
                toolbarEl.scrollLeft + (activeRect.right - toolbarRect.right),
              behavior: 'smooth',
            });
          } else if (activeRect.left < toolbarRect.left) {
            toolbarEl.scrollTo({
              left: Math.max(
                0,
                toolbarEl.scrollLeft - (toolbarRect.left - activeRect.left)
              ),
              behavior: 'smooth',
            });
          }
        }
      }
    },
    [selectedYear]
  );

  // Measure indicator asynchronously in rAF to avoid synchronous forced reflow during mount and pointerup.
  useEffect(() => {
    const animate = hasMeasuredRef.current;
    const frame = window.requestAnimationFrame(() => {
      syncIndicator(animate, animate);
      hasMeasuredRef.current = true;
    });
    return () => window.cancelAnimationFrame(frame);
  }, [syncIndicator, labels.totalLabel]);

  useEffect(() => {
    const listEl = listRef.current;
    if (!listEl) return;
    let frame: number | null = null;
    const observer = new ResizeObserver(() => {
      if (frame !== null) return;
      frame = window.requestAnimationFrame(() => {
        frame = null;
        syncIndicator(false);
      });
    });
    observer.observe(listEl);
    return () => {
      observer.disconnect();
      if (frame !== null) window.cancelAnimationFrame(frame);
    };
  }, [syncIndicator]);

  return (
    <div ref={toolbarRef} className={styles.yearToolbar}>
      <ul ref={listRef} className={styles.buttons}>
        {yearsButtons.map((year) => {
          const isTotalTab = year === TOTAL_FILTER_KEY;
          return (
            <li
              key={`${year}button`}
              ref={(el) => {
                itemRefs.current[year] = el;
              }}
              className={`${styles.button} ${isTotalTab ? styles.totalButton : ''} ${year === selectedYear ? styles.selected : ''}`}
              onPointerDown={(event) => {
                if (event.button === 0) {
                  event.currentTarget.setPointerCapture(event.pointerId);
                }
              }}
              onPointerUp={(event) => {
                if (event.button !== 0) return;
                if (event.currentTarget.hasPointerCapture(event.pointerId)) {
                  event.currentTarget.releasePointerCapture(event.pointerId);
                }
                changeYear(year);
              }}
            >
              {isTotalTab ? (
                <span className={styles.totalButtonInner} data-tab-label="true">
                  <RunnerTotalIcon />
                  <span>{labels.totalLabel}</span>
                </span>
              ) : (
                <span data-tab-label="true">{year}</span>
              )}
            </li>
          );
        })}
        {indicator && (
          <span
            aria-hidden="true"
            data-year-indicator="true"
            className={`${styles.activeIndicator} ${indicator.animate ? styles.activeIndicatorAnimated : ''}`}
            style={{
              width: `${indicator.width}px`,
              transform: `translate3d(${indicator.x}px, 0, 0)`,
            }}
          />
        )}
      </ul>
    </div>
  );
};

export default memo(RunMapButtons);
