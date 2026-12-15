// ======================== LIVE GROUP MOVIE NIGHT (WEBRTC 2-6 PHONES + QUICK SHARE + PASS PHONE) ========================
let activePeer = null;
let hostConns = {}; // peerId -> DataConnection (host only)
let guestConn = null; // DataConnection to host (guest only)

function cleanupLiveRoom() {
  try { if (guestConn) guestConn.close(); } catch (e) {}
  Object.values(hostConns).forEach(c => { try { c.close(); } catch (e) {} });
  try { if (activePeer) activePeer.destroy(); } catch (e) {}
  activePeer = null;
  hostConns = {};
  guestConn = null;
}

function broadcastToGuests(msg) {
  Object.values(hostConns).forEach(conn => {
    try { if (conn.open) conn.send(msg); } catch (e) {}
  });
}

function resetLiveQuizState() {
  const g = state.group;
  g.aiPick = null;
  SESSION_MOVIES.clear();
  g.quizStarted = false;
  g.profiles = {};
  g.answeredIds = [];
  g.deckMeta = {};
  g.quizStep = 1;
}

function hostLiveMovieNight(attempt) {
  attempt = typeof attempt === 'number' ? attempt : 0;
  cleanupLiveRoom();
  resetLiveQuizState();
  const g = state.group;
  const pin = generateRoomCode();
  g.roomPin = pin;
  g.isHost = true;
  g.connectedPeers = [{ id: 'HOST', name: (g.myName || 'Host').trim() || 'Host' }];
  g.liveLikesMap = {};
  g.matchedIds = [];
  g.liveStatus = state.lang === 'he' ? 'פותח חדר חי...' : 'Opening live room...';
  g.phase = 'lobby';
  render();

  if (typeof Peer === 'undefined') {
    g.liveStatus = state.lang === 'he' ? 'מצב חי לא זמין ללא אינטרנט — אפשר להשתמש ב"העברת טלפון".' : 'Live sync unavailable offline — use Pass Phone mode.';
    render();
    return;
  }

  try {
    activePeer = new Peer(ROOM_PEER_PREFIX + pin);
    activePeer.on('open', () => {
      g.liveStatus = state.lang === 'he' ? 'החדר פתוח! שלח את הקוד לחברים (עד 6 טלפונים).' : 'Room live! Share the code with up to 5 friends.';
      render();
    });
    activePeer.on('connection', (conn) => {
      if (g.connectedPeers.length >= 6) {
        try { conn.close(); } catch (e) {}
        return;
      }
      hostConns[conn.peer] = conn;
      conn.on('data', (data) => {
        if (!data || !data.type) return;
        if (data.type === 'HELLO') {
          const pName = (data.name || 'Friend').slice(0, 20);
          if (!g.connectedPeers.some(p => p.id === conn.peer)) {
            g.connectedPeers.push({ id: conn.peer, name: pName });
          }
          g.totalPlayers = g.connectedPeers.length;
          broadcastToGuests({ type: 'LOBBY_UPDATE', players: g.connectedPeers });
          // If already swiping, push the exact deck immediately so late joiner has identical pool!
          if ((g.phase === 'swipe' || g.phase === 'results') && g.deckIds.length) {
            conn.send({ type: 'START_DECK', deckIds: g.deckIds, players: g.connectedPeers, deckMeta: g.deckMeta, movies: deckMovieObjects(g.deckIds) });
          } else if (g.quizStarted) {
            // Late joiner during the questionnaire: let them answer too
            conn.send({ type: 'START_QUIZ' });
            conn.send({ type: 'QUIZ_STATUS', answeredIds: Object.keys(g.profiles) });
          }
          showToast(`${pName} ${state.lang === 'he' ? 'הצטרף לחדר!' : 'joined the room!'}`);
          render();
        } else if (data.type === 'LIKE') {
          recordLiveLike(conn.peer, data.movieId);
        } else if (data.type === 'PROFILE' && data.profile) {
          const who = g.connectedPeers.find(p => p.id === conn.peer);
          (Array.isArray(data.profile.movies) ? data.profile.movies.slice(0, 200) : [])
            .forEach(raw => registerMovie(sanitizeMovie(raw), { persist: false }));
          g.profiles[conn.peer] = sanitizeGroupProfile(data.profile, who ? who.name : 'Friend');
          broadcastQuizStatus();
        }
      });
      conn.on('close', () => {
        delete hostConns[conn.peer];
        delete g.profiles[conn.peer];
        g.connectedPeers = g.connectedPeers.filter(p => p.id !== conn.peer);
        broadcastToGuests({ type: 'LOBBY_UPDATE', players: g.connectedPeers });
        if (g.quizStarted) broadcastQuizStatus();
        render();
      });
    });
    activePeer.on('error', (err) => {
      // Someone else already holds this code: quietly pick a new one
      if (err && err.type === 'unavailable-id' && attempt < 3) { hostLiveMovieNight(attempt + 1); return; }
      g.liveStatus = state.lang === 'he' ? 'שגיאת חיבור לחדר — נסה קוד חדש או העברת טלפון.' : 'Room connection error — tap Back and try again.';
      render();
    });
  } catch (e) {
    g.liveStatus = 'Live room error';
    render();
  }
}

function joinLiveMovieNight(rawPin) {
  const pin = normalizeRoomCode(rawPin);
  if (pin.length !== ROOM_CODE_LEN) {
    showToast(state.lang === 'he' ? `הזן קוד חדר בן ${ROOM_CODE_LEN} תווים (למשל K7M2QX)` : `Enter the ${ROOM_CODE_LEN}-character room code (e.g. K7M2QX)`);
    return;
  }
  cleanupLiveRoom();
  resetLiveQuizState();
  const g = state.group;
  g.mode = 'live';
  g.isHost = false;
  g.roomPin = pin;
  g.matchedIds = [];
  g.liveStatus = state.lang === 'he' ? `מתחבר לחדר ${pin}...` : `Connecting to room ${pin}...`;
  g.phase = 'lobby';
  render();

  if (typeof Peer === 'undefined') {
    g.liveStatus = state.lang === 'he' ? 'אין חיבור לרשת.' : 'Offline — cannot join live room.';
    render();
    return;
  }

  try {
    activePeer = new Peer();
    activePeer.on('open', () => {
      guestConn = activePeer.connect(ROOM_PEER_PREFIX + pin, { reliable: true });
      guestConn.on('open', () => {
        g.liveStatus = state.lang === 'he' ? 'מחובר! ממתין למארח שיתחיל את השאלון...' : 'Connected! Waiting for the host to start the questionnaire...';
        guestConn.send({ type: 'HELLO', name: (g.myName || 'Friend').trim() || 'Friend' });
        render();
      });
      guestConn.on('data', (data) => {
        if (!data || !data.type) return;
        if (data.type === 'LOBBY_UPDATE') {
          g.connectedPeers = data.players || [];
          g.totalPlayers = g.connectedPeers.length;
          render();
        } else if (data.type === 'START_QUIZ') {
          g.quizStarted = true;
          if (g.phase === 'lobby') { g.phase = 'quiz'; g.quizStep = 1; render(); }
        } else if (data.type === 'AI_PICK') {
          g.aiPick = sanitizeAiGroupPick(data.pick);
          render();
        } else if (data.type === 'DECK_MORE') {
          registerRoomMovies(data.movies);
          const more = (data.deckIds || []).filter(id => movieById(id) && !g.deckIds.includes(id));
          g.deckIds = g.deckIds.concat(more);
          Object.assign(g.deckMeta, data.deckMeta && typeof data.deckMeta === 'object' ? data.deckMeta : {});
          if (g.phase === 'results' && g.cardIdx < g.deckIds.length) g.phase = 'swipe';
          showToast(state.lang === 'he' ? `${more.length} סרטים נוספים בחפיסה!` : `${more.length} more movies dealt!`);
          render();
        } else if (data.type === 'QUIZ_STATUS') {
          g.answeredIds = Array.isArray(data.answeredIds) ? data.answeredIds : [];
          render();
        } else if (data.type === 'START_DECK') {
          // Receives the EXACT SAME movie pool & order from Host!
          registerRoomMovies(data.movies);
          g.deckIds = (data.deckIds || []).filter(id => movieById(id));
          g.deckMeta = data.deckMeta && typeof data.deckMeta === 'object' ? data.deckMeta : {};
          g.connectedPeers = data.players || g.connectedPeers;
          g.totalPlayers = g.connectedPeers.length;
          g.cardIdx = 0;
          g.likesByPlayer = [new Set()];
          g.currentPlayerIdx = 0;
          g.phase = 'swipe';
          render();
        } else if (data.type === 'MATCH') {
          if (!g.matchedIds.includes(data.movieId)) g.matchedIds.unshift(data.movieId);
          openGroupMatchPopup(data.movieId, data.total || g.totalPlayers);
        }
      });
      guestConn.on('error', () => {
        g.liveStatus = state.lang === 'he' ? 'לא נמצא חדר עם הקוד הזה.' : 'Could not find a live room with that code.';
        render();
      });
    });
    activePeer.on('error', () => {
      g.liveStatus = state.lang === 'he' ? 'החדר לא נמצא — ודא שהמארח פתח חדר.' : 'Room not found — make sure the Host opened it.';
      render();
    });
  } catch (e) {
    g.liveStatus = 'Connection failed';
    render();
  }
}

function recordLiveLike(peerId, movieId) {
  const g = state.group;
  if (!g.liveLikesMap[movieId]) g.liveLikesMap[movieId] = new Set();
  g.liveLikesMap[movieId].add(peerId);
  const needed = Math.max(2, g.connectedPeers.length);
  if (g.liveLikesMap[movieId].size >= needed) {
    if (!g.matchedIds.includes(movieId)) g.matchedIds.unshift(movieId);
    broadcastToGuests({ type: 'MATCH', movieId, total: needed });
    openGroupMatchPopup(movieId, needed);
  }
}

