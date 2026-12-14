// ======================== SPOTIFY-WRAPPED STYLE RECAP ENGINE ========================
function openStoryRecapModal(slides, shareSummaryText) {
  let idx = 0;
  function drawSlide() {
    const sl = slides[idx];
    openModal(`
      <div class="p-5 space-y-5">
        <div class="w-10 h-1 rounded-full bg-zinc-700 mx-auto sm:hidden"></div>
        <!-- Story Progress Bars -->
        <div class="grid gap-1.5" style="grid-template-columns: repeat(${slides.length}, minmax(0, 1fr));">
          ${slides.map((_, i) => `
            <div class="h-1 rounded-full overflow-hidden bg-onecard2">
              <div class="h-full ${i <= idx ? 'bg-oneblue' : 'bg-transparent'} transition-all duration-300"></div>
            </div>
          `).join('')}
        </div>

        <div class="flex items-center justify-between">
          <span class="text-[12px] font-bold uppercase tracking-wider text-oneblue">${escapeHtml(sl.kicker)}</span>
          <button type="button" id="mClose" class="w-8 h-8 rounded-full bg-onecard2 text-zinc-300 flex items-center justify-center"><i data-lucide="x" class="w-4 h-4"></i></button>
        </div>

        <div class="min-h-[250px] flex flex-col justify-center">${sl.html}</div>

        <div class="flex items-center gap-2 pt-2">
          ${idx > 0 ? `<button type="button" id="btnRecapPrev" class="one-btn px-5 bg-onecard2 text-white text-[13px] font-semibold">${t('recapPrev')}</button>` : ''}
          ${idx < slides.length - 1 ? `
            <button type="button" id="btnRecapNext" class="one-btn flex-1 bg-oneblue text-white text-[14px] font-semibold">${t('recapNext')}</button>
          ` : `
            <button type="button" id="btnRecapShare" class="one-btn flex-1 bg-white text-black text-[14px] font-bold flex items-center justify-center gap-2">
              <i data-lucide="share-2" class="w-4 h-4"></i>
              <span>${t('recapShare')}</span>
            </button>
          `}
        </div>
      </div>
    `);
    setupPosterLazyLoad();
    document.getElementById('mClose')?.addEventListener('click', closeModal);
    document.getElementById('btnRecapPrev')?.addEventListener('click', () => { idx -= 1; drawSlide(); });
    document.getElementById('btnRecapNext')?.addEventListener('click', () => { idx += 1; drawSlide(); });
    document.getElementById('btnRecapShare')?.addEventListener('click', () => {
      if (navigator.share) {
        navigator.share({ title: 'Movsic Recap', text: shareSummaryText }).catch(() => copyText(shareSummaryText, t('recapCopied')));
      } else {
        copyText(shareSummaryText, t('recapCopied'));
      }
    });
  }
  drawSlide();
}

