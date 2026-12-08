// The overview map (PLAN.md piece 11b): every side road from the side-roads query on one road map. Your lines are the
// roads (a junction per position, built from the query's `yoursMoves`), the busiest branch runs straight along the
// top as the main road, and each side road comes in from below with its yellow diamond, thicker for more games.
// Click one to jump to its lanes. Nothing here is made up: it's the same rows the list below shows.
// ponytail: your lines are merged by move order, so two of your own lines that transpose show as two branches; only
// the side roads' merges are drawn. Add each step's position key to the query if that ever matters.
import type { SideRoad } from "./api.ts";
import { moveLabel } from "./Lanes.tsx";

const COL = 58, ROW = 44, PAD = 30;

type Node = { san: string; ply: number; kids: Node[]; games: number; roads: number[]; x: number; y: number };

export function tree(roads: SideRoad[]) {
  const root: Node = { san: "", ply: -1, kids: [], games: 0, roads: [], x: 0, y: 0 };
  roads.forEach((r, i) => {
    let n = root;
    n.games += r.theirs.games;
    r.yours.moves.forEach((san, ply) => {
      let k = n.kids.find((c) => c.san === san);
      if (!k) n.kids.push((k = { san, ply, kids: [], games: 0, roads: [], x: 0, y: 0 }));
      k.games += r.theirs.games;
      n = k;
    });
    n.roads.push(i);
  });
  // Busiest branch first, so it carries straight on as the main road; each leaf gets its own row.
  let row = 0;
  const place = (n: Node, depth: number) => {
    n.kids.sort((a, b) => b.games - a.games);
    n.x = PAD + depth * COL;
    if (!n.kids.length) n.y = PAD + row++ * ROW;
    n.kids.forEach((k) => place(k, depth + 1));
    if (n.kids.length) n.y = n.kids[0].y;
  };
  place(root, 0);
  const all: Node[] = [];
  const walk = (n: Node) => { all.push(n); n.kids.forEach(walk); };
  walk(root);
  return { root, all, width: Math.max(...all.map((n) => n.x)) + PAD + 40, height: PAD + row * ROW + 24 };
}

export function RoadMap({ roads }: { roads: SideRoad[] }) {
  const { all, width, height } = tree(roads);
  const max = Math.max(...roads.map((r) => r.theirs.games));
  return (
    <div className="lanes-wrap">
      <svg className="lanes roadmap" viewBox={`0 0 ${width} ${height}`} width={width} height={height} role="img"
        aria-label={`Map of your lines with ${roads.length} side roads joining them`}>
        {all.flatMap((n) => n.kids.map((k) => (
          <g key={`${k.x},${k.y}`}>
            <path className="road" d={`M${n.x} ${n.y} L${n.x + 10} ${n.y} L${n.x + 10} ${k.y} L${k.x} ${k.y}`} fill="none" />
            <text className="san small" x={n.x + 16} y={k.y - 7}>{moveLabel(k.san, k.ply)}</text>
          </g>
        )))}
        {all.map((n) => <circle key={`j${n.x},${n.y}`} className="junction" cx={n.x} cy={n.y} r={3.5} />)}
        {all.flatMap((n) => n.roads.map((i, j) => {
          const r = roads[i];
          const sx = n.x - 6 - j * 32, sy = n.y + 16;
          return (
            <a key={`s${i}`} href={`#road-${i}`} aria-label={`${r.theirs.games} games came in by ${r.theirs.label}`}>
              <line className="side" x1={sx} y1={sy} x2={n.x} y2={n.y} strokeWidth={2 + (8 * r.theirs.games) / max} />
              <g transform={`translate(${sx} ${sy}) rotate(45)`}><rect className="diamond" x={-5} y={-5} width={10} height={10} rx={1} /></g>
              <text className="count" x={sx} y={sy + 18}>{r.theirs.games}</text>
              <title>{`${r.theirs.games} games came in by ${r.theirs.label}`}</title>
            </a>
          );
        }))}
      </svg>
    </div>
  );
}
