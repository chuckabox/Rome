// The footer's credits drawn the way the road viewer draws a way in: pale stone roads with a kerb, each named like a
// street, curving in one by one to a roundabout called Rome. All roads lead to Rome; these are the ones this site
// came in on. The roundabout goes back to the top.

// Ordered by road: top outer, top inner, the middle road, bottom inner, bottom outer. Short labels go on the inner
// roads and the middle one, so the roads curving in from outside never cross a label.
const CREDITS = [
  { name: "Relate by Neo4j", note: "the graph database every answer comes from", href: "https://relate.devpost.com/" },
  { name: "Lichess open database", note: "216,857 club games, CC0", href: "https://database.lichess.org/" },
  { name: "MIT licence", note: "npm install, then npm start" },
  { name: "Cinzel, Marcellus, Overpass Mono", note: "open fonts" },
  { name: "Poly Haven and Poly Pizza", note: "the chess set, the Colosseum and the cypresses", href: "https://polyhaven.com/" },
];

function Label({ c, x, y, stack }: { c: (typeof CREDITS)[number]; x: number; y: number; stack?: boolean }) {
  const text = (
    <text x={x} y={stack ? y - 26 : y}>
      <tspan className="f-name">{c.name}</tspan>
      <tspan className="f-note" {...(stack ? { x, dy: 24 } : { dx: 14 })}>{c.note}</tspan>
    </text>
  );
  return c.href ? <a href={c.href}>{text}</a> : text;
}

// The roundabout, as in the road viewer: a kerb, a basalt ring, and Rome written on the island.
function Rome({ x, y, r }: { x: number; y: number; r: number }) {
  return (
    <a href="#top" className="f-rome" aria-label="Rome: back to the top">
      <circle className="fm-kerb" cx={x} cy={y} r={r} />
      <circle className="fm-ring" cx={x} cy={y} r={r} />
      <circle className="fm-island" cx={x} cy={y} r={r - 16} />
      <text className="f-rome-name" x={x} y={y + 9} textAnchor="middle">Rome</text>
      <text className="f-note" x={x} y={y + r + 40} textAnchor="middle">back to the top</text>
    </a>
  );
}

export function FootMap() {
  // Wide: five roads come in from the left edge and curve, one by one, into the middle road.
  const W = 1360, TRUNK = 184, ROME = 1270, R = 62;
  const ys = [40, 112, 184, 256, 328];
  const bends = [820, 700, 0, 740, 960]; // where each starts to curve in: inner roads first, after their labels
  const wide = ys.map((y, i) => {
    if (y === TRUNK) return `M0 ${y} H${ROME - R}`;
    const dy = TRUNK - y, b = bends[i], l = Math.abs(dy) * 1.3;
    return `M0 ${y} H${b} C${b + l / 2} ${y} ${b + l / 2} ${TRUNK} ${b + l} ${TRUNK} H${ROME - R}`;
  });

  // Narrow: the roads stack down the page and curve into one road on the right that runs down to Rome.
  const NW = 400, X = 350, rowY = (i: number) => 64 + i * 92, romeY = rowY(CREDITS.length) + 60, NR = 40;
  const narrow = CREDITS.map((_, i) => `M0 ${rowY(i)} H${X - 30} Q${X} ${rowY(i)} ${X} ${rowY(i) + 30} V${romeY - NR}`);

  return (
    <>
      <svg className="foot-map wide" viewBox={`0 0 ${W} 400`} aria-label="Credits: five roads into Rome">
        {wide.map((d, i) => <path key={`k${i}`} className="fm-kerb" d={d} />)}
        {wide.map((d, i) => <path key={`r${i}`} className="fm-road" d={d} />)}
        {CREDITS.map((c, i) => <Label key={c.name} c={c} x={40} y={ys[i] - 24} />)}
        <Rome x={ROME} y={TRUNK} r={R} />
      </svg>
      <svg className="foot-map narrow" viewBox={`0 0 ${NW} ${romeY + 80}`} aria-label="Credits: five roads into Rome">
        {narrow.map((d, i) => <path key={`k${i}`} className="fm-kerb" d={d} />)}
        {narrow.map((d, i) => <path key={`r${i}`} className="fm-road" d={d} />)}
        {CREDITS.map((c, i) => <Label key={c.name} c={c} x={8} y={rowY(i) - 18} stack />)}
        <Rome x={X} y={romeY} r={NR} />
      </svg>
    </>
  );
}
