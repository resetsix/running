import React from 'react';
import useLabels from '@/hooks/useLabels';
import { pathForRun, Activity } from '@/utils/utils';
import styles from './style.module.css';

interface RoutePreviewProps {
  activities: Activity[];
  className?: string;
}

const SVG_WIDTH = 240;
const SVG_HEIGHT = 148;
const SVG_PAD = 14;

const RoutePreview: React.FC<RoutePreviewProps> = ({
  activities,
  className,
}) => {
  const labels = useLabels();
  const activitiesWithRoutes = activities.filter(
    (activity) => activity.summary_polyline
  );

  if (activitiesWithRoutes.length === 0) {
    return (
      <div className={`${styles.routePreview} ${className || ''}`}>
        <div className={styles.noRoute}>{labels.noRouteData}</div>
      </div>
    );
  }

  const routes = activitiesWithRoutes
    .map((activity) => ({
      path: pathForRun(activity),
      indoor: activity.subtype === 'indoor' || activity.subtype === 'treadmill',
    }))
    .filter((route) => route.path.length >= 2);

  if (routes.length === 0) {
    return (
      <div className={`${styles.routePreview} ${className || ''}`}>
        <div className={styles.noRoute}>{labels.invalidRouteData}</div>
      </div>
    );
  }

  let minLng = Infinity;
  let maxLng = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;
  for (const route of routes) {
    for (const [lng, lat] of route.path) {
      if (lng < minLng) minLng = lng;
      if (lng > maxLng) maxLng = lng;
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
    }
  }

  const meanLatRad = (((minLat + maxLat) / 2) * Math.PI) / 180;
  const lngScale = Math.cos(meanLatRad);
  const spanX = Math.max((maxLng - minLng) * lngScale, 1e-6);
  const spanY = Math.max(maxLat - minLat, 1e-6);
  const innerW = SVG_WIDTH - SVG_PAD * 2;
  const innerH = SVG_HEIGHT - SVG_PAD * 2;
  const scale = Math.min(innerW / spanX, innerH / spanY);
  const offsetX = SVG_PAD + (innerW - spanX * scale) / 2;
  const offsetY = SVG_PAD + (innerH - spanY * scale) / 2;

  const project = ([lng, lat]: [number, number]): [number, number] => [
    Number((offsetX + (lng - minLng) * lngScale * scale).toFixed(1)),
    Number((offsetY + (maxLat - lat) * scale).toFixed(1)),
  ];

  return (
    <div className={`${styles.routePreview} ${className || ''}`}>
      <svg
        viewBox={`0 0 ${SVG_WIDTH} ${SVG_HEIGHT}`}
        className={styles.routeSvg}
      >
        {routes.map((route, routeIndex) => {
          const pts = route.path.map(project);
          const d = pts
            .map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x} ${y}`)
            .join(' ');
          const start = pts[0];
          const end = pts[pts.length - 1];

          return (
            <g key={routeIndex}>
              <path
                d={d}
                fill="none"
                stroke="var(--color-primary)"
                strokeWidth="1.9"
                strokeLinecap="round"
                strokeLinejoin="round"
                opacity={route.indoor ? 0.55 : 0.9}
                strokeDasharray={route.indoor ? '4 3' : undefined}
              />
              <circle
                cx={start[0]}
                cy={start[1]}
                r="2.6"
                fill="var(--color-primary)"
              />
              <circle
                cx={end[0]}
                cy={end[1]}
                r="2.2"
                fill="var(--color-run-date)"
                opacity="0.8"
              />
            </g>
          );
        })}
      </svg>
    </div>
  );
};

export default RoutePreview;
