import React, { useState } from 'react';
import { Activity, WifiOff } from 'lucide-react';

// Smooth cubic bezier path helper so the chart looks sleek and fluid
function buildSmoothPath(points) {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;

  let path = `M ${points[0].x} ${points[0].y}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i];
    const p1 = points[i + 1];
    const midX = (p0.x + p1.x) / 2;
    path += ` C ${midX} ${p0.y}, ${midX} ${p1.y}, ${p1.x} ${p1.y}`;
  }
  return path;
}

function getStatusColor(value, warningThreshold, dangerThreshold) {
  if (value >= dangerThreshold) return '#ef4444';
  if (value >= warningThreshold) return '#f59e0b';
  return '#22c55e';
}

export default function SensorChart({
  readings,
  warningThreshold,
  dangerThreshold,
  isConnected,
  height = 270,
  showLegend = true,
  timeframeLabel = '1m',
}) {
  const [hoverIndex, setHoverIndex] = useState(null);

  if (!isConnected) {
    return (
      <div className="state-panel" style={{ minHeight: height }}>
        <div className="state-icon">
          <WifiOff size={22} />
        </div>
        <h4 className="state-title">Sensor Stream Disconnected</h4>
        <p className="state-desc">
          ESP32 – Simulated Connection is currently offline. Reconnect in Demo Controls or the
          Testing Centre to resume simulated raw ADC readings.
        </p>
      </div>
    );
  }

  if (!readings || readings.length === 0) {
    return (
      <div className="state-panel" style={{ minHeight: height }}>
        <div className="state-icon">
          <Activity size={22} />
        </div>
        <h4 className="state-title">No Simulated Readings in {timeframeLabel} Window</h4>
        <p className="state-desc">
          Waiting for simulated raw ADC samples in this time range. Choose a wider filter (e.g.
          15m or 1h) or wait for the next reading.
        </p>
      </div>
    );
  }

  // Internal SVG coordinate space
  const viewWidth = 760;
  const viewHeight = height;
  const pad = { top: 24, right: 20, bottom: 36, left: 54 };
  const plotW = viewWidth - pad.left - pad.right;
  const plotH = viewHeight - pad.top - pad.bottom;
  const maxVal = 4095;

  const toY = (val) => pad.top + plotH - (Math.min(maxVal, Math.max(0, val)) / maxVal) * plotH;
  const toX = (idx) => {
    if (readings.length === 1) return pad.left + plotW / 2;
    return pad.left + (idx / (readings.length - 1)) * plotW;
  };

  const points = readings.map((item, idx) => ({
    ...item,
    x: toX(idx),
    y: toY(item.value),
  }));

  const linePath = buildSmoothPath(points);
  const areaPath =
    points.length > 1
      ? `${linePath} L ${points[points.length - 1].x} ${pad.top + plotH} L ${points[0].x} ${
          pad.top + plotH
        } Z`
      : '';

  const latest = readings[readings.length - 1];
  const strokeColor = getStatusColor(latest.value, warningThreshold, dangerThreshold);
  const warningY = toY(warningThreshold);
  const dangerY = toY(dangerThreshold);
  const yTicks = [0, 1024, 2048, 3072, 4095];

  // Show up to 5 evenly spaced x-axis timestamps
  const xTickStep = Math.max(1, Math.ceil(readings.length / 5));
  const activePoint = hoverIndex !== null && points[hoverIndex] ? points[hoverIndex] : null;
  const activeStatus = activePoint
    ? activePoint.value >= dangerThreshold
      ? 'danger'
      : activePoint.value >= warningThreshold
        ? 'warning'
        : 'normal'
    : 'normal';

  const handlePointerMove = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * viewWidth;
    let nearest = 0;
    let bestDist = Infinity;
    points.forEach((pt, idx) => {
      const dist = Math.abs(pt.x - relX);
      if (dist < bestDist) {
        bestDist = dist;
        nearest = idx;
      }
    });
    setHoverIndex(nearest);
  };

  const gradientId = `gasAreaGrad-${height}-${timeframeLabel}`;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div className="chart-shell" style={{ minHeight: height }}>
        <svg
          className="chart-svg"
          viewBox={`0 0 ${viewWidth} ${viewHeight}`}
          onMouseMove={handlePointerMove}
          onMouseLeave={() => setHoverIndex(null)}
          role="img"
          aria-label={`Simulated raw ADC sensor reading chart for ${timeframeLabel} window`}
        >
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={strokeColor} stopOpacity="0.3" />
              <stop offset="100%" stopColor={strokeColor} stopOpacity="0.01" />
            </linearGradient>
          </defs>

          {/* Subtle status zone bands for fast readability */}
          <rect
            x={pad.left}
            y={pad.top}
            width={plotW}
            height={Math.max(0, dangerY - pad.top)}
            fill="rgba(239, 68, 68, 0.045)"
          />
          <rect
            x={pad.left}
            y={dangerY}
            width={plotW}
            height={Math.max(0, warningY - dangerY)}
            fill="rgba(245, 158, 11, 0.04)"
          />
          <rect
            x={pad.left}
            y={warningY}
            width={plotW}
            height={Math.max(0, pad.top + plotH - warningY)}
            fill="rgba(34, 197, 94, 0.03)"
          />

          {/* Y-axis unit tag */}
          <text
            x={pad.left}
            y={12}
            fill="#64748b"
            fontSize="9.5"
            fontWeight="600"
            fontFamily="JetBrains Mono, monospace"
          >
            RAW ADC (0–4095) · SIMULATED (NOT PPM)
          </text>

          {/* Horizontal gridlines and Y-axis ADC labels */}
          {yTicks.map((tick) => {
            const y = toY(tick);
            return (
              <g key={tick}>
                <line
                  x1={pad.left}
                  y1={y}
                  x2={viewWidth - pad.right}
                  y2={y}
                  stroke="rgba(255,255,255,0.065)"
                  strokeWidth="1"
                />
                <text
                  x={pad.left - 10}
                  y={y + 4}
                  textAnchor="end"
                  fill="#64748b"
                  fontSize="11"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {tick}
                </text>
              </g>
            );
          })}

          {/* Danger threshold dashed line */}
          <line
            x1={pad.left}
            y1={dangerY}
            x2={viewWidth - pad.right}
            y2={dangerY}
            stroke="rgba(239, 68, 68, 0.68)"
            strokeWidth="1.4"
            strokeDasharray="6 4"
          />
          <text
            x={viewWidth - pad.right - 6}
            y={Math.max(pad.top + 11, dangerY - 6)}
            textAnchor="end"
            fill="#fca5a5"
            fontSize="10"
            fontWeight="600"
            fontFamily="JetBrains Mono, monospace"
          >
            DANGER {dangerThreshold} ADC
          </text>

          {/* Warning threshold dashed line */}
          <line
            x1={pad.left}
            y1={warningY}
            x2={viewWidth - pad.right}
            y2={warningY}
            stroke="rgba(245, 158, 11, 0.68)"
            strokeWidth="1.4"
            strokeDasharray="6 4"
          />
          <text
            x={viewWidth - pad.right - 6}
            y={Math.max(pad.top + 11, warningY - 6)}
            textAnchor="end"
            fill="#fde68a"
            fontSize="10"
            fontWeight="600"
            fontFamily="JetBrains Mono, monospace"
          >
            WARN {warningThreshold} ADC
          </text>

          {/* Area fill */}
          {areaPath && <path d={areaPath} fill={`url(#${gradientId})`} />}

          {/* Main sensor line */}
          <path
            d={linePath}
            fill="none"
            stroke={strokeColor}
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Subtle dots along points */}
          {points.map((pt, idx) => {
            const isLast = idx === points.length - 1;
            const isHover = idx === hoverIndex;
            if (!isLast && !isHover) return null;
            const color = getStatusColor(pt.value, warningThreshold, dangerThreshold);
            return (
              <g key={pt.id}>
                <circle cx={pt.x} cy={pt.y} r={isHover ? 9 : 7} fill={color} opacity="0.22" />
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r={isHover ? 4.5 : 4}
                  fill={color}
                  stroke="#070c18"
                  strokeWidth="2"
                />
              </g>
            );
          })}

          {/* Hover vertical guide line */}
          {activePoint && (
            <line
              x1={activePoint.x}
              y1={pad.top}
              x2={activePoint.x}
              y2={pad.top + plotH}
              stroke="rgba(255,255,255,0.22)"
              strokeWidth="1"
              strokeDasharray="3 3"
            />
          )}

          {/* X-axis timestamps */}
          {points.map((pt, idx) => {
            const showTick = idx % xTickStep === 0 || idx === points.length - 1;
            if (!showTick) return null;
            return (
              <text
                key={`x-${pt.id}`}
                x={pt.x}
                y={viewHeight - 10}
                textAnchor={
                  idx === 0 ? 'start' : idx === points.length - 1 ? 'end' : 'middle'
                }
                fill="#64748b"
                fontSize="10.5"
                fontFamily="JetBrains Mono, monospace"
              >
                {pt.timeLabel}
              </text>
            );
          })}
        </svg>

        {/* Floating hover tooltip */}
        {activePoint && (
          <div
            className="chart-tooltip"
            style={{
              left: `${Math.min(84, Math.max(16, (activePoint.x / viewWidth) * 100))}%`,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
              <span className="mono" style={{ fontWeight: 700, fontSize: 13.5, color: '#f8fafc' }}>
                {activePoint.value} ADC
              </span>
              <span className={`badge ${activeStatus}`} style={{ fontSize: 9.5, padding: '2px 6px' }}>
                {activeStatus}
              </span>
            </div>
            <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 4 }} className="mono">
              {Math.round((activePoint.value / 4095) * 100)}% of 12-bit scale · Not PPM
            </div>
            <div style={{ fontSize: 10.5, color: '#64748b', marginTop: 2 }} className="mono">
              {activePoint.timeLabel} · Simulated Data
            </div>
          </div>
        )}
      </div>

      {showLegend && (
        <div className="chart-legend">
          <span className="legend-item">
            <span className="legend-swatch" style={{ background: strokeColor }} />
            Simulated Raw ADC ({timeframeLabel})
          </span>
          <span className="legend-item" style={{ color: '#fbbf24' }}>
            <span className="legend-swatch dashed" />
            Warning ({warningThreshold} ADC · Demo)
          </span>
          <span className="legend-item" style={{ color: '#fca5a5' }}>
            <span className="legend-swatch dashed" />
            Danger ({dangerThreshold} ADC · Demo)
          </span>
        </div>
      )}
    </div>
  );
}
