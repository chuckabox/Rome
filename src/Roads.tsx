// One side road drawn as real roads (references: the Ayla interactive map for the roads, Red Blob Games for poking a
// graph; DESIGN.md). Your line and their road leave the start together, split, and both run into a roundabout: Rome,
// the shared board in its middle. Every junction is a move tag: click one and the board shows the position after it.
import { Chess } from "chess.js";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Board } from "./Board.tsx";

// A move as players write it: 1.d4, then d5 for Black's reply.
export const moveLabel = (san: string, ply: number) => (ply % 2 ? san : `${ply / 2 + 1}.${san}`);

const W = 1000, H = 500, CY = 230, START = 36;
const RX = 800, RR = 150; // roundabout centre x and the radius of its road
const TRUNK_STEP = 92;


const fens = (moves: string[]) => {
  const c = new Chess();
  return [c.fen(), ...moves.map((m) => (c.move(m), c.fen()))];
};

type Lane = "yours" | "theirs";

type Props = {
  yours: string[]; theirs: string[]; flip?: boolean; loading?: boolean;
  more?: { games: number; moves: string[] }[]; onMore?: (i: number) => void;
};

// The junctions and the picked step are measured for one pair of roads, so a new pair starts fresh. Without this, new
// moves that arrive without a remount (App keys on the picks, and the answer lands later) read the old pair's junctions.
export const Roads = (p: Props) => <RoadPair key={`${p.yours.join()}|${p.theirs.join()}`} {...p} />;

