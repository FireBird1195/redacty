/**
 * Drawings for the landing page, in the case-file palette. Each one makes a
 * single point a non-technical reader can see at a glance; the same point is
 * always said in words next to it, so the drawings are hidden from screen
 * readers.
 */

const INK = '#1d1a17';
const CREAM = '#f8f4ea';
const LINE = '#cfc5b3';
const RED = '#b3261e';
const TEAL = '#1f6b66';
const HL = '#f6d84a';

/** A page with grey lines of "text". Children draw on top. */
function Page({ x = 0, y = 0, w = 150, h = 190, children }: { x?: number; y?: number; w?: number; h?: number; children?: React.ReactNode }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <rect x="0" y="0" width={w} height={h} rx="4" fill={CREAM} stroke={INK} strokeWidth="2" />
      <rect x="16" y="18" width={w * 0.45} height="8" rx="1" fill={INK} />
      {[40, 54].map((ly) => (
        <rect key={ly} x="16" y={ly} width={w - 32} height="5" rx="1" fill={LINE} />
      ))}
      {[104, 118, 132, 146, 160].map((ly, i) => (
        <rect key={ly} x="16" y={ly} width={(w - 32) * (i % 2 ? 0.75 : 0.95)} height="5" rx="1" fill={LINE} />
      ))}
      {children}
    </g>
  );
}

/** Most tools: the black box is a lid. Lift it and the number is still there. */
export function FakeBoxDrawing({ className = '' }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 240 220" className={className}>
      <Page x={20} y={20}>
        <text x="16" y="84" fontFamily="Courier Prime, monospace" fontSize="11" fill={INK}>
          PAN
        </text>
        <text x="46" y="84" fontFamily="Courier Prime, monospace" fontSize="13" fontWeight="700" fill={RED}>
          ABCPT1234Q
        </text>
        {/* Where the box used to be */}
        <rect x="42" y="70" width="94" height="20" fill="none" stroke={INK} strokeDasharray="3 3" />
      </Page>
      {/* The lifted box */}
      <g className="lift-box" style={{ transform: 'translate(150px, 28px) rotate(14deg)' }}>
        <rect x="0" y="0" width="94" height="20" fill="#000" />
        <rect x="0" y="20" width="94" height="4" fill="#000" opacity="0.15" />
      </g>
      <path d="M128 92 C 140 78, 148 66, 158 56" fill="none" stroke={RED} strokeWidth="2.5" strokeLinecap="round" markerEnd="url(#arrow-red)" />
      <defs>
        <marker id="arrow-red" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
          <path d="M0 0 L10 5 L0 10 z" fill={RED} />
        </marker>
      </defs>
    </svg>
  );
}

/** Redacty: the black is part of the picture. Copying gives nothing back. */
export function RealBoxDrawing({ className = '' }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 240 220" className={className}>
      <Page x={20} y={20}>
        <text x="16" y="84" fontFamily="Courier Prime, monospace" fontSize="11" fill={INK}>
          PAN
        </text>
        <rect x="42" y="70" width="94" height="20" fill="#000" />
      </Page>
      {/* "Copy" bubble that comes back empty */}
      <g transform="translate(132 112)">
        <rect x="0" y="0" width="96" height="46" rx="8" fill="#fff" stroke={INK} strokeWidth="2" />
        <text x="12" y="19" fontFamily="Courier Prime, monospace" fontSize="10" fill="#5b5348">
          COPIED TEXT
        </text>
        <text x="12" y="36" fontFamily="Inter Tight, sans-serif" fontSize="13" fontStyle="italic" fill={INK}>
          (nothing)
        </text>
      </g>
      <circle cx="200" cy="44" r="20" fill={TEAL} />
      <path d="M190 44 l7 7 l13 -15" fill="none" stroke={CREAM} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function Laptop({ x, y, children }: { x: number; y: number; children?: React.ReactNode }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <rect x="0" y="0" width="110" height="72" rx="6" fill={CREAM} stroke={INK} strokeWidth="2.5" />
      <path d="M-12 80 h134 l-8 10 h-118 z" fill={INK} />
      {children}
    </g>
  );
}

function Cloud({ x, y, crossed = false }: { x: number; y: number; crossed?: boolean }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <path
        d="M24 60 a22 22 0 0 1 4-43 a30 30 0 0 1 56 6 a20 20 0 0 1 8 37 z"
        fill={crossed ? 'none' : '#e9e2d4'}
        stroke={crossed ? '#8f8678' : INK}
        strokeWidth="2.5"
        strokeDasharray={crossed ? '5 5' : undefined}
      />
      {crossed && <path d="M10 6 L100 66 M100 6 L10 66" stroke={RED} strokeWidth="4" strokeLinecap="round" />}
    </g>
  );
}

function MiniDoc({ x, y, s = 1 }: { x: number; y: number; s?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <rect x="0" y="0" width="26" height="34" rx="2" fill="#fff" stroke={INK} strokeWidth="2" />
      <rect x="5" y="8" width="16" height="3" fill={LINE} />
      <rect x="5" y="15" width="12" height="3" fill="#000" />
      <rect x="5" y="22" width="16" height="3" fill={LINE} />
    </g>
  );
}

