interface Series {
  values: number[];
  color: string;
  label?: string;
  dashed?: boolean;
}

interface SparklineProps {
  series: Series[];
  width?: number;
  height?: number;
  ariaLabel?: string;
}

export function Sparkline({ series, width = 320, height = 80, ariaLabel = 'Trend chart' }: SparklineProps) {
  const all = series.flatMap((s) => s.values);
  const min = all.length ? Math.min(...all) : 0;
  const max = all.length ? Math.max(...all) : 1;
  const span = max - min || 1;
  const pad = 4;
  const toPoints = (values: number[]) => {
    if (values.length === 0) return '';
    if (values.length === 1) return `${pad},${height / 2}`;
    return values
      .map((v, i) => {
        const x = pad + (i / (values.length - 1)) * (width - pad * 2);
        const y = height - pad - ((v - min) / span) * (height - pad * 2);
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  };
  return (
    <svg
      className="sparkline"
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={ariaLabel}
      preserveAspectRatio="none"
    >
      {[0.25, 0.5, 0.75].map((f) => (
        <line
          key={f}
          x1={pad}
          x2={width - pad}
          y1={pad + f * (height - pad * 2)}
          y2={pad + f * (height - pad * 2)}
          className="spark-grid"
        />
      ))}
      {series.map((s, i) => (
        <polyline
          key={i}
          points={toPoints(s.values)}
          fill="none"
          stroke={s.color}
          strokeWidth={1.8}
          strokeDasharray={s.dashed ? '4 3' : undefined}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      ))}
    </svg>
  );
}
