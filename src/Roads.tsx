// One side road drawn as real roads (references: the Ayla interactive map for the roads, Red Blob Games for poking a
// graph; DESIGN.md). Your line and their road leave the start together, split, and both run into a ring road round
// the shared board. Every junction is a move tag: click one and the board shows the position after it.
import { Chess } from "chess.js";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Board } from "./Board.tsx";

// A move as players write it: 1.d4, then d5 for Black's reply.
export const moveLabel = (san: string, ply: number) => (ply % 2 ? san : `${ply / 2 + 1}.${san}`);

const W = 1300, H = 540, CY = 270, START = 36, TRUNK_STEP = 92;
const B = 380; // the board's size
const HS = B / 2 + 38, RX = W - 24 - HS, RC = 56; // the ring road: half its size, its centre x, its corner radius
const SPLIT = 140; // how far each road runs above or below the middle
const LABEL_X = 140; // where the road names start: fixed, so stepping through move orders never moves the arrows; far
// enough left that a long line name (the Carlsen Variation) fits on one line before the ring

const fens = (moves: string[]) => {
  const c = new Chess();
  return [c.fen(), ...moves.map((m) => (c.move(m), c.fen()))];
};

type Lane = "yours" | "theirs";
// stepper: the controls for the move order on show, set under the name of their road.
// yourName: the named line yours belongs to; it goes on past the board where the roads meet, so the label says so.
type Props = { yours: string[]; theirs: string[]; flip?: boolean; loading?: boolean; stepper?: ReactNode; yourName?: string };

// The junctions and the picked step are measured for one pair of roads, so a new pair starts fresh.
export const Roads = (p: Props) => <RoadPair key={`${p.yours.join()}|${p.theirs.join()}`} {...p} />;

