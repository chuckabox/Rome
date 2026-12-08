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

Rome is for club players building an opening repertoire. Pick the openings you play and it finds every other move
order real players used to get into them, most played first, so you can learn those before a game.

## What it does

1. Scroll the first screen. Three short steps over a 3D Rome explain the problem with one real example.
2. **Try this first:** under "Pick the opening you play", choose one (Queen's Gambit, London System, Sicilian,
   Caro-Kann, Italian Game, or your own lines). The Queen's Gambit has
   <!--claim:sampleLines-->276<!--/claim--> named lines and <!--claim:sampleRoads-->41<!--/claim--> other ways in.
3. The road drawing shows your moves on top and the other order below, both running into one board. Click any move
   to see the board at that point. Draw 1, 3 or 5 ways in at once and click one to swap it in.
4. "How the graph found them" shows the Cypher that ran and a map of where each way in joins your lines.
5. "Openings you nearly know" lists named openings that share most of their boards with yours, with how many moves
   are new. "Add to my openings" adds one.

It doesn't import your games from Lichess or Chess.com yet: you pick openings from the named list.

## How it uses Relate

**Mode: single file.** The whole graph is one committed file, `openings.rl`.

**Why this mode:** the graph is built once from fixed data, so there's nothing to write while the app runs. One file
means judges get the real store with the clone, can open it and query it themselves, and the server opens it
read-only with `Database.open("openings.rl", { readOnly: true })`. No database server to start, nothing to
download first.

**What the graph models:**

- `(:Position)`: a board, keyed by pieces, side to move and castling rights. We ignore the move counters and en
  passant, the way players count a transposition. <!--claim:positions-->14,604<!--/claim--> of them.
- `(:Position)-[:MOVE {san, games}]->(:Position)`: a move and how many club games played it.
  <!--claim:moves-->16,197<!--/claim--> of them. Real moves are kept once <!--claim:minGames-->20<!--/claim--> or
  more games played them; every move of a named line is kept.
- `(:Opening)-[:PASSES {ply}]->(:Position)`: each of the <!--claim:openings-->3,865<!--/claim--> named Lichess
  openings and the boards its line passes through.

Because two move orders that reach the same board share one node, the opening tree becomes a graph with merges, and
the merges are the product. A way in is one `MOVE` from a board outside your openings into a board inside them
(`queries/side-roads.cypher`):

```cypher
MATCH (m:Opening)-[:PASSES]->(q:Position) WHERE m.id IN $mine
WITH collect(DISTINCT q.key) AS myKeys
MATCH (m:Opening)-[pm:PASSES]->(p:Position) WHERE m.id IN $mine AND pm.ply >= 4
MATCH (prev:Position)-[mv:MOVE]->(p)
WHERE NOT prev.key IN myKeys AND mv.games >= 20
```

`queries/extras.cypher` finds the openings you nearly know: named openings outside yours that pass through the most
of your boards. Every number and move on the page comes from these two queries. There's no AI in it.

Michael Hunger's ideas list has "your chess games as a move-DAG". Rome takes that graph and asks a narrower
question: where does your repertoire have doors you didn't know about?

## Setup and run

Needs Node 24.

```
npm install
npm run build
npm start
```

Then open http://localhost:3000. `npm run dev` runs the same thing with hot reload.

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

**The hard bit:** our first graph used the named openings only, and most 1.e4 openings had no other ways in at all.
Named lines are written to avoid each other. Real games don't, so we folded in Lichess club games and kept moves
that 20 or more of them played. After that every common opening had ways in, with counts. Then Render's Node
runtime couldn't load Relate's native library (it needs glibc 2.39), so the API moved to a Docker image on Debian
trixie.

## Credits

Built by chuckabox for the [Relate by Neo4j hackathon](https://relate.devpost.com/). Data, 3D models, textures,
fonts and chess pieces are listed with their licences in `CREDITS.md`. Code under the MIT licence (`LICENSE`).