function buildGroupDeck() {
  const g = state.group;
  const seedStr = g.roomPin || String(Date.now());
  let seedNum = 1337;
  for (let i = 0; i < seedStr.length; i++) seedNum = (seedNum * 31 + seedStr.charCodeAt(i)) >>> 0;
  const rng = seededRandom(seedNum);

  const pool = MOVIES.filter(m => {
    if (g.mode === 'pass') {
      if (g.status === 'unwatched' && state.watched.has(m.id)) return false;
      if (g.status === 'watched' && !state.watched.has(m.id)) return false;
    }
    if (g.genres.length > 0 && !g.genres.some(gn => m.g.includes(gn))) return false;
    if (!movieMatchesEras(m.y, g.eras)) return false;
    if (g.runtime === 'short' && m.r >= 110) return false;
    if (g.runtime === 'std' && (m.r < 110 || m.r > 145)) return false;
    if (g.runtime === 'epic' && m.r < 145) return false;
    return true;
  });
  return pool.map(m => {
    let sc = 40 + Math.max(0, 30 - m.id * 0.05) + rng() * 18;
    if (g.mood !== 'any' && m.m.includes(g.mood)) sc += 30;
    if (g.genres.length > 0) sc += g.genres.filter(gn => m.g.includes(gn)).length * 10;
    return { id: m.id, sc };
  }).sort((a, b) => b.sc - a.sc || a.id - b.id).map(x => x.id);
}

// ======================== LIVE ROOM: PERSONAL QUESTIONNAIRE + ADAPTIVE DECK ========================
// Each phone answers its own questionnaire. Guests send their answers plus their
// watched list to the host; the host builds one deck that fits the whole group
// and sends the same deck to every phone.
const GROUP_ERA_VALUES = ['classic', '70s80s', '90s', '2000s', '2010s', '2020s'];
const GROUP_RUNTIMES = ['any', 'short', 'std', 'epic'];
const MAX_GROUP_MOODS = 3;

function myLivePeerId() {
  const g = state.group;
  if (g.isHost) return 'HOST';
  return activePeer && activePeer.id ? activePeer.id : '';
}

function sanitizeGroupProfile(raw, name) {
  raw = raw && typeof raw === 'object' ? raw : {};
  const pick = (arr, allowed, max) => Array.isArray(arr) ? [...new Set(arr.filter(x => allowed.includes(x)))].slice(0, max) : [];
  const watchedIds = Array.isArray(raw.watched) ? raw.watched : [];
  return {
    name: String(name || 'Friend').slice(0, 20),
    rewatch: raw.rewatch === true,
    eras: pick(raw.eras, GROUP_ERA_VALUES, GROUP_ERA_VALUES.length),
    moods: pick(raw.moods, MOVIE_MOODS, MAX_GROUP_MOODS),
    runtime: GROUP_RUNTIMES.includes(raw.runtime) ? raw.runtime : 'any',
    genres: pick(raw.genres, MOVIE_GENRES, MOVIE_GENRES.length),
    avoid: pick(raw.avoid, MOVIE_GENRES, MOVIE_GENRES.length),
    watched: new Set(watchedIds.filter(n => Number.isInteger(n) && movieById(n)).slice(0, 3000))
  };
}

function runtimeFits(rt, minutes) {
  if (rt === 'short') return minutes < 110;
  if (rt === 'std') return minutes >= 110 && minutes <= 145;
  if (rt === 'epic') return minutes >= 145;
  return true;
}

// How well one movie fits one person. `hits` counts mood + genre matches.
function personFit(p, m) {
  let s = 0, hits = 0;
  if (p.moods.length) { const k = p.moods.filter(x => m.m.includes(x)).length; s += k * 14; hits += k; } else s += 6;
  if (p.genres.length) { const k = p.genres.filter(x => m.g.includes(x)).length; s += k * 10; hits += k; } else s += 6;
  if (p.eras.length) s += movieMatchesEras(m.y, p.eras) ? 10 : -8; else s += 4;
  if (p.runtime !== 'any') s += runtimeFits(p.runtime, m.r) ? 8 : -10;
  if (p.watched.has(m.id)) s -= 10; // only reachable when they said rewatches are fine
  return { s, hits };
}

// Score = average fit + extra weight on the least-happy person, so one person's
// perfect pick can't drown out someone who'd hate it.
function buildAdaptiveGroupDeck(profileMap, maxCards = 60, minLevel = 0) {
  const people = Object.values(profileMap);
  if (!people.length) return { deckIds: [], meta: {}, relaxed: 0 };
  const seedStr = state.group.roomPin || String(Date.now());
  let seedNum = 1337;
  for (let i = 0; i < seedStr.length; i++) seedNum = (seedNum * 31 + seedStr.charCodeAt(i)) >>> 0;
  const rng = seededRandom(seedNum);

  // 0 = strict; 1 = ignore hard-no genres; 2 = also allow movies someone has seen
  const levels = [{ watched: true, avoid: true }, { watched: true, avoid: false }, { watched: false, avoid: false }];
  for (let li = minLevel; li < levels.length; li++) {
    const L = levels[li];
    const pool = roomCatalog().filter(m => {
      if (L.watched && people.some(p => !p.rewatch && p.watched.has(m.id))) return false;
      if (L.avoid && people.some(p => p.avoid.some(a => m.g.includes(a)))) return false;
      return true;
    });
    if (pool.length < 8 && li < levels.length - 1) continue;
    const scored = pool.map(m => {
      const fits = people.map(p => personFit(p, m));
      const avg = fits.reduce((a, f) => a + f.s, 0) / people.length;
      const min = Math.min(...fits.map(f => f.s));
      // someone added this movie on purpose: small boost instead of a Top-500 rank bonus
      const popularity = m.id > BASE_MOVIE_COUNT ? 12 : Math.max(0, 20 - m.id * 0.04);
      const sc = avg + min * 1.2 + popularity + rng() * 10;
      return { m, sc, fits };
    }).sort((a, b) => b.sc - a.sc || a.m.id - b.m.id).slice(0, maxCards);
    const meta = {};
    scored.forEach(({ m, fits }) => {
      meta[m.id] = {
        fans: people.filter((p, i) => fits[i].hits >= 2).map(p => p.name).slice(0, 6),
        seenBy: people.filter(p => p.watched.has(m.id)).map(p => p.name).slice(0, 6)
      };
    });
    return { deckIds: scored.map(x => x.m.id), meta, relaxed: li };
  }
  return { deckIds: [], meta: {}, relaxed: 2 };
}

function broadcastQuizStatus() {
  const g = state.group;
  g.answeredIds = Object.keys(g.profiles);
  broadcastToGuests({ type: 'QUIZ_STATUS', answeredIds: g.answeredIds });
  render();
}

function startLiveQuestionnaire() {
  const g = state.group;
  if (!g.isHost) return;
  if (g.connectedPeers.length < 2) {
    showToast(state.lang === 'he' ? 'חכה שלפחות חבר אחד יצטרף' : 'Wait for at least one friend to join');
    return;
  }
  g.quizStarted = true;
  g.profiles = {};
  g.answeredIds = [];
  g.phase = 'quiz';
  g.quizStep = 1;
  broadcastToGuests({ type: 'START_QUIZ' });
  render();
}

function submitLiveProfile() {
  const g = state.group;
  const p = g.myProfile;
  const raw = {
    rewatch: p.rewatch, eras: p.eras, moods: p.moods, runtime: p.runtime,
    genres: p.genres, avoid: p.avoid, watched: Array.from(state.watched),
    movies: myCustomMovies().slice(-200).map(exportMovie) // your added movies join the room's pool
  };
  if (g.isHost) {
    g.profiles.HOST = sanitizeGroupProfile(raw, (g.myName || 'Host').trim() || 'Host');
    g.phase = 'waiting';
    broadcastQuizStatus();
    return;
  }
  if (!guestConn || !guestConn.open) {
    showToast(state.lang === 'he' ? 'החיבור לחדר נותק' : 'Lost connection to the room');
    return;
  }
  guestConn.send({ type: 'PROFILE', profile: raw });
  g.phase = 'waiting';
  render();
}

function startLiveSwipingFromProfiles() {
  const g = state.group;
  if (!g.isHost) return;
  if (Object.keys(g.profiles).length < 2) {
    showToast(state.lang === 'he' ? 'צריך תשובות מלפחות 2 אנשים' : 'Need answers from at least 2 people');
    return;
  }
  const { deckIds, meta, relaxed } = buildAdaptiveGroupDeck(g.profiles);
  if (deckIds.length < 2) {
    showToast(state.lang === 'he' ? 'אין מספיק סרטים שמתאימים לכולם' : 'Too few movies fit everyone');
    return;
  }
  g.deckIds = deckIds;
  g.deckMeta = meta;
  g.cardIdx = 0;
  g.matchedIds = [];
  g.liveLikesMap = {};
  g.likesByPlayer = [new Set()];
  g.currentPlayerIdx = 0;
  g.totalPlayers = Math.max(2, g.connectedPeers.length);
  g.phase = 'swipe';
  broadcastToGuests({ type: 'START_DECK', deckIds, players: g.connectedPeers, deckMeta: meta, movies: deckMovieObjects(deckIds) });
  if (relaxed === 1) showToast(state.lang === 'he' ? 'מעט סרטים עברו את ה"בשום אופן" של כולם — ריככנו אותו' : 'Few movies passed everyone\'s hard-no genres, so those were relaxed');
  if (relaxed === 2) showToast(state.lang === 'he' ? 'כולם ראו כמעט הכל — נוספו גם צפיות חוזרות' : 'You\'ve all seen most matches, so some rewatches were added');
  render();
}

function renderDeckMetaChips(meta) {
  if (!meta) return '';
  const he = state.lang === 'he';
  const seen = Array.isArray(meta.seenBy) ? meta.seenBy : [];
  const fans = Array.isArray(meta.fans) ? meta.fans : [];
  return `
    <div class="flex justify-center flex-wrap gap-1.5 mt-2">
      ${seen.length === 0
        ? `<span class="px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 text-[11px] font-semibold">${he ? 'אף אחד עוד לא ראה' : 'New to everyone'}</span>`
        : `<span class="px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-300 text-[11px] font-semibold">${he ? 'כבר ראו' : 'Seen by'}: ${escapeHtml(seen.join(', '))}</span>`}
      ${fans.length ? `<span class="px-2.5 py-0.5 rounded-full bg-oneblue/15 text-oneblue text-[11px] font-semibold">${he ? 'מתאים לוייב של' : 'Fits the vibe of'}: ${escapeHtml(fans.join(', '))}</span>` : ''}
    </div>`;
}