/** Other sites: your file travels to their computer. */
export function UploadFlowDrawing({ className = '' }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 340 130" className={className}>
      <Laptop x={14} y={22}>
        <MiniDoc x={42} y={18} />
      </Laptop>
      <path d="M140 66 H 214" stroke={RED} strokeWidth="3" strokeDasharray="7 6" fill="none" markerEnd="url(#arrow-up)" />
      <MiniDoc x={162} y={34} s={0.75} />
      <Cloud x={222} y={30} />
      <text x="276" y="82" textAnchor="middle" fontFamily="Inter Tight, sans-serif" fontSize="30" fontWeight="800" fill={RED}>
        ?
      </text>
      <defs>
        <marker id="arrow-up" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="5" markerHeight="5" orient="auto">
          <path d="M0 0 L10 5 L0 10 z" fill={RED} />
        </marker>
      </defs>
    </svg>
  );
}

/** Redacty: the file goes round inside your own computer and nowhere else. */
export function LocalFlowDrawing({ className = '' }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 340 130" className={className}>
      <Laptop x={14} y={22}>
        {/* A smaller page inside a ring centred on the screen, with room
            between them, so it still reads at phone size. */}
        <MiniDoc x={45.9} y={24.1} s={0.7} />
        <path d="M34.2 48 A24 24 0 1 1 50.8 59.6" fill="none" stroke={TEAL} strokeWidth="2.5" strokeLinecap="round" markerEnd="url(#arrow-teal)" />
      </Laptop>
      {/* The same route as the other drawing, stopped before it leaves. */}
      <path d="M140 66 H 196" stroke="#8f8678" strokeWidth="3" strokeDasharray="7 6" fill="none" />
      <path d="M204 54 V 78" stroke={RED} strokeWidth="4" strokeLinecap="round" />
      <Cloud x={222} y={30} crossed />
      <defs>
        <marker id="arrow-teal" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="5" markerHeight="5" orient="auto">
          <path d="M0 0 L10 5 L0 10 z" fill={TEAL} />
        </marker>
      </defs>
    </svg>
  );
}

/** Step 1: a document going into the browser window. */
export function StepOpenDrawing({ className = '' }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 160 120" className={className}>
      <rect x="10" y="30" width="140" height="84" rx="6" fill={CREAM} stroke={INK} strokeWidth="2.5" />
      <path d="M10 46 H150" stroke={INK} strokeWidth="2" />
      {[22, 32, 42].map((cx) => (
        <circle key={cx} cx={cx} cy="38" r="3" fill={INK} />
      ))}
      <rect x="40" y="58" width="80" height="44" rx="4" fill="none" stroke={INK} strokeWidth="2" strokeDasharray="5 4" />
      {/* Any document: a page with a folded corner, not a particular format. */}
      <g transform="translate(66 4)">
        <path d="M2 0 H20 L28 8 V34 a2 2 0 0 1 -2 2 H2 a2 2 0 0 1 -2 -2 V2 a2 2 0 0 1 2 -2 z" fill="#fff" stroke={INK} strokeWidth="2" strokeLinejoin="round" />
        <path d="M20 0 V8 H28" fill="none" stroke={INK} strokeWidth="2" strokeLinejoin="round" />
        <rect x="6" y="14" width="14" height="3" fill="#cfc5b3" />
        <rect x="6" y="20" width="10" height="4" fill={INK} />
        <rect x="6" y="27" width="16" height="3" fill="#cfc5b3" />
      </g>
      <path d="M80 46 V 72" stroke={INK} strokeWidth="2.5" markerEnd="url(#arrow-ink)" />
      <defs>
        <marker id="arrow-ink" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="5" markerHeight="5" orient="auto">
          <path d="M0 0 L10 5 L0 10 z" fill={INK} />
        </marker>
      </defs>
    </svg>
  );
}

/** Step 2: suggestions in yellow; one tap turns one black. */
export function StepTapDrawing({ className = '' }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 160 120" className={className}>
      <rect x="30" y="6" width="100" height="110" rx="4" fill={CREAM} stroke={INK} strokeWidth="2.5" />
      <rect x="42" y="18" width="44" height="6" fill={INK} />
      <rect x="42" y="36" width="20" height="5" fill={LINE} />
      <rect x="66" y="33" width="52" height="11" fill={HL} stroke="#9a7a00" strokeDasharray="3 2" />
      <rect x="42" y="56" width="20" height="5" fill={LINE} />
      <rect className="tap-target" x="66" y="53" width="44" height="11" fill="#000" stroke="#9a7a00" strokeDasharray="3 2" />
      <rect x="42" y="76" width="20" height="5" fill={LINE} />
      <rect x="66" y="73" width="48" height="11" fill={HL} stroke="#9a7a00" strokeDasharray="3 2" />
      <rect x="42" y="96" width="70" height="5" fill={LINE} />
      {/* A pointing hand */}
      <g className="tap-hand" transform="translate(96 58)">
        <path
          d="M8 2 a4 4 0 0 1 8 0 v16 l3-1 a4 4 0 0 1 4 1 l4 -1 a4 4 0 0 1 4 2 l3 0 a4 4 0 0 1 4 4 v10 c0 8 -6 14 -14 14 h-6 c-5 0 -9 -3 -12 -7 l-8 -12 a4 4 0 0 1 6 -5 l4 4 z"
          fill="#fff"
          stroke={INK}
          strokeWidth="2"
          strokeLinejoin="round"
        />
      </g>
    </svg>
  );
}

