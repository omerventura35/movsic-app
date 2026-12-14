// ======================== RANK-BASED UNWATCHED MOVIE RECOMMENDATIONS ========================
function getRankedMovieRecommendations() {
  const sourceIds = state.rankedIds.length >= 2 ? state.rankedIds : Array.from(state.watched);
  if (sourceIds.length < 2) return [];

  const gW = {}, mW = {}, dW = {};
  let yearSum = 0, weightSum = 0;
  const topRankedMovies = sourceIds.slice(0, 15).map(movieById).filter(Boolean);

  sourceIds.forEach((id, idx) => {
    const mv = movieById(id);
    if (!mv) return;
    // Higher ranked movies carry much stronger taste weight
    const w = Math.max(1, 16 - idx * 0.8);
    mv.g.forEach(g => { gW[g] = (gW[g] || 0) + w; });
    mv.m.forEach(md => { mW[md] = (mW[md] || 0) + w; });
    dW[mv.d] = (dW[mv.d] || 0) + w * 1.4;
    yearSum += mv.y * w;
    weightSum += w;
  });
  const avgYear = weightSum ? Math.round(yearSum / weightSum) : 2000;
  const maxG = Math.max(1, ...Object.values(gW));
  const maxM = Math.max(1, ...Object.values(mW));

  const unwatched = MOVIES.filter(m => !state.watched.has(m.id));
  const scored = unwatched.map(m => {
    let sc = 42 + Math.max(0, 16 - m.id * 0.03);
    let dirBonus = 0;
    if (dW[m.d]) { dirBonus = 22; sc += dirBonus; }
    const gScore = m.g.reduce((acc, g) => acc + ((gW[g] || 0) / maxG) * 16, 0);
    const mScore = m.m.reduce((acc, md) => acc + ((mW[md] || 0) / maxM) * 14, 0);
    sc += Math.min(24, gScore) + Math.min(18, mScore);
    if (Math.abs(m.y - avgYear) <= 10) sc += 6;

    // Find the closest high-ranked anchor movie for the "Because you love..." label
    let anchor = topRankedMovies[0];
    let bestOverlap = -1;
    topRankedMovies.forEach((rm, rIdx) => {
      let ov = (rm.d === m.d ? 5 : 0)
        + rm.g.filter(g => m.g.includes(g)).length * 2
        + rm.m.filter(md => m.m.includes(md)).length
        - rIdx * 0.15;
      if (ov > bestOverlap) { bestOverlap = ov; anchor = rm; }
    });
    return { movie: m, score: sc, pct: Math.min(99, Math.max(74, Math.round(sc))), anchor };
  }).sort((a, b) => b.score - a.score);

  return scored.slice(0, 6);
}
