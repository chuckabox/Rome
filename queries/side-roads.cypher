// Other move orders: real moves (20+ club games) from a board outside my lines onto a board inside them.
// $mine: the ids of my openings. Skips the first 3 plies, which every opening shares.
MATCH (m:Opening)-[:PASSES]->(q:Position)
WHERE m.id IN $mine
WITH collect(DISTINCT q.key) AS myKeys
MATCH (m:Opening)-[pm:PASSES]->(p:Position)
WHERE m.id IN $mine AND pm.ply >= 4
MATCH (prev:Position)-[mv:MOVE]->(p)
WHERE NOT prev.key IN myKeys AND mv.games >= 20
WITH p, prev, mv, pm, m ORDER BY pm.ply, size(m.name)
WITH p, prev, mv, collect({m: m, ply: pm.ply})[0] AS yours
// Their road to that outside board: the shortest paths of moves from the starting board, and of those the one
// most played, comparing the games on each move from the last one back.
MATCH (start:Position {key: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq"})
MATCH road = allShortestPaths((start)-[:MOVE*..16]->(prev))
WITH p, prev, mv, yours, road ORDER BY [r IN reverse(relationships(road)) | r.games] DESC
WITH p, prev, mv, yours, collect(road)[0] AS road
RETURN p.key AS key, p.fen AS fen,
       yours.m.id AS yoursId, yours.m.eco AS yoursEco, yours.m.name AS yoursName, yours.m.pgn AS yoursPgn,
       [t IN split(yours.m.pgn, " ") WHERE NOT t ENDS WITH "."][0..yours.ply] AS yoursMoves,
       [r IN relationships(road) | r.san] + mv.san AS theirsMoves, mv.games AS games,
       [x IN nodes(road) | x.key] + p.key AS roadKeys,
       // their order's name: the last named board on their road, the way Lichess names a game
       [x IN reverse(nodes(road)) WHERE x.opening IS NOT NULL][0].opening AS theirsName,
       // who plays the move into my line: the side to move on the outside board
       CASE split(prev.key, " ")[1] WHEN "w" THEN "white" ELSE "black" END AS by
ORDER BY games DESC