function renderLiveGroupQuiz(g, eras) {
  const p = g.myProfile;
  const he = state.lang === 'he';
  const step = g.quizStep;
  const pct = Math.round((step / 3) * 100);
  const chip = (attr, val, active, label, activeCls = 'bg-oneblue text-white') =>
    `<button type="button" ${attr}="${val}" aria-pressed="${active}" class="one-pill px-4 text-[13px] font-semibold ${active ? activeCls : 'bg-onecard2 text-zinc-200'}">${label}</button>`;
  const watchedCount = state.watched.size;

  let body = '';
  if (step === 1) {
    body = `
      <div>
        <div class="text-[16px] font-bold text-white mb-1">${he ? 'מה עם סרטים שכבר ראית?' : 'Movies you\'ve already seen?'}</div>
        <p class="text-[12px] text-onesub mb-2.5">${he
          ? `${watchedCount} סרטים מסומנים אצלך כנצפו. הרשימה נשלחת רק לחדר הזה.`
          : `You've marked ${watchedCount} movies as watched. The list is only shared with this room.`}</p>
        <div class="grid grid-cols-2 gap-2">
          ${chip('data-lq-rewatch', 'no', !p.rewatch, he ? 'דלגו עליהם' : 'Skip them')}
          ${chip('data-lq-rewatch', 'yes', p.rewatch, he ? 'צפייה חוזרת זה בסדר' : 'Rewatches are fine')}
        </div>
      </div>
      <div>
        <div class="text-[16px] font-bold text-white mb-1">${t('q5Title')}</div>
        <p class="text-[12px] text-onesub mb-2.5">${he ? 'אפשר לבחור כמה תקופות' : 'Pick as many as you like'}</p>
        <div class="flex flex-wrap gap-2">
          ${eras.map(e => chip('data-lq-era', e.val, e.val === 'any' ? p.eras.length === 0 : p.eras.includes(e.val), e.label, 'bg-white text-black')).join('')}
        </div>
      </div>
      <button type="button" id="btnLqNext" class="one-btn w-full bg-oneblue text-white font-semibold text-[15px]">${t('quizNext')}</button>`;
  } else if (step === 2) {
    body = `
      <div>
        <div class="text-[16px] font-bold text-white mb-1">${he ? 'מה הוייב שלך הערב?' : 'What\'s your vibe tonight?'}</div>
        <p class="text-[12px] text-onesub mb-2.5">${he ? `עד ${MAX_GROUP_MOODS} — או אף אחד אם הכל הולך` : `Up to ${MAX_GROUP_MOODS} — or none if anything goes`}</p>
        <div class="flex flex-wrap gap-2">
          ${MOVIE_MOODS.map(m => chip('data-lq-mood', m, p.moods.includes(m), tMood(m))).join('')}
        </div>
      </div>
      <div>
        <div class="text-[16px] font-bold text-white mb-2.5">${t('q6Title')}</div>
        <div class="grid grid-cols-2 gap-2">
          ${[
            { v: 'any', l: t('anyRuntime') }, { v: 'short', l: t('shortRuntime') },
            { v: 'std', l: t('stdRuntime') }, { v: 'epic', l: t('epicRuntime') }
          ].map(o => chip('data-lq-runtime', o.v, p.runtime === o.v, o.l, 'bg-white text-black')).join('')}
        </div>
      </div>
      <button type="button" id="btnLqNext" class="one-btn w-full bg-oneblue text-white font-semibold text-[15px]">${t('quizNext')}</button>`;
  } else {
    body = `
      <div>
        <div class="text-[16px] font-bold text-white mb-1">${he ? 'ז׳אנרים שבא לך' : 'Genres you\'re into'}</div>
        <p class="text-[12px] text-onesub mb-2.5">${he ? 'אופציונלי' : 'Optional'}</p>
        <div class="flex flex-wrap gap-2">
          ${MOVIE_GENRES.map(gn => chip('data-lq-genre', gn, p.genres.includes(gn), tGenre(gn))).join('')}
        </div>
      </div>
      <div>
        <div class="text-[16px] font-bold text-white mb-1">${he ? 'בשום אופן לא' : 'Hard no'}</div>
        <p class="text-[12px] text-onesub mb-2.5">${he ? 'סרטים מהז׳אנרים האלה לא יופיעו לאף אחד' : 'Movies in these genres won\'t show up for anyone'}</p>
        <div class="flex flex-wrap gap-2">
          ${MOVIE_GENRES.map(gn => chip('data-lq-avoid', gn, p.avoid.includes(gn), tGenre(gn), 'bg-red-500/80 text-white')).join('')}
        </div>
      </div>
      <button type="button" id="btnLqSubmit" class="one-btn w-full bg-oneblue hover:bg-oneblueHover text-white font-semibold text-[15px]">${he ? 'שלח את התשובות שלי' : 'Send my answers'}</button>`;
  }

  return `
    <div class="one-card p-5 space-y-5">
      <div class="flex items-center justify-between">
        <span class="text-[12px] font-semibold text-oneblue">${he ? 'השאלון שלך' : 'Your questionnaire'} · ${step} / 3</span>
        <button type="button" id="btnLqBack" class="text-[12px] font-semibold text-onesub hover:text-white">${t('quizBack')}</button>
      </div>
      <div class="h-1.5 rounded-full bg-onecard2 overflow-hidden">
        <div class="h-full bg-oneblue transition-all duration-300" style="width:${pct}%"></div>
      </div>
      <div class="space-y-4">${body}</div>
    </div>`;
}

function renderLiveGroupWaiting(g) {
  const he = state.lang === 'he';
  const answered = new Set(g.answeredIds);
  const players = g.connectedPeers;
  const doneCount = players.filter(pl => answered.has(pl.id)).length;
  const allDone = players.length > 0 && doneCount === players.length;
  return `
    <div class="one-card p-5 space-y-5 text-center">
      <div>
        <div class="text-[12px] font-bold text-oneblue">${he ? 'חדר' : 'Room'} ${escapeHtml(g.roomPin)}</div>
        <h2 class="text-[20px] font-bold text-white mt-1">${allDone
          ? (he ? 'כולם ענו!' : 'Everyone answered!')
          : (he ? 'ממתינים לשאר החברים…' : 'Waiting for the others…')}</h2>
        <p class="text-[13px] text-onesub mt-1">${doneCount} / ${players.length} ${he ? 'ענו' : 'answered'}</p>
      </div>
      <div class="bg-onecard2 rounded-[20px] p-4 text-start space-y-2">
        ${players.map(pl => `
          <div class="flex items-center justify-between gap-2">
            <span class="text-[13px] font-semibold text-white truncate">${escapeHtml(pl.name)}${pl.id === myLivePeerId() ? (he ? ' (את/ה)' : ' (you)') : ''}</span>
            <span class="text-[12px] font-semibold ${answered.has(pl.id) ? 'text-emerald-300' : 'text-onesub'}">${answered.has(pl.id) ? (he ? '✓ ענה' : '✓ Done') : (he ? 'עונה…' : 'Answering…')}</span>
          </div>`).join('')}
      </div>
      ${g.isHost ? `
        <button type="button" id="btnBuildLiveDeck" ${doneCount < 2 ? 'disabled' : ''} class="one-btn w-full bg-oneblue hover:bg-oneblueHover disabled:opacity-40 text-white font-semibold text-[15px]">
          ${allDone ? (he ? 'בנה את החפיסה שלנו' : 'Build our deck') : (he ? `התחל עם ${doneCount} תשובות` : `Start with ${doneCount} answers`)}
        </button>
      ` : `
        <div class="text-[12px] text-onesub">${he ? 'החפיסה תיפתח אוטומטית כשהמארח יתחיל.' : 'The deck opens automatically when the host starts.'}</div>
      `}
      <button type="button" id="btnLqEdit" class="text-[12px] font-semibold text-onesub hover:text-white">${he ? 'ערוך את התשובות שלי' : 'Edit my answers'}</button>
    </div>`;
}

function bindLiveGroupQuizEvents() {
  const g = state.group;
  const p = g.myProfile;
  const toggle = (arr, v) => arr.includes(v) ? arr.filter(x => x !== v) : [...arr, v];
  document.querySelectorAll('[data-lq-rewatch]').forEach(b => b.addEventListener('click', () => { p.rewatch = b.dataset.lqRewatch === 'yes'; render(); }));
  document.querySelectorAll('[data-lq-era]').forEach(b => b.addEventListener('click', () => {
    const v = b.dataset.lqEra;
    p.eras = v === 'any' ? [] : toggle(p.eras, v);
    render();
  }));
  document.querySelectorAll('[data-lq-mood]').forEach(b => b.addEventListener('click', () => {
    const v = b.dataset.lqMood;
    if (!p.moods.includes(v) && p.moods.length >= MAX_GROUP_MOODS) {
      showToast(state.lang === 'he' ? `אפשר לבחור עד ${MAX_GROUP_MOODS}` : `Pick up to ${MAX_GROUP_MOODS}`);
      return;
    }
    p.moods = toggle(p.moods, v);
    render();
  }));
  document.querySelectorAll('[data-lq-runtime]').forEach(b => b.addEventListener('click', () => { p.runtime = b.dataset.lqRuntime; render(); }));
  document.querySelectorAll('[data-lq-genre]').forEach(b => b.addEventListener('click', () => {
    const v = b.dataset.lqGenre;
    p.genres = toggle(p.genres, v);
    p.avoid = p.avoid.filter(x => x !== v); // can't love and ban the same genre
    render();
  }));
  document.querySelectorAll('[data-lq-avoid]').forEach(b => b.addEventListener('click', () => {
    const v = b.dataset.lqAvoid;
    p.avoid = toggle(p.avoid, v);
    p.genres = p.genres.filter(x => x !== v);
    render();
  }));
  document.getElementById('btnLqNext')?.addEventListener('click', () => { g.quizStep = Math.min(3, g.quizStep + 1); render(); });
  document.getElementById('btnLqBack')?.addEventListener('click', () => {
    if (g.quizStep > 1) { g.quizStep -= 1; render(); return; }
    g.phase = g.answeredIds.includes(myLivePeerId()) ? 'waiting' : 'lobby';
    render();
  });
  document.getElementById('btnLqSubmit')?.addEventListener('click', submitLiveProfile);
  document.getElementById('btnLqEdit')?.addEventListener('click', () => { g.phase = 'quiz'; g.quizStep = 1; render(); });
  document.getElementById('btnBuildLiveDeck')?.addEventListener('click', startLiveSwipingFromProfiles);
}


// ---- Room catalog: Top 500 + my added movies + movies friends added (this session only)
function roomCatalog() { return [...MOVIES, ...SESSION_MOVIES.values()]; }
function registerRoomMovies(list) {
  if (!Array.isArray(list)) return;
  list.slice(0, 400).forEach(raw => registerMovie(sanitizeMovie(raw), { persist: false }));
}
function deckMovieObjects(ids) {
  return ids.filter(id => id > BASE_MOVIE_COUNT).map(movieById).filter(Boolean).map(exportMovie);
}

// ---- Keep going when the deck runs out: host deals more cards to every phone
function dealMoreLiveCards(n = 30) {
  const g = state.group;
  if (!g.isHost) return;
  if (Object.keys(g.profiles).length < 1) return;
  const have = new Set(g.deckIds);
  let more = [], meta = {};
  // Try the strictest rules first; loosen them only when every fitting movie was already dealt
  for (let level = 0; level <= 2 && !more.length; level++) {
    const res = buildAdaptiveGroupDeck(g.profiles, g.deckIds.length + n, level);
    more = res.deckIds.filter(id => !have.has(id)).slice(0, n);
    meta = res.meta;
  }
  if (!more.length) {
    showToast(state.lang === 'he' ? 'עברתם על כל הסרטים! נסו חדר חדש עם פחות "בשום אופן"' : 'You\'ve seen every movie! Try a new room with fewer hard-no genres');
    return;
  }
  const moreMeta = {};
  more.forEach(id => { if (meta[id]) moreMeta[id] = meta[id]; });
  g.deckIds = g.deckIds.concat(more);
  Object.assign(g.deckMeta, moreMeta);
  if (g.phase === 'results') g.phase = 'swipe';
  broadcastToGuests({ type: 'DECK_MORE', deckIds: more, deckMeta: moreMeta, movies: deckMovieObjects(more) });
  showToast(state.lang === 'he' ? `חולקו עוד ${more.length} סרטים` : `Dealt ${more.length} more movies`);
  render();
}

// ---- Swipe gestures on the group card (drag right = like, left = pass)
const SWIPE_THRESHOLD = 100;
function prefersReducedMotion() {
  try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; }
}
function flingGroupCard(liked) {
  const card = document.getElementById('grpSwipeCard');
  if (!card || prefersReducedMotion()) { handleGroupSwipe(liked); return; }
  if (card.dataset.flinging) return;
  card.dataset.flinging = '1';
  const dir = liked ? 1 : -1;
  card.style.transition = 'transform 220ms ease-out, opacity 220ms ease-out';
  card.style.transform = `translateX(${dir * 130}%) rotate(${dir * 18}deg)`;
  card.style.opacity = '0';
  const stamp = card.querySelector(liked ? '.swipe-stamp-like' : '.swipe-stamp-nope');
  if (stamp) stamp.style.opacity = '1';
  setTimeout(() => handleGroupSwipe(liked), 200);
}
function bindGroupSwipeGestures() {
  const card = document.getElementById('grpSwipeCard');
  if (!card) return;
  const like = card.querySelector('.swipe-stamp-like');
  const nope = card.querySelector('.swipe-stamp-nope');
  let startX = 0, startY = 0, dx = 0, dragging = false, tracking = false, pointerId = null;

  const setStamps = (x) => {
    if (like) like.style.opacity = String(Math.max(0, Math.min(1, x / SWIPE_THRESHOLD)));
    if (nope) nope.style.opacity = String(Math.max(0, Math.min(1, -x / SWIPE_THRESHOLD)));
  };
  const reset = () => {
    card.style.transition = 'transform 180ms ease-out';
    card.style.transform = '';
    setStamps(0);
  };

  card.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || card.dataset.flinging) return;
    tracking = true; dragging = false; dx = 0;
    startX = e.clientX; startY = e.clientY; pointerId = e.pointerId;
  });
  card.addEventListener('pointermove', (e) => {
    if (!tracking || e.pointerId !== pointerId) return;
    const x = e.clientX - startX, y = e.clientY - startY;
    if (!dragging) {
      if (Math.abs(x) < 8) return;
      if (Math.abs(y) > Math.abs(x)) { tracking = false; return; } // vertical: let the page scroll
      dragging = true;
      try { card.setPointerCapture(pointerId); } catch (err) {}
      card.style.transition = 'none';
    }
    dx = x;
    card.style.transform = `translateX(${dx}px) rotate(${dx * 0.06}deg)`;
    setStamps(dx);
  });
  const finish = (e) => {
    if (!tracking || (e && e.pointerId !== pointerId)) return;
    tracking = false;
    if (!dragging) return;
    dragging = false;
    if (Math.abs(dx) >= SWIPE_THRESHOLD) flingGroupCard(dx > 0);
    else reset();
  };
  card.addEventListener('pointerup', finish);
  card.addEventListener('pointercancel', (e) => { if (tracking) { tracking = false; dragging = false; reset(); } });
}


function startGroupSwipingFromQuiz() {
  const g = state.group;
  const deck = buildGroupDeck();
  if (deck.length < 2) {
    showToast(state.lang === 'he' ? 'אין מספיק סרטים בסינון הזה' : 'Too few movies match — widen a filter');
    return;
  }
  g.deckIds = deck;
  g.cardIdx = 0;
  g.matchedIds = [];

  if (g.mode === 'pass') {
    const count = Math.min(6, Math.max(2, Number(g.totalPlayers) || 2));
    g.totalPlayers = count;
    const parsed = g.playersText.split(',').map(x => x.trim()).filter(Boolean);
    g.players = Array.from({ length: count }, (_, i) => parsed[i] || `Player ${i + 1}`);
    g.likesByPlayer = g.players.map(() => new Set());
    g.currentPlayerIdx = 0;
    g.phase = 'handoff';
  } else {
    // Live Host broadcasts the EXACT deck to every connected phone simultaneously!
    g.liveLikesMap = {};
    g.likesByPlayer = [new Set()];
    g.currentPlayerIdx = 0;
    g.totalPlayers = Math.max(2, g.connectedPeers.length);
    g.phase = 'swipe';
    broadcastToGuests({ type: 'START_DECK', deckIds: deck, players: g.connectedPeers });
  }
  render();
}

function openGroupMatchPopup(movieId, countLabel) {
  const g = state.group;
  const mm = movieById(movieId);
  if (!mm) return;
  const total = countLabel || g.totalPlayers || 2;
  openModal(`
    <div class="p-5 text-center space-y-4">
      <div class="w-10 h-1 rounded-full bg-zinc-700 mx-auto sm:hidden"></div>
      <div class="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-oneblue text-white text-[13px] font-bold">
        <i data-lucide="party-popper" class="w-4 h-4"></i>
        <span>${t('groupItsAMatch')} (${total}/${total})</span>
      </div>
      <p class="text-[13px] text-onesub">${t('groupMatchSub')}</p>
      <div class="w-44 mx-auto">${renderPosterHTML(mm)}</div>
      <div>
        ${renderMovieTitleBlock(mm, 'text-[19px]')}
        <div class="text-[13px] text-onesub mt-1">${mm.y} · ${mm.r}${t('min')} · ${escapeHtml(mm.d)}</div>
      </div>
      <div class="grid grid-cols-2 gap-2.5 pt-2">
        <button type="button" id="btnPopupKeepSwiping" class="one-btn bg-onecard2 text-white text-[13px] font-semibold">${t('groupKeepSwiping')}</button>
        <button type="button" id="btnPopupWatchMovie" class="one-btn bg-oneblue text-white text-[13px] font-semibold">${t('watchAndRank')}</button>
      </div>
    </div>
  `);
  setupPosterLazyLoad();
  document.getElementById('btnPopupKeepSwiping')?.addEventListener('click', () => {
    closeModal();
    if (g.mode === 'pass') advanceGroupCard();
  });
  document.getElementById('btnPopupWatchMovie')?.addEventListener('click', () => {
    closeModal();
    openMovieDetailModal(mm.id);
  });
}

function handleGroupSwipe(liked) {
  const g = state.group;
  const movieId = g.deckIds[g.cardIdx];
  if (!movieId) return;

  if (g.mode === 'live') {
    if (liked) {
      g.likesByPlayer[0].add(movieId);
      if (g.isHost) {
        recordLiveLike('HOST', movieId);
      } else if (guestConn && guestConn.open) {
        guestConn.send({ type: 'LIKE', movieId });
      }
    }
    g.cardIdx += 1;
    if (g.cardIdx >= g.deckIds.length) g.phase = 'results';
    render();
    return;
  }

  // Pass-the-phone mode
  if (liked) {
    g.likesByPlayer[g.currentPlayerIdx].add(movieId);
    if (g.currentPlayerIdx === g.totalPlayers - 1) {
      if (g.likesByPlayer.every(set => set.has(movieId))) {
        if (!g.matchedIds.includes(movieId)) g.matchedIds.unshift(movieId);
        openGroupMatchPopup(movieId, g.totalPlayers);
        return;
      }
    }
  }
  advanceGroupCard();
}

function advanceGroupCard() {
  const g = state.group;
  g.cardIdx += 1;
  if (g.cardIdx < g.deckIds.length) { render(); return; }
  if (g.mode === 'pass' && g.currentPlayerIdx + 1 < g.totalPlayers) {
    g.currentPlayerIdx += 1;
    g.cardIdx = 0;
    g.phase = 'handoff';
  } else {
    g.phase = 'results';
  }
  render();
}

function finishCurrentGroupTurn() {
  const g = state.group;
  if (g.mode === 'pass' && g.currentPlayerIdx + 1 < g.totalPlayers) {
    g.currentPlayerIdx += 1;
    g.cardIdx = 0;
    g.phase = 'handoff';
  } else {
    g.phase = 'results';
  }
  render();
}

function renderGroupMatchView() {
  const g = state.group;
  const eras = [
    { val: 'any', label: t('anyEra') },
    { val: 'classic', label: '< 1970' },
    { val: '70s80s', label: '1970–89' },
    { val: '90s', label: '1990s' },
    { val: '2000s', label: '2000s' },
    { val: '2010s', label: '2010s' },
    { val: '2020s', label: '2020s' }
  ];

  // PHASE 1: SETUP
  if (g.phase === 'setup') {
    return `
      <div class="space-y-4">
        ${renderInviteJoinCard(g)}
        <div class="one-card p-5 space-y-5">
          <div>
            <h2 class="text-[20px] font-bold text-white">${t('groupTitle')}</h2>
            <p class="text-[13px] text-onesub mt-0.5">${state.lang === 'he' ? 'חיבור חי בזמן אמת (2–6 טלפונים) עם Quick Share — כולם רואים בדיוק את אותם הסרטים!' : 'Real-time live room (2–6 phones) with Samsung Quick Share — every phone gets the exact same movie pool!'}</p>
          </div>

          <div class="bg-onecard2 rounded-full p-1 grid grid-cols-2 gap-1">
            <button type="button" data-grp-mode="live" class="h-10 rounded-full text-[13px] font-semibold whitespace-nowrap transition ${g.mode === 'live' ? 'bg-oneblue text-white' : 'text-onesub'}">${state.lang === 'he' ? 'חדר חי (2–6)' : 'Live Room (2–6)'}</button>
            <button type="button" data-grp-mode="pass" class="h-10 rounded-full text-[13px] font-semibold whitespace-nowrap transition ${g.mode === 'pass' ? 'bg-oneblue text-white' : 'text-onesub'}">${t('groupModePass')}</button>
          </div>

          ${g.mode === 'pass' ? `
            <div>
              <div class="text-[12px] font-semibold text-onesub mb-2">${t('groupTotalPlayers')}</div>
              <div class="grid grid-cols-5 gap-2">
                ${[2, 3, 4, 5, 6].map(n => `
                  <button type="button" data-grp-count="${n}" class="h-11 rounded-full text-[15px] font-bold transition ${g.totalPlayers === n ? 'bg-white text-black' : 'bg-onecard2 text-zinc-300'}">${n}</button>
                `).join('')}
              </div>
            </div>
            <div>
              <label class="block text-[12px] font-semibold text-onesub mb-1.5">${t('groupPlayersLabel')}</label>
              <input id="grpPlayersInput" type="text" value="${escapeHtml(g.playersText)}" class="w-full h-11 bg-onecard2 rounded-full px-4 text-[13px] text-white outline-none focus:ring-2 focus:ring-oneblue" />
            </div>
            <button type="button" id="btnGrpToQuiz" class="one-btn w-full bg-oneblue hover:bg-oneblueHover text-white font-semibold text-[15px]">${t('groupQuizStep')}</button>
          ` : `
            <div>
              <label class="block text-[12px] font-semibold text-onesub mb-1.5">${t('groupYourName')}</label>
              <input id="grpMyNameInput" type="text" value="${escapeHtml(g.myName)}" class="w-full h-11 bg-onecard2 rounded-full px-4 text-[13px] text-white outline-none focus:ring-2 focus:ring-oneblue" />
            </div>
            <button type="button" id="btnHostLiveRoom" class="one-btn w-full bg-oneblue hover:bg-oneblueHover text-white font-semibold text-[15px] flex items-center justify-center gap-2">
              <i data-lucide="wifi" class="w-4 h-4"></i>
              <span>${t('groupHostBtn')}</span>
            </button>
          `}
        </div>

        ${g.mode === 'live' ? `
          <div class="one-card p-5 space-y-3">
            <div class="text-[15px] font-bold text-white">${state.lang === 'he' ? 'הצטרף לחדר חי (קוד 6 תווים)' : 'Join a Live Room (6-Character Code)'}</div>
            <input id="grpJoinPinInput" type="text" maxlength="6" autocapitalize="characters" autocomplete="off" spellcheck="false" value="${escapeHtml(g.joinPinInput)}" placeholder="e.g. K7M2QX" class="w-full h-12 bg-onecard2 rounded-full px-4 text-[18px] font-mono tracking-widest text-center text-white placeholder-onesub outline-none focus:ring-2 focus:ring-oneblue" dir="ltr" />
            <button type="button" id="btnJoinLiveRoom" class="one-btn w-full bg-white hover:bg-zinc-200 text-black text-[14px] font-bold">${t('groupJoinBtnClean')}</button>
          </div>
        ` : ''}
      </div>
    `;
  }

  // PHASE 2: LIVE LOBBY (BIG 4-DIGIT CODE + SAMSUNG QUICK SHARE + LIVE CONNECTED PLAYERS)
  if (g.phase === 'lobby') {
    return `
      <div class="one-card p-5 space-y-5 text-center">
        <div class="flex items-center justify-between">
          <span class="text-[12px] font-bold text-oneblue">${t('groupLobbyTitle')}</span>
          <button type="button" id="btnGrpReset" class="text-[12px] font-semibold text-onesub hover:text-white">${t('quizBack')}</button>
        </div>

        <div class="bg-onecard2 rounded-[22px] p-5 space-y-1.5 border border-white/[0.06]">
          <div class="text-[12px] text-onesub">${t('groupRoomCodeLabel')}</div>
          <div class="text-[40px] font-black tracking-[0.25em] text-white font-mono select-all" dir="ltr">${escapeHtml(g.roomPin)}</div>
          <div class="text-[12px] text-oneblue font-medium pt-1">${escapeHtml(g.liveStatus)}</div>
        </div>
        ${g.isHost ? renderRoomInviteCard(g) : ''}

        <!-- Live Connected Phones -->
        <div class="bg-onecard2 rounded-[20px] p-4 text-start space-y-2">
          <div class="text-[12px] font-semibold text-onesub">${state.lang === 'he' ? `טלפונים מחוברים (${g.connectedPeers.length}/6):` : `Connected Phones (${g.connectedPeers.length}/6):`}</div>
          <div class="flex flex-wrap gap-2">
            ${g.connectedPeers.map((p, i) => `
              <span class="px-3 py-1 rounded-full ${i === 0 ? 'bg-oneblue text-white' : 'bg-onecard text-zinc-100'} text-[12px] font-semibold">✓ ${escapeHtml(p.name)}</span>
            `).join('')}
          </div>
        </div>

        ${g.isHost ? `
          <div class="grid grid-cols-1 gap-2.5">
            <button type="button" id="btnQuickSharePin" class="one-btn w-full bg-onecard2 hover:bg-[#2c2c33] text-white font-semibold text-[14px] flex items-center justify-center gap-2">
              <i data-lucide="share-2" class="w-4 h-4 text-oneblue"></i>
              <span>${state.lang === 'he' ? 'שלח קוד ב-Quick Share / וואטסאפ' : 'Send via Quick Share / Nearby'}</span>
            </button>
            <p class="text-[12px] text-onesub">${state.lang === 'he'
              ? 'כל אחד עונה על שאלון קצר בטלפון שלו — היסטוריית צפייה, וייב וז׳אנרים — והחפיסה נבנית מהתשובות של כולם.'
              : 'Everyone answers a quick questionnaire on their own phone — watch history, vibe and genres — and the deck is built from all the answers.'}</p>
            <button type="button" id="btnLobbyStartQuiz" ${g.connectedPeers.length < 2 ? 'disabled' : ''} class="one-btn w-full bg-oneblue hover:bg-oneblueHover disabled:opacity-40 text-white font-semibold text-[15px] flex items-center justify-center gap-2">
              <span>${state.lang === 'he' ? 'התחל שאלון לכולם' : 'Start questionnaire for everyone'}</span>
              <i data-lucide="arrow-right" class="w-4 h-4"></i>
            </button>
          </div>
        ` : `
          <div class="text-[12px] text-onesub py-2">${state.lang === 'he' ? 'ברגע שהמארח יסיים את השאלון, אותם סרטים ייפתחו אצלך אוטומטית!' : 'When the host starts, you\'ll answer your own quick questionnaire. Then everyone gets the same deck, built from all the answers.'}</div>
        `}
      </div>
    `;
  }

  // PHASE 3a: LIVE ROOM — each phone answers its own questionnaire
  if (g.mode === 'live' && g.phase === 'quiz') return renderLiveGroupQuiz(g, eras);
  if (g.mode === 'live' && g.phase === 'waiting') return renderLiveGroupWaiting(g);

  // PHASE 3: GROUP QUESTIONNAIRE (3 steps, multi-era supported!)
  if (g.phase === 'quiz') {
    const pct = Math.round((g.quizStep / 3) * 100);
    return `
      <div class="one-card p-5 space-y-5">
        <div class="flex items-center justify-between">
          <span class="text-[12px] font-semibold text-oneblue">${t('groupQuizStep')} · ${g.quizStep} / 3</span>
          <button type="button" id="btnGrpQuizBack" class="text-[12px] font-semibold text-onesub hover:text-white">${t('quizBack')}</button>
        </div>
        <div class="h-1.5 rounded-full bg-onecard2 overflow-hidden">
          <div class="h-full bg-oneblue transition-all duration-300" style="width:${pct}%"></div>
        </div>

        ${g.quizStep === 1 ? `
          <div class="space-y-4">
            ${g.mode === 'pass' ? `
              <div>
                <div class="text-[16px] font-bold text-white mb-2.5">${t('q1Title')}</div>
                <div class="grid grid-cols-3 gap-2">
                  ${[
                    { v: 'unwatched', l: t('unwatched') },
                    { v: 'watched', l: t('watched') },
                    { v: 'both', l: t('both') }
                  ].map(o => `
                    <button type="button" data-gq-status="${o.v}" class="one-pill px-2 text-[13px] font-semibold ${g.status === o.v ? 'bg-oneblue text-white' : 'bg-onecard2 text-zinc-200'}">${o.l}</button>
                  `).join('')}
                </div>
              </div>
            ` : ''}
            <div>
              <div class="text-[16px] font-bold text-white mb-1">${t('q5Title')}</div>
              <p class="text-[12px] text-onesub mb-2.5">${state.lang === 'he' ? 'אפשר לבחור כמה תקופות יחד' : 'You can pick multiple eras together'}</p>
              <div class="flex flex-wrap gap-2">
                ${eras.map(e => {
                  const active = e.val === 'any' ? (!g.eras || g.eras.length === 0) : (g.eras || []).includes(e.val);
                  return `<button type="button" data-gq-era="${e.val}" class="one-pill px-4 text-[13px] font-semibold ${active ? 'bg-white text-black' : 'bg-onecard2 text-zinc-200'}">${e.label}</button>`;
                }).join('')}
              </div>
            </div>
            <button type="button" id="btnGqNext1" class="one-btn w-full bg-oneblue text-white font-semibold text-[15px]">${t('quizNext')}</button>
          </div>
        ` : g.quizStep === 2 ? `
          <div class="space-y-4">
            <div>
              <div class="text-[16px] font-bold text-white mb-2.5">${t('q3Title')}</div>
              <div class="flex flex-wrap gap-2">
                <button type="button" data-gq-mood="any" class="one-pill px-4 text-[13px] font-semibold ${g.mood === 'any' ? 'bg-oneblue text-white' : 'bg-onecard2 text-zinc-200'}">${t('anyMood')}</button>
                ${MOVIE_MOODS.map(m => `
                  <button type="button" data-gq-mood="${m}" class="one-pill px-4 text-[13px] font-semibold ${g.mood === m ? 'bg-oneblue text-white' : 'bg-onecard2 text-zinc-200'}">${tMood(m)}</button>
                `).join('')}
              </div>
            </div>
            <div>
              <div class="text-[16px] font-bold text-white mb-2.5">${t('q6Title')}</div>
              <div class="grid grid-cols-2 gap-2">
                ${[
                  { v: 'any', l: t('anyRuntime') },
                  { v: 'short', l: t('shortRuntime') },
                  { v: 'std', l: t('stdRuntime') },
                  { v: 'epic', l: t('epicRuntime') }
                ].map(o => `
                  <button type="button" data-gq-runtime="${o.v}" class="one-pill px-3 text-[13px] font-semibold ${g.runtime === o.v ? 'bg-white text-black' : 'bg-onecard2 text-zinc-200'}">${o.l}</button>
                `).join('')}
              </div>
            </div>
            <button type="button" id="btnGqNext2" class="one-btn w-full bg-oneblue text-white font-semibold text-[15px]">${t('quizNext')}</button>
          </div>
        ` : `
          <div class="space-y-4">
            <div>
              <div class="text-[16px] font-bold text-white mb-1">${t('q4Title')}</div>
              <p class="text-[12px] text-onesub mb-3">${t('q4Sub')}</p>
              <div class="flex flex-wrap gap-2">
                ${MOVIE_GENRES.map(gn => {
                  const active = g.genres.includes(gn);
                  return `<button type="button" data-gq-genre="${gn}" class="one-pill px-3.5 text-[13px] font-semibold ${active ? 'bg-oneblue text-white' : 'bg-onecard2 text-zinc-200'}">${tGenre(gn)}</button>`;
                }).join('')}
              </div>
            </div>
            <button type="button" id="btnStartGroup" class="one-btn w-full bg-oneblue hover:bg-oneblueHover text-white font-semibold text-[15px]">
              ${t('groupBuildDeck')}
            </button>
          </div>
        `}
      </div>
    `;
  }

  // PHASE 4: PRIVACY HANDOFF (Pass Phone)
  if (g.phase === 'handoff') {
    const name = g.players[g.currentPlayerIdx];
    return `
      <div class="one-card p-6 text-center space-y-5">
        <div class="flex justify-center gap-1.5">
          ${Array.from({ length: g.totalPlayers }, (_, i) => `
            <span class="w-7 h-7 rounded-full text-[12px] font-bold flex items-center justify-center ${i < g.currentPlayerIdx ? 'bg-oneblue/25 text-oneblue' : i === g.currentPlayerIdx ? 'bg-oneblue text-white' : 'bg-onecard2 text-onesub'}">${i + 1}</span>
          `).join('')}
        </div>
        <div>
          <div class="text-[13px] text-onesub">${t('groupHandoffTitle')}</div>
          <h2 class="text-[26px] font-bold text-white mt-0.5">${escapeHtml(name)}</h2>
          <p class="text-[13px] text-onesub mt-1">${t('groupHandoffSub')}</p>
        </div>
        <button type="button" id="btnGrpReady" class="one-btn px-10 bg-oneblue text-white font-semibold text-[15px]">${t('groupReadyBtn')}</button>
      </div>
    `;
  }

  // PHASE 5: SWIPE DECK (Unlimited until unanimous match!)
  if (g.phase === 'swipe') {
    const m = movieById(g.deckIds[g.cardIdx]);
    const progress = Math.round(((g.cardIdx + 1) / Math.max(1, g.deckIds.length)) * 100);
    const topLabel = g.mode === 'live'
      ? `${state.lang === 'he' ? 'חדר חי' : 'Live Room'} #${g.roomPin} · ${g.connectedPeers.length || g.totalPlayers} ${state.lang === 'he' ? 'טלפונים' : 'phones'}`
      : `${g.players[g.currentPlayerIdx]} (${g.currentPlayerIdx + 1}/${g.totalPlayers})`;

    return `
      <div class="one-card p-5 space-y-4">
        <div class="flex items-center justify-between gap-2">
          <span class="px-2.5 py-1 rounded-full bg-oneblue/20 text-oneblue text-[12px] font-bold truncate">${escapeHtml(topLabel)}</span>
          <span class="text-[12px] text-onesub font-semibold shrink-0 tabular-nums">${g.cardIdx + 1} / ${g.deckIds.length}</span>
        </div>
        <div class="h-1.5 rounded-full bg-onecard2 overflow-hidden">
          <div class="h-full bg-oneblue transition-all" style="width:${progress}%"></div>
        </div>

        <div id="grpSwipeCard" class="swipe-card" role="group" aria-label="${escapeHtml(m.t)} — ${state.lang === 'he' ? 'החלק ימינה לאהבתי, שמאלה לדלג' : 'swipe right to like, left to pass'}">
        <div class="swipe-stamp swipe-stamp-like" aria-hidden="true">${state.lang === 'he' ? 'בא לי' : 'LIKE'}</div>
        <div class="swipe-stamp swipe-stamp-nope" aria-hidden="true">${state.lang === 'he' ? 'לא' : 'NOPE'}</div>
        <div class="max-w-[235px] mx-auto pt-1">${renderPosterHTML(m)}</div>

        <div class="text-center">
          ${renderMovieTitleBlock(m, 'text-[18px]')}
          <div class="text-[12px] text-onesub mt-1">${m.y} · ${m.r}${t('min')} · ${escapeHtml(m.d)}</div>
          <div class="flex justify-center flex-wrap gap-1.5 mt-2">
            ${m.g.map(gn => `<span class="px-2.5 py-0.5 rounded-full bg-onecard2 text-[11px] text-zinc-300">${tGenre(gn)}</span>`).join('')}
          </div>
          ${g.mode === 'live' ? renderDeckMetaChips(g.deckMeta && g.deckMeta[m.id]) : ''}
        </div>
        </div>
        <div class="flex items-center justify-center gap-3 -mt-1">
          <button type="button" id="btnGrpInfo" class="one-pill px-4 bg-onecard2 text-white text-[12px] font-semibold flex items-center gap-1.5">
            <i data-lucide="info" class="w-4 h-4 text-oneblue"></i><span>${state.lang === 'he' ? 'תקציר וטריילר' : 'Summary & trailer'}</span>
          </button>
        </div>
        <p class="text-center text-[11px] text-onesub -mt-2">${state.lang === 'he' ? '← החלק את הכרטיס או השתמש בכפתורים →' : '← Swipe the card or use the buttons →'}</p>

        <div class="grid grid-cols-2 gap-3 pt-2">
          <button type="button" id="btnGrpNo" class="one-btn bg-onecard2 hover:bg-[#2c2c33] text-zinc-200 font-bold text-[15px] flex items-center justify-center gap-2">
            <i data-lucide="x" class="w-5 h-5 text-red-400"></i>
            <span>${t('groupNo')}</span>
          </button>
          <button type="button" id="btnGrpYes" class="one-btn bg-oneblue hover:bg-oneblueHover text-white font-bold text-[15px] flex items-center justify-center gap-2">
            <i data-lucide="heart" class="w-5 h-5"></i>
            <span>${t('groupYes')}</span>
          </button>
        </div>

        <div class="pt-2 border-t border-white/[0.06] flex items-center justify-between gap-2">
          <span class="text-[12px] text-onesub font-semibold">${t('groupLikedCount')}: <span class="text-white">${g.likesByPlayer[g.currentPlayerIdx]?.size || 0}</span>${g.matchedIds.length ? ` · <span class="text-oneblue">${g.matchedIds.length} Match!</span>` : ''}</span>
          ${g.mode === 'pass' ? `
            <button type="button" id="btnGrpFinishTurn" class="one-pill px-4 bg-white text-black text-[12px] font-bold">${t('groupDoneTurn')}</button>
          ` : `
            <button type="button" id="btnGrpReset" class="one-pill px-4 bg-onecard2 text-zinc-200 text-[12px] font-semibold">${t('groupNewSession')}</button>
          `}
        </div>
      </div>
    `;
  }

  // PHASE 6: RESULTS
  const matchedMovies = g.matchedIds.map(movieById).filter(Boolean);
  return `
    <div class="one-card p-5 space-y-4">
      <div class="flex items-center justify-between gap-2">
        <h2 class="text-[19px] font-bold text-white">${t('groupResultsTitle')}</h2>
        <button type="button" id="btnGrpReset" class="one-pill px-4 bg-onecard2 text-[12px] font-semibold text-white shrink-0">${t('groupNewSession')}</button>
      </div>
      ${renderAiGroupPick(g)}
      ${g.mode === 'live' ? `
        <div class="bg-onecard2 rounded-[20px] p-4 text-center space-y-2.5">
          <div class="text-[13px] font-semibold text-white">${matchedMovies.length
            ? (state.lang === 'he' ? 'רוצים עוד אפשרויות?' : 'Want more options?')
            : (state.lang === 'he' ? 'עוד לא הסכמתם — לא מוותרים!' : 'No match yet — don\'t give up!')}</div>
          ${g.isHost
            ? `<button type="button" id="btnDealMore" class="one-btn w-full bg-oneblue text-white text-[14px] font-semibold flex items-center justify-center gap-2"><i data-lucide="layers" class="w-4 h-4"></i><span>${state.lang === 'he' ? 'חלק עוד 30 סרטים לכולם' : 'Deal 30 more for everyone'}</span></button>`
            : `<div class="text-[12px] text-onesub">${state.lang === 'he' ? 'המארח יכול לחלק עוד סרטים — הם ייפתחו כאן אוטומטית.' : 'The host can deal more movies — they\'ll open here automatically.'}</div>`}
        </div>
      ` : ''}
      ${matchedMovies.length === 0 ? `
        <div class="text-[13px] text-onesub py-6 text-center">${t('noMatches')}</div>
      ` : `
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
          ${matchedMovies.map(m => `
            <div class="bg-onecard2 rounded-[22px] p-3 flex sm:flex-col gap-3 ring-1 ring-oneblue">
              <button type="button" data-movie-info="${m.id}" class="w-24 sm:w-full shrink-0 text-start" aria-label="${escapeHtml(m.t)}: ${state.lang === 'he' ? 'תקציר וטריילר' : 'summary and trailer'}">${renderPosterHTML(m)}</button>
              <div class="flex-1 flex flex-col justify-between min-w-0">
                <div>
                  ${renderMovieTitleBlock(m, 'text-[14px]')}
                  <div class="text-[12px] text-onesub mt-0.5">${m.y} · ${m.r}${t('min')}</div>
                </div>
                <button type="button" data-pick-watch="${m.id}" class="mt-auto pt-0 mt-3 h-9 w-full rounded-full bg-oneblue text-white text-[12px] font-semibold">${t('watchAndRank')}</button>
              </div>
            </div>
          `).join('')}
        </div>
      `}
    </div>
  `;
}

