// Free extra openings: named openings I don't play that share the most positions with my lines (past the first
// 3 plies), so they cost the least to learn. One per family (the name before ":"), its best line.
// $mine: the ids of my openings.
MATCH (m:Opening)-[pm:PASSES]->(q:Position)
WHERE m.id IN $mine AND pm.ply >= 4
WITH collect(DISTINCT q.key) AS myKeys
MATCH (o:Opening)-[po:PASSES]->(p:Position)
WHERE NOT o.id IN $mine AND po.ply >= 4 AND p.key IN myKeys
WITH o, count(DISTINCT p) AS shared
WITH o, shared, o.plies - 3 - shared AS toLearn ORDER BY shared DESC, toLearn ASC
WITH split(o.name, ":")[0] AS family, collect({o: o, shared: shared, toLearn: toLearn})[0] AS best
RETURN best.o.id AS id, best.o.eco AS eco, best.o.name AS name, best.o.pgn AS pgn,
       best.shared AS shared, best.toLearn AS toLearn
ORDER BY shared DESC, toLearn ASC
LIMIT 10
