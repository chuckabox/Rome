// The footer's credits drawn as the page draws everything else: roads in the metro map's casing, each named like a
// street, merging into one line that ends at Rome. All roads lead to Rome; these are the ones this site came in on.

// Ordered by road: top outer, top inner, the middle road, bottom inner, bottom outer. Short labels go on the inner
// roads and the middle one, so the roads merging in from outside never cross a label.
const CREDITS = [
  { name: "Relate by Neo4j", note: "the graph database every answer comes from", href: "https://relate.devpost.com/" },
  { name: "Lichess open database", note: "216,857 club games, CC0", href: "https://database.lichess.org/" },
  { name: "MIT licence", note: "npm install, then npm start" },
  { name: "Cinzel, Marcellus, Overpass Mono", note: "open fonts" },
  { name: "Poly Haven and Poly Pizza", note: "the chess set, the Colosseum and the cypresses", href: "https://polyhaven.com/" },
]

const C = 1; // 45-degree turns: dx equals dy

function Label({ c, x, y, stack }: { c: (typeof CREDITS)[number]; x: number; y: number; stack?: boolean }) {
  const text = (
    <text x={x} y={stack ? y - 26 : y}>
      <tspan className="f-name">{c.name}</tspan>
      <tspan className="f-note" {...(stack ? { x, dy: 24 } : { dx: 14 })}>{c.note}</tspan>
    </text>
  );
  return c.href ? <a href={c.href}>{text}</a> : text;
}

function Rome({ x, y, r, end }: { x: number; y: number; r: number; end?: boolean }) {
  const tx = end ? x + r : x, anchor = end ? "end" : "middle";
  return (
    <a href="#top" className="f-rome" aria-label="Rome: back to the top">
      <rect className="f-end" x={x - r} y={y - r} width={2 * r} height={2 * r} />
      <text className="f-rome-name" x={tx} y={y + r + 40} textAnchor={anchor}>Rome</text>
      <text className="f-note" x={tx} y={y + r + 66} textAnchor={anchor}>back to the top</text>
    </a>
  );
}

export function FootMap() {
  // Wide: five roads come in from the left edge and merge, one by one, into the middle road.
  const W = 1340, TRUNK = 152, ROME = 1250;
  const ys = [40, 96, 152, 208, 264];
  const bends = [800, 690, 0, 735, 960]; // joins spread out along the line, inner roads first
  const wide = ys.map((y, i) => {
    if (y === TRUNK) return { d: `M0 ${y} H${ROME}`, join: null };
    const dy = TRUNK - y, b = bends[i];
    return { d: `M0 ${y} H${b} l${Math.abs(dy) * C} ${dy} H${ROME}`, join: b + Math.abs(dy) };
  });

  // Narrow: the roads stack down the page and turn into one line on the right that runs down to Rome.
  const NW = 400, X = 372, rowY = (i: number) => 64 + i * 92, romeY = rowY(CREDITS.length) + 30;
  const narrow = CREDITS.map((_, i) => `M0 ${rowY(i)} H${X - 24} l24 24 V${romeY}`);

  return (
    <>
      <svg className="metro foot-map wide" viewBox={`0 0 ${W} 300`} aria-label="Credits: five roads into Rome">
        {wide.map((r, i) => <path key={`c${i}`} className="m-casing" d={r.d} />)}
        {wide.map((r, i) => <path key={`l${i}`} className="m-line" d={r.d} />)}
        {CREDITS.map((c, i) => <Label key={c.name} c={c} x={40} y={ys[i] - 18} />)}
        <Rome x={ROME} y={TRUNK} r={34} />
      </svg>
      <svg className="metro foot-map narrow" viewBox={`0 0 ${NW} ${romeY + 110}`} aria-label="Credits: five roads into Rome">
        {narrow.map((d, i) => <path key={`c${i}`} className="m-casing" d={d} />)}
        {narrow.map((d, i) => <path key={`l${i}`} className="m-line" d={d} />)}
        {CREDITS.map((c, i) => <Label key={c.name} c={c} x={8} y={rowY(i) - 16} stack />)}
        <Rome x={X} y={romeY} r={24} end />
      </svg>
    </>
  );
}
