import { useEffect, useRef, useState } from "react";
import { fClock, fTime } from "../utils/format";

export interface Point {
  t: number;
  v: number;
}

const PAD = { top: 12, right: 8, bottom: 22, left: 44 };

/** Round a maximum up to 1, 2 or 5 × 10^n so the axis reads cleanly. */
function niceMax(max: number): number {
  if (max <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(max));
  const f = max / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p;
}

/**
 * Single-series time line with a crosshair tooltip. One series, so no legend;
 * a hidden table gives screen readers the values.
 */
export function LineChart(props: {
  points: Point[];
  label: string;
  format: (v: number) => string;
  height?: number;
}) {
  const { points, format } = props;
  const height = props.height ?? 200;
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(600);
  const [hover, setHover] = useState<number | null>(null);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Same wrapper in both states, so the size observer keeps its element.
  if (points.length < 2) {
    return (
      <div class="chart" ref={box} style={{ height }}>
        <p class="muted" style={{ margin: 0 }}>
          Not enough data yet. A point is added every history interval.
        </p>
      </div>
    );
  }

  const w = Math.max(width - PAD.left - PAD.right, 10);
  const h = height - PAD.top - PAD.bottom;
  const max = niceMax(Math.max(...points.map((p) => p.v)));
  const t0 = points[0].t;
  const span = Math.max(points[points.length - 1].t - t0, 1);
  const x = (t: number) => PAD.left + ((t - t0) / span) * w;
  const y = (v: number) => PAD.top + h - (v / max) * h;
  const line = points
    .map((p, i) => `${i ? "L" : "M"}${x(p.t)},${y(p.v)}`)
    .join("");
  const area = `${line}L${x(points[points.length - 1].t)},${PAD.top + h}L${PAD.left},${PAD.top + h}Z`;
  const ticks = [0, max / 2, max];
  const xTicks = [0, 0.25, 0.5, 0.75, 1].map((f) => t0 + f * span);
  // Under ten minutes, HH:MM labels would repeat; add seconds.
  const tickLabel = span < 600_000 ? fTime : fClock;

  const onMove = (e: PointerEvent) => {
    const rect = (e.currentTarget as SVGElement).getBoundingClientRect();
    const t = t0 + ((e.clientX - rect.left - PAD.left) / w) * span;
    let best = 0;
    points.forEach((p, i) => {
      if (Math.abs(p.t - t) < Math.abs(points[best].t - t)) best = i;
    });
    setHover(best);
  };
  const hp = hover !== null ? points[hover] : null;

  return (
    <div class="chart" ref={box}>
      <svg
        height={height}
        role="img"
        aria-label={`${props.label} chart`}
        onPointerMove={onMove}
        onPointerLeave={() => setHover(null)}
      >
        {ticks.map((v) => (
          <g key={v}>
            <line
              class="grid-line"
              x1={PAD.left}
              x2={PAD.left + w}
              y1={y(v)}
              y2={y(v)}
            />
            <text class="axis" x={PAD.left - 8} y={y(v) + 4} text-anchor="end">
              {format(v)}
            </text>
          </g>
        ))}
        {xTicks.map((t, i) => (
          <text
            key={t}
            class="axis"
            x={x(t)}
            y={height - 4}
            text-anchor={i === 0 ? "start" : i === 4 ? "end" : "middle"}
          >
            {tickLabel(t)}
          </text>
        ))}
        <path class="area" d={area} />
        <path class="line" d={line} />
        {hp && (
          <>
            <line
              class="cross"
              x1={x(hp.t)}
              x2={x(hp.t)}
              y1={PAD.top}
              y2={PAD.top + h}
            />
            <circle class="point" cx={x(hp.t)} cy={y(hp.v)} r={4} />
          </>
        )}
        {/* Full-size hit area so hovering anywhere in the plot works */}
        <rect
          x={PAD.left}
          y={PAD.top}
          width={w}
          height={h}
          fill="transparent"
        />
      </svg>
      {hp && (
        <div
          class="tooltip"
          style={{ left: Math.min(Math.max(x(hp.t), 80), width - 80) }}
        >
          {fTime(hp.t)} · {format(hp.v)}
        </div>
      )}
      <div class="sr-only">
        <table>
          <caption>{props.label}</caption>
          <tbody>
            {points.map((p) => (
              <tr key={p.t}>
                <th>{fClock(p.t)}</th>
                <td>{format(p.v)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
