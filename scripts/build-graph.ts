// Builds openings.rl, the Relate store, from the Lichess named openings in data/*.tsv (CC0).
//   npm run graph      (deletes and rebuilds openings.rl, then prints the counts)
// The only thing that writes the store. Each opening's moves are replayed with chess.js; two lines that reach the
// same board share one Position node. Same board = pieces, side to move and castling rights (FEN fields 1 to 3);
// en passant and move counters are ignored, as players count transpositions.
import { readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { Chess } from "chess.js";

const { Database } = createRequire(import.meta.url)("@relate/relate");
const ROOT = join(import.meta.dirname, "..");
const STORE = join(ROOT, "openings.rl");

type Opening = { id: string; eco: string; name: string; pgn: string; plies: number };

const positions = new Map<string, string>(); // key -> first FEN seen
const moves = new Map<string, { from: string; to: string; san: string }>();
const openings: Opening[] = [];
const passes: { id: string; key: string; ply: number }[] = [];

const keyOf = (fen: string) => fen.split(" ").slice(0, 3).join(" ");

for (const file of ["a", "b", "c", "d", "e"]) {
  const lines = readFileSync(join(ROOT, "data", `${file}.tsv`), "utf8").trim().split("\n").slice(1);
  for (const line of lines) {
    const [eco, name, pgn] = line.replace(/\r$/, "").split("\t");
    const id = `${eco}|${name}|${pgn}`; // a name can have several move lists
    const board = new Chess();
    let key = keyOf(board.fen());
    positions.set(key, board.fen());
    const seen = [key];
    for (const san of pgn.split(/\s+/).filter((t) => !/^\d+\.+$/.test(t))) {
      board.move(san); // throws on a bad move: the data is wrong, stop
      const next = keyOf(board.fen());
      if (!positions.has(next)) positions.set(next, board.fen());
      moves.set(`${key}>${next}`, { from: key, to: next, san });
      seen.push(next);
      key = next;
    }
    if (openings.some((o) => o.id === id)) throw new Error(`duplicate opening ${id}`);
    openings.push({ id, eco, name, pgn, plies: seen.length - 1 });
    seen.forEach((k, ply) => passes.push({ id, key: k, ply }));
  }
}

rmSync(STORE, { force: true });
const db = Database.open(STORE);
const conn = db.connect();
const run = (cypher: string, params?: object) => conn.query(cypher, params);
const batched = (cypher: string, rows: object[]) => {
  for (let i = 0; i < rows.length; i += 2000) run(cypher, { rows: rows.slice(i, i + 2000) });
};

run("CREATE CONSTRAINT position_key FOR (p:Position) REQUIRE p.key IS UNIQUE");
run("CREATE CONSTRAINT opening_id FOR (o:Opening) REQUIRE o.id IS UNIQUE");
batched("UNWIND $rows AS r CREATE (:Position {key: r.key, fen: r.fen})", [...positions].map(([key, fen]) => ({ key, fen })));
batched("UNWIND $rows AS r CREATE (:Opening {id: r.id, eco: r.eco, name: r.name, pgn: r.pgn, plies: r.plies})", openings);
batched(
  "UNWIND $rows AS r MATCH (a:Position {key: r.from}), (b:Position {key: r.to}) CREATE (a)-[:MOVE {san: r.san}]->(b)",
  [...moves.values()],
);
batched(
  "UNWIND $rows AS r MATCH (o:Opening {id: r.id}), (p:Position {key: r.key}) CREATE (o)-[:PASSES {ply: r.ply}]->(p)",
  passes,
);

// The proof (PLAN.md piece 1): are transpositions between named openings common enough to matter?
const one = (cypher: string, params?: object) => Object.values(run(cypher, params).rows[0] ?? {})[0];
console.log("openings ", one("MATCH (o:Opening) RETURN count(o)"));
console.log("positions", one("MATCH (p:Position) RETURN count(p)"));
console.log("moves    ", one("MATCH ()-[m:MOVE]->() RETURN count(m)"));
console.log("positions reached by 2+ different moves (transpositions):",
  one("MATCH (a:Position)-[:MOVE]->(p:Position)<-[:MOVE]-(b:Position) WHERE a <> b RETURN count(DISTINCT p)"));

const SIDE_ROADS = readFileSync(join(ROOT, "queries", "side-roads.cypher"), "utf8");
for (const prefix of ["London System", "Sicilian Defense: Najdorf Variation", "Queen's Gambit Declined", "Caro-Kann Defense"]) {
  const mine = openings.filter((o) => o.name.startsWith(prefix)).map((o) => o.id);
  const rows = run(SIDE_ROADS, { mine }).rows;
  const positionsHit = new Set(rows.map((r: { key: string }) => r.key)).size;
  const roads = new Set(rows.map((r: { theirs: string }) => r.theirs)).size;
  console.log(`${prefix} (${mine.length} lines): ${positionsHit} positions reached by side roads, from ${roads} other openings`);
}
db.close?.();
