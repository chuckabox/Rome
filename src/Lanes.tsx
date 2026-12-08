// One side road drawn as the graph it is (PLAN.md piece 11): positions are junctions, moves are stretches of road.
// Your line runs along the top lane, their road along the bottom, and both end at the same node: the shared board.
// Moves both roads share at the start are one road (the same moves from the start reach the same positions).
// ponytail: a transposition between the two roads before the end isn't drawn as a merge; the query returns only the
// two move lists, add each step's position key to it if that ever matters.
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

export function Lanes({ road, draw = false }: { road: SideRoad; draw?: boolean }) {
  const { edges, nodes, end, width } = layout(road.yours.moves, road.theirs.moves);
  const side = edges.find((e) => e.lane === "theirs" && e.last)!;
  const mid = { x: (side.a.x + side.b.x) / 2, y: (side.a.y + side.b.y) / 2 };
  return (
    <div className="lanes-wrap">
      <svg className={draw ? "lanes draw" : "lanes"} viewBox={`0 0 ${width} ${H}`} width={width} height={H} role="img"
        aria-label={`Two roads to one board. Yours: ${road.yours.moves.map(moveLabel).join(" ")}. Theirs: ${road.theirs.moves.map(moveLabel).join(" ")}.`}>
        {edges.map((e, i) => (
          <g key={i} style={{ animationDelay: `${Math.round((e.a.x / width) * 300)}ms` }} className="edge">
            <line className="road" x1={e.a.x} y1={e.a.y} x2={e.b.x} y2={e.b.y} pathLength={1} />
            <line className="marking" x1={e.a.x} y1={e.a.y} x2={e.b.x} y2={e.b.y} />
            <text className="san" x={(e.a.x + e.b.x) / 2} y={(e.a.y + e.b.y) / 2 + (e.lane === "theirs" ? 20 : -11)}>
              {moveLabel(e.san, e.ply)}
            </text>
          </g>
        ))}
        {nodes.map((p) => <circle key={`${p.x},${p.y}`} className="junction" cx={p.x} cy={p.y} r={4.5} />)}
        <rect className="destination" x={end.x - 9} y={end.y - 9} width={18} height={18} rx={3} />
        <g transform={`translate(${mid.x} ${mid.y}) rotate(45)`}>
          <rect className="diamond" x={-7} y={-7} width={14} height={14} rx={1.5} />
        </g>
        <text className="lane-name" x={4} y={TOP - 8}>Yours</text>
        <text className="lane-name" x={4} y={LOW + 18}>Theirs</text>
      </svg>
    </div>
  );
}
