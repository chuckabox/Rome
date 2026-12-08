// The overview map (PLAN.md piece 11b): every side road from the side-roads query on one road map, drawn like a
// directory page. Your lines are white streets on a grid (a junction per position, built from the query's
// `yoursMoves`), the busiest running straight along the top. Each side road joins at its shared position as a short
// yellow ramp, thicker for more games; the top few carry a diamond (the list beside it has the counts). The picked one is drawn in full: a yellow main
// road leaving your lines where its moves stop matching yours and rejoining them at the shared position.
// ponytail: a side road's own positions in between aren't drawn (the query returns its moves, not its positions), so
// the picked one is one curve from the fork to the merge. Add each step's position key to the query if that matters.
import type { SideRoad } from "./api.ts";
import { moveLabel, SideRoadSign } from "./Lanes.tsx";

const COL = 58, ROW = 46, PAD = 32, LABELLED = 8;

type Node = { san: string; ply: number; kids: Node[]; games: number; roads: number[]; x: number; y: number };

export function tree(roads: SideRoad[]) {
  const root: Node = { san: "", ply: -1, kids: [], games: 0, roads: [], x: 0, y: 0 };
  const forks: Node[] = [];
  roads.forEach((r, i) => {
    let n = root, fork = root;
    r.yours.moves.forEach((san, ply) => {
      let k = n.kids.find((c) => c.san === san);
      if (!k) n.kids.push((k = { san, ply, kids: [], games: 0, roads: [], x: 0, y: 0 }));
      k.games += r.theirs.games;
      n = k;
      if (r.theirs.moves.slice(0, ply + 1).join(" ") === r.yours.moves.slice(0, ply + 1).join(" ")) fork = k;
    });
    n.roads.push(i);
    forks.push(fork);
  });
  // Busiest branch first, so it carries straight on as the main road; each leaf gets its own row, a taller one when
  // a junction on it takes more than one ramp.
  let y = PAD;
  const place = (n: Node, depth: number) => {
    n.kids.sort((a, b) => b.games - a.games);
    n.x = PAD + depth * COL;
    if (!n.kids.length) (n.y = y), (y += ROW);
    n.kids.forEach((k) => place(k, depth + 1));
    if (n.kids.length) n.y = n.kids[0].y;
  };
  place(root, 0);
  const all: Node[] = [];
  const walk = (n: Node) => { all.push(n); n.kids.forEach(walk); };
  walk(root);
  const ends: Node[] = [];
  all.forEach((n) => n.roads.forEach((i) => (ends[i] = n)));
  return { all, ends, forks, width: Math.max(...all.map((n) => n.x)) + PAD + 24, height: y + ROW / 2 };
}

export function RoadMap({ roads, selected, onSelect }: { roads: SideRoad[]; selected: number; onSelect: (i: number) => void }) {
  const { all, ends, forks, width, height } = tree(roads);
  const max = Math.max(...roads.map((r) => r.theirs.games));
  const street = (n: Node, k: Node) => `M${n.x} ${n.y} L${n.x + 12} ${n.y} L${n.x + 12} ${k.y} L${k.x} ${k.y}`;
  const a = forks[selected], b = ends[selected], lo = Math.max(a.y, b.y) + 26;
  const detour = `M${a.x} ${a.y} C${a.x + COL * 0.7} ${lo} ${b.x - COL * 0.7} ${lo} ${b.x} ${b.y}`;
  return (
    <div className="lanes-wrap">
      <svg className="lanes roadmap" viewBox={`0 0 ${width} ${height}`} width={width} height={height} role="img"
        aria-label={`Map of your lines with ${roads.length} side roads joining them`}>
        {all.flatMap((n) => n.kids.map((k) => <path key={`c${k.x},${k.y}`} className="edge-line" d={street(n, k)} fill="none" />))}
        {all.flatMap((n) => n.kids.map((k) => <path key={`r${k.x},${k.y}`} className="road" d={street(n, k)} fill="none" />))}
        <path className="detour-edge" d={detour} />
        <path className="detour" d={detour} />
        {all.flatMap((n) => n.kids.map((k) => (
          <text key={`t${k.x},${k.y}`} className="san small" x={k.x - COL / 2 + 6} y={k.y - 8}>{moveLabel(k.san, k.ply)}</text>
        )))}
        {all.map((n) => <circle key={`j${n.x},${n.y}`} className="junction" cx={n.x} cy={n.y} r={3.5} />)}
        {all.flatMap((n) => n.roads.map((i, j) => {
          const r = roads[i], w = 3 + (7 * r.theirs.games) / max;
          const sx = n.x - j * 18, sy = n.y + 22; // straight down into the junction; a second ramp sits to its left
          const shown = i < LABELLED || i === selected;
          return (
            <g key={`s${i}`} className={i === selected ? "pin on" : "pin"} role="button" tabIndex={0}
              aria-pressed={i === selected} aria-label={`${r.theirs.games} games came in by ${r.theirs.label}`}
              onClick={() => onSelect(i)} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onSelect(i))}>
              <circle className="hit" cx={sx} cy={sy} r={14} />
              <line className="side-edge" x1={sx} y1={sy} x2={n.x} y2={n.y} strokeWidth={w + 3} />
              <line className="side" x1={sx} y1={sy} x2={n.x} y2={n.y} strokeWidth={w} />
              {shown && <SideRoadSign x={sx} y={sy} size={14} />}
              {i === selected && <text className="count" x={sx - 11} y={sy + 5}>{r.theirs.games}</text>}
              <title>{`${r.theirs.games} games came in by ${r.theirs.label}`}</title>
            </g>
          );
        }))}
        {ends.map((n, i) => i === selected && <rect key="dest" className="destination" x={n.x - 6} y={n.y - 6} width={12} height={12} rx={2} />)}
      </svg>
    </div>
  );
}
