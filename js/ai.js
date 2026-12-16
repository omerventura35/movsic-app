// ======================== AI RECOMMENDATIONS (Google Gemini, free, your own key) ========================
// Each person connects their own free Gemini API key from Google AI Studio. The key is kept
// only on this device and goes straight from the phone to Google; it is never in the code,
// the website, backups or a room. In live rooms only the host needs it.
const GEMINI_API = 'https://generativelanguage.googleapis.com/v1beta';
const AI_KEY_STORE = 'movsic_gemini_key';
const AI_MODELS_STORE = 'movsic_gemini_models';
const AI_STUDIO_KEY_URL = 'https://aistudio.google.com/apikey';

// Built-in AI for everyone: free Llama on Cloudflare (server/ai-worker). No key in the app.
const AI_SERVER_URL = '__AI_SERVER_URL__';
function hasBuiltInAi() { return /^https:\/\//.test(AI_SERVER_URL); }

function getAiKey() { return String(safeGet(AI_KEY_STORE, '') || ''); }
function hasAi() { return getAiKey().length > 20; } // own Gemini key connected (optional upgrade)
function aiAvailable() { return hasAi() || hasBuiltInAi(); }
function aiProviderName() { return hasAi() ? 'Google Gemini' : 'Llama (Meta) on Cloudflare'; }

if (!state.ai) state.ai = { prompt: '', loading: false, results: null, intro: '', error: '' };

class AiError extends Error {
  constructor(kind, msg) { super(msg || kind); this.kind = kind; }
}

function aiErrorText(e) {
  const he = state.lang === 'he';
  const k = e && e.kind;
  if (k === 'key') return he ? 'המפתח לא תקין — בדוק שהעתקת את כולו' : 'That key isn\'t valid — check you copied all of it';
  if (k === 'quota') return he ? 'הגעת למגבלה החינמית לרגע — נסה שוב בעוד דקה' : 'Free limit reached for now — try again in a minute';
  if (k === 'blocked') return he ? 'גוגל לא מאפשרת את המפתח הזה (אולי לא זמין במדינה או בחשבון)' : 'Google won\'t accept this key (it may not be available for your account or country)';
  if (k === 'net') return he ? 'אין חיבור לאינטרנט' : 'No internet connection';
  if (k === 'parse') return he ? 'ה-AI ענה בפורמט לא צפוי — נסה שוב' : 'The AI gave an unexpected answer — try again';
  if (k === 'busy') return he ? `ה-AI עמוס — נסה שוב בעוד ${e.retryAfter || 30} שניות` : `AI is busy — try again in ${e.retryAfter || 30} seconds`;
  if (k === 'daily') return he ? 'ה-AI החינמי הגיע למגבלה היומית — נסה שוב מחר' : 'The free AI reached today\'s limit — try again tomorrow';
  if (k === 'nomodel') return he ? 'לא נמצא מודל Gemini חינמי במפתח הזה' : 'No free Gemini model is available on this key';
  return (he ? 'שגיאת AI: ' : 'AI error: ') + String((e && e.message) || '').slice(0, 80);
}

async function geminiFetch(path, key, body) {
  let res;
  try {
    res = await fetch(GEMINI_API + path, {
      method: body ? 'POST' : 'GET',
      headers: { 'x-goog-api-key': key, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined
    });
  } catch (e) { throw new AiError('net'); }
  let data = {};
  try { data = await res.json(); } catch (e) {}
  if (res.ok) return data;
  const msg = (data.error && data.error.message) || ('HTTP ' + res.status);
  if (res.status === 400 && /api key|API_KEY/i.test(msg)) throw new AiError('key', msg);
  if (res.status === 401 || res.status === 403) throw new AiError(/api key/i.test(msg) ? 'key' : 'blocked', msg);
  if (res.status === 429) throw new AiError('quota', msg);
  if (res.status === 404) throw new AiError('gone', msg);
  throw new AiError(res.status === 400 ? 'bad' : 'other', msg);
}

// Google renames and retires free models often, so pick from what this key can actually use
function rankGeminiModels(models) {
  const ok = models.filter(m => (m.supportedGenerationMethods || []).includes('generateContent'))
    .map(m => String(m.name || '').replace(/^models\//, ''))
    .filter(n => /^(gemini-[\d.]+-flash(-lite)?|gemma-\d)/.test(n))
    .filter(n => !/image|tts|audio|live|embed|vision|robotics|computer|native/.test(n));
  const score = (n) => {
    const v = parseFloat((n.match(/(?:gemini|gemma)-(\d+(?:\.\d+)?)/) || [])[1] || '0');
    const fam = /flash-lite/.test(n) ? 2 : /flash/.test(n) ? 3 : 1;
    const stable = /preview|exp/.test(n) ? 0 : 1;
    return fam * 1000 + stable * 100 + v;
  };
  return [...new Set(ok)].sort((a, b) => score(b) - score(a)).slice(0, 5);
}

async function geminiModels(key, { refresh = false } = {}) {
  const cached = safeGet(AI_MODELS_STORE, null);
  if (!refresh && cached && cached.key === key.slice(-6) && Date.now() - cached.at < 24 * 3600 * 1000 && cached.list.length) return cached.list;
  const data = await geminiFetch('/models?pageSize=200', key);
  const list = rankGeminiModels(data.models || []);
  if (!list.length) throw new AiError('nomodel');
  safeSet(AI_MODELS_STORE, { key: key.slice(-6), at: Date.now(), list });
  return list;
}

function geminiText(data) {
  const parts = (((data.candidates || [])[0] || {}).content || {}).parts || [];
  return parts.filter(p => !p.thought && typeof p.text === 'string').map(p => p.text).join('');
}

function parseJsonLoose(text) {
  let t = String(text || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
  try { return JSON.parse(t); } catch (e) {}
  const a = t.indexOf('{'), b = t.lastIndexOf('}');
  if (a >= 0 && b > a) { try { return JSON.parse(t.slice(a, b + 1)); } catch (e) {} }
  throw new AiError('parse');
}

// Ask Gemini for JSON. Tries the best model first, then the next ones if a model is gone or out of quota.
async function geminiJson(prompt, { temperature = 0.8 } = {}) {
  const key = getAiKey();
  if (!key) throw new AiError('key');
  let models = await geminiModels(key);
  let lastErr = null;
  for (let attempt = 0; attempt < Math.min(3, models.length); attempt++) {
    const model = models[attempt];
    const body = {
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { temperature, maxOutputTokens: 4096, responseMimeType: 'application/json' }
    };
    try {
      let data;
      try {
        data = await geminiFetch(`/models/${encodeURIComponent(model)}:generateContent`, key, body);
      } catch (e) {
        if (e.kind !== 'bad' || !/mime|json/i.test(e.message)) throw e;
        delete body.generationConfig.responseMimeType; // some models (Gemma) don't do JSON mode
        data = await geminiFetch(`/models/${encodeURIComponent(model)}:generateContent`, key, body);
      }
      return parseJsonLoose(geminiText(data));
    } catch (e) {
      lastErr = e;
      if (e.kind === 'gone') { models = await geminiModels(key, { refresh: true }); continue; }
      if (e.kind === 'quota' || e.kind === 'parse') continue;
      throw e;
    }
  }
  throw lastErr || new AiError('other');
}

// Built-in Llama server
async function serverJson(prompt, { temperature = 0.7 } = {}) {
  let res;
  try {
    res = await fetch(AI_SERVER_URL + '/v1/ai', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt, temperature })
    });
  } catch (e) { throw new AiError('net'); }
  let data = {};
  try { data = await res.json(); } catch (e) {}
  if (res.status === 429) throw Object.assign(new AiError('busy'), { retryAfter: Number(data.retryAfter) || 30 });
  if (res.status === 503) throw new AiError('daily');
  if (!res.ok || !data.ok) throw new AiError('other', data.error || ('HTTP ' + res.status));
  return parseJsonLoose(data.text);
}

// Your own Gemini key if connected, otherwise the built-in free Llama
async function aiJson(prompt, opts = {}) {
  if (hasAi()) return geminiJson(prompt, opts);
  if (hasBuiltInAi()) return serverJson(prompt, opts);
  throw new AiError('key');
}

// ---------------- What the AI knows about you ----------------
function tasteSummary() {
  const top = state.rankedIds.slice(0, 15).map(movieById).filter(Boolean).map(m => `${m.t} (${m.y})`);
  const rankedSet = new Set(state.rankedIds);
  const watchedOnly = Array.from(state.watched).filter(id => !rankedSet.has(id)).slice(-25).map(movieById).filter(Boolean).map(m => `${m.t} (${m.y})`);
  return { top, watchedOnly };
}

function catalogForAi(limit = 650) {
  return MOVIES.filter(m => !state.watched.has(m.id)).slice(0, limit)
    .map(m => `${m.id}|${m.t}|${m.y}|${m.g.join('/')}`).join('\n');
}

function answerLanguage() { return state.lang === 'he' ? 'Hebrew' : 'English'; }

// Turn the AI's picks into movies from the app, or outside films to look up online
function resolveAiPick(p) {
  const id = Number(p.id);
  let m = Number.isInteger(id) ? movieById(id) : null;
  const title = String(p.title || '').slice(0, 120);
  const year = Number(p.year) || 0;
  if (m && title && !m.t.toLowerCase().includes(title.toLowerCase().slice(0, 6)) && !(m.he && m.he.includes(title.slice(0, 4)))) m = null; // id didn't match its title
  if (!m && title) m = findBaseMatch(title, year) || MOVIES.find(x => x.t.toLowerCase() === title.toLowerCase() && (!year || Math.abs(x.y - year) <= 1)) || null;
  return { movie: m, title: m ? m.t : title, year: m ? m.y : year, reason: String(p.reason || '').slice(0, 400) };
}

async function askAiForMovies(request) {
  const { top, watchedOnly } = tasteSummary();
  const prompt = `You are the movie recommender inside an app called Movsic.
The user asks: """${request.slice(0, 500)}"""

Their favourite movies, best first: ${top.length ? top.join('; ') : '(none ranked yet)'}.
Other movies they have already watched: ${watchedOnly.length ? watchedOnly.join('; ') : '(none)'}.

Movies in the app they have NOT watched yet (id|title|year|genres):
${catalogForAi()}

Recommend 6 movies that fit the request. Prefer movies from the list above (give their id). You may add up to 2 great movies that are not in the list (id null). Never suggest a movie they already watched. Base each reason on the request and, where it helps, on their favourites. Write "intro" and every "reason" in ${answerLanguage()}, one or two short sentences each.

Answer with JSON only:
{"intro": "string", "picks": [{"id": number or null, "title": "English title", "year": number, "reason": "string"}]}`;
  const data = await aiJson(prompt);
  const picks = (Array.isArray(data.picks) ? data.picks : []).slice(0, 8).map(resolveAiPick)
    .filter(p => p.title && !(p.movie && state.watched.has(p.movie.id)));
  if (!picks.length) throw new AiError('parse');
  return { intro: String(data.intro || '').slice(0, 400), picks };
}

async function askAiWouldILike(m) {
  const { top } = tasteSummary();
  const prompt = `The user's favourite movies, best first: ${top.length ? top.join('; ') : '(none ranked yet)'}.
Would they enjoy "${m.t}" (${m.y}, ${m.g.join('/')}${m.d ? ', directed by ' + m.d : ''})?
Answer in ${answerLanguage()}. JSON only: {"verdict": "yes" | "maybe" | "no", "why": "two short sentences"}`;
  const data = await aiJson(prompt, { temperature: 0.5 });
  const verdict = ['yes', 'maybe', 'no'].includes(data.verdict) ? data.verdict : 'maybe';
  return { verdict, why: String(data.why || '').slice(0, 400) };
}

async function askAiGroupPick(candidateIds) {
  const g = state.group;
  const people = Object.values(g.profiles || {}).map(p =>
    `${p.name}: moods ${p.moods.join(', ') || 'any'}; likes ${p.genres.join(', ') || 'anything'}; hard no ${p.avoid.join(', ') || 'none'}; runtime ${p.runtime}`);
  const list = candidateIds.map(movieById).filter(Boolean).map(m => `${m.id}|${m.t}|${m.y}|${m.g.join('/')}|${m.r}min`).join('\n');
  const prompt = `A group is choosing one movie to watch together tonight.
People:
${people.join('\n') || '(no questionnaire answers)'}

Candidates (id|title|year|genres|runtime):
${list}

Pick the ONE candidate that best fits the whole group (nobody should hate it). Write in ${answerLanguage()}.
JSON only: {"id": number, "reason": "one or two sentences", "perPerson": [{"name": "string", "why": "short sentence"}]}`;
  const data = await aiJson(prompt, { temperature: 0.4 });
  const id = Number(data.id);
  if (!candidateIds.includes(id)) throw new AiError('parse');
  return sanitizeAiGroupPick({ id, reason: data.reason, perPerson: data.perPerson });
}

function sanitizeAiGroupPick(raw) {
  if (!raw || !movieById(Number(raw.id))) return null;
  return {
    id: Number(raw.id),
    reason: String(raw.reason || '').slice(0, 400),
    perPerson: (Array.isArray(raw.perPerson) ? raw.perPerson : []).slice(0, 10)
      .map(p => ({ name: String((p && p.name) || '').slice(0, 20), why: String((p && p.why) || '').slice(0, 200) }))
      .filter(p => p.name)
  };
}

// ---------------- Settings: connect your free Gemini key ----------------
function renderAiSettingsSection() {
  const he = state.lang === 'he';
  const connected = hasAi();
  return `
    <div class="bg-onecard2 rounded-[20px] p-3.5 space-y-2.5">
      <div class="flex items-center gap-2">
        <i data-lucide="sparkles" class="w-4 h-4 text-oneblue"></i>
        <div class="text-[13px] font-semibold text-white">${he ? 'המלצות AI' : 'AI recommendations'}</div>
        ${connected ? `<span class="ms-auto text-[11px] font-semibold text-emerald-300">Gemini ✓</span>` : ''}
      </div>
      ${!connected && hasBuiltInAi() ? `
        <p class="text-[12px] text-zinc-200">${he ? 'פועל ✓ — AI חינמי מובנה (Llama), בלי שום הגדרה.' : 'On ✓ — free built-in AI (Llama), no setup needed.'}</p>
        <p class="text-[11px] text-onesub leading-relaxed">${he
          ? 'הבקשה והסרטים שדירגת נשלחים לשרת של Movsic ב-Cloudflare כדי לקבל המלצות. לא נשמר מידע.'
          : 'Your request and top-rated movies are sent to Movsic\'s server on Cloudflare to get picks. Nothing is stored.'}</p>
        <details class="pt-1">
          <summary class="text-[12px] font-semibold text-onesub cursor-pointer">${he ? 'אופציונלי: מפתח Gemini משלך (תשובות מהירות וחכמות יותר)' : 'Optional: your own Gemini key (faster, smarter answers)'}</summary>
          <div class="space-y-2.5 pt-2.5">${aiKeyForm(he)}</div>
        </details>
      ` : connected ? `
        <p class="text-[11px] text-onesub leading-relaxed">${he
          ? 'הבקשות והסרטים שדירגת נשלחים ל-Gemini של Google דרך החשבון שלך. המפתח שמור רק בטלפון הזה.'
          : 'Your requests and top-rated movies go to Google\'s Gemini using your own account. The key is stored only on this phone.'}</p>
        <button type="button" id="btnAiDisconnect" class="one-pill w-full bg-onecard text-red-300 text-[12px] font-semibold">${he ? 'נתק' : 'Disconnect'}</button>
      ` : aiKeyForm(he)}
    </div>`;
}

function aiKeyForm(he) {
  return `
        <ol class="text-[12px] text-zinc-300 space-y-1 list-decimal ps-5">
          <li>${he ? 'פתח את Google AI Studio והתחבר עם חשבון Google' : 'Open Google AI Studio and sign in with your Google account'}</li>
          <li>${he ? 'הקש "Create API key" והעתק אותו' : 'Tap "Create API key" and copy it'}</li>
          <li>${he ? 'הדבק כאן — חינם, בלי כרטיס אשראי' : 'Paste it here — free, no credit card'}</li>
        </ol>
        <a href="${AI_STUDIO_KEY_URL}" target="_blank" rel="noopener" id="lnkAiStudio" class="one-pill w-full bg-onecard text-white text-[12px] font-semibold inline-flex items-center justify-center gap-1.5"><i data-lucide="external-link" class="w-3.5 h-3.5"></i><span>${he ? 'פתח את Google AI Studio' : 'Open Google AI Studio'}</span></a>
        <input id="aiKeyInput" type="password" autocomplete="off" spellcheck="false" placeholder="${he ? 'הדבק את המפתח (AIza…)' : 'Paste your key (AIza…)'}"
          class="w-full h-11 bg-onecard rounded-full px-4 text-[14px] text-white placeholder-onesub outline-none focus:ring-2 focus:ring-oneblue" dir="ltr" />
        <button type="button" id="btnAiConnect" class="one-pill w-full bg-oneblue text-white text-[12px] font-bold">${he ? 'חבר' : 'Connect'}</button>
        <p class="text-[10px] text-onesub">${he ? 'המפתח נשמר רק במכשיר הזה. בחדרים, רק המארח צריך מפתח.' : 'The key stays on this device. In rooms, only the host needs one.'}</p>`;
}

async function connectAiKey(raw) {
  const key = String(raw || '').trim();
  if (key.length < 20) throw new AiError('key');
  await geminiModels(key, { refresh: true }); // checks the key and that a free model is available
  safeSet(AI_KEY_STORE, key);
}

function bindAiSettingsSection() {
  const he = state.lang === 'he';
  document.getElementById('lnkAiStudio')?.addEventListener('click', (e) => { e.preventDefault(); openExternalUrl(AI_STUDIO_KEY_URL); });
  document.getElementById('btnAiConnect')?.addEventListener('click', async () => {
    const btn = document.getElementById('btnAiConnect');
    btn.disabled = true; btn.textContent = he ? 'בודק…' : 'Checking…';
    try {
      await connectAiKey(document.getElementById('aiKeyInput').value);
      closeModal();
      showToast(he ? 'ה-AI מחובר! נסה את "שאל AI" בבוחר' : 'AI connected! Try "Ask AI" in the Picker');
      render();
    } catch (e) {
      btn.disabled = false; btn.textContent = he ? 'חבר' : 'Connect';
      showToast(aiErrorText(e));
    }
  });
  document.getElementById('btnAiDisconnect')?.addEventListener('click', () => {
    try { localStorage.removeItem(AI_KEY_STORE); localStorage.removeItem(AI_MODELS_STORE); } catch (e) {}
    closeModal();
    showToast(he ? 'ה-AI נותק והמפתח נמחק מהמכשיר' : 'AI disconnected — key removed from this device');
    render();
  });
}

// ---------------- Picker → Ask AI ----------------
const AI_EXAMPLES = {
  en: ['Something like Inception but lighter', 'Feel-good movie under 2 hours', 'A thriller with a big twist', 'Date night, not too sappy', 'Something I\'ve never heard of'],
  he: ['משהו כמו התחלה אבל קליל יותר', 'סרט משמח עד שעתיים', 'מותחן עם טוויסט גדול', 'לדייט, לא מתקתק מדי', 'משהו שלא שמעתי עליו']
};

function renderAiPickerView() {
  const he = state.lang === 'he';
  const ai = state.ai;
  if (!aiAvailable()) {
    return `
      <div class="one-card p-5 space-y-4 text-center">
        <div class="w-12 h-12 rounded-full bg-oneblue/15 text-oneblue flex items-center justify-center mx-auto"><i data-lucide="sparkles" class="w-6 h-6"></i></div>
        <div>
          <h2 class="text-[19px] font-bold text-white">${he ? 'המלצות חכמות עם AI' : 'Smart picks with AI'}</h2>
          <p class="text-[13px] text-onesub mt-1">${he
            ? 'כתוב מה בא לך, וה-AI יבחר סרטים לפי הטעם שלך — ויסביר למה. חינם עם חשבון Google שלך.'
            : 'Say what you\'re in the mood for and the AI picks movies for your taste — and says why. Free with your own Google account.'}</p>
        </div>
        <button type="button" id="btnAiSetup" class="one-btn w-full bg-oneblue text-white text-[15px] font-semibold">${he ? 'חבר את Gemini (2 דקות)' : 'Connect Gemini (2 minutes)'}</button>
      </div>`;
  }
  const ex = AI_EXAMPLES[he ? 'he' : 'en'];
  return `
    <div class="one-card p-5 space-y-3.5">
      <label for="aiPromptInput" class="flex items-center gap-2 text-[15px] font-bold text-white"><i data-lucide="sparkles" class="w-4 h-4 text-oneblue"></i>${he ? 'מה בא לך לראות?' : 'What are you in the mood for?'}</label>
      <textarea id="aiPromptInput" rows="3" maxlength="500" placeholder="${he ? 'למשל: משהו מותח אבל לא מפחיד, לשלושה אנשים' : 'e.g. something tense but not scary, for three people'}"
        class="w-full bg-onecard2 rounded-[18px] p-3.5 text-[15px] text-white placeholder-onesub outline-none focus:ring-2 focus:ring-oneblue resize-none">${escapeHtml(ai.prompt)}</textarea>
      <div class="flex flex-wrap gap-1.5">
        ${ex.map((x, i) => `<button type="button" data-ai-example="${i}" class="px-3 py-1.5 rounded-full bg-onecard2 text-[12px] text-zinc-300">${escapeHtml(x)}</button>`).join('')}
      </div>
      <button type="button" id="btnAiAsk" ${ai.loading ? 'disabled' : ''} class="one-btn w-full bg-oneblue disabled:opacity-60 text-white text-[15px] font-semibold flex items-center justify-center gap-2">
        ${ai.loading ? `<span class="ai-spinner"></span><span>${he ? 'חושב…' : 'Thinking…'}</span>` : `<i data-lucide="wand-2" class="w-4 h-4"></i><span>${he ? 'מצא לי סרטים' : 'Find my movies'}</span>`}
      </button>
      ${ai.error ? `<div class="text-[12px] text-red-300 text-center">${escapeHtml(ai.error)}</div>` : ''}
    </div>
    ${ai.results ? renderAiResults(ai) : ''}`;
}

function renderAiResults(ai) {
  const he = state.lang === 'he';
  return `
    <div class="space-y-3">
      ${ai.intro ? `<p class="text-[13px] text-zinc-300 px-1 leading-relaxed">${escapeHtml(ai.intro)}</p>` : ''}
      ${ai.results.map((p, i) => p.movie ? `
        <div class="one-card p-3.5 flex gap-3.5">
          <button type="button" data-movie-info="${p.movie.id}" class="w-24 shrink-0 text-start" aria-label="${escapeHtml(p.movie.t)}">${renderPosterHTML(p.movie)}</button>
          <div class="min-w-0 flex-1 space-y-1.5">
            ${renderMovieTitleBlock(p.movie, 'text-[15px]')}
            <div class="text-[12px] text-onesub">${p.movie.y} · ${p.movie.r}${t('min')}</div>
            <p class="text-[13px] text-zinc-200 leading-snug">${escapeHtml(p.reason)}</p>
            <button type="button" data-movie-info="${p.movie.id}" class="text-[12px] font-semibold text-oneblue">${he ? 'תקציר וטריילר' : 'Summary & trailer'}</button>
          </div>
        </div>` : `
        <div class="one-card p-4 space-y-2">
          <div class="flex items-center gap-2">
            <span class="px-2 py-0.5 rounded-full bg-oneblue/15 text-oneblue text-[10px] font-bold">${he ? 'מחוץ לרשימה' : 'New find'}</span>
            <span class="text-[15px] font-bold text-white truncate">${escapeHtml(p.title)}</span>
            ${p.year ? `<span class="text-[12px] text-onesub">${p.year}</span>` : ''}
          </div>
          <p class="text-[13px] text-zinc-200 leading-snug">${escapeHtml(p.reason)}</p>
          <button type="button" data-ai-lookup="${i}" class="one-pill px-4 bg-onecard2 text-white text-[12px] font-semibold">${he ? 'תקציר, טריילר והוספה' : 'Summary, trailer & add'}</button>
        </div>`).join('')}
      <p class="text-[10px] text-onesub text-center">${he ? 'המלצות מ-' : 'Picks by '}${aiProviderName()}. ${he ? 'AI יכול לטעות.' : 'AI can make mistakes.'}</p>
    </div>`;
}

async function runAiAsk() {
  const he = state.lang === 'he';
  const ai = state.ai;
  const input = document.getElementById('aiPromptInput');
  if (input) ai.prompt = input.value;
  if (!ai.prompt.trim()) { showToast(he ? 'כתוב מה בא לך' : 'Tell the AI what you\'d like'); return; }
  ai.loading = true; ai.error = ''; render();
  try {
    const out = await askAiForMovies(ai.prompt.trim());
    ai.results = out.picks; ai.intro = out.intro;
  } catch (e) {
    ai.error = aiErrorText(e);
  }
  ai.loading = false;
  if (state.tab === 'picker' && state.pickerMode === 'ai') render();
}

async function lookupAiPickOnline(p) {
  const he = state.lang === 'he';
  try {
    const list = await searchWebMovies(`${p.title} ${p.year || ''}`.trim());
    const hit = list.find(r => !p.year || !r.year || Math.abs(Number(r.year) - p.year) <= 1) || list[0];
    if (!hit) { showToast(he ? 'לא מצאנו את הסרט ברשת' : 'Couldn\'t find it online'); return; }
    const ex = existingForResult(hit);
    if (ex) openMovieDetailModal(ex.id); else openWebMoviePreview(hit);
  } catch (e) {
    showToast(he ? 'החיפוש נכשל — בדוק חיבור' : 'Search failed — check your connection');
  }
}

function bindAiPickerEvents() {
  document.getElementById('btnAiSetup')?.addEventListener('click', () => openSettingsAtAi());
  document.getElementById('aiPromptInput')?.addEventListener('input', (e) => { state.ai.prompt = e.target.value; });
  document.querySelectorAll('[data-ai-example]').forEach(b => b.addEventListener('click', () => {
    const text = AI_EXAMPLES[state.lang === 'he' ? 'he' : 'en'][Number(b.dataset.aiExample)];
    const input = document.getElementById('aiPromptInput');
    if (input) input.value = text;
    state.ai.prompt = text;
    runAiAsk();
  }));
  document.getElementById('btnAiAsk')?.addEventListener('click', runAiAsk);
  document.querySelectorAll('[data-ai-lookup]').forEach(b => b.addEventListener('click', () => lookupAiPickOnline(state.ai.results[Number(b.dataset.aiLookup)])));
}

function openSettingsAtAi() {
  document.getElementById('btnOpenSettings')?.click();
  setTimeout(() => document.getElementById('aiKeyInput')?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 150);
}

// ---------------- Movie details → "Would I like this?" ----------------
const aiDetailAnswers = {};
function aiDetailAnswerHtml(r) {
  const he = state.lang === 'he';
  const label = { yes: he ? 'כנראה שכן' : 'Probably yes', maybe: he ? 'אולי' : 'Maybe', no: he ? 'כנראה שלא' : 'Probably not' }[r.verdict];
  const color = { yes: 'text-emerald-300', maybe: 'text-amber-300', no: 'text-red-300' }[r.verdict];
  return `<div class="text-[13px] font-bold ${color} mb-1">✦ ${label}</div><p class="text-[13px] text-zinc-200 leading-snug">${escapeHtml(r.why)}</p>`;
}
function renderAiDetailButton(m) {
  if (!aiAvailable()) return '';
  const he = state.lang === 'he';
  if (aiDetailAnswers[m.id]) return `<div id="detailAiBox" class="bg-onecard2 rounded-[20px] p-3.5">${aiDetailAnswerHtml(aiDetailAnswers[m.id])}</div>`;
  return `
    <div id="detailAiBox" class="bg-onecard2 rounded-[20px] p-3.5">
      <button type="button" id="btnDetailAskAi" data-ai-movie="${m.id}" class="w-full flex items-center justify-center gap-2 text-[13px] font-semibold text-oneblue">
        <i data-lucide="sparkles" class="w-4 h-4"></i><span>${he ? 'האם הסרט יתאים לי?' : 'Would I like this?'}</span>
      </button>
    </div>`;
}

function bindAiDetailButton() {
  const btn = document.getElementById('btnDetailAskAi');
  if (!btn) return;
  btn.addEventListener('click', async () => {
    const he = state.lang === 'he';
    const box = document.getElementById('detailAiBox');
    const m = movieById(Number(btn.dataset.aiMovie));
    box.innerHTML = `<div class="flex items-center justify-center gap-2 text-[13px] text-onesub"><span class="ai-spinner"></span>${he ? 'חושב…' : 'Thinking…'}</div>`;
    try {
      const r = await askAiWouldILike(m);
      aiDetailAnswers[m.id] = r;
      const box2 = document.getElementById('detailAiBox');
      if (box2) box2.innerHTML = aiDetailAnswerHtml(r);
    } catch (e) {
      const box2 = document.getElementById('detailAiBox');
      if (box2) box2.innerHTML = `<div class="text-[12px] text-red-300 text-center">${escapeHtml(aiErrorText(e))}</div>`;
    }
  });
}

// ---------------- Live room → AI picks the best compromise ----------------
function aiGroupCandidates(g) {
  if (g.matchedIds.length >= 2) return g.matchedIds.slice(0, 30);
  return g.deckIds.slice(0, 25);
}

function renderAiGroupPick(g) {
  if (g.mode !== 'live') return '';
  const he = state.lang === 'he';
  const pick = g.aiPick && movieById(g.aiPick.id) ? g.aiPick : null;
  if (pick) {
    const m = movieById(pick.id);
    return `
      <div class="one-card p-4 space-y-3 border border-oneblue/40">
        <div class="flex items-center gap-2 text-[12px] font-bold text-oneblue"><i data-lucide="sparkles" class="w-4 h-4"></i>${he ? 'הבחירה של ה-AI לכולם' : 'AI\'s pick for everyone'}</div>
        <div class="flex gap-3.5">
          <button type="button" data-movie-info="${m.id}" class="w-20 shrink-0 text-start" aria-label="${escapeHtml(m.t)}">${renderPosterHTML(m)}</button>
          <div class="min-w-0 space-y-1.5">
            ${renderMovieTitleBlock(m, 'text-[15px]')}
            <p class="text-[13px] text-zinc-200 leading-snug">${escapeHtml(pick.reason)}</p>
          </div>
        </div>
        ${pick.perPerson.length ? `<ul class="space-y-1">${pick.perPerson.map(p => `<li class="text-[12px] text-zinc-300"><span class="font-semibold text-white">${escapeHtml(p.name)}:</span> ${escapeHtml(p.why)}</li>`).join('')}</ul>` : ''}
      </div>`;
  }
  if (!g.isHost || !aiAvailable() || aiGroupCandidates(g).length < 2) return '';
  return `
    <button type="button" id="btnAiGroupPick" class="one-btn w-full bg-onecard2 text-white text-[14px] font-semibold flex items-center justify-center gap-2 border border-oneblue/40">
      <i data-lucide="sparkles" class="w-4 h-4 text-oneblue"></i><span>${g.matchedIds.length >= 2 ? (he ? 'תן ל-AI לבחור מבין ההתאמות' : 'Let AI pick from your matches') : (he ? 'תן ל-AI לבחור לכולם' : 'Let AI pick for everyone')}</span>
    </button>`;
}

function bindAiGroupPick() {
  document.getElementById('btnAiGroupPick')?.addEventListener('click', async (e) => {
    const he = state.lang === 'he';
    const g = state.group;
    const btn = e.currentTarget;
    btn.disabled = true;
    btn.innerHTML = `<span class="ai-spinner"></span><span>${he ? 'ה-AI חושב…' : 'AI is thinking…'}</span>`;
    try {
      g.aiPick = await askAiGroupPick(aiGroupCandidates(g));
      broadcastToGuests({ type: 'AI_PICK', pick: g.aiPick });
    } catch (err) {
      showToast(aiErrorText(err));
    }
    render();
  });
}