function RoadPair({ yours, theirs, flip = false, loading = false, stepper, yourName }: Props) {
  // Moves both roads share at the start are one road.
  let k = 0;
  while (k < yours.length - 1 && k < theirs.length - 1 && yours[k] === theirs[k]) k++;
  // Every move gets an even share of the room before the ring, so a long shared start never squeezes the split up
  // against the board (the bend out counts as one more share).
  const gap = Math.min(TRUNK_STEP, (RX - HS - START - 40) / (Math.max(yours.length, theirs.length) + 1));
  const forkX = START + k * gap;
  // Tags shrink only when the moves are packed closer than the widest tag (a long shared start), so they never overlap.
  const widest = Math.max(...[yours, theirs].flatMap((ms) => ms.map((m, i) => 14 + moveLabel(m, i).length * 9)), 1);
  const fit = Math.min(1, (gap - 6) / widest);
  const lanes = { yours, theirs };
  const positions = useMemo(() => ({ yours: fens(yours), theirs: fens(theirs) }), [yours.join(), theirs.join()]);

  // Each road: the shared trunk, a bend out to its own side, then straight into the ring's left side.
  const path = (side: 1 | -1) => {
    const y = CY + side * SPLIT;
    const bend = Math.max(gap * 1.6, 110); // the bend out to its own side
    return `M${START} ${CY} L${forkX} ${CY} C${forkX + bend * 0.53} ${CY} ${forkX + bend * 0.35} ${y} ${forkX + bend} ${y} L${RX - HS} ${y}`;
  };
  const d = { yours: path(-1), theirs: path(1) };
  const ring = `M${RX - HS + RC} ${CY - HS} H${RX + HS - RC} A${RC} ${RC} 0 0 1 ${RX + HS} ${CY - HS + RC} V${CY + HS - RC} ` +
    `A${RC} ${RC} 0 0 1 ${RX + HS - RC} ${CY + HS} H${RX - HS + RC} A${RC} ${RC} 0 0 1 ${RX - HS} ${CY + HS - RC} ` +
    `V${CY - HS + RC} A${RC} ${RC} 0 0 1 ${RX - HS + RC} ${CY - HS} Z`;

  // Junction points along each road, measured from the drawn path once it's on the page.
  const refs = { yours: useRef<SVGPathElement>(null), theirs: useRef<SVGPathElement>(null) };
  const [stops, setStops] = useState<Record<Lane, number[]> | null>(null);
  useLayoutEffect(() => {
    const at = (lane: Lane) => {
      const el = refs[lane].current!, len = el.getTotalLength(), trunk = forkX - START, n = lanes[lane].length - k;
      return [...Array(k + 1).keys()].map((i) => i * gap)
        .concat([...Array(n).keys()].map((j) => trunk + ((len - trunk) * (j + 1)) / n));
    };
    setStops({ yours: at("yours"), theirs: at("theirs") });
  }, [d.yours, d.theirs]);

  // Which road's step the board shows.
  const [step, setStep] = useState<Record<Lane, number>>({ yours: yours.length, theirs: theirs.length });
  const [shown, setShown] = useState<Lane | null>(null);
  const pick = (lane: Lane, i: number) => {
    if (!stops) return;
    const next = { ...step, [lane]: i };
    if (i <= k) next.yours = next.theirs = i; // a tag on the shared start belongs to both roads
    setStep(next);
    setShown(lane);
  };

  // On a narrow screen the whole drawing turns a quarter so the roads run down the page into the ring; words, tags
  // and the board turn back so they stay upright.
  const [tall, setTall] = useState(() => typeof matchMedia !== "undefined" && matchMedia("(max-width: 640px)").matches);
  useEffect(() => {
    const m = matchMedia("(max-width: 640px)"), on = () => setTall(m.matches);
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  const up = (x: number, y: number) => (tall ? `rotate(-90 ${x} ${y})` : undefined);

  const fen = shown ? positions[shown][step[shown]] : positions.yours.at(-1)!;
  const arrived = shown === null || step[shown] === lanes[shown].length;
  const caption = arrived ? "Both roads end on this board."
    : `${shown === "yours" ? "Your line" : "Their road"}, after ${lanes[shown!].slice(0, step[shown!]).map(moveLabel).join(" ") || "nothing yet"}`;
  // Words set over the drawing, placed in its own units so they sit in the same spot at any width.
  const at = (x: number, y: number) => ({ left: `${(x / W) * 100}%`, top: `${(y / H) * 100}%` });

  return (
    <figure className={`roads${tall ? " tall" : ""}${loading ? " loading" : ""}`}>
      <div className="roads-draw">
      <svg viewBox={tall ? `0 0 ${H} ${W}` : `0 0 ${W} ${H}`} role="img"
        aria-label={`Two roads to one board. Your line: ${yours.map(moveLabel).join(" ")}. Their road: ${theirs.map(moveLabel).join(" ")}.`}>
        {/* Their road is paved in the 3D world's own setts with Pompeian red laid over them, as in the film. */}
        <defs>
          <pattern id="setts" patternUnits="userSpaceOnUse" width={150} height={150}>
            <image href="/textures/cobblestone_floor_08_diff_1k.webp" width={150} height={150} />
            <rect width={150} height={150} fill="#9E3B2C" fillOpacity={0.8} style={{ mixBlendMode: "multiply" }} />
          </pattern>
        </defs>
        <g transform={tall ? `translate(${H} 0) rotate(90)` : undefined}>
        {/* The ring road round the board: both roads run into it. */}
        <path className="road-edge" d={ring} />
        <path className="road-top ring" d={ring} />
        {(["theirs", "yours"] as const).map((lane) => (
          <g key={lane} className={`way ${lane}`}>
            <path className="road-edge" d={d[lane]} />
            <path ref={refs[lane]} className="road-top" d={d[lane]} />
          </g>
        ))}
        <g className="ring-board" transform={up(RX, CY)}><Board fen={fen} flip={flip} size={B} x={RX - B / 2} y={CY - B / 2} /></g>
        {/* On a phone the road names sit inside the loop between the roads. */}
        {tall && <>
          <text className="road-name" x={forkX + 330} y={CY - 95} transform={up(forkX + 330, CY - 95)}>Your line</text>
          <text className="road-name" x={forkX + 330} y={CY + 95} transform={up(forkX + 330, CY + 95)}>Their road</text>
        </>}
        {stops && (["yours", "theirs"] as const).map((lane) => {
          const el = refs[lane].current!;
          return lanes[lane].map((m, i) => {
            if (lane === "theirs" && i < k) return null; // the trunk's tags belong to both, drawn once
            const p = el.getPointAtLength(stops[lane][i + 1]);
            const on = step[lane] === i + 1 && shown !== null && (shown === lane || i < k);
            const label = moveLabel(m, i);
            const w = 14 + label.length * (tall ? 11 : 9);
            return (
              <g key={`${lane}${i}`} className={on ? "tag on" : "tag"} role="button" tabIndex={0}
                aria-label={`Show the board after ${lanes[lane].slice(0, i + 1).map(moveLabel).join(" ")}`}
                onClick={() => pick(lane, i + 1)}
                onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), pick(lane, i + 1))}
                transform={`translate(${p.x} ${p.y})`}>
                <g transform={`${tall ? "rotate(-90) " : ""}scale(${fit})`}>
                  <rect x={-w / 2} y={-15} width={w} height={30} rx={15} />
                  <text y={5}>{label}</text>
                </g>
              </g>
            );
          });
        })}
        </g>
      </svg>
      {!tall && <>
        {/* Anchored by its bottom just above the road, and kept clear of the ring, so a long name wraps upward. */}
        <div className="road-label" style={{ left: `${(LABEL_X / W) * 100}%`, bottom: `${((H - (CY - SPLIT - 34)) / H) * 100}%`,
          maxWidth: `${((RX - HS - 40 - LABEL_X) / W) * 100}%` }}>
          <p>Your line</p>{yourName && <p className="road-note">{yourName}</p>}
        </div>
        <div className="road-label theirs" style={at(LABEL_X, CY + SPLIT + 36)}><p>Their road</p>{stepper}</div>
      </>}
      </div>
      <figcaption aria-live="polite">{caption}</figcaption>
      {tall && stepper && <div className="road-label theirs">{stepper}</div>}
    </figure>
  );
}
