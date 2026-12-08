// Builds openings.rl, the Relate store, from two CC0 sources:
//   data/*.tsv     Lichess's named openings (committed)
//   data/games/    a fixed slice of Lichess's October 2026 rated games (downloaded here if missing, not committed)
//   npm run graph      (deletes and rebuilds openings.rl, then prints the counts)
// The only thing that writes the store. Same board = pieces, side to move and castling rights (FEN fields 1 to 3);
// en passant and move counters are ignored, as players count transpositions.
import { createWriteStream, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { zstdDecompressSync } from "node:zlib";
import { Chess } from "chess.js";

const { Database } = createRequire(import.meta.url)("@relate/relate");
const ROOT = join(import.meta.dirname, "..");
const STORE = join(ROOT, "openings.rl");

// The game slice: the first 100 MB of one month, so every build reads the same games.
const MONTH = "2026-10";
const BYTES = 100 * 1024 * 1024;
const GAMES_FILE = join(ROOT, "data", "games", `lichess_${MONTH}_first${BYTES / 1024 / 1024}MB.pgn.zst`);
const PLIES = 16; // how deep into each game we look
const MIN_GAMES = 20; // a real move enters the graph once this many games played it
const RATING = [1400, 2300]; // club players: the average of both ratings

const keyOf = (fen: string) => fen.split(" ").slice(0, 3).join(" ");
const START = keyOf(new Chess().fen());

type Edge = { from: string; to: string; san: string; games: number };
const fens = new Map<string, string>(); // key -> first FEN seen
const edges = new Map<string, Edge>(); // "from>to"
const edge = (from: string, to: string, san: string) => {
  const id = `${from}>${to}`;
  return edges.get(id) ?? edges.set(id, { from, to, san, games: 0 }).get(id)!;
};

// 1. Named openings.
type Opening = { id: string; eco: string; name: string; pgn: string; plies: number };
const openings: Opening[] = [];
const passes: { id: string; key: string; ply: number }[] = [];
const named = new Set<string>(); // moves that are part of a named line: always kept
const endsHere = new Map<string, string>(); // position key -> shortest-named opening ending there
for (const file of ["a", "b", "c", "d", "e"]) {
  const lines = readFileSync(join(ROOT, "data", `${file}.tsv`), "utf8").trim().split("\n").slice(1);
  for (const line of lines) {
    const [eco, name, pgn] = line.replace(/\r$/, "").split("\t");
    const id = `${eco}|${name}|${pgn}`; // a name can have several move lists
    const board = new Chess();
    let key = START;
    fens.set(key, board.fen());
    const seen = [key];
    for (const san of pgn.split(/\s+/).filter((t) => !/^\d+\.+$/.test(t))) {
      board.move(san); // throws on a bad move: the data is wrong, stop
      const next = keyOf(board.fen());
      if (!fens.has(next)) fens.set(next, board.fen());
      edge(key, next, san);
      named.add(`${key}>${next}`);
      seen.push(next);
      key = next;
    }
    if (!endsHere.has(key) || name.length < endsHere.get(key)!.length) endsHere.set(key, name);
    openings.push({ id, eco, name, pgn, plies: seen.length - 1 });
    seen.forEach((k, ply) => passes.push({ id, key: k, ply }));
  }
}

// 2. Real games: count every move in the first PLIES plies.
if (!existsSync(GAMES_FILE)) {
  console.log(`downloading the first ${BYTES / 1024 / 1024} MB of Lichess ${MONTH} games (CC0)...`);
  mkdirSync(join(ROOT, "data", "games"), { recursive: true });
  const url = `https://database.lichess.org/standard/lichess_db_standard_rated_${MONTH}.pgn.zst`;
  const res = await fetch(url, { headers: { Range: `bytes=0-${BYTES - 1}` } });
  if (res.status !== 206 || !res.body) throw new Error(`download failed: ${res.status}`);
  await pipeline(Readable.fromWeb(res.body), createWriteStream(GAMES_FILE));
}

// Lichess files put a zstd skippable frame ("P*M\x18" + 4-byte size) before each block, and Node's decoder stops at
// them. So cut at the markers and decompress each block alone; the last block is cut off by the slice: dropped.
function* gameLines() {
  const buf = readFileSync(GAMES_FILE);
  const MAGIC = Buffer.from([0x50, 0x2a, 0x4d, 0x18]);
  const starts: number[] = [];
  for (let i = buf.indexOf(MAGIC); i !== -1; i = buf.indexOf(MAGIC, i + 4)) starts.push(i);
  let rest = "";
  for (let s = 0; s + 1 < starts.length; s++) {
    const from = starts[s] + 8 + buf.readUInt32LE(starts[s] + 4);
    const parts = (rest + zstdDecompressSync(buf.subarray(from, starts[s + 1])).toString()).split("\n");
    rest = parts.pop()!;
    yield* parts;
  }
}

let gamesRead = 0;
let gamesUsed = 0;
let elo: number[] = [];
for (const line of gameLines()) {
  if (line.startsWith("[WhiteElo ")) elo[0] = Number(line.split('"')[1]);
  else if (line.startsWith("[BlackElo ")) elo[1] = Number(line.split('"')[1]);
  else if (line.startsWith("1.")) {
    gamesRead++;
    const avg = (elo[0] + elo[1]) / 2;
    elo = [];
    if (!(avg >= RATING[0] && avg <= RATING[1])) continue;
    gamesUsed++;
    const sans = line
      .replace(/\{[^}]*\}/g, " ") // clock comments
      .split(/\s+/)
      .filter((t) => t && !/^\d+\.+$/.test(t) && !/^(1-0|0-1|1\/2-1\/2|\*)$/.test(t))
      .slice(0, PLIES);
    const board = new Chess();
    let key = START;
    try {
      for (const san of sans) {
        board.move(san);
        const next = keyOf(board.fen());
        const e = edges.get(`${key}>${next}`);
        if (e) e.games++;
        else edges.set(`${key}>${next}`, { from: key, to: next, san, games: 1 });
        if (!fens.has(next)) fens.set(next, board.fen());
        key = next;
      }
    } catch {
      // an unreadable move: keep what came before it
    }
  }
}

