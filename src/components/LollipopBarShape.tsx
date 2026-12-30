import React from 'react';

export interface LollipopBarShapeProps {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  fill?: string;
  opacity?: number;
  className?: string;
  /** Stem thickness in px (default: 2.5px, within 2px–3px) */
  stemWidth?: number;
  /** Dot radius in px (default: 5.5px = 11px diameter, within 10px–12px) */
  dotRadius?: number;
  /** Relative opacity multiplier for the stem compared to the solid dot */
  stemOpacity?: number;
  /** Optional click handler forwarded by Recharts */
  onClick?: React.MouseEventHandler<SVGGElement>;
}

/**
 * Reusable Recharts custom <Bar shape={...} /> renderer for minimalist Lollipop / Dot Plot charts.
 * Preserves each bar's resolved fill color (including <Cell fill={...} />), tooltip hover, and click events.
 */
export const LollipopBarShape: React.FC<LollipopBarShapeProps> = ({
  x,
  y,
  width,
  height,
  fill = '#059669',
  opacity = 1,
  className,
  stemWidth = 2.5,
  dotRadius = 5.5,
  stemOpacity = 0.72,
  onClick,
}) => {
  if (
    typeof x !== 'number' ||
    typeof y !== 'number' ||
    typeof width !== 'number' ||
    typeof height !== 'number' ||
    Number.isNaN(x) ||
    Number.isNaN(y) ||
    Number.isNaN(width) ||
    Number.isNaN(height)
  ) {
    return null;
  }

  const cx = x + width / 2;
  const isNegative = height < 0;
  const absHeight = Math.abs(height);
  const stemTop = isNegative ? y + height : y;
  const dotCy = isNegative ? y + height : y;
  const resolvedOpacity = typeof opacity === 'number' && !Number.isNaN(opacity) ? opacity : 1;
  const effectiveStemOpacity = Math.min(1, Math.max(0.2, resolvedOpacity * stemOpacity));
  const hitWidth = Math.max(width, dotRadius * 2 + 4);
  const hitX = cx - hitWidth / 2;
  const hitTop = stemTop - dotRadius - 2;
  const hitHeight = absHeight + dotRadius * 2 + 4;

  return (
    <g className={className} onClick={onClick}>
      {/* Transparent hit area for easy hover tooltip & click interaction */}
      <rect
        x={hitX}
        y={hitTop}
        width={hitWidth}
        height={Math.max(hitHeight, dotRadius * 2 + 4)}
        fill="transparent"
      />

      {/* Thin rounded stem from baseline (0) to data point */}
      {absHeight > 0.5 && (
        <rect
          x={cx - stemWidth / 2}
          y={stemTop}
          width={stemWidth}
          height={absHeight}
          rx={stemWidth / 2}
          ry={stemWidth / 2}
          fill={fill}
          fillOpacity={effectiveStemOpacity}
        />
      )}

      {/* Solid dot with white border and subtle shadow */}
      <circle
        cx={cx}
        cy={dotCy}
        r={dotRadius}
        fill={fill}
        fillOpacity={resolvedOpacity}
        stroke="#FFFFFF"
        strokeWidth={2}
        style={{
          filter: 'drop-shadow(0 1.5px 2.5px rgba(15, 23, 42, 0.22))',
        }}
      />
    </g>
  );
};