function openPlaylistRecap() {
  const pl = getActivePlaylist();
  const pool = getAllSongsPool();
  const tracks = pl.songIds.map(id => pool.find(s => s.id === id)).filter(Boolean);
  const useLink = Boolean(state.ytLinkProfile);

  if (!useLink && tracks.length === 0) {
    showToast(t('recEmpty'));
    return;
  }

  const gCounts = {}, vCounts = {}, aCounts = {};
  let yearSum = 0, totalMin = 0;
  const sourceName = useLink ? state.ytLinkProfile.title : pl.name;
  const trackCount = useLink ? (state.ytLinkProfile.scannedTracks || Math.max(10, tracks.length)) : tracks.length;

  if (useLink) {
    Object.assign(gCounts, state.ytLinkProfile.gWeights);
    Object.assign(vCounts, state.ytLinkProfile.vWeights);
    yearSum = (state.ytLinkProfile.avgYear || 2016) * trackCount;
    totalMin = Math.round(trackCount * 3.8);
  } else {
    tracks.forEach(tr => {
      gCounts[tr.g] = (gCounts[tr.g] || 0) + 1;
      aCounts[tr.a] = (aCounts[tr.a] || 0) + 1;
      yearSum += tr.y;
      const parts = (tr.dur || '3:45').split(':');
      totalMin += (Number(parts[0]) || 3) + (Number(parts[1]) || 30) / 60;
      tr.v.forEach(v => { vCounts[v] = (vCounts[v] || 0) + 1; });
    });
  }

  const topG = Object.entries(gCounts).sort((a, b) => b[1] - a[1]);
  const topV = Object.entries(vCounts).sort((a, b) => b[1] - a[1]);
  const topA = Object.entries(aCounts).sort((a, b) => b[1] - a[1]).slice(0, 4);
  const avgYear = Math.round(yearSum / Math.max(1, trackCount));
  const decade = Math.floor(avgYear / 10) * 10 + 's';
  const primaryG = topG[0]?.[0] || 'Pop';
  const primaryV = topV[0]?.[0] || 'chill';

  const personaMap = {
    Electronic: state.lang === 'he' ? 'נוסע הסינת\' של חצות' : 'The Midnight Synth Cruiser',
    'Hip-Hop': state.lang === 'he' ? 'אדריכל הקצב והביטים' : 'The High-Voltage Beat Architect',
    Rock: state.lang === 'he' ? 'חובב הגיטרות הנצחי' : 'The Anthemic Guitar Purist',
    'Classic Rock': state.lang === 'he' ? 'שומר האגדות של הרוק' : 'The Golden-Era Riff Legend',
    Indie: state.lang === 'he' ? 'חולם האינדי הלילי' : 'The Late-Night Indie Dreamer',
    Pop: state.lang === 'he' ? 'מגנט הלהיטים' : 'The Main-Stage Hit Curator',
    'R&B': state.lang === 'he' ? 'אספן הווייבים החלקים' : 'The Velvet Groove Collector',
    Metal: state.lang === 'he' ? 'מנוע האנרגיה הכבדה' : 'The Heavy-Riff Powerhouse',
    'Jazz/Soul': state.lang === 'he' ? 'נשמת הוויניל הקלאסית' : 'The Warm Vinyl Soul',
    Latin: state.lang === 'he' ? 'לב הקצב הלטיני' : 'The Rhythm & Heat Selector'
  };
  const persona = personaMap[primaryG] || (state.lang === 'he' ? 'אוצר המוזיקה' : 'The Taste Curator');
  const totalGW = Math.max(1, topG.reduce((a, b) => a + b[1], 0));

  const slides = [
    {
      kicker: `Movsic Wrapped · ${sourceName}`,
      html: `
        <div class="text-center space-y-4 py-3">
          <div class="w-16 h-16 rounded-full bg-oneblue/20 text-oneblue mx-auto flex items-center justify-center">
            <i data-lucide="disc-3" class="w-8 h-8"></i>
          </div>
          <div class="text-[12px] font-semibold text-onesub">${t('recapPersonaLabel')}</div>
          <h2 class="text-[26px] font-extrabold text-white leading-tight">${escapeHtml(persona)}</h2>
          <div class="inline-flex items-center gap-3 px-4 py-2 rounded-full bg-onecard2 text-[13px] font-semibold text-zinc-200">
            <span>${trackCount} ${t('recapTracksCount')}</span>
            <span>·</span>
            <span>~${Math.round(totalMin)} ${t('min')}</span>
          </div>
        </div>
      `
    },
    {
      kicker: t('recapTopGenres'),
      html: `
        <div class="space-y-4">
          <h2 class="text-[22px] font-bold text-white">${t('recapTopGenres')}</h2>
          <div class="space-y-3">
            ${topG.slice(0, 4).map(([g, c]) => {
              const pct = Math.round((c / totalGW) * 100);
              return `
                <div>
                  <div class="flex justify-between text-[13px] font-semibold mb-1">
                    <span class="text-white">${tSongGenre(g)}</span>
                    <span class="text-oneblue">${pct}%</span>
                  </div>
                  <div class="h-2.5 rounded-full bg-onecard2 overflow-hidden">
                    <div class="h-full bg-oneblue rounded-full" style="width:${Math.max(10, pct)}%"></div>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
          ${topV.length ? `
            <div class="pt-2">
              <div class="text-[12px] font-semibold text-onesub mb-2">${t('recapTopVibes')}</div>
              <div class="flex flex-wrap gap-1.5">
                ${topV.slice(0, 4).map(([v]) => `<span class="px-3 py-1 rounded-full bg-onecard2 text-[12px] font-semibold text-white">${tVibe(v)}</span>`).join('')}
              </div>
            </div>
          ` : ''}
        </div>
      `
    },
    {
      kicker: t('recapEraLabel'),
      html: `
        <div class="space-y-4 text-center">
          <div class="text-[13px] text-onesub">${t('recapEraLabel')}</div>
          <div class="text-[48px] font-black text-oneblue leading-none tabular-nums">${decade}</div>
          <div class="text-[13px] text-zinc-300">${state.lang === 'he' ? `שנה ממוצעת בפלייליסט: ${avgYear}` : `Average track year: ${avgYear}`}</div>
          ${topA.length ? `
            <div class="bg-onecard2 rounded-[20px] p-4 text-start space-y-2 mt-3">
              <div class="text-[12px] font-semibold text-onesub">${t('recapTopArtists')}</div>
              ${topA.map(([a, c], i) => `
                <div class="flex justify-between text-[13px] font-semibold">
                  <span class="text-white truncate" dir="ltr">${i + 1}. ${escapeHtml(a)}</span>
                  <span class="text-oneblue">${c}</span>
                </div>
              `).join('')}
            </div>
          ` : ''}
        </div>
      `
    },
    {
      kicker: state.lang === 'he' ? 'נתונים מצחיקים ועובדת בונוס' : 'Fun Stats & Random Fact',
      html: (() => {
        const sortedByYear = tracks.length ? [...tracks].sort((a, b) => a.y - b.y) : [];
        const oldest = sortedByYear[0];
        const newest = sortedByYear[sortedByYear.length - 1];
        const diversity = Math.min(100, Math.round((Object.keys(gCounts).length / 6) * 100));
        const flights = (totalMin / 60 / 5).toFixed(1);
        const facts = {
          Pop: state.lang === 'he' ? 'פופ מודרני שומר כמעט תמיד על קצב של 100–128 BPM — בדיוק קצב דופק של הליכה מהירה!' : 'Modern pop songs cluster around 100–128 BPM—the exact tempo of an upbeat brisk walk.',
          'Hip-Hop': state.lang === 'he' ? 'היפ-הופ הוא הז\'אנר עם אוצר המילים הגדול ביותר במוזיקה המודרנית.' : 'Hip-hop has the largest unique vocabulary per song of any mainstream music genre.',
          Rock: state.lang === 'he' ? 'גיטרת ה-Fender Stratocaster מ-1954 עיצבה את רוב ריפי הרוק שנכתבו ב-70 השנים האחרונות.' : 'The 1954 Fender Stratocaster shaped the signature tone behind most iconic rock riffs of the last 70 years.',
          'Classic Rock': state.lang === 'he' ? 'שנות ה-70 הולידו את תקליטי הקונספט המפורסמים ביותר בהיסטוריה, רבים מהם הוקלטו על סרט מגנטי אנלוגי.' : '1970s classic rock albums were recorded straight to analog tape—giving them their warm natural saturation.',
          Electronic: state.lang === 'he' ? 'מוזיקה אלקטרונית ב-120–128 BPM מסתנכרנת טבעית עם קצב הריצה והריכוז של המוח.' : 'Electronic tracks around 120–128 BPM naturally synchronize with focus and endurance rhythms.',
          Indie: state.lang === 'he' ? 'השם "אינדי" התחיל מחברות תקליטים עצמאיות שהקליטו אלבומים שלמים בחדרי שינה.' : '"Indie" began with independent labels recording full landmark albums on bedroom 4-track recorders.',
          'R&B': state.lang === 'he' ? 'אקורדים מרובעים (7th ו-9th) הם הסוד מאחורי התחושה החלקה והלילית של R&B.' : 'Lush 7th and 9th chords are the harmonic secret behind R&B’s smooth late-night warmth.'
        };
        const fact = facts[primaryG] || (state.lang === 'he' ? 'מוזיקה שאתה אוהב משחררת דופמין במוח עוד לפני שהפזמון מגיע!' : 'Your brain releases dopamine in anticipation even before your favorite chorus drops!');
        return `
          <div class="space-y-3">
            <div class="grid grid-cols-2 gap-2.5">
              <div class="bg-onecard2 rounded-[18px] p-3.5">
                <div class="text-[11px] text-onesub">${state.lang === 'he' ? 'גיוון ז\'אנרים' : 'Genre Diversity'}</div>
                <div class="text-[22px] font-black text-oneblue mt-0.5">${diversity}%</div>
              </div>
              <div class="bg-onecard2 rounded-[18px] p-3.5">
                <div class="text-[11px] text-onesub">${state.lang === 'he' ? 'שווה לטיסות לאירופה' : 'Europe Flights Worth'}</div>
                <div class="text-[22px] font-black text-white mt-0.5">${flights}x</div>
              </div>
            </div>
            ${oldest && newest && oldest.id !== newest.id ? `
              <div class="bg-onecard2 rounded-[18px] p-3.5 text-[12px] space-y-1">
                <div class="text-onesub">${state.lang === 'he' ? 'הכי ותיק:' : 'Oldest track:'} <span class="text-white font-semibold" dir="ltr">${escapeHtml(oldest.t)} (${oldest.y})</span></div>
                <div class="text-onesub">${state.lang === 'he' ? 'הכי חדש:' : 'Newest track:'} <span class="text-white font-semibold" dir="ltr">${escapeHtml(newest.t)} (${newest.y})</span></div>
              </div>
            ` : ''}
            <div class="bg-oneblue/15 rounded-[18px] p-3.5 text-[12px] text-zinc-100 leading-relaxed">
              <span class="font-bold text-oneblue">${state.lang === 'he' ? 'עובדה רנדומלית: ' : 'Random Fact: '}</span>${escapeHtml(fact)}
            </div>
          </div>
        `;
      })()
    },
    {
      kicker: state.lang === 'he' ? 'קצת עליך לפי המוזיקה' : 'About You · Music DNA',
      html: (() => {
        const isHighEnergy = ['workout', 'hype'].includes(primaryV) || ['Hip-Hop', 'Electronic', 'Metal', 'Latin'].includes(primaryG);
        const isChill = ['chill', 'focus', 'acoustic'].includes(primaryV) || ['Jazz/Soul', 'R&B', 'Indie'].includes(primaryG);
        const isOldSchool = avgYear < 2005;

        const peakTime = isHighEnergy
          ? (state.lang === 'he' ? '18:00 · אימון / אנרגיה גבוהה' : '6:00 PM · Peak Energy & Drive')
          : isChill
          ? (state.lang === 'he' ? '23:30 · לילה שקט ואוזניות' : '11:30 PM · Headphones & Late Night')
          : (state.lang === 'he' ? '17:00 · נסיעה בשקיעה' : '5:00 PM · Golden Hour Drive');

        const superpower = isHighEnergy
          ? (state.lang === 'he' ? 'תמיד נותנים לך לשלוט על ה-AUX ברכב' : 'Everyone trusts you with the car AUX')
          : isOldSchool
          ? (state.lang === 'he' ? 'מזהה קלאסיקות מהשנייה הראשונה' : 'Spots timeless classics in 1 second')
          : (state.lang === 'he' ? 'הופך כל נסיעה לפסקול של סרט' : 'Turns any drive into a movie soundtrack');

        const energyLabel = isHighEnergy
          ? (state.lang === 'he' ? 'אנרגיה גבוהה' : 'High-Voltage')
          : isChill
          ? (state.lang === 'he' ? 'רגוע ועמוק' : 'Smooth & Deep')
          : (state.lang === 'he' ? 'מאוזן וזורם' : 'Balanced Groove');

        const bio = state.lang === 'he'
          ? `הפלייליסט שלך מראה שאתה נמשך בעיקר ל-${tSongGenre(primaryG)} באווירת ${tVibe(primaryV)} עם לב שנטוע ב-${decade}. אתה בונה פלייליסטים עם אופי ברור — בלי פילרים.`
          : `Your picks point straight to ${tSongGenre(primaryG)} with a ${tVibe(primaryV)} core rooted in the ${decade}. You curate with intention—high replay value, zero filler.`;

        return `
          <div class="space-y-3">
            <h2 class="text-[20px] font-bold text-white">${state.lang === 'he' ? 'מה הפלייליסט אומר עליך' : 'What Your Playlist Says About You'}</h2>
            <p class="text-[13px] text-zinc-200 leading-relaxed">${escapeHtml(bio)}</p>
            <div class="grid grid-cols-2 gap-2.5">
              <div class="bg-onecard2 rounded-[18px] p-3">
                <div class="text-[10px] text-onesub">${state.lang === 'he' ? 'רמת אנרגיה' : 'Energy Style'}</div>
                <div class="text-[13px] font-bold text-oneblue mt-0.5">${escapeHtml(energyLabel)}</div>
              </div>
              <div class="bg-onecard2 rounded-[18px] p-3">
                <div class="text-[10px] text-onesub">${state.lang === 'he' ? 'שעת שיא' : 'Peak Listening Hour'}</div>
                <div class="text-[12px] font-bold text-white mt-0.5">${escapeHtml(peakTime)}</div>
              </div>
            </div>
            <div class="bg-oneblue/15 rounded-[18px] p-3.5 text-[12px] text-zinc-100">
              <span class="font-bold text-oneblue">${state.lang === 'he' ? 'כוח העל שלך: ' : 'Your Aux Superpower: '}</span>${escapeHtml(superpower)}
            </div>
          </div>
        `;
      })()
    },
    {
      kicker: 'Movsic Playlist Report',
      html: `
        <div class="bg-onecard2 rounded-[24px] p-5 space-y-4 border border-white/[0.06]">
          <div class="text-[12px] font-bold text-oneblue">MOVSIC PLAYLIST RECAP</div>
          <div class="text-[22px] font-extrabold text-white leading-tight">${escapeHtml(sourceName)}</div>
          <div class="text-[14px] font-semibold text-zinc-200">${escapeHtml(persona)}</div>
          <div class="grid grid-cols-3 gap-2 pt-2 border-t border-white/[0.08] text-center">
            <div><div class="text-[11px] text-onesub">${t('qGenres')}</div><div class="text-[13px] font-bold text-white mt-0.5">${tSongGenre(primaryG)}</div></div>
            <div><div class="text-[11px] text-onesub">${t('qMood')}</div><div class="text-[13px] font-bold text-white mt-0.5">${tVibe(primaryV)}</div></div>
            <div><div class="text-[11px] text-onesub">${t('qEra')}</div><div class="text-[13px] font-bold text-oneblue mt-0.5">${decade}</div></div>
          </div>
        </div>
      `
    }
  ];

  const shareText = `🎵 Movsic Playlist Recap — ${sourceName}\nPersona: ${persona}\nTop Genre: ${tSongGenre(primaryG)} · Vibe: ${tVibe(primaryV)} · Era: ${decade}`;
  openStoryRecapModal(slides, shareText);
}

function openMovieTasteRecap() {
  const ids = state.rankedIds.length ? state.rankedIds : Array.from(state.watched);
  if (ids.length < 2) {
    showToast(t('forYouEmpty'));
    return;
  }
  const movies = ids.map(movieById).filter(Boolean);
  const gCounts = {}, mCounts = {}, dCounts = {}, decCounts = {};
  let totalMin = 0;
  movies.forEach((mv, idx) => {
    const w = state.rankedIds.length ? Math.max(1, 12 - idx * 0.5) : 1;
    totalMin += mv.r;
    const dec = Math.floor(mv.y / 10) * 10 + 's';
    decCounts[dec] = (decCounts[dec] || 0) + w;
    dCounts[mv.d] = (dCounts[mv.d] || 0) + 1;
    mv.g.forEach(g => { gCounts[g] = (gCounts[g] || 0) + w; });
    mv.m.forEach(md => { mCounts[md] = (mCounts[md] || 0) + w; });
  });

  const topG = Object.entries(gCounts).sort((a, b) => b[1] - a[1]);
  const topD = Object.entries(dCounts).sort((a, b) => b[1] - a[1]).slice(0, 4);
  const favDec = Object.entries(decCounts).sort((a, b) => b[1] - a[1])[0]?.[0] || '1990s';
  const primaryM = Object.entries(mCounts).sort((a, b) => b[1] - a[1])[0]?.[0] || 'epic';
  const primaryG = topG[0]?.[0] || 'Drama';
  const totalGW = Math.max(1, topG.reduce((a, b) => a + b[1], 0));
  const hours = Math.round(totalMin / 60);

  const cinePersonaMap = {
    'mind-bending': state.lang === 'he' ? 'חוקר שוברי הראש' : 'The Mind-Bending Auteurist',
    adrenaline: state.lang === 'he' ? 'מכור האדרנלין והאקשן' : 'The High-Octane Thrill Seeker',
    epic: state.lang === 'he' ? 'חובב האפוסים הגדולים' : 'The Grand-Scale Epic Cinephile',
    dark: state.lang === 'he' ? 'מעריץ המתח והאפלה' : 'The Prestige Noir Aficionado',
    emotional: state.lang === 'he' ? 'צופה מהלב' : 'The Deep-Storytelling Romantic',
    'feel-good': state.lang === 'he' ? 'אוהב הקלאסיקות המרימות' : 'The Feel-Good Crowd Pleaser',
    suspense: state.lang === 'he' ? 'בלש המותחנים' : 'The Edge-of-Your-Seat Detective',
    classic: state.lang === 'he' ? 'אספן תור הזהב' : 'The Golden Age Purist'
  };
  const persona = cinePersonaMap[primaryM] || (state.lang === 'he' ? 'סינפיל אמיתי' : 'The True Cinephile');
  const podium = movies.slice(0, 3);

  const slides = [
    {
      kicker: 'Movsic Cinema Wrapped',
      html: `
        <div class="text-center space-y-4 py-3">
          <div class="w-16 h-16 rounded-full bg-oneblue/20 text-oneblue mx-auto flex items-center justify-center">
            <i data-lucide="clapperboard" class="w-8 h-8"></i>
          </div>
          <div class="text-[12px] font-semibold text-onesub">${t('recapPersonaLabel')}</div>
          <h2 class="text-[26px] font-extrabold text-white leading-tight">${escapeHtml(persona)}</h2>
          <div class="inline-flex items-center gap-3 px-4 py-2 rounded-full bg-onecard2 text-[13px] font-semibold text-zinc-200">
            <span>${movies.length}/${MOVIES.length}</span>
            <span>·</span>
            <span>${hours}h ${t('recapHoursWatched')}</span>
          </div>
        </div>
      `
    },
    {
      kicker: t('recapPodium'),
      html: `
        <div class="space-y-3">
          <h2 class="text-[20px] font-bold text-white text-center">${t('recapPodium')}</h2>
          <div class="grid grid-cols-3 gap-2.5">
            ${podium.map((m, i) => `
              <div class="text-center">
                ${renderPosterHTML(m, { rankLabel: i + 1 })}
                <div class="mt-2">${renderMovieTitleBlock(m, 'text-[12px]')}</div>
              </div>
            `).join('')}
          </div>
        </div>
      `
    },
    {
      kicker: t('recapTopGenres'),
      html: `
        <div class="space-y-4">
          <div class="space-y-2.5">
            ${topG.slice(0, 4).map(([g, c]) => {
              const pct = Math.round((c / totalGW) * 100);
              return `
                <div>
                  <div class="flex justify-between text-[13px] font-semibold mb-1">
                    <span class="text-white">${tGenre(g)}</span>
                    <span class="text-oneblue">${pct}%</span>
                  </div>
                  <div class="h-2 rounded-full bg-onecard2 overflow-hidden">
                    <div class="h-full bg-oneblue rounded-full" style="width:${Math.max(10, pct)}%"></div>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
          <div class="bg-onecard2 rounded-[20px] p-3.5 space-y-1.5">
            <div class="text-[12px] font-semibold text-onesub">${t('recapTopDirectors')}</div>
            ${topD.map(([d, c], i) => `
              <div class="flex justify-between text-[13px] font-semibold">
                <span class="text-white truncate">${i + 1}. ${escapeHtml(d)}</span>
                <span class="text-oneblue">${c}</span>
              </div>
            `).join('')}
          </div>
        </div>
      `
    },
    {
      kicker: state.lang === 'he' ? 'סטטיסטיקות כיפיות ועובדת קולנוע' : 'Fun Stats & Cinema Trivia',
      html: (() => {
        const byRuntime = [...movies].sort((a, b) => b.r - a.r);
        const longest = byRuntime[0];
        const shortest = byRuntime[byRuntime.length - 1];
        const byYear = [...movies].sort((a, b) => a.y - b.y);
        const spanYrs = byYear.length >= 2 ? (byYear[byYear.length - 1].y - byYear[0].y) : 0;
        const avgMin = Math.round(totalMin / Math.max(1, movies.length));
        const nyFlights = (hours / 11).toFixed(1);
        const triviaList = state.lang === 'he' ? [
          'ב-The Godfather המילה "מאפיה" לא נאמרת אפילו פעם אחת לאורך כל הסרט.',
          'ב-The Dark Knight הית\' לדג\'ר ביים בעצמו את שני סרטוני הווידאו של הג\'וקר.',
          'ב-Interstellar החור השחור "גרגנטואה" חושב באמצעות משוואות אמיתיות של איינשטיין והוביל למאמרים מדעיים.',
          'ב-The Shawshank Redemption הסרט נכשל בקופות ב-1994 והפך לסרט המדורג #1 רק בזכות השכרות וידאו וטלוויזיה.',
          'ב-Jurassic Park יש רק כ-15 דקות של דינוזאורים על המסך — מתוכן רק 4 דקות של CGI!'
        ] : [
          'The word "Mafia" is never spoken once anywhere in The Godfather.',
          'For Interstellar, physicist Kip Thorne’s real Einstein equations for Gargantua led to published astrophysics papers.',
          'Jurassic Park has only about 15 minutes of total dinosaur screen time—and just 4 minutes of CGI.',
          'The Shawshank Redemption flopped at the 1994 box office before becoming #1 via VHS rentals and cable TV.',
          'In Psycho (1960), Alfred Hitchcock used chocolate syrup for blood because it photographed darker in black-and-white.'
        ];
        const trivia = triviaList[(movies.length + hours) % triviaList.length];
        return `
          <div class="space-y-3">
            <div class="grid grid-cols-3 gap-2">
              <div class="bg-onecard2 rounded-[18px] p-3 text-center">
                <div class="text-[10px] text-onesub">${state.lang === 'he' ? 'ממוצע סרט' : 'Avg Length'}</div>
                <div class="text-[18px] font-black text-white mt-0.5">${avgMin}m</div>
              </div>
              <div class="bg-onecard2 rounded-[18px] p-3 text-center">
                <div class="text-[10px] text-onesub">${state.lang === 'he' ? 'טווח שנים' : 'Year Span'}</div>
                <div class="text-[18px] font-black text-oneblue mt-0.5">${spanYrs}y</div>
              </div>
              <div class="bg-onecard2 rounded-[18px] p-3 text-center">
                <div class="text-[10px] text-onesub">${state.lang === 'he' ? 'טיסות ל-NYC' : 'NYC Flights'}</div>
                <div class="text-[18px] font-black text-white mt-0.5">${nyFlights}x</div>
              </div>
            </div>
            ${longest && shortest ? `
              <div class="bg-onecard2 rounded-[18px] p-3.5 text-[12px] space-y-1">
                <div class="text-onesub">${state.lang === 'he' ? 'הסרט הארוך ביותר:' : 'Longest watched:'} <span class="text-white font-semibold">${escapeHtml(longest.t)} (${longest.r}m)</span></div>
                <div class="text-onesub">${state.lang === 'he' ? 'הסרט הקצר ביותר:' : 'Shortest watched:'} <span class="text-white font-semibold">${escapeHtml(shortest.t)} (${shortest.r}m)</span></div>
              </div>
            ` : ''}
            <div class="bg-oneblue/15 rounded-[18px] p-3.5 text-[12px] text-zinc-100 leading-relaxed">
              <span class="font-bold text-oneblue">${state.lang === 'he' ? 'עובדת קולנוע: ' : 'Cinema Fact: '}</span>${escapeHtml(trivia)}
            </div>
          </div>
        `;
      })()
    },
    {
      kicker: state.lang === 'he' ? 'קצת עליך לפי הסרטים' : 'About You · Cinema DNA',
      html: (() => {
        const avgMin = Math.round(totalMin / Math.max(1, movies.length));
        const paceStyle = avgMin >= 140
          ? (state.lang === 'he' ? 'מרתוניסט של אפוסים ארוכים' : 'Epic Marathoner (140m+)')
          : avgMin <= 112
          ? (state.lang === 'he' ? 'חד וממוקד בלי מריחות' : 'Tight & Punchy Pacing')
          : (state.lang === 'he' ? 'קצב קולנועי קלאסי' : 'Classic Feature Pacing');

        const idealNight = ['dark', 'suspense', 'mind-bending'].includes(primaryM)
          ? (state.lang === 'he' ? 'אורות כבויים, סאונד גבוה, אפס הסחות דעת' : 'Lights off, volume up, zero distractions')
          : ['feel-good', 'classic'].includes(primaryM)
          ? (state.lang === 'he' ? 'שמיכה, פופקורן וערב נעים עם חברים' : 'Popcorn, comfort watch & good company')
          : (state.lang === 'he' ? 'מסך גדול כמו באולם IMAX' : 'Biggest screen possible, full immersion');

        const soulmateDir = topD[0]?.[0] || 'Christopher Nolan';
        const rankTier = movies.length >= 100
          ? (state.lang === 'he' ? 'סינפיל מאסטר' : 'Master Cinephile')
          : movies.length >= 30
          ? (state.lang === 'he' ? 'מבקר קולנוע ביתי' : 'Dedicated Film Buff')
          : (state.lang === 'he' ? 'חוקר קולנוע בתחילת הדרך' : 'Rising Film Explorer');

        const bio = state.lang === 'he'
          ? `הדירוג שלך חושף משיכה חזקה ל-${tGenre(primaryG)} ולסרטים מה-${favDec}. אתה מעדיף קולנוע עם נוכחות חזקה וזוכר סרטים שמשאירים אותך לחשוב גם אחרי הכתוביות.`
          : `Your rankings reveal a strong pull toward ${tGenre(primaryG)} and ${favDec} cinema. You gravitate toward unforgettable craft and stories that stick with you long after the credits roll.`;

        return `
          <div class="space-y-3">
            <h2 class="text-[20px] font-bold text-white">${state.lang === 'he' ? 'מה הטעם הקולנועי אומר עליך' : 'What Your Movie Taste Says About You'}</h2>
            <p class="text-[13px] text-zinc-200 leading-relaxed">${escapeHtml(bio)}</p>
            <div class="grid grid-cols-2 gap-2.5">
              <div class="bg-onecard2 rounded-[18px] p-3">
                <div class="text-[10px] text-onesub">${state.lang === 'he' ? 'סגנון צפייה' : 'Viewing Style'}</div>
                <div class="text-[12px] font-bold text-oneblue mt-0.5">${escapeHtml(paceStyle)}</div>
              </div>
              <div class="bg-onecard2 rounded-[18px] p-3">
                <div class="text-[10px] text-onesub">${state.lang === 'he' ? 'במאי תואם נפש' : 'Director Soulmate'}</div>
                <div class="text-[12px] font-bold text-white mt-0.5 truncate">${escapeHtml(soulmateDir)}</div>
              </div>
            </div>
            <div class="bg-oneblue/15 rounded-[18px] p-3.5 text-[12px] text-zinc-100 space-y-1">
              <div><span class="font-bold text-oneblue">${state.lang === 'he' ? 'דרגת סינפיל: ' : 'Cinephile Rank: '}</span>${escapeHtml(rankTier)}</div>
              <div><span class="font-bold text-oneblue">${state.lang === 'he' ? 'ערב הסרט האידיאלי שלך: ' : 'Ideal Movie Night: '}</span>${escapeHtml(idealNight)}</div>
            </div>
          </div>
        `;
      })()
    },
    {
      kicker: 'Movsic Movie Taste Report',
      html: `
        <div class="bg-onecard2 rounded-[24px] p-5 space-y-4 border border-white/[0.06]">
          <div class="text-[12px] font-bold text-oneblue">MOVSIC CINEMA RECAP</div>
          <div class="text-[22px] font-extrabold text-white leading-tight">${escapeHtml(persona)}</div>
          <div class="text-[13px] text-onesub">#1: ${escapeHtml(state.lang === 'he' && podium[0]?.he ? `${podium[0].he} (${podium[0].t})` : podium[0]?.t || '')}</div>
          <div class="grid grid-cols-3 gap-2 pt-2 border-t border-white/[0.08] text-center">
            <div><div class="text-[11px] text-onesub">${t('qGenres')}</div><div class="text-[13px] font-bold text-white mt-0.5">${tGenre(primaryG)}</div></div>
            <div><div class="text-[11px] text-onesub">${t('recapMovieEra')}</div><div class="text-[13px] font-bold text-oneblue mt-0.5">${favDec}</div></div>
            <div><div class="text-[11px] text-onesub">Top 500</div><div class="text-[13px] font-bold text-white mt-0.5">${movies.length}/${MOVIES.length}</div></div>
          </div>
        </div>
      `
    }
  ];

  const shareText = `🎬 Movsic Movie Taste Recap\nPersona: ${persona}\n#1 Movie: ${podium[0]?.t || ''} (${podium[0]?.y || ''})\nTop Genre: ${tGenre(primaryG)} · Era: ${favDec} · ${movies.length}/${MOVIES.length} watched`;
  openStoryRecapModal(slides, shareText);
}