// 3. Keep named moves and real moves with MIN_GAMES+, and only positions reachable from the start through them.
const kept = [...edges.entries()].filter(([id, e]) => named.has(id) || e.games >= MIN_GAMES).map(([, e]) => e);
const out = new Map<string, Edge[]>();
for (const e of kept) (out.get(e.from) ?? out.set(e.from, []).get(e.from)!).push(e);
const depth = new Map([[START, 0]]);
for (let layer = [START]; layer.length; ) {
  const next: string[] = [];
  for (const k of layer) for (const e of out.get(k) ?? []) if (!depth.has(e.to)) { depth.set(e.to, depth.get(k)! + 1); next.push(e.to); }
  layer = next;
}
const graphEdges = kept.filter((e) => depth.has(e.from) && depth.has(e.to));

// Each position's road: the most-played way to reach it at its shortest depth, and a label, the last named opening
// on that road. The page shows these as "their" lane.
const road = new Map<string, string[]>([[START, []]]);
const label = new Map<string, string>([[START, "Starting position"]]);
const into = new Map<string, Edge[]>();
for (const e of graphEdges) if (depth.get(e.to) === depth.get(e.from)! + 1) (into.get(e.to) ?? into.set(e.to, []).get(e.to)!).push(e);
for (const k of [...depth.keys()].sort((a, b) => depth.get(a)! - depth.get(b)!)) {
  if (k === START) continue;
  const best = into.get(k)!.reduce((a, b) => (b.games > a.games ? b : a));
  road.set(k, [...road.get(best.from)!, best.san]);
  label.set(k, endsHere.get(k) ?? label.get(best.from)!);
}

