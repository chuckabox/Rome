// Prints a repertoire's side roads and free extra openings, straight from openings.rl, read-only.
//   node scripts/doors.ts "Queen's Gambit Declined" ["French Defense" ...]
// Each argument picks every named opening whose name contains it.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";

const { Database } = createRequire(import.meta.url)("@relate/relate");
const ROOT = join(import.meta.dirname, "..");
const wants = process.argv.slice(2);
if (!wants.length) throw new Error('give one or more opening names, e.g. "French Defense"');

const db = Database.open(join(ROOT, "openings.rl"), { readOnly: true });
const conn = db.connect();
const query = (file: string, params: object) => conn.query(readFileSync(join(ROOT, "queries", file), "utf8"), params).rows;

const mine = conn
  .query("MATCH (o:Opening) WHERE any(w IN $wants WHERE o.name CONTAINS w) RETURN o.id AS id", { wants })
  .rows.map((r: { id: string }) => r.id);
console.log(`${wants.join(" + ")}: ${mine.length} named lines\n`);

type Road = { yoursName: string; yoursMoves: string[]; theirsMoves: string[]; games: number; by: string; fen: string };
const numbered = (moves: string[]) => moves.map((m, i) => (i % 2 ? m : `${i / 2 + 1}.${m}`)).join(" ");
const roads = query("side-roads.cypher", { mine }) as Road[];
console.log(`Side roads: ${roads.length}, ${roads.reduce((s, r) => s + r.games, 0)} games\n`);
for (const r of roads) {
  console.log(`${r.games} games  ${r.fen}`);
  console.log(`  yours   ${numbered(r.yoursMoves)}   (${r.yoursName})`);
  console.log(`  theirs  ${numbered(r.theirsMoves)}   (${r.by} plays the last move)\n`);
}

const extras = query("extras.cypher", { mine }) as { name: string; eco: string; shared: number; toLearn: number }[];
console.log("Free extra openings (positions shared with yours, new positions to learn):");
for (const e of extras) console.log(`  ${e.shared} shared, ${e.toLearn} new  ${e.eco} ${e.name}`);
db.close?.();
