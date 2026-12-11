// The whole graph Relate holds: every board as a dot in rings by its distance in moves from the start (the middle),
// every move as a line from one ring to the next. The answer is lit inside it: your boards in pale stone, each other
// move order's road in red, the boards where they join your line in lamp amber. You can zoom and drag round it, hover
// a board for its name, and click one to see it and the moves in and out of it, straight from Relate.
// Data: GET /api/graph, the doors answer's `lit`, and GET /api/board, all Cypher on openings.rl.
import { useEffect, useMemo, useRef, useState } from "react";
import { api, type BoardResponse, type DoorsResponse, type GraphResponse } from "./api.ts";
import { Board } from "./Board.tsx";
import { quality } from "./quality.ts";

type Lit = DoorsResponse["lit"];
type Layout = { x: Float32Array; y: Float32Array; ok: Uint8Array };
type View = { s: number; x: number; y: number }; // zoom, and the graph point at the middle of the drawing

// A radial tree: each board hangs off its most played move in from one move nearer the start, and gets a slice of its
// parent's angle in proportion to how many boards hang below it. Every other move between boards is drawn too.
function layout(g: GraphResponse): Layout {
  const n = g.depth.length, kids: number[][] = Array.from({ length: n }, () => []), parent = new Int32Array(n).fill(-1);
  const best = new Float64Array(n).fill(-1);
  for (let i = 0; i < g.edges.length; i += 2) {
    const a = g.edges[i], b = g.edges[i + 1], w = g.games[i / 2] ?? 0;
    if (g.depth[a] >= 0 && g.depth[b] === g.depth[a] + 1 && w > best[b]) parent[b] = a, best[b] = w;
  }
  for (let b = 0; b < n; b++) if (parent[b] >= 0) kids[parent[b]].push(b);
  const order = [...g.depth.keys()].filter((i) => g.depth[i] >= 0).sort((a, b) => g.depth[a] - g.depth[b]);
  const weight = new Float64Array(n);
  for (let k = order.length - 1; k >= 0; k--) { const i = order[k]; weight[i] = kids[i].length ? kids[i].reduce((t, c) => t + weight[c], 0) : 1; }
  const ang = new Float64Array(n), span = new Float64Array(n), x = new Float32Array(n), y = new Float32Array(n), ok = new Uint8Array(n);
  // Scaled to where nearly every board is: the few long named lines run on past the edge, out of the way.
  const ds = g.depth.filter((d) => d >= 0).sort((p, q) => p - q), deepest = ds[Math.floor(ds.length * 0.97)];
  for (const i of order) {
    if (g.depth[i] === 0) span[i] = Math.PI * 2, ang[i] = -Math.PI / 2;
    let start = ang[i] - span[i] / 2;
    for (const c of kids[i]) { const s = (span[i] * weight[c]) / weight[i]; ang[c] = start + s / 2, span[c] = s, start += s; }
    // rings close together near the middle, where there are few boards, wider apart further out
    const r = Math.sqrt(g.depth[i] / deepest);
    x[i] = Math.cos(ang[i]) * r, y[i] = Math.sin(ang[i]) * r, ok[i] = 1;
  }
  return { x, y, ok };
}

const HOME: View = { s: 1, x: 0, y: 0 };
const moveNo = (depth: number) => (depth === 0 ? "Every game starts here" : `${depth} ${depth === 1 ? "move" : "moves"} from the start`);

