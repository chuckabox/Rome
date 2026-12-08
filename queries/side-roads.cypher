// Side roads: real moves (20+ club games) from a position off my lines into a position on them.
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
RETURN p.key AS key, p.fen AS fen,
       yours.m.id AS yoursId, yours.m.eco AS yoursEco, yours.m.name AS yoursName, yours.m.pgn AS yoursPgn,
       [t IN split(yours.m.pgn, " ") WHERE NOT t ENDS WITH "."][0..yours.ply] AS yoursMoves,
       prev.label AS theirsLabel, split(trim(prev.road + " " + mv.san), " ") AS theirsMoves, mv.games AS games
ORDER BY games DESC
