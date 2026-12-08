// One side road drawn as the graph it is (PLAN.md piece 11): positions are junctions, moves are stretches of road.
// Your line runs along the top lane, their road along the bottom, and both end at the same node: the shared board.
// Moves both roads share at the start are one road (the same moves from the start reach the same positions).
// ponytail: a transposition between the two roads before the end isn't drawn as a merge; the query returns only the
// two move lists, add each step's position key to it if that ever matters.
import type { CSSProperties } from "react";
import type { SideRoad } from "./api.ts";

const STEP = 64; // road length per move
const PAD = 28;
const TOP = 22, MID = 62, LOW = 102, H = 124;

export const moveLabel = (san: string, ply: number) => (ply % 2 ? san : `${ply / 2 + 1}.${san}`);

type Pt = { x: number; y: number };
type Edge = { a: Pt; b: Pt; san: string; ply: number; lane: "trunk" | "yours" | "theirs"; last: boolean };

export function layout(yours: string[], theirs: string[]) {
  let k = 0;
  while (k < yours.length - 1 && k < theirs.length - 1 && yours[k] === theirs[k]) k++;
  const forkX = PAD + k * STEP;
  const endX = PAD + Math.max(yours.length, theirs.length) * STEP;
  const end = { x: endX, y: MID };
  const edges: Edge[] = [];
  for (let i = 0; i < k; i++)
    edges.push({ a: { x: PAD + i * STEP, y: MID }, b: { x: PAD + (i + 1) * STEP, y: MID }, san: yours[i], ply: i, lane: "trunk", last: false });
  for (const [lane, moves, y] of [["yours", yours, TOP], ["theirs", theirs, LOW]] as const) {
    const n = moves.length - k;
    const at = (j: number): Pt => (j === 0 ? { x: forkX, y: MID } : j === n ? end : { x: forkX + (j * (endX - forkX)) / n, y });
    for (let j = 0; j < n; j++) edges.push({ a: at(j), b: at(j + 1), san: moves[k + j], ply: k + j, lane, last: j === n - 1 });
  }
  const nodes = [...new Map(edges.flatMap((e) => [e.a, e.b]).map((p) => [`${p.x},${p.y}`, p])).values()];
  return { edges, nodes, end, width: endX + PAD + 8 };
}

// The side-road warning sign (in the style of Australia's W2-4): a yellow diamond with a black road and a side road
// branching off it. Drawn here, not copied from a file.
export function SideRoadSign({ x, y, size }: { x: number; y: number; size: number }) {
  const h = size / 2, s = size * 0.28;
  return (
    <g transform={`translate(${x} ${y})`}>
      <rect className="diamond" x={-h} y={-h} width={size} height={size} rx={size * 0.1} transform="rotate(45)" />
      <path className="diamond-mark" d={`M0 ${s * 1.25} V${-s * 1.25} M0 ${s * 0.1} H${s}`} strokeWidth={size * 0.11} />
    </g>
  );
}

export function Lanes({ road, draw = false }: { road: SideRoad; draw?: boolean }) {
  const { edges, nodes, end, width } = layout(road.yours.moves, road.theirs.moves);
  const side = edges.find((e) => e.lane === "theirs" && e.last)!;
  const mid = { x: (side.a.x + side.b.x) / 2, y: (side.a.y + side.b.y) / 2 };
  // The point for a non-player: often it's the very same moves, played in another order.
  const rest = (m: string[]) => m.slice(edges.filter((e) => e.lane === "trunk").length).sort().join(" ");
  const swapped = rest(road.yours.moves) === rest(road.theirs.moves);
  const forkX = edges.find((e) => e.lane === "yours")!.a.x;
  return (
    <div className="lanes-wrap">
      {/* --w sets the drawn size (CSS scales it up on wide screens); a road wider than its box scrolls. */}
      <svg className={draw ? "lanes draw" : "lanes"} viewBox={`0 0 ${width} ${H}`} width={width} height={H} role="img"
        style={{ "--w": width } as CSSProperties}
        aria-label={`Two roads to one board. Yours: ${road.yours.moves.map(moveLabel).join(" ")}. Theirs: ${road.theirs.moves.map(moveLabel).join(" ")}.`}>
        {/* The shared road carries on from the destination to the edge, into the board's sign. */}
        {[...edges, { a: end, b: { x: width, y: MID }, lane: "end" }].map((e, i) => (
          <g key={`r${i}`} className={e.lane}>
            <line className="edge-line" x1={e.a.x} y1={e.a.y} x2={e.b.x} y2={e.b.y} />
            <line className="road" x1={e.a.x} y1={e.a.y} x2={e.b.x} y2={e.b.y} />
            <line className="marking" x1={e.a.x} y1={e.a.y} x2={e.b.x} y2={e.b.y} />
          </g>
        ))}
        {edges.map((e, i) => (
          <text key={`t${i}`} className="san" x={(e.a.x + e.b.x) / 2} y={(e.a.y + e.b.y) / 2 + (e.lane === "theirs" ? 22 : -13)}>
            {moveLabel(e.san, e.ply)}
          </text>
        ))}
        {nodes.map((p) => <circle key={`${p.x},${p.y}`} className="junction" cx={p.x} cy={p.y} r={4.5} />)}
        <rect className="destination" x={end.x - 9} y={end.y - 9} width={18} height={18} rx={3} />
        <SideRoadSign x={mid.x} y={mid.y} size={18} />
        <text className="lane-name" x={4} y={TOP - 8}>Your line</text>
        <text className="lane-name" x={4} y={LOW + 18}>Their road</text>
        <text className="lane-note" x={(forkX + end.x) / 2} y={MID - 2}>
          <tspan>{swapped ? "same moves," : "other moves,"}</tspan>
          <tspan x={(forkX + end.x) / 2} dy={15}>{swapped ? "other order" : "same board"}</tspan>
        </text>
      </svg>
    </div>
  );
}