// A move as a soft bend: out along the parent's ring, then in to the child, like a road between two rings. Built once,
// in graph units, so a redraw is one stroke per layer under a transform, not 16,000 curves worked out in JavaScript.
function bends(L: Layout, pairs: Iterable<[number, number]>) {
  const p = new Path2D();
  for (const [a, b] of pairs) {
    if (!L.ok[a] || !L.ok[b]) continue;
    const ra = Math.hypot(L.x[a], L.y[a]), rb = Math.hypot(L.x[b], L.y[b]), t = Math.atan2(L.y[b], L.x[b]), m = (ra + rb) / 2;
    p.moveTo(L.x[a], L.y[a]); p.quadraticCurveTo(Math.cos(t) * m, Math.sin(t) * m, L.x[b], L.y[b]);
  }
  return p;
}
function* pairsOf(E: number[], keep: (a: number, b: number) => boolean = () => true): Generator<[number, number]> {
  for (let i = 0; i < E.length; i += 2) if (keep(E[i], E[i + 1])) yield [E[i], E[i + 1]];
}
// Every move, in tiles by where it is, each with its box: zoomed in, only the tiles on screen are drawn.
function tiles(L: Layout, E: number[]) {
  const T = 10, by = new Map<number, { p: Path2D; box: number[]; pairs: [number, number][] }>();
  for (const [a, b] of pairsOf(E)) {
    if (!L.ok[a] || !L.ok[b]) continue;
    const key = Math.min(T - 1, Math.floor(((L.x[a] + L.x[b]) / 2 + 1.3) / 2.6 * T)) * T + Math.min(T - 1, Math.floor(((L.y[a] + L.y[b]) / 2 + 1.3) / 2.6 * T));
    const t = by.get(key) ?? by.set(key, { p: new Path2D(), box: [9, 9, -9, -9], pairs: [] }).get(key)!;
    t.pairs.push([a, b]);
    // the bend's control point stays inside the box of its ends and the circle between them, so pad by a little
    for (const i of [a, b]) t.box = [Math.min(t.box[0], L.x[i]), Math.min(t.box[1], L.y[i]), Math.max(t.box[2], L.x[i]), Math.max(t.box[3], L.y[i])];
  }
  return [...by.values()].map((t) => ({ p: bends(L, t.pairs), box: [t.box[0] - 0.08, t.box[1] - 0.08, t.box[2] + 0.08, t.box[3] + 0.08] }));
}
// Boards in buckets of a grid over the graph, so finding the one under the pointer looks at a few, not 14,000.
const CELL = 0.02;
function grid(L: Layout) {
  const g = new Map<number, number[]>();
  for (let i = 0; i < L.ok.length; i++) if (L.ok[i]) {
    const key = Math.floor(L.x[i] / CELL) * 4096 + Math.floor(L.y[i] / CELL);
    (g.get(key) ?? g.set(key, []).get(key)!).push(i);
  }
  return g;
}