function renderPickerTab() {
  const q = state.quiz;
  const eras = [
    { val: 'any', label: t('anyEra') },
    { val: 'classic', label: '< 1970' },
    { val: '70s80s', label: '1970–89' },
    { val: '90s', label: '1990s' },
    { val: '2000s', label: '2000s' },
    { val: '2010s', label: '2010s' },
    { val: '2020s', label: '2020s' }
  ];

  const renderGuidedStep = () => {
    const step = state.quizStep;
    const pct = Math.round((step / 6) * 100);
    let body = '';

    if (step === 1) {
      body = `
        <h2 class="text-[20px] font-bold text-white">${t('q1Title')}</h2>
        <p class="text-[13px] text-onesub mt-1">${t('q1Sub')}</p>
        <div class="grid grid-cols-1 gap-2.5 mt-5">
          ${[
            { v: 'unwatched', l: t('unwatched'), icon: 'eye-off' },
            { v: 'watched', l: t('watched'), icon: 'rotate-ccw' },
            { v: 'both', l: t('both'), icon: 'layers' }
          ].map(o => `
            <button type="button" data-qz-step1="${o.v}" class="w-full p-4 rounded-[20px] flex items-center justify-between text-start transition active:scale-[0.98] ${q.status === o.v ? 'bg-oneblue text-white' : 'bg-onecard2 text-white hover:bg-[#2a2a30]'}">
              <span class="font-semibold text-[15px]">${o.l}</span>
              <i data-lucide="${o.icon}" class="w-5 h-5 opacity-80"></i>
            </button>
          `).join('')}
        </div>
      `;
    } else if (step === 2) {
      body = `
        <h2 class="text-[20px] font-bold text-white">${t('q2Title')}</h2>
        <p class="text-[13px] text-onesub mt-1">${t('q2Sub')}</p>
        <div class="grid grid-cols-2 gap-2.5 mt-5">
          ${[
            { v: 'solo', l: t('compSolo'), icon: 'user' },
            { v: 'date', l: t('compDate'), icon: 'heart' },
            { v: 'friends', l: t('compFriends'), icon: 'users' },
            { v: 'family', l: t('compFamily'), icon: 'home' }
          ].map(o => `
            <button type="button" data-qz-step2="${o.v}" class="p-4 rounded-[20px] flex flex-col items-start gap-2.5 text-start transition active:scale-[0.98] ${q.company === o.v ? 'bg-oneblue text-white' : 'bg-onecard2 text-white hover:bg-[#2a2a30]'}">
              <i data-lucide="${o.icon}" class="w-5 h-5"></i>
              <span class="font-semibold text-[14px]">${o.l}</span>
            </button>
          `).join('')}
        </div>
      `;
    } else if (step === 3) {
      body = `
        <h2 class="text-[20px] font-bold text-white">${t('q3Title')}</h2>
        <p class="text-[13px] text-onesub mt-1">${t('q3Sub')}</p>
        <div class="grid grid-cols-2 gap-2 mt-5">
          <button type="button" data-qz-step3="any" class="p-3.5 rounded-[18px] text-[13px] font-semibold text-start transition active:scale-[0.98] ${q.mood === 'any' ? 'bg-oneblue text-white' : 'bg-onecard2 text-white'}">${t('anyMood')}</button>
          ${MOVIE_MOODS.map(m => `
            <button type="button" data-qz-step3="${m}" class="p-3.5 rounded-[18px] text-[13px] font-semibold text-start transition active:scale-[0.98] ${q.mood === m ? 'bg-oneblue text-white' : 'bg-onecard2 text-white'}">${tMood(m)}</button>
          `).join('')}
        </div>
      `;
    } else if (step === 4) {
      body = `
        <h2 class="text-[20px] font-bold text-white">${t('q4Title')}</h2>
        <p class="text-[13px] text-onesub mt-1">${t('q4Sub')}</p>
        <div class="flex flex-wrap gap-2 mt-5">
          ${MOVIE_GENRES.map(g => {
            const active = q.genres.includes(g);
            return `<button type="button" data-q-genre="${g}" class="one-pill px-4 text-[13px] font-semibold ${active ? 'bg-oneblue text-white' : 'bg-onecard2 text-zinc-200'}">${tGenre(g)}</button>`;
          }).join('')}
        </div>
        <div class="mt-5 flex justify-end">
          <button type="button" id="btnQzNext4" class="one-btn px-7 bg-oneblue text-white font-semibold text-[14px]">${t('quizNext')}</button>
        </div>
      `;
    } else if (step === 5) {
      body = `
        <h2 class="text-[20px] font-bold text-white">${t('q5Title')}</h2>
        <p class="text-[13px] text-onesub mt-1">${state.lang === 'he' ? 'אפשר לבחור כמה תקופות יחד (או להשאיר ריק להכול)' : 'Pick one or multiple eras (or leave empty for Any)'}</p>
        <div class="grid grid-cols-2 gap-2 mt-5">
          ${eras.map(e => {
            const active = e.val === 'any' ? (!q.eras || q.eras.length === 0) : (q.eras || []).includes(e.val);
            return `<button type="button" data-qz-step5="${e.val}" class="p-3.5 rounded-[18px] text-[13px] font-semibold text-start transition active:scale-[0.98] ${active ? 'bg-oneblue text-white' : 'bg-onecard2 text-white'}">${e.label}</button>`;
          }).join('')}
        </div>
        <div class="mt-5 flex justify-end">
          <button type="button" id="btnQzNext5" class="one-btn px-7 bg-oneblue text-white font-semibold text-[14px]">${t('quizNext')}</button>
        </div>
      `;
    } else if (step === 6) {
      body = `
        <h2 class="text-[20px] font-bold text-white">${t('q6Title')}</h2>
        <p class="text-[13px] text-onesub mt-1">${t('q6Sub')}</p>
        <div class="grid grid-cols-1 gap-2.5 mt-5">
          ${[
            { v: 'any', l: t('anyRuntime') },
            { v: 'short', l: t('shortRuntime') },
            { v: 'std', l: t('stdRuntime') },
            { v: 'epic', l: t('epicRuntime') }
          ].map(o => `
            <button type="button" data-qz-step6="${o.v}" class="w-full p-4 rounded-[20px] text-start font-semibold text-[15px] transition active:scale-[0.98] ${q.runtime === o.v ? 'bg-oneblue text-white' : 'bg-onecard2 text-white'}">${o.l}</button>
          `).join('')}
        </div>
      `;
    }

    return `
      <div class="one-card p-5 space-y-4">
        <div class="flex items-center justify-between gap-2">
          <span class="text-[12px] font-semibold text-oneblue">${t('quizStepOf')} ${step} / 6</span>
          ${step > 1 ? `<button type="button" id="btnQzBack" class="text-[12px] font-semibold text-onesub hover:text-white">${t('quizBack')}</button>` : ''}
        </div>
        <div class="h-1.5 rounded-full bg-onecard2 overflow-hidden">
          <div class="h-full bg-oneblue transition-all duration-300" style="width:${pct}%"></div>
        </div>
        <div>${body}</div>
      </div>
    `;
  };

  return `
    <section class="space-y-4">
      <div class="pt-2 pb-1 px-1">
        <h1 class="text-[28px] font-bold tracking-tight text-white leading-tight">${t('pickerTitle')}</h1>
        <p class="text-[13px] text-onesub mt-0.5">${t('pickerSub')}</p>
      </div>

      <!-- Mode Switcher: Match Quiz | Group Match | Filters -->
      <div class="bg-onecard rounded-full p-1 grid grid-cols-4">
        <button type="button" data-picker-mode="quiz" class="h-10 rounded-full text-[12px] sm:text-[13px] font-semibold transition ${state.pickerMode === 'quiz' ? 'bg-oneblue text-white' : 'text-onesub'}">
          ${t('pickerModeQuiz')}
        </button>
        <button type="button" data-picker-mode="group" class="h-10 rounded-full text-[12px] sm:text-[13px] font-semibold transition ${state.pickerMode === 'group' ? 'bg-oneblue text-white' : 'text-onesub'}">
          ${t('pickerModeGroup')}
        </button>
        <button type="button" data-picker-mode="ai" class="h-10 rounded-full text-[12px] sm:text-[13px] font-semibold transition flex items-center justify-center gap-1 ${state.pickerMode === 'ai' ? 'bg-oneblue text-white' : 'text-onesub'}">
          <i data-lucide="sparkles" class="w-3.5 h-3.5"></i><span>${state.lang === 'he' ? 'AI' : 'Ask AI'}</span>
        </button>
        <button type="button" data-picker-mode="filter" class="h-10 rounded-full text-[12px] sm:text-[13px] font-semibold transition ${state.pickerMode === 'filter' ? 'bg-oneblue text-white' : 'text-onesub'}">
          ${t('pickerModeFilter')}
        </button>
      </div>

      ${state.pickerMode === 'ai' ? renderAiPickerView() : state.pickerMode === 'group' ? renderGroupMatchView() : state.pickerMode === 'quiz' ? (
        state.quizResults === null ? renderGuidedStep() : ''
      ) : `
        <div class="one-card p-4 sm:p-5 space-y-5">
          <div>
            <div class="text-[13px] font-semibold text-onesub mb-2.5">${t('qWatchStatus')}</div>
            <div class="grid grid-cols-3 gap-2">
              ${[
                { v: 'unwatched', l: t('unwatched') },
                { v: 'watched', l: t('watched') },
                { v: 'both', l: t('both') }
              ].map(o => `
                <button type="button" data-q-status="${o.v}" class="one-pill px-2 text-[13px] font-semibold ${q.status === o.v ? 'bg-oneblue text-white' : 'bg-onecard2 text-zinc-200'}">
                  ${o.l}
                </button>
              `).join('')}
            </div>
          </div>
          <div>
            <div class="text-[13px] font-semibold text-onesub mb-2.5">${t('qGenres')}</div>
            <div class="flex flex-wrap gap-1.5">
              ${MOVIE_GENRES.map(g => {
                const active = q.genres.includes(g);
                return `<button type="button" data-q-genre="${g}" class="one-pill px-3.5 text-[12px] font-semibold ${active ? 'bg-oneblue text-white' : 'bg-onecard2 text-zinc-200'}">${tGenre(g)}</button>`;
              }).join('')}
            </div>
          </div>
          <div>
            <div class="text-[13px] font-semibold text-onesub mb-2.5">${t('qEra')}</div>
            <div class="flex flex-wrap gap-1.5 mb-2.5">
              ${eras.map(e => {
                const active = e.val === 'any' ? (!q.eras || q.eras.length === 0) : (q.eras || []).includes(e.val);
                return `<button type="button" data-q-era="${e.val}" class="one-pill px-3.5 text-[12px] font-semibold ${active ? 'bg-white text-black' : 'bg-onecard2 text-zinc-200'}">${e.label}</button>`;
              }).join('')}
            </div>
            <div class="grid grid-cols-2 gap-2 max-w-xs">
              <input id="qYearFrom" type="number" min="1920" max="2026" value="${escapeHtml(q.yearFrom)}" placeholder="${t('customYearFrom')}" class="h-10 bg-onecard2 rounded-full px-4 text-[13px] text-white placeholder-onesub outline-none focus:ring-2 focus:ring-oneblue" />
              <input id="qYearTo" type="number" min="1920" max="2026" value="${escapeHtml(q.yearTo)}" placeholder="${t('customYearTo')}" class="h-10 bg-onecard2 rounded-full px-4 text-[13px] text-white placeholder-onesub outline-none focus:ring-2 focus:ring-oneblue" />
            </div>
          </div>
          <div>
            <div class="text-[13px] font-semibold text-onesub mb-2.5">${t('qMood')}</div>
            <div class="flex flex-wrap gap-1.5">
              <button type="button" data-q-mood="any" class="one-pill px-3.5 text-[12px] font-semibold ${q.mood === 'any' ? 'bg-oneblue text-white' : 'bg-onecard2 text-zinc-200'}">${t('anyMood')}</button>
              ${MOVIE_MOODS.map(m => `
                <button type="button" data-q-mood="${m}" class="one-pill px-3.5 text-[12px] font-semibold ${q.mood === m ? 'bg-oneblue text-white' : 'bg-onecard2 text-zinc-200'}">${tMood(m)}</button>
              `).join('')}
            </div>
          </div>
          <div>
            <div class="text-[13px] font-semibold text-onesub mb-2.5">${t('qRuntime')}</div>
            <div class="grid grid-cols-2 sm:grid-cols-4 gap-2">
              ${[
                { v: 'any', l: t('anyRuntime') },
                { v: 'short', l: t('shortRuntime') },
                { v: 'std', l: t('stdRuntime') },
                { v: 'epic', l: t('epicRuntime') }
              ].map(o => `
                <button type="button" data-q-runtime="${o.v}" class="one-pill px-3 text-[12px] font-semibold ${q.runtime === o.v ? 'bg-white text-black' : 'bg-onecard2 text-zinc-200'}">${o.l}</button>
              `).join('')}
            </div>
          </div>
          <div class="flex items-center gap-2 pt-1">
            <button type="button" id="btnRunPicker" class="one-btn flex-1 bg-oneblue hover:bg-oneblueHover text-white font-semibold text-[15px]">
              ${t('findMovies')}
            </button>
            <button type="button" id="btnResetPicker" class="one-btn px-5 bg-onecard2 text-zinc-200 font-semibold text-[14px]">
              ${t('resetQuiz')}
            </button>
          </div>
        </div>
      `}

      ${state.pickerMode !== 'group' && state.pickerMode !== 'ai' && state.quizResults !== null ? `
        <div class="one-card p-4 sm:p-5 space-y-4">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <h2 class="text-[17px] font-bold text-white">${t('finalThreeTitle')}</h2>
            <div class="flex items-center gap-1.5">
              ${state.pickerMode === 'quiz' ? `
                <button type="button" id="btnRetakeQuiz" class="one-pill px-3.5 bg-onecard2 text-zinc-200 font-semibold text-[12px]">
                  ${t('quizRetake')}
                </button>
              ` : ''}
              ${state.quizResults.length > 1 ? `
                <button type="button" id="btnSpinWheel" class="one-pill px-4 bg-white text-black font-semibold text-[12px] flex items-center gap-1.5">
                  <i data-lucide="dices" class="w-4 h-4"></i>
                  <span>${t('spinWheel')}</span>
                </button>
              ` : ''}
            </div>
          </div>

          ${state.quizResults.length === 0 ? `
            <div class="text-[14px] text-onesub py-6 text-center">${t('noMatches')}</div>
          ` : `
            <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
              ${state.quizResults.map(m => {
                const isWinner = state.wheelWinnerId === m.id;
                return `
                  <div data-pick-card="${m.id}" class="bg-onecard2 rounded-[22px] p-3 flex sm:flex-col gap-3 transition ${isWinner ? 'ring-2 ring-oneblue' : ''}">
                    <button type="button" data-movie-info="${m.id}" class="w-24 sm:w-full shrink-0 text-start" aria-label="${escapeHtml(m.t)}: ${state.lang === 'he' ? 'תקציר וטריילר' : 'summary and trailer'}">${renderPosterHTML(m)}</button>
                    <div class="flex-1 flex flex-col justify-between min-w-0">
                      <div>
                        <div class="flex items-center gap-1.5 mb-1">
                          <span class="px-2 py-0.5 rounded-full bg-oneblue/20 text-oneblue text-[11px] font-bold">${m.matchPct || 92}% ${t('quizMatchPct')}</span>
                          ${isWinner ? `<span class="text-[11px] font-bold text-white">${state.lang === 'he' ? 'נבחר!' : 'Winner'}</span>` : ''}
                        </div>
                        ${renderMovieTitleBlock(m, 'text-[14px]')}
                        <div class="text-[12px] text-onesub mt-1">${m.y} · ${m.r}${t('min')} · ${tGenre(m.g[0])}</div>
                        <div class="text-[11px] text-zinc-400 mt-0.5 truncate">${escapeHtml(m.d)}</div>
                      </div>
                      <div class="mt-auto pt-3 flex items-center gap-1.5">
                        <button type="button" data-pick-watch="${m.id}" class="flex-1 h-9 rounded-full bg-oneblue text-white text-[12px] font-semibold">
                          ${t('watchAndRank')}
                        </button>
                        <button type="button" data-movie-info="${m.id}" class="w-9 h-9 rounded-full bg-onecard text-oneblue flex items-center justify-center" title="${state.lang === 'he' ? 'תקציר וטריילר' : 'Summary & trailer'}">
                          <i data-lucide="info" class="w-4 h-4"></i>
                        </button>
                        <button type="button" data-pick-veto="${m.id}" class="w-9 h-9 rounded-full bg-onecard text-zinc-300 flex items-center justify-center" title="${t('vetoReroll')}">
                          <i data-lucide="refresh-cw" class="w-3.5 h-3.5"></i>
                        </button>
                      </div>
                    </div>
                  </div>
                `;
              }).join('')}
            </div>
          `}
        </div>
      ` : ''}
    </section>
  `;
}
