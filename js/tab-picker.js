// ======================== TAB 2: MOVIE PICKER ========================
function movieMatchesEras(y, eras) {
  if (!Array.isArray(eras) || eras.length === 0) return true;
  return eras.some(e => {
    if (e === 'classic') return y < 1970;
    if (e === '70s80s') return y >= 1970 && y <= 1989;
    if (e === '90s') return y >= 1990 && y <= 1999;
    if (e === '2000s') return y >= 2000 && y <= 2009;
    if (e === '2010s') return y >= 2010 && y <= 2019;
    if (e === '2020s') return y >= 2020;
    return true;
  });
}

function seededRandom(seed) {
  let a = seed >>> 0;
  return function() {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function runPickerQuery() {
  const q = state.quiz;
  let pool = MOVIES.filter(m => {
    if (state.quizVetoed.has(m.id)) return false;
    if (q.status === 'unwatched' && state.watched.has(m.id)) return false;
    if (q.status === 'watched' && !state.watched.has(m.id)) return false;
    if (q.genres.length > 0 && !q.genres.some(g => m.g.includes(g))) return false;
    if (!movieMatchesEras(m.y, q.eras)) return false;
    if (q.yearFrom && m.y < Number(q.yearFrom)) return false;
    if (q.yearTo && m.y > Number(q.yearTo)) return false;
    if (q.runtime === 'short' && m.r >= 110) return false;
    if (q.runtime === 'std' && (m.r < 110 || m.r > 145)) return false;
    if (q.runtime === 'epic' && m.r < 145) return false;
    return true;
  });

  const scored = pool.map(m => {
    let score = 55 + Math.max(0, 22 - m.id * 0.04);
    if (q.mood !== 'any' && m.m.includes(q.mood)) score += 22;
    if (q.genres.length > 0) score += Math.min(18, q.genres.filter(g => m.g.includes(g)).length * 10);
    if (q.company === 'date' && (m.g.includes('Romance') || m.m.includes('emotional') || m.m.includes('feel-good'))) score += 12;
    if (q.company === 'friends' && (m.g.includes('Comedy') || m.g.includes('Action') || m.m.includes('adrenaline') || m.m.includes('feel-good'))) score += 12;
    if (q.company === 'family' && (m.g.includes('Animation') || m.g.includes('Adventure') || m.m.includes('feel-good')) && !m.g.includes('Horror')) score += 15;
    if (q.company === 'solo' && (m.m.includes('mind-bending') || m.m.includes('dark') || m.m.includes('epic'))) score += 10;
    const pct = Math.min(99, Math.max(72, Math.round(score)));
    return { movie: m, score: score + Math.random() * 6, pct };
  }).sort((a, b) => b.score - a.score);

  state.quizResults = scored.slice(0, 3).map(x => ({ ...x.movie, matchPct: x.pct }));
  state.wheelWinnerId = null;
  persistState();
  render();
}