export function Galaxy({ lit, boards, moves, roads, fam }: { lit: Lit; boards: number; moves: number; roads: number; fam: string }) {
  const [graph, setGraph] = useState<GraphResponse | null>(null);
  const [view, setView] = useState<View>(HOME);
  const [hover, setHover] = useState<{ n: number; px: number; py: number } | null>(null);
  const [picked, setPicked] = useState<BoardResponse | null>(null);
  const [size, setSize] = useState({ W: 0, H: 0, side: 0 });
  const ref = useRef<HTMLCanvasElement>(null), top = useRef<HTMLCanvasElement>(null), card = useRef<HTMLElement>(null);
  // The whole graph is the page's biggest answer (about 450 KB): asked for only as the section comes near.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) io.disconnect(), api.graph().then(setGraph, () => {}); }, { rootMargin: "1500px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  const L = useMemo(() => (graph ? layout(graph) : null), [graph]);
  const names = useMemo(() => {
    const m = new Map<number, string>();
    if (graph) for (let i = 0; i < graph.names.length; i += 2) m.set(graph.names[i] as number, graph.names[i + 1] as string);
    return m;
  }, [graph]);
  const sets = useMemo(() => ({ mine: new Set(lit.yours), road: new Set(lit.roads.flat()), ends: new Set(lit.roads.map((r) => r.at(-1)!)) }), [lit]);
  const lit2 = (i: number) => sets.mine.has(i) || sets.road.has(i);
  // Names in the order they claim room: your line's and the roads' first.
  const named = useMemo(() => [...names].sort(([a], [b]) => Number(lit2(b)) - Number(lit2(a))), [names, sets]); // eslint-disable-line react-hooks/exhaustive-deps
  const paths = useMemo(() => {
    if (!L || !graph) return null;
    const E = graph.edges;
    return {
      all: tiles(L, E),
      mine: bends(L, pairsOf(E, (a, b) => sets.mine.has(a) && sets.mine.has(b))),
      roads: bends(L, lit.roads.flatMap((r) => r.slice(1).map((n, j) => [r[j], n] as [number, number]))),
      cells: grid(L),
    };
  }, [L, graph, lit, sets]);

  // The drawing's size and the room the panel takes, read on resize only (reading styles per board froze the page).
  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const read = () => setSize({ W: cv.clientWidth, H: cv.clientHeight,
      side: card.current && getComputedStyle(card.current).position === "absolute" ? card.current.offsetWidth + 24 : 0 });
    read();
    const ro = new ResizeObserver(read);
    ro.observe(cv);
    return () => ro.disconnect();
  }, []);
  const { W, H, side } = size;
  const unit = Math.min(W - side, H) / 2 * 0.94, cx = (W - side) / 2;
  const toPx = (i: number, v: View = view) => [cx + (L!.x[i] - v.x) * unit * v.s, H / 2 + (L!.y[i] - v.y) * unit * v.s];
  // Never more than about 8 million pixels, so a big screen at 2x doesn't make every stroke four times the work; on low
  // graphics, one pixel per CSS pixel.
  const [low, setLow] = useState(quality.low);
  useEffect(() => quality.on(() => setLow(quality.low)), []);
  const dprOf = () => Math.min(low ? 1 : devicePixelRatio, 2, Math.sqrt(8e6 / Math.max(1, W * H)));
  const fit = (cv: HTMLCanvasElement, dpr: number) => {
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) cv.width = Math.round(W * dpr), cv.height = Math.round(H * dpr);
    return cv.getContext("2d")!;
  };

  // The graph itself: redrawn only when the view, the answer or the size changes, once a frame at most.
  useEffect(() => {
    const cv = ref.current;
    if (!cv || !L || !graph || !paths || !W) return;
    const raf = requestAnimationFrame(() => {
      const dpr = dprOf(), c = fit(cv, dpr), v = view, k = unit * v.s;
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.clearRect(0, 0, cv.width, cv.height);
      // graph units to device pixels; line widths are given in CSS pixels, so divided by k
      c.setTransform(dpr * k, 0, 0, dpr * k, dpr * (cx - v.x * k), dpr * (H / 2 - v.y * k));
      const z = Math.min(1.8, Math.pow(v.s, 0.3)), px = 1 / k;
      c.lineCap = "round";
      const q = 1.6 * z * px, x0 = v.x - (cx + 60) / k, x1 = v.x + (W - cx + 60) / k, y0 = v.y - (H / 2 + 60) / k, y1 = v.y + (H / 2 + 60) / k;
      c.strokeStyle = "rgb(242 231 214 / 0.16)", c.lineWidth = 0.8 * z * px;
      for (const t of paths.all) if (t.box[0] < x1 && t.box[2] > x0 && t.box[1] < y1 && t.box[3] > y0) c.stroke(t.p);
      // every board on screen as a small square, in one fill
      c.beginPath();
      for (let i = 0; i < L.ok.length; i++) if (L.ok[i] && L.x[i] > x0 && L.x[i] < x1 && L.y[i] > y0 && L.y[i] < y1) c.rect(L.x[i] - q / 2, L.y[i] - q / 2, q, q);
      c.fillStyle = "rgb(242 231 214 / 0.7)", c.fill();
      // Your boards: pale stone. Their roads: red, over a faint kerb so they read on the night blue.
      c.strokeStyle = "#E8DCC4", c.lineWidth = 1.8 * z * px, c.stroke(paths.mine);
      c.strokeStyle = "rgb(246 238 221 / 0.25)", c.lineWidth = 5 * z * px, c.stroke(paths.roads);
      c.strokeStyle = "#C4523A", c.lineWidth = 2.6 * z * px, c.stroke(paths.roads);
      c.beginPath();
      for (const e of sets.ends) if (L.ok[e]) c.moveTo(L.x[e] + 4 * z * px, L.y[e]), c.arc(L.x[e], L.y[e], 4 * z * px, 0, Math.PI * 2);
      c.fillStyle = "#F2A65A", c.fill();
      const o = graph.depth.indexOf(0);
      c.beginPath(); c.arc(L.x[o], L.y[o], 6 * z * px, 0, Math.PI * 2); c.fillStyle = "#F2E7D6"; c.fill();
      // Names along your line and their roads once you're close enough to read them; every name closer still.
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (v.s >= 4) {
        const fs = Math.min(18, 10 + v.s / 2), taken: number[][] = [];
        c.font = `400 ${fs}px Marcellus, Georgia, serif`, c.fillStyle = "#F2E7D6", c.textBaseline = "middle";
        for (const [i, name] of named) {
          if (!L.ok[i] || !(lit2(i) || v.s >= 12)) continue;
          const [x, y] = toPx(i, v);
          if (x < 0 || x > W - side || y < 0 || y > H) continue;
          const t = name.length > 40 ? name.slice(0, 39) + "…" : name, w = c.measureText(t).width, r = [x + 6, y - fs / 2 - 3, x + 14 + w, y + fs / 2 + 3];
          if (taken.some((b) => r[0] < b[2] && r[2] > b[0] && r[1] < b[3] && r[3] > b[1])) continue;
          taken.push(r), c.fillText(t, x + 8, y);
        }
      }
    });
    return () => cancelAnimationFrame(raf);
  }, [L, graph, paths, view, W, H, side, named, sets, low]); // eslint-disable-line react-hooks/exhaustive-deps

  // The rings round the hovered and the open board, on their own layer: hovering never redraws the graph.
  useEffect(() => {
    const cv = top.current;
    if (!cv || !L || !W) return;
    const dpr = dprOf(), c = fit(cv, dpr);
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, W, H);
    const ring = (i: number, r: number, col: string) => { const [x, y] = toPx(i); c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.strokeStyle = col; c.lineWidth = 2; c.stroke(); };
    if (hover && L.ok[hover.n]) ring(hover.n, 8, "#F2A65A");
    if (picked && L.ok[picked.n]) ring(picked.n, 9, "#FBF5EA");
  }, [L, hover, picked, view, W, H, side]); // eslint-disable-line react-hooks/exhaustive-deps

  // Zoom about a point in the drawing (CSS px), keeping that point still.
  const zoomAt = (f: number, px?: number, py?: number) => setView((v) => {
    const s = Math.min(60, Math.max(1, v.s * f)), ax = px ?? cx, ay = py ?? H / 2;
    const gx = v.x + (ax - cx) / (unit * v.s), gy = v.y + (ay - H / 2) / (unit * v.s);
    return s === 1 ? HOME : { s, x: gx - (ax - cx) / (unit * s), y: gy - (ay - H / 2) / (unit * s) };
  });
  const nearest = (px: number, py: number) => {
    if (!paths || !unit) return -1;
    const k = unit * view.s, gx = view.x + (px - cx) / k, gy = view.y + (py - H / 2) / k, reach = 14 / k;
    const c0 = Math.floor((gx - reach) / CELL), c1 = Math.floor((gx + reach) / CELL), r0 = Math.floor((gy - reach) / CELL), r1 = Math.floor((gy + reach) / CELL);
    let best = -1, bd = reach * reach;
    for (let a = c0; a <= c1; a++) for (let b = r0; b <= r1; b++) for (const i of paths.cells.get(a * 4096 + b) ?? []) {
      const d = (L!.x[i] - gx) ** 2 + (L!.y[i] - gy) ** 2;
      // lit boards win near-ties: they're what you're looking for
      if (d < bd * (lit2(i) && !lit2(best) ? 2 : 1)) bd = d, best = i;
    }
    return best;
  };
  const open = (n: number) => api.board(n).then(setPicked, () => {});

  // Ctrl or cmd and the wheel zooms; a plain wheel scrolls the page as usual.
  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const wheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      const r = cv.getBoundingClientRect();
      zoomAt(Math.exp(-e.deltaY * 0.0025), e.clientX - r.left, e.clientY - r.top);
    };
    cv.addEventListener("wheel", wheel, { passive: false });
    return () => cv.removeEventListener("wheel", wheel);
  });

  // Pointer: drag to move, a click (no drag) opens the nearest board, two fingers pinch to zoom.
  const drag = useRef<{ x: number; y: number; moved: boolean; pts: Map<number, [number, number]>; pinch: number } | null>(null);
  const local = (e: { clientX: number; clientY: number }) => { const r = ref.current!.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top] as const; };
  const label = (i: number) => names.get(i) ?? (graph && graph.depth[i] === 0 ? "The starting position" : "A board with no name of its own");
  const where = (i: number) => (sets.mine.has(i) ? "on your line" : sets.ends.has(i) ? "where another move order joins your line" : sets.road.has(i) ? "on another move order's road" : "");

  return (
    <section className="galaxy" aria-labelledby="galaxy-title">
      <div className="galaxy-words">
        <h2 id="galaxy-title">The whole graph</h2>
        <p>All {boards.toLocaleString("en-AU")} boards Relate holds, joined by {moves.toLocaleString("en-AU")} moves. The
          starting position is in the middle, and each ring out is one more move into the game. Each first move gets its own
          wedge of the circle, so your {fam} sits in one part of it, and the other move orders loop in from other wedges.</p>
      </div>
      <div className="galaxy-draw">
        <canvas ref={ref} role="img" style={{ cursor: view.s > 1 ? "grab" : "pointer" }}
          aria-label={`The whole graph: ${boards} boards and ${moves} moves, with your ${fam} and ${roads} other move orders into it lit.`}
          onPointerDown={(e) => {
            const [x, y] = local(e);
            drag.current ??= { x, y, moved: false, pts: new Map(), pinch: 0 };
            drag.current.pts.set(e.pointerId, [x, y]);
            if (e.pointerType === "mouse" || drag.current.pts.size === 2) e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            const [x, y] = local(e), d = drag.current;
            if (d && d.pts.has(e.pointerId) && (e.pointerType === "mouse" ? e.buttons === 1 : d.pts.size === 2)) {
              const [ox, oy] = d.pts.get(e.pointerId)!;
              d.pts.set(e.pointerId, [x, y]);
              if (d.pts.size === 2) {
                const [[ax, ay], [bx, by]] = [...d.pts.values()], dist = Math.hypot(ax - bx, ay - by);
                if (d.pinch) zoomAt(dist / d.pinch, (ax + bx) / 2, (ay + by) / 2);
                d.pinch = dist, d.moved = true;
                return;
              }
              if (Math.abs(x - d.x) + Math.abs(y - d.y) > 4) d.moved = true;
              if (d.moved) setView((v) => (v.s === 1 ? v : { ...v, x: v.x - (x - ox) / (unit * v.s), y: v.y - (y - oy) / (unit * v.s) }));
              if (hover) setHover(null);
              return;
            }
            // only a change of board re-renders; the tip sits by the board, not the pointer
            if (e.pointerType === "mouse" && L) { const n = nearest(x, y); if (n !== (hover?.n ?? -1)) setHover(n >= 0 ? { n, px: toPx(n)[0], py: toPx(n)[1] } : null); }
          }}
          onPointerUp={(e) => {
            const d = drag.current;
            if (!d) return;
            d.pts.delete(e.pointerId);
            if (!d.moved && L) { const [x, y] = local(e), n = nearest(x, y); if (n >= 0) open(n); }
            if (!d.pts.size) drag.current = null;
          }}
          onPointerCancel={() => (drag.current = null)}
          onPointerLeave={() => setHover(null)}
          onDoubleClick={(e) => { const [x, y] = local(e); zoomAt(2.5, x, y); }} />
        <canvas ref={top} className="galaxy-top" aria-hidden="true" />
        {!L && <p className="galaxy-wait">Drawing the graph...</p>}
        {hover && graph && (
          <p className="galaxy-tip" style={{ left: hover.px + 16, top: hover.py + 16 }}>
            <b>{label(hover.n)}</b><span>{moveNo(graph.depth[hover.n])}{where(hover.n) && `, ${where(hover.n)}`}</span>
          </p>
        )}
        <aside ref={card} className="galaxy-card" aria-live="polite">
          <div className="galaxy-tools">
            <button className="step" aria-label="Zoom in" onClick={() => zoomAt(2)}>+</button>
            <button className="step" aria-label="Zoom out" onClick={() => zoomAt(0.5)}>−</button>
            <button className="act quiet" onClick={() => setView(HOME)} disabled={view.s === 1}>Reset zoom</button>
          </div>
          <ul className="galaxy-key" aria-label="What the lines mean">
            <li><i className="k-all" />Every other move</li>
            <li><i className="k-mine" />Your {fam}</li>
            <li><i className="k-road" />{roads} other move orders into it</li>
            <li><i className="k-join" />Where each one joins your line</li>
          </ul>
          {picked ? (<>
            <div className="galaxy-head">
              <h3>{label(picked.n)}</h3>
              <button className="close" aria-label="Close the board" onClick={() => setPicked(null)}>×</button>
            </div>
            <p className="galaxy-sub">{moveNo(picked.depth)}{where(picked.n) && `, ${where(picked.n)}`}</p>
            <Board fen={picked.fen} size={240} />
            {([["Moves into this board", picked.ins], ["Moves out of this board", picked.outs]] as const).map(([title, list]) => list.length > 0 && (
              <div key={title} className="galaxy-moves">
                <p className="galaxy-mt">{title} <span>({list.length})</span></p>
                <ul>
                  {list.slice(0, 5).map((m) => (
                    <li key={`${m.n}-${m.san}`}>
                      <button onClick={() => (open(m.n), L && setView((v) => ({ s: Math.max(v.s, 6), x: L.x[m.n], y: L.y[m.n] })))}>
                        <b>{m.san}</b><span>{m.games ? `${m.games.toLocaleString("en-AU")} ${m.games === 1 ? "game" : "games"}` : "a named line"}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
            <details className="galaxy-q"><summary>The Cypher behind it</summary><pre className="cypher">{picked.cypher}</pre></details>
          </>) : (<>
            <h3>Click any board</h3>
            <p className="galaxy-sub">The board opens here, with every move into and out of it.</p>
            <p className="galaxy-how">Double-click, pinch, or ctrl and scroll to zoom. Drag to move.</p>
          </>)}
        </aside>
      </div>
    </section>
  );
}
