import { formatPrice } from "../../lib/cart"
import type { Stats } from "../../lib/api"

/** Dependency-free SVG bar chart of revenue per day. */
export function SalesChart({ data }: { data: Stats["sales_by_day"] }) {
  const W = 640
  const H = 220
  const pad = { top: 12, right: 8, bottom: 28, left: 8 }
  const max = Math.max(...data.map((d) => d.revenue), 1)
  const slot = (W - pad.left - pad.right) / data.length
  const barW = Math.max(slot * 0.62, 4)

  if (data.every((d) => d.revenue === 0)) {
    return <p className="a-empty">No sales in the last {data.length} days.</p>
  }

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className="chart"
      role="img"
      aria-label="Revenue per day"
    >
      {[0.25, 0.5, 0.75, 1].map((t) => (
        <line
          key={t}
          x1={pad.left}
          x2={W - pad.right}
          y1={pad.top + (H - pad.top - pad.bottom) * (1 - t)}
          y2={pad.top + (H - pad.top - pad.bottom) * (1 - t)}
          className="chart__grid"
        />
      ))}
      {data.map((d, i) => {
        const h = ((H - pad.top - pad.bottom) * d.revenue) / max
        const x = pad.left + i * slot + (slot - barW) / 2
        const y = H - pad.bottom - h
        return (
          <g key={d.date}>
            <rect
              x={x}
              y={y}
              width={barW}
              height={Math.max(h, d.revenue ? 2 : 0)}
              rx={3}
              className="chart__bar"
            >
              <title>{`${d.date}: ${formatPrice(d.revenue)} from ${d.orders} order${d.orders === 1 ? "" : "s"}`}</title>
            </rect>
            {(i % 2 === 0 || data.length < 8) && (
              <text
                x={x + barW / 2}
                y={H - 8}
                textAnchor="middle"
                className="chart__label"
              >
                {d.date.slice(5)}
              </text>
            )}
          </g>
        )
      })}
    </svg>
  )
}
