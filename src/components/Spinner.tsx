/** The order bricks land in, row by row from the bottom — the delay of each, in seconds. */
const BRICK_DELAYS = [0, 0.15, 0.3, 0.45, 0.6, 0.75, 0.9, 1.05, 1.2];

/**
 * The loader's styles, shipped with the component rather than globals.css so it is self-contained.
 * React hoists a `<style>` with `href` + `precedence` into the head once, however many loaders
 * are on screen.
 *
 * Nine bricks drop in one by one and build a wall, bottom row first; then the wall clears and
 * starts again. The grid is turned over so the first bricks land at the bottom.
 */
const BRICK_CSS = `
.ht-bricks{display:inline-grid;grid-template-columns:repeat(3,1fr);transform:rotate(180deg);flex-shrink:0;vertical-align:middle}
.ht-bricks>i{display:block;background:currentColor;opacity:0;animation:ht-brick 2.4s ease-out infinite}
@keyframes ht-brick{0%{opacity:0;transform:translateY(-140%)}8%,70%{opacity:1;transform:none}85%,100%{opacity:0;transform:none}}
@keyframes ht-brick-calm{0%,100%{opacity:.35}50%{opacity:1}}
@media (prefers-reduced-motion:reduce){.ht-bricks>i{animation:ht-brick-calm 3s ease-in-out infinite}}
`;

/**
 * The app's loader: a small wall built brick by brick.
 *
 * Same props as the old spinning ring, so every existing `<Spinner size className>` keeps working.
 * `size` is the wall's width; the bricks take `currentColor`, so `className="text-white"` inside a
 * button or `text-brand-accent` on a page colour it.
 */
export function Spinner({ size = 20, className = "" }: { size?: number; className?: string }) {
  const gap = Math.max(1, Math.round(size / 14));
  const brickW = Math.max(2, (size - gap * 2) / 3);
  const brickH = Math.max(1.5, brickW * 0.55);
  const radius = Math.max(0.5, brickW * 0.12);
  return (
    <>
      <style href="ht-bricks" precedence="default">
        {BRICK_CSS}
      </style>
      {/* Drawn only where a whole area is loading; CSS decides (see SiteLoader). */}
      <SiteLoader className="ht-site-in-block" />
      <span
        role="status"
        aria-label="Loading"
        className={`ht-bricks ${className}`}
        style={{ width: size, gap, height: brickH * 3 + gap * 2 }}
      >
        {BRICK_DELAYS.map((d) => (
          <i key={d} style={{ height: brickH, borderRadius: radius, animationDelay: `${d}s` }} />
        ))}
      </span>
    </>
  );
}

/**
 * The big loader: a tower crane lifts blocks onto a building that goes up floor by floor.
 *
 * Any `<Spinner>` centred in a large empty area ("Loading equipment…") shows this in place of its
 * bricks, so every screen that waits for data gets it without being changed. The rules are here with
 * the drawing: a tall, centred box is the sign that a whole area is waiting.
 */
const BLOCK = ":is(.py-10,.py-12,.py-14,.py-16,.py-20,.py-24,.h-64,.h-full,.h-screen).justify-center";
const SITE_CSS = `
.ht-site{display:inline-block;flex-shrink:0;overflow:visible}
.ht-site-in-block{display:none}
${BLOCK}:has(>.ht-bricks){flex-direction:column;gap:14px}
${BLOCK}>.ht-bricks{display:none}
${BLOCK}>.ht-site-in-block{display:block}
.ht-floor{opacity:0;animation:ht-floor 4.8s cubic-bezier(.2,.9,.3,1.2) infinite;transform-box:fill-box;transform-origin:bottom}
@keyframes ht-floor{0%{opacity:0;transform:translateY(-14px)}7%,84%{opacity:1;transform:none}94%,100%{opacity:0;transform:none}}
.ht-win{animation:ht-win 4.8s linear infinite}
@keyframes ht-win{0%,52%{opacity:.25}60%,84%{opacity:1}94%,100%{opacity:.25}}
.ht-trolley{animation:ht-trolley 1.2s ease-in-out infinite alternate}
@keyframes ht-trolley{from{transform:translateX(0)}to{transform:translateX(-20px)}}
.ht-load{animation:ht-load 1.2s ease-in-out infinite alternate;transform-box:fill-box;transform-origin:top}
@keyframes ht-load{from{transform:rotate(5deg)}to{transform:rotate(-5deg)}}
@media (prefers-reduced-motion:reduce){.ht-floor{animation:none;opacity:1}.ht-win,.ht-trolley,.ht-load{animation:none}}
`;

export function SiteLoader({ width = 112, className = "" }: { width?: number; className?: string }) {
  const floors = [0, 1, 2, 3];
  return (
    <>
      <style href="ht-site" precedence="default">
        {SITE_CSS}
      </style>
      <svg viewBox="0 0 120 92" width={width} aria-hidden className={`ht-site ${className}`} fill="none">
        <path d="M4 88H116" stroke="#cbd5e1" strokeWidth="2.5" strokeLinecap="round" />
        {floors.map((f) => (
          <g key={f} className="ht-floor" style={{ animationDelay: `${f * 0.6}s` }}>
            <rect x="20" y={72 - f * 15} width="42" height="14" rx="1.5" fill={f % 2 ? "#0e7490" : "#0891b2"} />
            {[26, 38, 50].map((x) => (
              <rect key={x} x={x} y={76 - f * 15} width="6" height="6" rx="1" fill="#fde68a" className="ht-win" style={{ animationDelay: `${(x % 3) * 0.1}s` }} />
            ))}
          </g>
        ))}
        <g stroke="#f59e0b" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M90 88V12M97 88V12M90 78l7-10-7-10 7-10-7-10 7-10-7-10" />
          <path d="M34 12H112M93.5 3 40 12M93.5 3 110 12M93.5 3v9" />
        </g>
        <rect x="104" y="12" width="8" height="8" rx="1" fill="#475569" />
        <g className="ht-trolley">
          <g className="ht-load">
            <path d="M64 13v9" stroke="#475569" strokeWidth="1.5" />
            <rect x="57" y="22" width="14" height="5" rx="1" fill="#22d3ee" />
          </g>
        </g>
      </svg>
    </>
  );
}

/** Full-height centered loader, used while a page is deciding whether the user is signed in. */
export function PageLoader({ label = "Loading…" }: { label?: string }) {
  return (
    <div role="status" aria-label="Loading" className="flex h-screen w-full flex-col items-center justify-center gap-5 bg-background">
      <SiteLoader width={168} />
      <span className="text-sm font-medium text-gray-500">{label}</span>
      <span aria-hidden className="ht-bar h-1 w-40 overflow-hidden rounded-full bg-slate-200" />
    </div>
  );
}
