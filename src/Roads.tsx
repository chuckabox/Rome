// One side road drawn as real roads (references: the Ayla interactive map for the roads, Red Blob Games for poking a
// graph; DESIGN.md). Your line and their road leave the start together, split, and both run into a roundabout: Rome,
// the shared board in its middle. On first view two cars drive in and arrive together. Every junction is a move tag:
// click one and that road's car drives there and the board shows the position after it.
import { Chess } from "chess.js";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Board } from "./Board.tsx";
import { moveLabel, SideRoadSign } from "./Lanes.tsx";

const W = 1000, H = 460, CY = 230, START = 36;
const RX = 800, RR = 150; // roundabout centre x and the radius of its road
const BOARD = 176;
const TRUNK_STEP = 92;

// The strong ease-in-out from the animate skill: cubic-bezier(0.77, 0, 0.175, 1), solved for x.
function bezier(x1: number, y1: number, x2: number, y2: number) {
  const f = (a: number, b: number, t: number) => 3 * a * t * (1 - t) ** 2 + 3 * b * t * t * (1 - t) + t ** 3;
  return (x: number) => {
    let lo = 0, hi = 1, t = x;
    for (let i = 0; i < 24; i++) (f(x1, x2, t) < x ? (lo = t) : (hi = t)), (t = (lo + hi) / 2);
    return f(y1, y2, t);
  };
}
const easeInOut = bezier(0.77, 0, 0.175, 1);

const fens = (moves: string[]) => {
  const c = new Chess();
  return [c.fen(), ...moves.map((m) => (c.move(m), c.fen()))];
};

type Lane = "yours" | "theirs";

export function Roads({ yours, theirs, flip = false, drive = true }: {
  yours: string[]; theirs: string[]; flip?: boolean; drive?: boolean;
}) {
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

  // Where each car is (a distance along its road), and which road's step the board shows.
  const reduce = typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  const [step, setStep] = useState<Record<Lane, number>>({ yours: yours.length, theirs: theirs.length });
  const [shown, setShown] = useState<Lane | null>(null);
  const [dist, setDist] = useState<Record<Lane, number>>({ yours: 0, theirs: 0 });
  const distRef = useRef(dist);
  distRef.current = dist;
  const raf = useRef(0);
  const driveTo = (to: Record<Lane, number>, ms: number) => {
    cancelAnimationFrame(raf.current);
    const from = { ...distRef.current }, t0 = performance.now();
    if (reduce || ms === 0) return setDist(to);
    const tick = (now: number) => {
      const p = Math.min(1, (now - t0) / ms), e = easeInOut(p);
      setDist({ yours: from.yours + (to.yours - from.yours) * e, theirs: from.theirs + (to.theirs - from.theirs) * e });
      if (p < 1) raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
  };
  // First view: both cars drive the whole way in and arrive together.
  useEffect(() => {
    if (!stops) return;
    driveTo({ yours: stops.yours.at(-1)!, theirs: stops.theirs.at(-1)! }, drive ? 2400 : 0);
    return () => cancelAnimationFrame(raf.current);
  }, [stops]);

  const pick = (lane: Lane, i: number) => {
    if (!stops) return;
    const next = { ...step, [lane]: i };
    // A tag on the shared trunk moves both cars.
    if (i <= k) next.yours = next.theirs = i;
    setStep(next);
    setShown(lane);
    driveTo({ yours: stops.yours[next.yours], theirs: stops.theirs[next.theirs] }, 450);
  };

  const car = (lane: Lane) => {
    const el = refs[lane].current;
    if (!el) return null;
    // It stops just short of a junction so its move tag stays readable, and faces the way it drives.
    const at = Math.max(dist[lane] - 30, 0);
    const q = el.getPointAtLength(at), p = el.getPointAtLength(Math.max(at - 2, 0));
    if (at < 2) (p.x = q.x - 1), (p.y = q.y);
    const deg = (Math.atan2(q.y - p.y, q.x - p.x) * 180) / Math.PI;
    return (
      <g className={`car ${lane}`} transform={`translate(${q.x} ${q.y}) rotate(${deg})`} aria-hidden="true">
        <rect x={-13} y={-8} width={26} height={16} rx={5} />
        <rect className="glass" x={2} y={-6} width={6} height={12} rx={2} />
        <rect className="glass" x={-9} y={-6} width={5} height={12} rx={2} />
      </g>
    );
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

  const fen = shown ? positions[shown][step[shown]] : positions.yours.at(-1)!;
  const arrived = shown === null || step[shown] === lanes[shown].length;
  const caption = arrived ? "" : `After ${lanes[shown!].slice(0, step[shown!]).map(moveLabel).join(" ") || "nothing yet"}`;

  return (
    <figure className={tall ? "roads tall" : "roads"}>
      <svg viewBox={tall ? `0 0 ${H} ${W}` : `0 0 ${W} ${H}`} role="img"
        aria-label={`Two roads to one board. Your line: ${yours.map(moveLabel).join(" ")}. Their road: ${theirs.map(moveLabel).join(" ")}.`}>
        <g transform={tall ? `translate(${H} 0) rotate(90)` : undefined}>
        {/* The roundabout: a ring of road round the board. */}
        <circle className="road-edge" cx={RX} cy={CY} r={RR} />
        <circle className="road-top" cx={RX} cy={CY} r={RR} />
        <circle className="centre-line" cx={RX} cy={CY} r={RR} />
        <circle className="island" cx={RX} cy={CY} r={RR - 22} />
        {(["theirs", "yours"] as const).map((lane) => (
          <g key={lane} className={`way ${lane}`}>
            <path className="road-edge" d={d[lane]} />
            <path ref={refs[lane]} className="road-top" d={d[lane]} />
            <path className="centre-line" d={d[lane]} />
          </g>
        ))}
        <g transform={up(RX, CY)}>
          <svg x={RX - BOARD / 2} y={CY - BOARD / 2} width={BOARD} height={BOARD} viewBox="0 0 8 8">
            <Board fen={fen} flip={flip} size={8} />
          </svg>
        </g>
        {/* Road names sit outside the roads; on a phone, inside the loop between them. */}
        <text className="road-name" x={forkX + (tall ? 330 : 180)} y={tall ? CY - 70 : CY - 170} transform={up(forkX + 330, CY - 70)}>Your line</text>
        <text className="road-name" x={forkX + (tall ? 330 : 180)} y={tall ? CY + 70 : CY + 184} transform={up(forkX + 330, CY + 70)}>
          {tall ? "Their road" : "Their road, taken by real players"}
        </text>
        {/* The side-road sign where their road turns off. */}
        <g className="sign"><SideRoadSign x={forkX + 118} y={CY + 64} size={28} /></g>
        <text className="rome" x={tall ? RX : RX} y={tall ? CY : CY - RR - 26}
          transform={tall ? `rotate(-90 ${RX} ${CY}) translate(0 ${RR + 44})` : undefined}>{caption}</text>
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
        {car("theirs")}
        {car("yours")}
        </g>
      </svg>
      <figcaption className="visually-hidden" aria-live="polite">{caption || "Both roads reach the same board"}</figcaption>
    </figure>
  );
}
