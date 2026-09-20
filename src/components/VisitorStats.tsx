import React, { useEffect, useMemo, useState } from 'react';
import { VisitorStats as Stats, VisitorPoint, fetchVisitorStats } from '../data/visitors';

const RANGES = [7, 14, 30] as const;
type Range = (typeof RANGES)[number];

// Chart geometry, in viewBox units. The SVG scales to the window width.
const VB_WIDTH = 480;
const VB_HEIGHT = 190;
const PAD = { top: 14, right: 8, bottom: 26, left: 32 };
const PLOT_WIDTH = VB_WIDTH - PAD.left - PAD.right;
const PLOT_HEIGHT = VB_HEIGHT - PAD.top - PAD.bottom;

/** Round the axis maximum up to a friendly tick value. */
function niceMax(value: number): number {
  if (value <= 5) return 5;
  const magnitude = 10 ** Math.floor(Math.log10(value));
  return Math.ceil(value / (magnitude / 2)) * (magnitude / 2);
}

const shortDate = (iso: string) => {
  const [, month, day] = iso.split('-');
  return `${Number(month)}/${Number(day)}`;
};

const longDate = (iso: string) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });

const StatReadout: React.FC<{ label: string; value: number }> = ({ label, value }) => (
  <div className="xp-stat-readout">
    <div className="xp-stat-readout-label">{label}</div>
    <div className="xp-stat-readout-value">{value.toLocaleString()}</div>
  </div>
);

const VisitorChart: React.FC<{ points: VisitorPoint[] }> = ({ points }) => {
  const [hovered, setHovered] = useState<number | null>(null);

  const max = useMemo(() => niceMax(Math.max(1, ...points.map(p => p.count))), [points]);
  const ticks = useMemo(() => [0, 0.25, 0.5, 0.75, 1].map(t => Math.round(max * t)), [max]);

  const slot = PLOT_WIDTH / Math.max(1, points.length);
  // 2px of surface between neighbouring bars, per the mark spec.
  const barWidth = Math.max(3, slot - 2);
  const peakIndex = points.reduce((best, p, i) => (p.count > points[best].count ? i : best), 0);

  // Label roughly 5 dates so the axis never collides with itself.
  const labelEvery = Math.max(1, Math.ceil(points.length / 5));

  const hoveredPoint = hovered !== null ? points[hovered] : null;
  const hoveredLeftPct =
    hovered !== null ? ((PAD.left + hovered * slot + slot / 2) / VB_WIDTH) * 100 : 0;

  const summary = `Visitors per day over ${points.length} days. Peak ${
    points[peakIndex]?.count ?? 0
  } on ${points[peakIndex]?.date ?? 'n/a'}.`;

  return (
    <div className="xp-chart-frame">
      <svg
        viewBox={`0 0 ${VB_WIDTH} ${VB_HEIGHT}`}
        width="100%"
        role="img"
        aria-label={summary}
        style={{ display: 'block' }}
        onMouseLeave={() => setHovered(null)}
      >
        <title>{summary}</title>
        <defs>
          <linearGradient id="xpBar" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#5aa9ee" />
            <stop offset="100%" stopColor="#1c58a8" />
          </linearGradient>
          <linearGradient id="xpBarHot" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#ffd25a" />
            <stop offset="100%" stopColor="#e08c12" />
          </linearGradient>
        </defs>

        {/* Recessive gridlines + y-axis labels */}
        {ticks.map(tick => {
          const y = PAD.top + PLOT_HEIGHT - (tick / max) * PLOT_HEIGHT;
          return (
            <g key={tick}>
              <line
                x1={PAD.left}
                x2={PAD.left + PLOT_WIDTH}
                y1={y}
                y2={y}
                stroke={tick === 0 ? '#9a968a' : '#e3e1d6'}
                strokeWidth="1"
              />
              <text x={PAD.left - 5} y={y + 3} textAnchor="end" className="xp-chart-axis-text">
                {tick}
              </text>
            </g>
          );
        })}

        {points.map((point, index) => {
          const height = (point.count / max) * PLOT_HEIGHT;
          const x = PAD.left + index * slot + (slot - barWidth) / 2;
          const y = PAD.top + PLOT_HEIGHT - height;
          const isHot = hovered === index;
          return (
            <g key={point.date}>
              {/* Invisible hit target — easier to hover than a thin bar */}
              <rect
                x={PAD.left + index * slot}
                y={PAD.top}
                width={slot}
                height={PLOT_HEIGHT}
                fill="transparent"
                onMouseEnter={() => setHovered(index)}
              />
              <rect
                x={x}
                y={y}
                width={barWidth}
                height={Math.max(1, height)}
                rx={Math.min(2, barWidth / 2)}
                fill={isHot ? 'url(#xpBarHot)' : 'url(#xpBar)'}
                pointerEvents="none"
              />
              {index % labelEvery === 0 && (
                <text
                  x={PAD.left + index * slot + slot / 2}
                  y={VB_HEIGHT - 9}
                  textAnchor="middle"
                  className="xp-chart-axis-text"
                >
                  {shortDate(point.date)}
                </text>
              )}
              {/* One selective direct label, on the peak */}
              {index === peakIndex && !isHot && (
                <text
                  x={PAD.left + index * slot + slot / 2}
                  y={y - 4}
                  textAnchor="middle"
                  className="xp-chart-peak-text"
                >
                  {point.count}
                </text>
              )}
            </g>
          );
        })}
      </svg>

      {hoveredPoint && (
        <div
          className="xp-tooltip"
          style={{ left: `${hoveredLeftPct}%`, transform: 'translate(-50%, -100%)' }}
        >
          <strong>{hoveredPoint.count}</strong> visitor{hoveredPoint.count === 1 ? '' : 's'}
          <br />
          {longDate(hoveredPoint.date)}
        </div>
      )}
    </div>
  );
};

