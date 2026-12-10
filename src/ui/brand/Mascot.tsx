import { BRAND } from '../../brand';

export type MascotState = 'idle' | 'scanning' | 'detecting' | 'eating' | 'thinking' | 'success' | 'error';

interface Props {
  state?: MascotState;
  /** Size in CSS pixels. Pixel art stays crisp at multiples of 16. */
  size?: number;
  className?: string;
  /** Mascot is decorative by default; give a label only where it conveys status. */
  label?: string;
}

/**
 * BYTE: an original pixel-art chomper. A round yellow body seen from the
 * front, two eyes, and a wide mouth with teeth that eats black redaction bars.
 *
 * Drawn as an SVG pixel grid (16 x 16) so it is crisp at any size, themeable
 * with CSS, and needs no animation library. Every animation is plain CSS and
 * is switched off for people who prefer reduced motion.
 */
const GRID = 16;

// Body: a pixel circle.
const BODY: [number, number][] = [];
for (let y = 0; y < GRID; y++) {
  for (let x = 0; x < GRID; x++) {
    if ((x - 7.5) ** 2 + (y - 7.5) ** 2 <= 7.7 ** 2) BODY.push([x, y]);
  }
}

export function Mascot({ state = 'idle', size = 64, className = '', label }: Props) {
  const mouthOpen = state === 'eating' || state === 'detecting' || state === 'success';
  const body = state === 'error' ? '#c9b24a' : 'var(--color-byte)';
  const dark = '#14120a';
  return (
    <svg
      viewBox="-2 -2 20 20"
      width={size}
      height={size}
      shapeRendering="crispEdges"
      className={[state === 'idle' || state === 'success' ? 'anim-bob' : '', className].join(' ')}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      data-mascot-state={state}
    >
      {/* Shadow pixels for depth. */}
      {BODY.map(([x, y]) => (
        <rect key={`s${x}-${y}`} x={x + 0.6} y={y + 0.6} width={1} height={1} fill="rgb(0 0 0 / 0.35)" />
      ))}
      {BODY.map(([x, y]) => (
        <rect key={`b${x}-${y}`} x={x} y={y} width={1} height={1} fill={body} />
      ))}
      {/* Highlight. */}
      <rect x={3} y={2} width={2} height={1} fill="#fff6b8" />
      <rect x={2} y={3} width={1} height={2} fill="#fff6b8" />

      {/* Eyes. */}
      <g className={state === 'scanning' ? 'anim-look' : ''}>
        {state === 'error' ? (
          <>
            <rect x={4} y={5} width={3} height={1} fill={dark} />
            <rect x={9} y={5} width={3} height={1} fill={dark} />
          </>
        ) : state === 'success' ? (
          <>
            <rect x={4} y={5} width={1} height={1} fill={dark} />
            <rect x={5} y={4} width={1} height={1} fill={dark} />
            <rect x={6} y={5} width={1} height={1} fill={dark} />
            <rect x={9} y={5} width={1} height={1} fill={dark} />
            <rect x={10} y={4} width={1} height={1} fill={dark} />
            <rect x={11} y={5} width={1} height={1} fill={dark} />
          </>
        ) : (
          <g className={state === 'idle' ? 'anim-blink' : ''}>
            <rect x={4} y={state === 'detecting' ? 3 : 4} width={2} height={state === 'detecting' ? 3 : 2} fill={dark} />
            <rect x={10} y={state === 'detecting' ? 3 : 4} width={2} height={state === 'detecting' ? 3 : 2} fill={dark} />
            <rect x={5} y={4} width={1} height={1} fill="#fff" />
            <rect x={11} y={4} width={1} height={1} fill="#fff" />
          </g>
        )}
      </g>

      {/* Mouth: a wide front-facing chomper with teeth. */}
      <g className={state === 'eating' ? 'anim-chomp' : ''}>
        {mouthOpen ? (
          <>
            <rect x={3} y={9} width={10} height={4} fill={dark} />
            {[3, 5, 7, 9, 11].map((x) => (
              <rect key={`t${x}`} x={x + 0.5} y={9} width={1} height={1} fill="#fff" />
            ))}
            {[4, 6, 8, 10].map((x) => (
              <rect key={`u${x}`} x={x + 0.5} y={12} width={1} height={1} fill="#fff" />
            ))}
            {state === 'success' && <rect x={5} y={11} width={6} height={1} fill="var(--color-pink)" />}
          </>
        ) : state === 'error' ? (
          <rect x={5} y={11} width={6} height={1} fill={dark} />
        ) : (
          <>
            <rect x={3} y={10} width={10} height={2} fill={dark} />
            {[4, 7, 10].map((x) => (
              <rect key={`c${x}`} x={x} y={10} width={1} height={1} fill="#fff" />
            ))}
          </>
        )}
      </g>

      {/* State extras. */}
      {state === 'scanning' && <rect className="anim-scanline" x={-1} y={0} width={18} height={0.6} fill="var(--color-cyan)" />}
      {state === 'thinking' && (
        <g className="anim-dots">
          <rect x={13} y={-1} width={1} height={1} fill="var(--color-cyan)" />
          <rect x={15} y={-2} width={1} height={1} fill="var(--color-cyan)" />
          <rect x={17} y={-3} width={1} height={1} fill="var(--color-cyan)" />
        </g>
      )}
      {state === 'detecting' && <rect x={15} y={0} width={1} height={3} fill="var(--color-cyan)" />}
      {state === 'success' && (
        <>
          <rect x={15} y={1} width={1} height={1} fill="var(--color-ok)" />
          <rect x={-1} y={3} width={1} height={1} fill="var(--color-ok)" />
        </>
      )}
      <title>{label ?? BRAND.mascotName}</title>
    </svg>
  );
}

/**
 * BYTE eating a stream of black bars, for the home page. Purely decorative:
 * it shows the idea ("we eat what you don't want to share"), not any work.
 */
export function MascotEatingBars({ size = 96 }: { size?: number }) {
  return (
    <div className="relative flex items-center" aria-hidden style={{ height: size }}>
      <Mascot state="eating" size={size} />
      <div className="relative ml-1 h-4 w-28 overflow-hidden">
        <div className="anim-feed absolute inset-y-0 left-0 flex items-center gap-2">
          {[28, 16, 22, 12, 24].map((w, i) => (
            <span key={i} className="block h-3 bg-black ring-1 ring-white/20" style={{ width: w }} />
          ))}
        </div>
      </div>
    </div>
  );
}
