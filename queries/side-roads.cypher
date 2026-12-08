// Side roads: positions on my lines that another named opening reaches from a position I never pass through.
// $mine: the ids of my openings. Skips the first 3 plies, which every opening shares.
MATCH (m:Opening)-[:PASSES]->(q:Position)
WHERE m.id IN $mine
WITH collect(DISTINCT q.key) AS myKeys
MATCH (o:Opening)-[po:PASSES]->(p:Position)
WHERE NOT o.id IN $mine AND p.key IN myKeys AND po.ply >= 4
MATCH (o)-[pr:PASSES]->(prev:Position)
WHERE pr.ply = po.ply - 1 AND NOT prev.key IN myKeys
RETURN p.key AS key, p.fen AS fen, o.id AS theirs, po.ply AS ply
ORDER BY ply, theirs