export const VisitorStatsPanel: React.FC = () => {
  const [stats, setStats] = useState<Stats | null>(null);
  const [range, setRange] = useState<Range>(14);
  const [showTable, setShowTable] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetchVisitorStats().then(result => {
      if (!cancelled) setStats(result);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  if (!stats) {
    return <div style={{ fontSize: 13, color: '#666', padding: 8 }}>reading counter...</div>;
  }

  const points = stats.series.slice(-range);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ display: 'flex', gap: 8 }}>
        <StatReadout label="visits all time" value={stats.total} />
        <StatReadout label="today" value={stats.today} />
      </div>

      <fieldset className="xp-chart-fieldset">
        <legend>visitors per day</legend>

        <div className="xp-range-row">
          {RANGES.map(days => (
            <button
              key={days}
              type="button"
              className={`xp-range-btn${range === days ? ' xp-range-btn-active' : ''}`}
              onClick={() => setRange(days)}
            >
              {days}d
            </button>
          ))}
          <button
            type="button"
            className="xp-range-btn"
            style={{ marginLeft: 'auto' }}
            onClick={() => setShowTable(t => !t)}
          >
            {showTable ? 'chart' : 'table'}
          </button>
        </div>

        {showTable ? (
          <div className="xp-stat-table-wrap">
            <table className="xp-stat-table">
              <thead>
                <tr>
                  <th>date</th>
                  <th>visitors</th>
                </tr>
              </thead>
              <tbody>
                {[...points].reverse().map(point => (
                  <tr key={point.date}>
                    <td>{point.date}</td>
                    <td>{point.count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <VisitorChart points={points} />
        )}
      </fieldset>

      {stats.isSample && (
        <p style={{ fontSize: 11, color: '#777', margin: 0 }}>
          showing sample data - the live counter is not wired up yet.
        </p>
      )}
    </div>
  );
};
