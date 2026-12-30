import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { WebMercatorViewport } from '@math.gl/web-mercator';
import type { FeatureCollection } from 'geojson';
import { USE_DASH_LINE } from '@/utils/const';
import type { Coordinate, IViewState, MapViewportSize } from '@/utils/utils';

interface RouteHeatmapCanvasProps {
  title: string;
  geoData: FeatureCollection;
  viewState: IViewState;
  onViewportSizeChange?: (_size: MapViewportSize) => void;
  className?: string;
  titleClassName?: string;
}

const RouteHeatmapCanvas = ({
  title,
  geoData,
  viewState,
  onViewportSizeChange,
  className,
  titleClassName,
}: RouteHeatmapCanvasProps) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState<MapViewportSize>({ width: 0, height: 0 });

  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const measure = () => {
      const rect = container.getBoundingClientRect();
      const width = Math.round(rect.width);
      const height = Math.round(rect.height);
      if (width > 0 && height > 0) {
        setSize((prev) =>
          prev.width === width && prev.height === height
            ? prev
            : { width, height }
        );
        onViewportSizeChange?.({ width, height });
      }
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(container);
    return () => observer.disconnect();
  }, [onViewportSizeChange]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || size.width <= 0 || size.height <= 0) return;

    const dpr = window.devicePixelRatio || 1;
    const pixelWidth = Math.round(size.width * dpr);
    const pixelHeight = Math.round(size.height * dpr);
    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size.width, size.height);

    const longitude = viewState.longitude ?? 0;
    const latitude = viewState.latitude ?? 0;
    const zoom = viewState.zoom ?? 3;
    const viewport = new WebMercatorViewport({
      width: size.width,
      height: size.height,
      longitude,
      latitude,
      zoom,
    });

    const isBigMap = zoom <= 3;
    const isSingleRun = geoData.features.length === 1;
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    for (const feature of geoData.features) {
      if (feature.geometry?.type !== 'LineString') continue;
      const coords = feature.geometry.coordinates as Coordinate[];
      if (coords.length < 2) continue;

      const isIndoor = feature.properties?.indoor === true;
      const color =
        typeof feature.properties?.color === 'string'
          ? feature.properties.color
          : '#e0ed5e';

      ctx.strokeStyle = color;
      ctx.globalAlpha = isIndoor ? 0.6 : 1;
      ctx.shadowColor = color;
      ctx.shadowBlur = 1;
      if (isIndoor) {
        ctx.setLineDash([8, 6]);
      } else if (USE_DASH_LINE && !isSingleRun && !isBigMap) {
        ctx.setLineDash([4, 4]);
      } else {
        ctx.setLineDash([]);
      }

      ctx.beginPath();
      for (let i = 0; i < coords.length; i += 1) {
        const [x, y] = viewport.project(coords[i]);
        if (i === 0) {
          ctx.moveTo(x, y);
        } else {
          ctx.lineTo(x, y);
        }
      }
      ctx.stroke();
    }
  }, [geoData, size.height, size.width, viewState]);

  return (
    <div ref={containerRef} className={className} aria-hidden="true">
      <canvas
        ref={canvasRef}
        style={{ width: '100%', height: '100%', display: 'block' }}
      />
      {title && <span className={titleClassName}>{title}</span>}
    </div>
  );
};

export default RouteHeatmapCanvas;
