/** Circular percentage ring used by the tender trackers' list boxes and detail headers. */
export function ProgressRing({ pct, size = 40 }: { pct: number; size?: number }) {
  const stroke = 4;
  const r = size / 2 - stroke;
  const c = 2 * Math.PI * r;
  const offset = c * (1 - pct / 100);
  const mid = size / 2;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="shrink-0">
      <circle cx={mid} cy={mid} r={r} fill="none" stroke="#e5e7eb" strokeWidth={stroke} />
      <circle
        cx={mid}
        cy={mid}
        r={r}
        fill="none"
        stroke={pct >= 100 ? "#10b981" : "#f59e0b"}
        strokeWidth={stroke}
        strokeLinecap="round"
        strokeDasharray={c}
        strokeDashoffset={offset}
        transform={`rotate(-90 ${mid} ${mid})`}
      />
      <text x={mid} y={mid + 1} textAnchor="middle" dominantBaseline="middle" className="fill-gray-700 text-[9px] font-semibold">
        {pct}%
      </text>
    </svg>
  );
}
