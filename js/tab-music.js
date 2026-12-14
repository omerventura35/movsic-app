// ======================== TAB 4: YT MUSIC ========================
function getActivePlaylist() {
  return state.playlists.find(p => p.id === state.activePlaylistId) || state.playlists[0];
}
function getAllSongsPool() { return [...state.ytLiveSongs, ...SONGS]; }

function getFilteredSongs() {
  const q = state.musicSearch.trim().toLowerCase();
  return getAllSongsPool().filter(s => {
    if (state.skippedSongs.has(s.id)) return false;
    if (state.musicGenre && s.g !== state.musicGenre) return false;
    if (state.musicVibe && !s.v.includes(state.musicVibe)) return false;
    if (state.musicEra) {
      if (state.musicEra === 'classic' && s.y >= 1980) return false;
      else if (state.musicEra !== 'classic') {
        const d = Number(state.musicEra);
        if (s.y < d || s.y >= d + 10) return false;
      }
    }
    if (q) {
      const hay = `${s.t} ${s.a} ${s.y} ${s.g}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

function matchPlaylistVibe() {
  const pl = getActivePlaylist();
  const pool = getAllSongsPool();
  const tracks = pl.songIds.map(id => pool.find(s => s.id === id)).filter(Boolean);
  if (!tracks.length) {
    showToast(state.lang === 'he' ? 'הוסף קודם שיר אחד לפלייליסט' : 'Add at least 1 song first');
    return;
  }
  const vibeCounts = {};
  tracks.forEach(tr => tr.v.forEach(v => { vibeCounts[v] = (vibeCounts[v] || 0) + 1; }));
  const topVibe = Object.entries(vibeCounts).sort((a, b) => b[1] - a[1])[0]?.[0] || '';
  state.musicVibe = topVibe;
  state.musicGenre = '';
  state.musicEra = '';
  pl.songIds.forEach(id => state.skippedSongs.add(id));
  showToast(state.lang === 'he' ? `הותאם לווייב "${tVibe(topVibe)}"` : `Matched "${tVibe(topVibe)}" vibe`);
  render();
}

function isSongInPlaylist(pl, song) {
  if (!pl || !song) return false;
  if (pl.songIds.includes(song.id)) return true;
  if (song.yt && Array.isArray(pl.ytVideoIds) && pl.ytVideoIds.includes(song.yt)) return true;
  return false;
}

async function addSongToPlaylist(song) {
  const pl = getActivePlaylist();
  if (isSongInPlaylist(pl, song)) {
    showToast(t('alreadyInPlaylist'));
    return;
  }
  pl.songIds.unshift(song.id);
  if (song.yt) {
    if (!Array.isArray(pl.ytVideoIds)) pl.ytVideoIds = [];
    pl.ytVideoIds.unshift(song.yt);
  }
  persistState();
  if (state.ytAccessToken && pl.isLive && song.yt) {
    try {
      const res = await fetch('https://www.googleapis.com/youtube/v3/playlistItems?part=snippet', {
        method: 'POST',
        headers: { 'Authorization': 'Bearer ' + state.ytAccessToken, 'Content-Type': 'application/json' },
        body: JSON.stringify({ snippet: { playlistId: pl.id, resourceId: { kind: 'youtube#video', videoId: song.yt } } })
      });
      if (!res.ok) showToast(state.lang === 'he' ? 'נוסף מקומית (שגיאת סנכרון YT)' : 'Added locally (YT sync error)');
    } catch (e) {}
  }
  state.skippedSongs.add(song.id);
  state.previewOpen = false;
  showToast(state.lang === 'he' ? `נוסף ל-${pl.name}` : `Added to ${pl.name}`);
  render();
}

function inferTasteFromText(text, gWeights, vWeights) {
  const low = (text || '').toLowerCase();
  const genreRules = [
    ['Pop', ['pop', 'weeknd', 'dua lipa', 'taylor swift', 'billie eilish', 'harry styles', 'bruno mars', 'sabrina', 'michael jackson', 'hits', 'top 40']],
    ['Hip-Hop', ['hip hop', 'hip-hop', 'rap', 'kendrick', 'drake', 'travis scott', 'eminem', 'kanye', 'j. cole', 'post malone', 'trap']],
    ['Rock', ['rock', 'nirvana', 'linkin park', 'radiohead', 'coldplay', 'foo fighters', 'oasis', 'chili peppers', 'alt', 'grunge']],
    ['Classic Rock', ['classic rock', 'queen', 'pink floyd', 'led zeppelin', 'eagles', 'fleetwood', 'ac/dc', 'guns n', '70s', '80s', 'retro']],
    ['Indie', ['indie', 'arctic monkeys', 'tame impala', 'killers', 'hozier', 'glass animals', 'neighbourhood', 'alternative']],
    ['Electronic', ['edm', 'electronic', 'house', 'techno', 'daft punk', 'avicii', 'deadmau5', 'm83', 'synth', 'zimmer', 'club']],
    ['R&B', ['r&b', 'rnb', 'frank ocean', 'sza', 'gambino', 'soulful', 'smooth']],
    ['Metal', ['metal', 'metallica', 'system of a down', 'heavy', 'hard rock']],
    ['Jazz/Soul', ['jazz', 'soul', 'sinatra', 'stevie wonder', 'bill withers', 'piano', 'einaudi', 'classical']],
    ['Latin', ['latin', 'reggaeton', 'bad bunny', 'shakira', 'fonsi', 'salsa', 'spanish']]
  ];
  const vibeRules = [
    ['workout', ['workout', 'gym', 'run', 'running', 'pump', 'training', 'cardio', 'אימון', 'ריצה']],
    ['drive', ['drive', 'driving', 'night', 'road', 'car', 'midnight', 'נסיעה', 'לילה']],
    ['chill', ['chill', 'relax', 'lofi', 'lo-fi', 'calm', 'sleep', 'sunset', 'רגוע', 'צ\'יל']],
    ['focus', ['focus', 'study', 'work', 'coding', 'instrumental', 'deep', 'ריכוז', 'לימודים']],
    ['hype', ['party', 'hype', 'dance', 'club', 'energy', 'bangers', 'מסיבה', 'אנרגיה']],
    ['throwback', ['throwback', 'oldies', 'classics', '80s', '90s', '70s', 'nostalgia', 'נוסטלגיה']],
    ['acoustic', ['acoustic', 'sad', 'ballad', 'unplugged', 'piano', 'שקט', 'אקוסטי']]
  ];
  genreRules.forEach(([g, kws]) => {
    kws.forEach(kw => { if (low.includes(kw)) gWeights[g] = (gWeights[g] || 0) + 2; });
  });
  vibeRules.forEach(([v, kws]) => {
    kws.forEach(kw => { if (low.includes(kw)) vWeights[v] = (vWeights[v] || 0) + 2; });
  });
  // Also match any known artist or song title in SONGS
  SONGS.forEach(s => {
    if (low.includes(s.a.toLowerCase()) || low.includes(s.t.toLowerCase())) {
      gWeights[s.g] = (gWeights[s.g] || 0) + 3;
      s.v.forEach(v => { vWeights[v] = (vWeights[v] || 0) + 2; });
    }
  });
}
