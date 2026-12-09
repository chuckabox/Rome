![Rome: the Colosseum at the end of stone roads, with 874 in red and the moves 1.d4 c6 2.c4 d5 on the yellow road](submission/shots/hero.png)

# Rome

All roads lead to Rome. We show you the ones you didn't take.

**Try it:** https://rome-ix1r.onrender.com

No sign-up and no keys. The page loads at once; the API runs on a free Render service that sleeps, so on a first
visit it can take about a minute to wake (the page shows a real example while it does).

## Use case

Chess players learn an opening as moves in one order. Our sample player plays the Queen's Gambit and knows
1.d4 d5 2.c4 c6. But <!--claim:topGames-->874<!--/claim--> club games on Lichess reached that exact board by
1.d4 c6 2.c4 d5. Same board, moves in another order. If you only studied your order, it's easy to be sitting in
your own opening and not notice.

Players know this one. Chess.com has [an article on using transpositions](https://www.chess.com/article/view/bamboozle-with-chess-transpositions)
to lead an opponent into positions they don't know well, built from the most common ones in its own games, and
[another](https://www.chess.com/article/view/transpositions) on how much it hurts when you don't understand them.
On Lichess, a player who has struggled with it for years
[asked for a tool](https://lichess.org/forum/team-l1chess-tools-users-team/suggestion-a-feature-to-play-moves-that-transpose-into-a-line-already-within-your-study)
that shows which moves transpose back into their own study.

![A Lichess forum post asking for a feature that highlights moves leading to a transposition into a line already in your study (username blurred)](submission/shots/lichess-post.png)

Rome is for club players building an opening repertoire. Pick the openings you play and it finds every other move
order real players used to get into them, most played first, so you can learn those before a game.

## What it does

![Try it: the Queen's Gambit, 41 other move orders found by Relate in 88 ms; your line and their road meet at the same board, with the list of move orders on the right](submission/shots/try-it.jpg)

1. Scroll the first screen. Three short steps over a 3D Rome explain the problem with one real example.
2. **Try this first:** under "Pick the opening you play", choose one (Queen's Gambit, London System, Sicilian,
   Caro-Kann, Italian Game, or your own lines). The Queen's Gambit has
   <!--claim:sampleLines-->275<!--/claim--> named lines and <!--claim:sampleRoads-->41<!--/claim--> other ways in.
3. The road drawing shows your line as a pale road and the other order as a red one, both running into a ring road
   round one board. Click any move to see the board at that point. Beside the heading, Relate's numbers: the boards
   and moves it searched and how long it took.
4. Under "Their road", the arrows step through the other move orders, most played first. Each says whose choice it
   is: "They can steer you here" when your opponent makes the last move into your opening, so you need to know it,
   "You can choose it" when you make it. "See all move orders" lists them in a window, with the moves played at a
   different point marked, and says which to learn first: the top three, and how many of the games they cover.
5. "Practise them on Lichess or chess.com" opens three steps: download the move orders as a PGN file, import it into
   a Lichess study (each move order becomes a chapter) or load it on the chess.com Analysis board (each one is
   listed under Games), then play through them.
6. "How Relate found them" shows the Cypher that ran.
7. "Openings you nearly know" lists named openings that share most of their boards with yours, with how many new
   moves each needs. "Add it to my openings" adds one and Rome finds the move orders into it too.

It doesn't import your games from Lichess or Chess.com yet: you pick openings from the named list.

## How it uses Relate

**Mode: single file.** The whole graph is one committed file, `openings.rl`.

**Why this mode:** the graph is built once from fixed data, so there's nothing to write while the app runs. One file
means judges get the real store with the clone, can open it and query it themselves, and the server opens it
read-only with `Database.open("openings.rl", { readOnly: true })`. No database server to start, nothing to
download first.

**What the graph models:**

- `(:Position {key, fen})`: a board, keyed by pieces, side to move and castling rights. We ignore the move counters and en
  passant, the way players count a transposition. <!--claim:positions-->14,604<!--/claim--> of them.
- `(:Position)-[:MOVE {san, games}]->(:Position)`: a move and how many club games played it.
  <!--claim:moves-->16,197<!--/claim--> of them. Real moves are kept once <!--claim:minGames-->20<!--/claim--> or
  more games played them; every move of a named line is kept.
- `(:Opening)-[:PASSES {ply}]->(:Position)`: each of the <!--claim:openings-->3,865<!--/claim--> named Lichess
  openings and the boards its line passes through.

Because two move orders that reach the same board share one node, the opening tree becomes a graph with merges, and
the merges are the product. `queries/side-roads.cypher` finds them in two steps. First, every real move from a board
outside your openings into a board inside them:

```cypher
MATCH (m:Opening)-[:PASSES]->(q:Position) WHERE m.id IN $mine
WITH collect(DISTINCT q.key) AS myKeys
MATCH (m:Opening)-[pm:PASSES]->(p:Position) WHERE m.id IN $mine AND pm.ply >= 4
MATCH (prev:Position)-[mv:MOVE]->(p)
WHERE NOT prev.key IN myKeys AND mv.games >= 20
```

Then the road real players took to that outside board: every shortest path of moves from the starting board, keeping
the most played one. That path plus the move in is the other move order shown on the page.

```cypher
MATCH (start:Position {key: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq"})
MATCH road = allShortestPaths((start)-[:MOVE*..16]->(prev))
WITH p, prev, mv, yours, road ORDER BY [r IN reverse(relationships(road)) | r.games] DESC
```

The side to move on the outside board says who plays the move into your opening, so the page can tell you whether
your opponent can take you there or you can choose it.

`queries/extras.cypher` finds the openings you nearly know: named openings outside yours that pass through the most
of your boards. Every move order, count and opening in the Try it section comes from these two queries. There's no
AI in the app.

Rome grew out of a line in Michael Hunger's [ideas list for this event](https://github.com/jexp/relate-ideas):
"your chess games as a move-DAG". It's a good read. Rome takes that graph and asks a narrower question: where do
other players' move orders merge into the openings you play? Only the merges answer it, so it only works as a graph.

```mermaid
flowchart LR
  page["Page (React, three.js)<br/>Render static site"] -- "POST /api/doors<br/>your opening ids" --> api["server/api.js<br/>Node, Docker on Render"]
  api -- "queries/side-roads.cypher<br/>queries/extras.cypher" --> relate["Relate by Neo4j<br/>@relate/relate, read-only"]
  relate --> file[("openings.rl<br/>one committed file")]
  build["npm run graph<br/>scripts/build-graph.ts"] -. "writes, once" .-> file
```

## Setup and run

Needs Node 24, on Windows, macOS or Linux. On Linux, Relate's native library needs glibc 2.39 or newer (Ubuntu
24.04, Debian 13 or later).

```
npm install
npm run build
npm start
```

Then open http://localhost:3000. `npm run dev` runs the same thing with hot reload, on http://localhost:5173.

To check it works without a browser, run `npm test`. It asks the API what the page asks for each of the five
openings on the first screen, and replays every move order it gets back with chess.js to check that yours and
theirs really end on the same board. It also checks that bad requests get an error instead of a crash.

### Query the graph yourself

`openings.rl` is an ordinary Relate store, so you can open it and run your own Cypher. This prints every other move
order into the openings whose names contain what you type, with the openings you nearly know:

```
node scripts/doors.ts "French Defense"
node scripts/doors.ts "Queen's Gambit Declined" "Slav Defense"
```

Or open it in a few lines of Node (save this as `try.mjs` in the repo folder, then `node try.mjs`):

```js
import { createRequire } from "node:module";
const { Database } = createRequire(import.meta.url)("@relate/relate");
const conn = Database.open("openings.rl", { readOnly: true }).connect();
console.log(conn.query("MATCH (p:Position)<-[m:MOVE]-() RETURN m.san AS move, m.games AS games ORDER BY games DESC LIMIT 5").rows);
```

To rebuild the graph from scratch, `npm run graph`. It downloads the games slice (about 100 MB) and rewrites
`openings.rl` and `src/sample.json`. You don't need to: the built store is committed.

## Where the data lives

- `openings.rl`: the Relate store, committed. Only `scripts/build-graph.ts` writes it.
- `data/*.tsv`: the Lichess named openings (CC0), as downloaded.
- `data/games/`: the first 100 MB of Lichess's October 2026 rated games (CC0), not committed. The build reads the
  first <!--claim:plies-->16<!--/claim--> moves (plies) of each game with both players' average rating between
  1400 and 2300: <!--claim:games-->216,857<!--/claim--> games.
- `queries/`: the Cypher the API runs.
- `server/api.js`: the three API routes. `src/`: the page.

## How it's built

React and Vite for the page, three.js for the 3D story, chess.js to replay moves into boards in the build script,
and `@relate/relate` in a small Node server. The page is a free Render static site; the API runs in Docker on a
free Render web service.

We built it with Claude Code (Anthropic) as our coding assistant: it wrote most of the code and the build script
with us. The app itself uses no AI: every answer is Cypher on the committed store.

**The hard bit:** our first graph used the named openings only, and most 1.e4 openings had no other ways in at all.
Named lines are written to avoid each other. Real games don't, so we folded in Lichess club games and kept moves
that 20 or more of them played. After that every common opening had ways in, with counts. Then Render's Node
runtime couldn't load Relate's native library (it needs glibc 2.39), so the API moved to a Docker image on Debian
trixie.

## Credits

Built by chuckabox for the [Relate by Neo4j hackathon](https://relate.devpost.com/). Data, 3D models, textures,
fonts and chess pieces are listed with their licences in `CREDITS.md`. Code under the MIT licence (`LICENSE`).