// `more` are other ways in, drawn as thinner roads into the same roundabout; click one to make it the main one.
function RoadPair({ yours, theirs, flip = false, loading = false, more = [], onMore }: Props) {
  // Moves both roads share at the start are one road.
  let k = 0;
  while (k < yours.length - 1 && k < theirs.length - 1 && yours[k] === theirs[k]) k++;
  const forkX = START + k * TRUNK_STEP;
  const lanes = { yours, theirs };
  const positions = useMemo(() => ({ yours: fens(yours), theirs: fens(theirs) }), [yours.join(), theirs.join()]);

  // Each road: the shared trunk, a bend out to its own side, a straight, then a bend into the roundabout.
  const path = (side: 1 | -1) => {
    // Out to its own side, then into the ring at its upper or lower left (150 degrees round from the right).
    const y = CY + side * 140, ex = RX - RR * Math.cos(Math.PI / 6), ey = CY + side * RR * 0.5;
    const enterY = ey;
    return `M${START} ${CY} L${forkX} ${CY} C${forkX + 90} ${CY} ${forkX + 60} ${y} ${forkX + 170} ${y} ` +
      `L${ex - 150} ${y} C${ex - 60} ${y} ${ex - 40} ${enterY} ${ex} ${ey}`;
  };
  const d = { yours: path(-1), theirs: path(1) };

  // Junction points along each road, measured from the drawn path once it's on the page.
  const refs = { yours: useRef<SVGPathElement>(null), theirs: useRef<SVGPathElement>(null) };
  const [stops, setStops] = useState<Record<Lane, number[]> | null>(null);
  useLayoutEffect(() => {
    const at = (lane: Lane) => {
      const el = refs[lane].current!, len = el.getTotalLength(), trunk = forkX - START, n = lanes[lane].length - k;
      return [...Array(k + 1).keys()].map((i) => i * TRUNK_STEP)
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
    // A tag on the shared start belongs to both roads.
    if (i <= k) next.yours = next.theirs = i;
    setStep(next);
    setShown(lane);
  };

  // On a narrow screen the whole drawing turns a quarter so the roads run down the page into the roundabout; words,
  // tags and the board turn back so they stay upright.
  const [tall, setTall] = useState(() => typeof matchMedia !== "undefined" && matchMedia("(max-width: 640px)").matches);
  useEffect(() => {
    const m = matchMedia("(max-width: 640px)"), on = () => setTall(m.matches);
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  const up = (x: number, y: number) => (tall ? `rotate(-90 ${x} ${y})` : undefined);

  // The other ways in: each enters the ring a little further round, from its own straight further down.
  const extra = tall ? [] : more.map((m, j) => {
    const a = ((30 + 15 * (j + 1)) * Math.PI) / 180, ex = RX - RR * Math.cos(a), ey = CY + RR * Math.sin(a);
    const y = CY + 140 + 56 * (j + 1);
    return { ...m, y, d: `M${START + 120} ${y} H${ex - 170} C${ex - 70} ${y} ${ex - 30} ${ey + 40} ${ex} ${ey}` };
  });
  const h = H + 56 * extra.length;

  const fen = shown ? positions[shown][step[shown]] : positions.yours.at(-1)!;
  const arrived = shown === null || step[shown] === lanes[shown].length;
  const caption = arrived ? "" : `${shown === "yours" ? "Your line" : "Their road"}, after ${lanes[shown!].slice(0, step[shown!]).map(moveLabel).join(" ") || "nothing yet"}`;

  return (
    <figure className={`roads${tall ? " tall" : ""}${loading ? " loading" : ""}`}>
      <svg viewBox={tall ? `0 0 ${H} ${W}` : `0 0 ${W} ${h}`} role="img"
        aria-label={`Two roads to one board. Your line: ${yours.map(moveLabel).join(" ")}. Their road: ${theirs.map(moveLabel).join(" ")}.`}>
        <g transform={tall ? `translate(${H} 0) rotate(90)` : undefined}>
        {/* The roundabout: a ring of road round the board. */}
        <circle className="road-edge" cx={RX} cy={CY} r={RR} />
        <circle className="road-top" cx={RX} cy={CY} r={RR} />
        <circle className="centre-line" cx={RX} cy={CY} r={RR} />
        <circle className="island" cx={RX} cy={CY} r={RR - 22} />
        {extra.map((x, j) => (
          <g key={j} className="extra" role="button" tabIndex={0} aria-label={`Show the way in played in ${x.games} games`}
            onClick={() => onMore?.(j)} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onMore?.(j))}>
            <path className="road-edge" d={x.d} />
            <path className="road-top" d={x.d} />
            <text className="extra-games" x={START + 104} y={x.y + 9}>{x.games.toLocaleString("en-AU")}</text>
            <title>{x.moves.map(moveLabel).join(" ")}</title>
          </g>
        ))}
        {(["theirs", "yours"] as const).map((lane) => (
          <g key={lane} className={`way ${lane}`}>
            <path className="road-edge" d={d[lane]} />
            <path ref={refs[lane]} className="road-top" d={d[lane]} />
            <path className="centre-line" d={d[lane]} />
          </g>
        ))}
        {/* The board itself sits big beside the drawing, so its letters and numbers can be read. */}
        <text className="rome" x={RX} y={CY + 11} transform={up(RX, CY)}>Same board</text>
        {/* Road names sit outside the roads; on a phone, inside the loop between them. */}
        <text className="road-name" x={forkX + (tall ? 330 : 180)} y={tall ? CY - 95 : CY - 170} transform={up(forkX + 330, CY - 95)}>Your line</text>
        <text className="road-name" x={forkX + (tall ? 330 : 180)} y={tall ? CY + 95 : CY + 205} transform={up(forkX + 330, CY + 95)}>
          Their road
        </text>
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
                <g transform={tall ? "rotate(-90)" : undefined}>
                  <rect x={-w / 2} y={-15} width={w} height={30} rx={15} />
                  <text y={5}>{label}</text>
                </g>
              </g>
            );
          });
        })}
        </g>
      </svg>
      <div className="roads-board">
        <Board fen={fen} flip={flip} />
        <figcaption aria-live="polite">{caption || "Both roads end on this board."}</figcaption>
      </div>
    </figure>
  );
}