// 4. Write the store.
rmSync(STORE, { force: true });
const db = Database.open(STORE);
const conn = db.connect();
const run = (cypher: string, params?: object) => conn.query(cypher, params);
const batched = (cypher: string, rows: object[]) => {
  for (let i = 0; i < rows.length; i += 2000) run(cypher, { rows: rows.slice(i, i + 2000) });
};
run("CREATE CONSTRAINT position_key FOR (p:Position) REQUIRE p.key IS UNIQUE");
run("CREATE CONSTRAINT opening_id FOR (o:Opening) REQUIRE o.id IS UNIQUE");
batched(
  "UNWIND $rows AS r CREATE (:Position {key: r.key, fen: r.fen, road: r.road, label: r.label})",
  [...depth.keys()].map((key) => ({ key, fen: fens.get(key), road: road.get(key)!.join(" "), label: label.get(key) })),
);
batched("UNWIND $rows AS r CREATE (:Opening {id: r.id, eco: r.eco, name: r.name, pgn: r.pgn, plies: r.plies})", openings);
batched(
  "UNWIND $rows AS r MATCH (a:Position {key: r.from}), (b:Position {key: r.to}) CREATE (a)-[:MOVE {san: r.san, games: r.games}]->(b)",
  graphEdges,
);
batched(
  "UNWIND $rows AS r MATCH (o:Opening {id: r.id}), (p:Position {key: r.key}) CREATE (o)-[:PASSES {ply: r.ply}]->(p)",
  passes,
);

// 5. The proof: are there side roads for every kind of opening?
const one = (cypher: string) => Object.values(run(cypher).rows[0] ?? {})[0];
console.log(`games read ${gamesRead}, used ${gamesUsed} (average rating ${RATING.join(" to ")}), first ${PLIES} plies`);
console.log("openings ", one("MATCH (o:Opening) RETURN count(o)"));
console.log("positions", one("MATCH (p:Position) RETURN count(p)"));
console.log("moves    ", one("MATCH ()-[m:MOVE]->() RETURN count(m)"));
const SIDE_ROADS = readFileSync(join(ROOT, "queries", "side-roads.cypher"), "utf8");
for (const want of ["London System", "Queen's Gambit Declined", "Italian Game", "French Defense", "Caro-Kann Defense", "Sicilian Defense: Najdorf Variation"]) {
  const mine = openings.filter((o) => o.name.includes(want)).map((o) => o.id);
  const rows = run(SIDE_ROADS, { mine }).rows as { games: number; theirsMoves: string[]; theirsLabel: string }[];
  const games = rows.reduce((s, r) => s + r.games, 0);
  console.log(`${want} (${mine.length} lines): ${rows.length} side roads, ${games} games took them`);
  for (const r of rows.slice(0, 2)) console.log(`   ${r.games} games: ${r.theirsMoves.join(" ")}  (${r.theirsLabel})`);
}

// 6. The sample player the page opens on (PLAN.md piece 3), and its top side road for the waking screen, which
// shows before the API answers. Generated here so it always matches the store.
const SAMPLE = { label: "A Queen's Gambit player", names: ["Queen's Gambit"] };
const sampleMine = openings.filter((o) => SAMPLE.names.some((n) => o.name.includes(n)));
const top = run(SIDE_ROADS, { mine: sampleMine.map((o) => o.id) }).rows[0];
const yours = openings.find((o) => o.id === top.yoursId)!;
writeFileSync(
  join(ROOT, "src", "sample.json"),
  JSON.stringify(
    {
      label: SAMPLE.label,
      mine: sampleMine.map((o) => o.id),
      preview: {
        position: { key: top.key, fen: top.fen },
        yours: { opening: { id: yours.id, eco: yours.eco, name: yours.name, pgn: yours.pgn }, moves: top.yoursMoves },
        theirs: { label: top.theirsLabel, moves: top.theirsMoves, games: top.games },
      },
    },
    null,
    2,
  ) + "\n",
);
console.log(`sample: ${SAMPLE.label}, ${sampleMine.length} lines; preview: ${top.games} games, ${top.theirsMoves.join(" ")}`);
db.close?.();
