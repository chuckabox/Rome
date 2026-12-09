// Free extra openings: named openings I don't play that share the most positions with my lines (past the first
// 3 plies), so they cost the least to learn. One per family (the name before ":"), its best line.
// $mine: the ids of my openings.
// games: how many club games reached the family's own first board (its shortest named line), so you see how many
// people play it.
MATCH (m:Opening)-[pm:PASSES]->(q:Position)
WHERE m.id IN $mine AND pm.ply >= 4
WITH collect(DISTINCT q.key) AS myKeys
MATCH (o:Opening)-[po:PASSES]->(p:Position)
WHERE NOT o.id IN $mine AND po.ply >= 4 AND p.key IN myKeys
WITH o, count(DISTINCT p) AS shared
WITH o, shared, o.plies - 3 - shared AS toLearn ORDER BY shared DESC, toLearn ASC
WITH split(o.name, ":")[0] AS family, collect({o: o, shared: shared, toLearn: toLearn})[0] AS best
WITH family, best.o AS o, best.shared AS shared, best.toLearn AS toLearn
ORDER BY shared DESC, toLearn ASC
LIMIT 10
MATCH (root:Opening) WHERE split(root.name, ":")[0] = family
WITH family, o, shared, toLearn, root ORDER BY root.plies
WITH family, o, shared, toLearn, collect(root)[0] AS root
MATCH (root)-[e:PASSES]->(home:Position) WHERE e.ply = root.plies
OPTIONAL MATCH ()-[mv:MOVE]->(home)
WITH family, o, shared, toLearn, sum(mv.games) AS games
RETURN o.id AS id, o.eco AS eco, o.name AS name, o.pgn AS pgn, family, shared, toLearn, games
ORDER BY shared DESC, toLearn ASC
