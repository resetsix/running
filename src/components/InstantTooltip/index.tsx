import {
  FocusEvent,
  MouseEvent,
  ReactNode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import styles from './style.module.css';

interface TooltipState {
  text: string;
  x: number;
  y: number;
  placement: 'top' | 'bottom';
}

interface InstantTooltipHostProps {
  children: ReactNode;
  className?: string;
}

const VIEWPORT_MARGIN = 12;
const TOP_FLIP_THRESHOLD = 44;

const getTooltipTarget = (node: EventTarget | null): Element | null => {
  if (!(node instanceof Element)) return null;
  return node.closest('[data-tip]');
};

const computeTooltipPosition = (target: Element): TooltipState | null => {
  const text = target.getAttribute('data-tip');
  if (!text) return null;
  const rect = target.getBoundingClientRect();
  if (rect.width === 0 && rect.height === 0) return null;

  const centerX = rect.left + rect.width / 2;
  const placement = rect.top < TOP_FLIP_THRESHOLD ? 'bottom' : 'top';
  const y = placement === 'top' ? rect.top - 8 : rect.bottom + 8;

  return { text, x: centerX, y, placement };
};

const InstantTooltipHost = ({
  children,
  className,
}: InstantTooltipHostProps) => {
  const [tip, setTip] = useState<TooltipState | null>(null);
  const activeTargetRef = useRef<Element | null>(null);
  const tooltipRef = useRef<HTMLDivElement | null>(null);

  const hide = useCallback(() => {
    activeTargetRef.current = null;
    setTip((prev) => (prev === null ? prev : null));
  }, []);

  const showForTarget = useCallback((target: Element | null) => {
    if (!target) {
      activeTargetRef.current = null;
      setTip((prev) => (prev === null ? prev : null));
      return;
    }
    if (activeTargetRef.current === target) return;
    activeTargetRef.current = target;
    setTip(computeTooltipPosition(target));
  }, []);

  useLayoutEffect(() => {
    const el = tooltipRef.current;
    if (!el || !tip) return;
    const halfW = el.offsetWidth / 2;
    const minX = VIEWPORT_MARGIN + halfW;
    const maxX = Math.max(minX, window.innerWidth - VIEWPORT_MARGIN - halfW);
    const clampedX = Math.min(maxX, Math.max(minX, tip.x));
    el.style.left = `${clampedX}px`;
  }, [tip]);

  const handleMouseOver = useCallback(
    (event: MouseEvent<HTMLDivElement>) => {
      showForTarget(getTooltipTarget(event.target));
    },
    [showForTarget]
  );

  const handleMouseOut = useCallback(
    (event: MouseEvent<HTMLDivElement>) => {
      const nextTarget = getTooltipTarget(event.relatedTarget);
      if (nextTarget === activeTargetRef.current) return;
      if (!nextTarget) {
        hide();
      }
    },
    [hide]
  );

  const handleFocus = useCallback(
    (event: FocusEvent<HTMLDivElement>) => {
      showForTarget(getTooltipTarget(event.target));
    },
    [showForTarget]
  );

  const handleBlur = useCallback(() => {
    hide();
  }, [hide]);

  useEffect(() => {
    if (!tip) return;
    const clearOnScroll = () => hide();
    window.addEventListener('scroll', clearOnScroll, {
      passive: true,
      capture: true,
    });
    window.addEventListener('resize', clearOnScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', clearOnScroll, { capture: true });
      window.removeEventListener('resize', clearOnScroll);
    };
  }, [tip, hide]);

  return (
    <div
      className={className}
      onMouseOver={handleMouseOver}
      onMouseOut={handleMouseOut}
      onMouseLeave={hide}
      onFocus={handleFocus}
      onBlur={handleBlur}
    >
      {children}
      {tip && (
        <div
          ref={tooltipRef}
          role="tooltip"
          data-instant-tooltip="true"
          className={`${styles.tooltip} ${tip.placement === 'bottom' ? styles.tooltipBottom : styles.tooltipTop}`}
          style={{ left: `${tip.x}px`, top: `${tip.y}px` }}
        >
          {tip.text}
        </div>
      )}
    </div>
  );
};

export default InstantTooltipHost;