/** Step 3: black bars burned in, a tick, and the download. */
export function StepDoneDrawing({ className = '' }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 160 120" className={className}>
      <rect x="22" y="6" width="100" height="110" rx="4" fill={CREAM} stroke={INK} strokeWidth="2.5" />
      <rect x="34" y="18" width="44" height="6" fill={INK} />
      {[36, 56, 76].map((y) => (
        <g key={y}>
          <rect x="34" y={y} width="20" height="5" fill={LINE} />
          <rect x="58" y={y - 3} width="50" height="11" fill="#000" />
        </g>
      ))}
      <rect x="34" y="96" width="70" height="5" fill={LINE} />
      <circle cx="124" cy="86" r="22" fill={TEAL} stroke={CREAM} strokeWidth="4" />
      <path d="M114 86 l7 7 l13 -15" fill="none" stroke={CREAM} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Small line icons for "Who it's for". */
export function UseIcon({ name, className = '' }: { name: 'loan' | 'home' | 'job' | 'tax'; className?: string }) {
  const common = { fill: 'none', stroke: INK, strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  return (
    <svg aria-hidden viewBox="0 0 40 40" className={className}>
      {name === 'loan' && (
        <>
          <path d="M6 16 L20 7 L34 16" {...common} />
          <path d="M9 16 V30 M16 16 V30 M24 16 V30 M31 16 V30 M5 33 H35" {...common} />
        </>
      )}
      {name === 'home' && (
        <>
          <path d="M6 19 L20 7 L34 19" {...common} />
          <path d="M10 17 V33 H30 V17" {...common} />
          <path d="M17 33 V24 H23 V33" {...common} />
        </>
      )}
      {name === 'job' && (
        <>
          <rect x="6" y="13" width="28" height="19" rx="2" {...common} />
          <path d="M15 13 V9 H25 V13 M6 21 H34" {...common} />
        </>
      )}
      {name === 'tax' && (
        <>
          <rect x="9" y="5" width="22" height="30" rx="2" {...common} />
          <path d="M14 13 H26 M14 19 H26 M14 25 H20" {...common} />
        </>
      )}
    </svg>
  );
}

/** The 404 page: a sheet where every single line has been blacked out. */
export function BlackedOutDrawing({ className = '' }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 240 250" className={className}>
      <g transform="rotate(3 120 125)">
        <rect x="35" y="20" width="170" height="212" rx="4" fill="#fff" stroke={INK} strokeWidth="2.5" />
        {[
          [36, 74, 14],
          [64, 138, 10],
          [82, 122, 10],
          [100, 132, 10],
          [118, 96, 10],
          [144, 138, 10],
          [162, 116, 10],
          [180, 130, 10],
          [198, 62, 10],
        ].map(([y, w, h]) => (
          <rect key={y} x="51" y={y} width={w} height={h} fill="#000" />
        ))}
      </g>
    </svg>
  );
}

/** The crash screen: a sheet torn in two, with its one black box split down the middle. */
export function TornDrawing({ className = '' }: { className?: string }) {
  const lines = [64, 80, 144, 160, 176, 192];
  return (
    <svg aria-hidden viewBox="0 0 240 250" className={className}>
      <g transform="translate(-9 4) rotate(-5 80 125)">
        <path d="M35 20H120L112 46L124 72L111 98L125 124L112 150L124 176L112 204L120 232H35z" fill="#fff" stroke={INK} strokeWidth="2.5" strokeLinejoin="round" />
        <rect x="51" y="36" width="46" height="9" rx="1" fill={INK} />
        {lines.map((y) => (
          <rect key={y} x="51" y={y} width="52" height="6" rx="1" fill={LINE} />
        ))}
        <path d="M51 104H114L125 124L122 128H51z" fill="#000" />
      </g>
      <g transform="translate(11 -2) rotate(6 160 125)">
        <path d="M120 20H205V232H120L112 204L124 176L112 150L125 124L111 98L124 72L112 46z" fill="#fff" stroke={INK} strokeWidth="2.5" strokeLinejoin="round" />
        {lines.map((y, i) => (
          <rect key={y} x="133" y={y} width={i % 2 ? 40 : 56} height="6" rx="1" fill={LINE} />
        ))}
        <path d="M114 104H178V128H122L125 124z" fill="#000" />
      </g>
    </svg>
  );
}
