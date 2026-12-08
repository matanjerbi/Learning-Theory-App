/* תאוריה בקטנה — לימוד תאוריה לרישיון B, מותאם להפרעות קשב */
(function () {
  'use strict';
  const Q = window.QUESTIONS;
  const QMAP = Object.fromEntries(Q.map(q => [q.id, q]));
  const P = (window.Capacitor && window.Capacitor.Plugins) || {};
  const isNative = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
  const app = document.getElementById('app');

  // ---------- אחסון ----------
  const store = {
    get(k, def) { try { const v = localStorage.getItem('th.' + k); return v ? JSON.parse(v) : def; } catch (e) { return def; } },
    set(k, v) { try { localStorage.setItem('th.' + k, JSON.stringify(v)); } catch (e) { /* ignore */ } }
  };
  let progress = store.get('progress', {});
  let streak = store.get('streak', null);
  let history = store.get('history', {});
  // המסע: אילו תחנות הושלמו, אילו תחנות חזרה עברת, והאם עברת מבחן דמה
  let journey = Object.assign({ done: {}, review: {}, examPassed: false }, store.get('journey', {}));
  const saveJourney = () => store.set('journey', journey);
  let settings = Object.assign({
    len: 5, fs: 'normal', spacing: false, autoRead: false, rate: 'normal',
    remind: false, remindHour: 19, remindMin: 0, examUnlockedOnce: false
  }, store.get('settings', {}));
  const save = () => { store.set('progress', progress); store.set('streak', streak); store.set('settings', settings); store.set('history', history); };
  // רושם כמה שאלות אתה יודע היום (לקצב ההתקדמות) ומחזיר את הסטטיסטיקה העדכנית
  function snapshot() {
    const s = SRS.stats(Q, progress);
    history = SRS.recordHistory(history, s.known);
    store.set('history', history);
    return s;
  }

  function applyLook() {
    const fs = { normal: '19px', large: '22px', huge: '25px' }[settings.fs] || '19px';
    document.documentElement.style.setProperty('--fs', fs);
    document.documentElement.style.setProperty('--ls', settings.spacing ? '0.08em' : '0');
  }
  applyLook();

  // ---------- מילון תמרורים ----------
  const SIGNS = window.SIGNS || {};
  // מספרי התמרורים שמופיעים בשאלה: תשובות שהן רק מספר, ומספרים שמוזכרים בשאלה עצמה
  function signsIn(q) {
    const found = [];
    const add = n => { if (SIGNS[n] && !found.includes(n)) found.push(n); };
    q.o.forEach(o => { const m = o.trim().match(/^(\d{3}פ?)\.?$/); if (m) add(m[1]); });
    (q.q.match(/\b\d{3}פ?\b/g) || []).forEach(add);
    return found;
  }
  // הסבר תמרורים: מה כל מספר אומר, והתשובה הנכונה מודגשת
  function signNotes(q) {
    const list = signsIn(q);
    if (!list.length) return '';
    const right = (q.o[q.c].trim().match(/^(\d{3}פ?)/) || [])[1];
    return `<div class="signs-box"><div class="signs-title">🚦 מה כל תמרור אומר:</div>` +
      list.map(n => `<div class="sign-row${n === right ? ' ok' : ''}"><b dir="ltr">${n}</b><span>${esc(SIGNS[n])}</span>${n === right ? '<span class="tick">✓</span>' : ''}</div>`).join('') +
      `</div>`;
  }

  // ---------- עזרים ----------
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const pct = x => Math.round(x * 100);
  // אחוזים בלי עיגול: ספרה אחרי הנקודה, ולמספרים קטנים מ-1% — שתי ספרות משמעותיות (למשל 0.0031%)
  function fmtNum(v) {
    const a = Math.abs(v);
    if (a === 0) return '0';
    if (a < 1) return a.toPrecision(2);
    return a.toFixed(1);
  }
  const pctD = x => { const v = x * 100; return '<span dir="ltr">' + (v > 0 && v < 0.0001 ? '&lt;0.0001' : fmtNum(v)) + '%</span>'; };
  const signD = x => {
    const v = x * 100;
    if (Math.abs(v) < 0.0001) return '';
    return '<span dir="ltr">' + (v > 0 ? '+' : '−') + fmtNum(v) + '</span>';
  };
  const plus = n => '<span dir="ltr">+' + n + '</span>';
  // ציון צפוי במבחן = מוכנות × 30. הסיכוי לעבור מוצג רק מציון צפוי 22 — מתחת לזה הוא כמעט אפס ולא אומר כלום
  const CHANCE_FROM = 22;
  const expected = S => S.readiness * SRS.EXAM_N;
  const expD = S => '<span dir="ltr">' + expected(S).toFixed(1) + ' / ' + SRS.EXAM_N + '</span>';
  const showChance = S => expected(S) >= CHANCE_FROM;
  const num = n => n.toLocaleString('he-IL');
  const pick = arr => arr[Math.floor(Math.random() * arr.length)];
  const PRAISE = ['יפה!', 'בול!', 'מעולה!', 'נכון!', 'אלוף!', 'יש!'];
  const LETTERS = ['א', 'ב', 'ג', 'ד', 'ה'];

  function toast(msg, ms = 2600) {
    const t = document.getElementById('toast');
    t.textContent = msg; t.hidden = false;
    clearTimeout(toast._t); toast._t = setTimeout(() => { t.hidden = true; }, ms);
  }
  function modal(html, onBind) {
    const m = document.getElementById('modal');
    m.innerHTML = '<div class="card">' + html + '</div>'; m.hidden = false;
    m.onclick = e => { if (e.target === m) closeModal(); };
    onBind && onBind(m);
  }
  function closeModal() { const m = document.getElementById('modal'); m.hidden = true; m.innerHTML = ''; }

  function haptic(kind) {
    try {
      if (P.Haptics) {
        if (kind === 'ok') P.Haptics.impact({ style: 'LIGHT' });
        else P.Haptics.notification({ type: 'ERROR' });
      } else if (navigator.vibrate) navigator.vibrate(kind === 'ok' ? 20 : [40, 60, 40]);
    } catch (e) { /* ignore */ }
  }

  // ---------- הקראה ----------
  const speech = {
    rate() { return settings.rate === 'slow' ? 0.75 : 0.95; },
    async speak(text) {
      await this.stop();
      const clean = text.replace(/\s+/g, ' ').trim();
      try {
        if (P.TextToSpeech) {
          await P.TextToSpeech.speak({ text: clean, lang: 'he-IL', rate: this.rate(), pitch: 1.0, volume: 1.0, category: 'playback' });
          return true;
        }
        if ('speechSynthesis' in window) {
          return await new Promise(res => {
            const u = new SpeechSynthesisUtterance(clean);
            u.lang = 'he-IL'; u.rate = this.rate();
            u.onend = () => res(true); u.onerror = () => res(false);
            speechSynthesis.speak(u);
          });
        }
      } catch (e) {
        toast('לא הצלחתי להקריא. כדאי לוודא שמותקן במכשיר קול בעברית (הגדרות ← שפה ← המרת טקסט לדיבור).', 4500);
        return false;
      }
      toast('אין הקראה במכשיר הזה');
      return false;
    },
    async stop() {
      try {
        if (P.TextToSpeech) await P.TextToSpeech.stop();
        else if ('speechSynthesis' in window) speechSynthesis.cancel();
      } catch (e) { /* ignore */ }
    }
  };
  function questionSpeech(q, order) {
    let s = q.q + '. ';
    if (q.img) s += 'יש תמונה בשאלה. ';
    order.forEach((oi, i) => { s += 'תשובה ' + (i + 1) + ': ' + q.o[oi] + '. '; });
    return s;
  }

  // ---------- ניווט ----------
  let screen = 'home';
  let cleanup = null;
  function go(name, arg) {
    if (cleanup) { cleanup(); cleanup = null; }
    speech.stop();
    screen = name;
    hideJourney();
    window.scrollTo(0, 0);
    ({ home: renderHome, session: startSession, exam: startExam, settings: renderSettings, info: renderInfo, topics: renderTopics, audio: startAudio }[name])(arg);
  }
  if (P.App) {
    P.App.addListener('backButton', () => {
      if (!document.getElementById('modal').hidden) return closeModal();
      if (screen === 'home' && homeTab === 'dash') { homeTab = 'map'; go('home'); }
      else if (screen === 'home') P.App.exitApp();
      else if (screen === 'session' || screen === 'exam' || screen === 'audio') confirmQuit();
      else go('home');
    });
  }
  function confirmQuit() {
    modal('<h2>לצאת מהסבב?</h2><p class="muted">מה שענית עד עכשיו כבר נשמר.</p>' +
      '<button class="btn" id="m-stay">להמשיך</button><button class="btn ghost" id="m-quit">לצאת</button>', m => {
      m.querySelector('#m-stay').onclick = closeModal;
      m.querySelector('#m-quit').onclick = () => { closeModal(); go('home'); };
    });
  }

  // ---------- מסך בית: המסע / לוח ----------
  let homeTab = 'map';
  function renderHome() {
    if (homeTab === 'map') renderJourney(); else renderDash();
    showTabs();
  }
  function showTabs() {
    const t = document.getElementById('tabs');
    t.hidden = false; document.body.classList.add('has-tabs');
    t.querySelectorAll('button').forEach(b => {
      b.classList.toggle('on', b.dataset.tab === homeTab);
      b.onclick = () => { if (homeTab !== b.dataset.tab) { homeTab = b.dataset.tab; go('home'); } };
    });
  }

  function renderDash() {
    const S = snapshot();
    const jev = JOURNEY.evaluate(Q, progress, journey, S);
    const week = SRS.weeklyGain(history, S.known);
    const st = SRS.currentStreak(streak);
    const dueCount = Q.filter(q => SRS.isDue(progress[q.id], Date.now())).length;
    const mistakes = Q.filter(q => progress[q.id] && progress[q.id].w > 0 && progress[q.id].b < 3).length;
    const seen = Q.filter(q => progress[q.id] && progress[q.id].s > 0).length;

    app.innerHTML = `
      <div class="top">
        <button class="iconbtn" id="b-settings" aria-label="הגדרות">⚙︎</button>
        <span class="streak">${st ? '🔥 ' + st + (st === 1 ? ' יום' : ' ימים') + ' ברצף' : ''}</span>
        <button class="iconbtn" id="b-info" aria-label="מידע">ⓘ</button>
      </div>
      <h1>תאוריה בקטנה</h1>
      <p class="muted">${seen === 0 ? 'כמה דקות ביום. שאלה אחת בכל פעם.' : dueCount ? dueCount + ' שאלות מחכות לחזרה' : 'אין חזרות שמחכות — אפשר ללמוד חדשות'}</p>

      ${journeyMini(jev)}
      <button class="btn big" id="b-go">▶ תן לי משהו</button>
      <p class="muted center">${settings.len} שאלות · בערך ${Math.max(1, Math.round(settings.len * 0.6))} דקות</p>

      <div class="card">
        <div style="display:flex;justify-content:space-between;align-items:flex-end">
          <div><div class="muted">מוכנות למבחן</div><div class="ready-num">${pctD(S.readiness)}</div></div>
          <button class="btn ghost small" style="width:auto;margin:0" id="b-topics">לפי נושאים</button>
        </div>
        <div class="bar"><i style="width:${(S.readiness * 100).toFixed(2)}%"></i></div>
        <div class="stat-row"><span>ציון צפוי במבחן (צריך 26)</span><b>${expD(S)}</b></div>
        ${showChance(S) ? `<div class="stat-row"><span>סיכוי לעבור</span><b>${pctD(S.passChance)}</b></div>` : `<div class="stat-row"><span>סיכוי לעבור</span><span class="muted">יוצג מציון צפוי ${CHANCE_FROM}</span></div>`}
        <div class="stat-row"><span>שאלות שאתה יודע</span><b><span dir="ltr">${num(S.known)} / ${num(S.total)}</span> <span class="muted">(${pctD(S.known / S.total)})</span></b></div>
        <div class="stat-row"><span>קצב: ב-7 הימים האחרונים</span><b>${week > 0 ? plus(num(week)) + ' שאלות' : '—'}</b></div>
        ${missingTopics(S)}
      </div>

      ${mistakes ? `<button class="btn ghost" id="b-mist">🔁 לתרגל טעויות (${mistakes})</button>` : ''}
      <button class="btn ghost" id="b-audio">🎧 תרגול בשמע</button>
      <button class="btn ghost" id="b-exam">📝 מבחן דמה (30 שאלות)</button>
    `;
    app.querySelector('#b-go').onclick = () => go('session', {});
    app.querySelector('#b-journey').onclick = () => { homeTab = 'map'; go('home'); };
    app.querySelector('#b-topics').onclick = () => go('topics');
    app.querySelector('#b-settings').onclick = () => go('settings');
    app.querySelector('#b-info').onclick = () => go('info');
    app.querySelector('#b-audio').onclick = () => go('audio', {});
    app.querySelector('#b-exam').onclick = () => examGate(S);
    const bm = app.querySelector('#b-mist'); if (bm) bm.onclick = () => go('session', { mistakes: true });
  }

  function examGate(S) {
    if (S.passChance >= 0.5 || settings.examUnlockedOnce) return chooseExamMode();
    modal(`<h2>עוד קצת לפני מבחן</h2>
      <p>מבחן מלא שווה יותר כשהציון הצפוי מתקרב ל-26. כרגע: <b>${expD(S)}</b>.</p>
      <p class="muted">אין לחץ — אפשר גם עכשיו, רק לדעת שהציון עוד לא מייצג.</p>
      <button class="btn" id="m-learn">ללמוד עוד סבב</button>
      <button class="btn ghost" id="m-anyway">בכל זאת להתחיל</button>`, m => {
      m.querySelector('#m-learn').onclick = () => { closeModal(); go('session', {}); };
      m.querySelector('#m-anyway').onclick = () => { settings.examUnlockedOnce = true; save(); closeModal(); chooseExamMode(); };
    });
  }
  function chooseExamMode() {
    modal(`<h2>מבחן דמה</h2><p>30 שאלות, 40 דקות. כדי לעבור צריך 26 נכונות.</p>
      <button class="btn" id="m-reg">מבחן רגיל</button>
      <button class="btn ghost" id="m-aud">🎧 מבחן בשמע (כמו במשרד הרישוי)</button>
      <button class="btn ghost small" id="m-x">ביטול</button>`, m => {
      m.querySelector('#m-reg').onclick = () => { closeModal(); go('exam', { audio: false }); };
      m.querySelector('#m-aud').onclick = () => { closeModal(); go('exam', { audio: true }); };
      m.querySelector('#m-x').onclick = closeModal;
    });
  }

  function renderTopics() {
    const S = SRS.stats(Q, progress);
    const rows = Object.entries(SRS.TOPICS).map(([k, name]) => {
      const t = S.topics[k];
      if (!t) return '';
      return `<button class="topic" data-t="${k}"><span class="name">${name}<br><span class="muted">${pctD(t.weight)} מהמבחן · נדגמו ${num(t.sampled)}</span><br><span class="muted">תורם ${pctD(t.contribution)} למוכנות</span></span>
        <span class="bar"><i style="width:${(t.score * 100).toFixed(2)}%"></i></span><span class="pct">${pctD(t.score)}</span></button>`;
    }).join('');
    app.innerHTML = `<div class="top"><button class="iconbtn" id="b-back">→</button><b>לפי נושאים</b><span style="width:48px"></span></div>
      <p class="muted">האחוז = כמה אתה יודע את הנושא לפי השאלות שנדגמו ממנו. כל נושא תורם למוכנות לפי החלק שלו במבחן. לחיצה מתחילה סבב רק מהנושא.</p>${rows}`;
    app.querySelector('#b-back').onclick = () => go('home');
    app.querySelectorAll('.topic').forEach(b => b.onclick = () => go('session', { topic: b.dataset.t }));
  }

  // נושאים שעוד לא נדגמו — שווים 0 עד שעונים עליהם
  function missingTopics(S) {
    const miss = Object.entries(SRS.TOPICS).filter(([k]) => S.topics[k] && S.topics[k].sampled === 0).map(([, n]) => n);
    return miss.length ? `<p class="muted">עוד לא נדגמו: ${miss.join(', ')} — הם שווים 0 עד שתענה עליהם.</p>` : '';
  }

  // סיכום התקדמות בסוף סבב — מספרים מדויקים, בלי עיגול
  function progressSummary(before, after) {
    const gained = after.known - before.known;
    const d = after.passChance - before.passChance;
    const de = expected(after) - expected(before);
    return `<div class="card">
      <div class="stat-row"><span>שאלות שאתה יודע</span><b><span dir="ltr">${num(after.known)} / ${num(after.total)}</span>${gained > 0 ? ` <span class="up">${plus(gained)}</span>` : ''}</b></div>
      <div class="stat-row"><span>מוכנות</span><b>${pctD(after.readiness)} <span class="${after.readiness >= before.readiness ? 'up' : 'down'}">${signD(after.readiness - before.readiness)}</span></b></div>
      <div class="stat-row"><span>ציון צפוי במבחן</span><b>${expD(after)} ${Math.abs(de) >= 0.05 ? `<span class="${de >= 0 ? 'up' : 'down'}"><span dir="ltr">${de >= 0 ? '+' : '−'}${Math.abs(de).toFixed(1)}</span></span>` : ''}</b></div>
      ${showChance(after) ? `<div class="stat-row"><span>סיכוי לעבור</span><b>${pctD(after.passChance)} <span class="${d >= 0 ? 'up' : 'down'}">${signD(d)}</span></b></div>` : ''}
    </div>`;
  }

  // ---------- סבב לימוד ----------
  function chooseKind(q) {
    const st = progress[q.id];
    if (!st || st.s === 0) return 'mc';               // שאלה חדשה — תמיד אמריקאית
    const r = Math.random();
    if (q.t === 'signs' && q.img && r < 0.3) return 'quick';
    if (r < 0.55 && !q.o.some(o => /כל התשובות/.test(o))) return 'tf';
    return 'mc';
  }

  function startSession(opts) {
    const station = opts.station ? JOURNEY.BY_ID[opts.station] : null;
    let picked;
    if (station && station.kind === 'review') picked = JOURNEY.pickReview(Q, progress, station, Math.max(6, settings.len));
    else if (station) picked = SRS.pickSession(Q, progress, settings.len, { stations: [station.id] });
    else picked = SRS.pickSession(Q, progress, settings.len, { topic: opts.topic, mistakes: opts.mistakes });
    let items = picked.map(q => ({ q, kind: chooseKind(q), retry: false }));
    if (!items.length) { toast('אין שאלות כאן כרגע 🙂'); return go('home'); }
    const results = [];   // true/false לכל פריט
    let i = 0;
    const before = SRS.stats(Q, progress);
    let timerHandle = null;
    cleanup = () => clearTimeout(timerHandle);

    function dots() {
      return '<div class="progress-dots">' + items.map((_, k) =>
        `<i class="${k < results.length ? (results[k] ? 'done' : 'miss') : k === i ? 'now' : ''}"></i>`).join('') + '</div>';
    }
    function header() {
      return `<div class="top"><button class="iconbtn" id="b-x" aria-label="יציאה">✕</button>${dots()}
        <button class="iconbtn" id="b-say" aria-label="הקראה">🔊</button></div>`;
    }
    function bindHeader(sayText) {
      app.querySelector('#b-x').onclick = confirmQuit;
      app.querySelector('#b-say').onclick = () => speech.speak(sayText());
    }
    function imgHtml(q) {
      return q.img ? `<img class="qimg" src="img/${q.img}" alt="תמונה לשאלה" id="qimg">` : '';
    }
    function bindZoom() {
      const im = app.querySelector('#qimg');
      if (im) im.onclick = () => {
        const z = document.createElement('div'); z.className = 'zoom';
        z.innerHTML = `<img src="${im.src}">`; z.onclick = () => z.remove(); document.body.appendChild(z);
      };
    }

    function answered(item, correct, extraHtml) {
      clearTimeout(timerHandle);
      const q = item.q;
      progress[q.id] = SRS.grade(progress[q.id], correct);
      save();
      results.push(correct);
      haptic(correct ? 'ok' : 'bad');
      // טעות — השאלה חוזרת עוד 2 שאלות (פעם אחת), כדי לחזק את הקידוד
      if (!correct && !item.retry) {
        const pos = Math.min(items.length, i + 3);
        items.splice(pos, 0, { q, kind: 'mc', retry: true });
      }
      const why = (q.e ? `<div class="why">💡 ${esc(q.e)}</div>` : '') + signNotes(q);
      const fb = correct
        ? `<div class="feedback ok">${pick(PRAISE)}${why}</div>`
        : `<div class="feedback bad">לא נורא — התשובה הנכונה מסומנת בירוק.${!item.retry ? '<div class="why">היא תחזור עוד רגע.</div>' : ''}${why}</div>`;
      const box = document.createElement('div');
      box.innerHTML = (extraHtml || '') + fb + `<button class="btn" id="b-next">${i + 1 >= items.length ? 'סיום' : 'הבא ←'}</button>`;
      app.appendChild(box);
      app.querySelector('.progress-dots').outerHTML = dots();
      const next = app.querySelector('#b-next');
      next.scrollIntoView({ behavior: 'smooth', block: 'end' });
      next.onclick = () => { speech.stop(); i++; i >= items.length ? finish() : show(); };
    }

    function show() {
      const item = items[i];
      const q = item.q;
      const order = SRS.optionOrder(q);
      if (item.kind === 'tf') return showTF(item, order);
      const kindLabel = item.retry ? '🔁 שוב, כדי שיישאר' : item.kind === 'quick' ? '⚡ זיהוי מהיר' :
        (!progress[q.id] || progress[q.id].s === 0) ? '✨ שאלה חדשה' : SRS.TOPICS[q.t];
      app.innerHTML = header() + `
        <div class="kind">${kindLabel}</div>
        ${item.kind === 'quick' ? '<div class="timer"><i id="tm"></i></div>' : ''}
        <div class="question">${esc(q.q)}</div>${imgHtml(q)}
        <div id="opts">${order.map((oi, k) => `<button class="opt" data-oi="${oi}"><span class="n">${LETTERS[k]}</span><span>${esc(q.o[oi])}</span></button>`).join('')}</div>`;
      bindHeader(() => questionSpeech(q, order));
      bindZoom();
      let locked = false;
      const reveal = (chosen) => {
        locked = true;
        app.querySelectorAll('.opt').forEach(b => {
          const oi = +b.dataset.oi; b.disabled = true;
          if (oi === q.c) b.classList.add('correct');
          else if (oi === chosen) b.classList.add('wrong');
          else b.classList.add('dim');
        });
      };
      app.querySelectorAll('.opt').forEach(b => b.onclick = () => {
        if (locked) return;
        const oi = +b.dataset.oi; reveal(oi); answered(item, oi === q.c);
      });
      if (item.kind === 'quick') {
        const secs = 12;
        const tm = app.querySelector('#tm');
        requestAnimationFrame(() => { tm.style.transitionDuration = secs + 's'; tm.style.width = '0%'; });
        timerHandle = setTimeout(() => {
          if (locked) return;
          reveal(-1);
          answered(item, false, '<div class="feedback bad" style="margin-bottom:0">⏱ נגמר הזמן</div>');
        }, secs * 1000);
      }
      if (settings.autoRead) speech.speak(questionSpeech(q, order));
    }

    function showTF(item, order) {
      const q = item.q;
      const showCorrect = Math.random() < 0.5;
      const wrongs = q.o.map((_, k) => k).filter(k => k !== q.c);
      const cand = showCorrect ? q.c : pick(wrongs);
      app.innerHTML = header() + `
        <div class="kind">✔✘ נכון או לא?</div>
        <div class="question">${esc(q.q)}</div>${imgHtml(q)}
        <div class="muted">התשובה המוצעת:</div>
        <div class="candidate">${esc(q.o[cand])}</div>
        <div class="tf" id="tf"><button class="btn yes" data-v="1">נכון</button><button class="btn no" data-v="0">לא נכון</button></div>`;
      bindHeader(() => q.q + '. התשובה המוצעת: ' + q.o[cand] + '. נכון או לא נכון?');
      bindZoom();
      let locked = false;
      app.querySelectorAll('#tf .btn').forEach(b => b.onclick = () => {
        if (locked) return; locked = true;
        const saidTrue = b.dataset.v === '1';
        const correct = saidTrue === showCorrect;
        app.querySelector('#tf').remove();
        const extra = showCorrect ? '' :
          `<div class="muted">התשובה הנכונה:</div><div class="opt correct"><span>${esc(q.o[q.c])}</span></div>`;
        answered(item, correct, extra);
      });
      if (settings.autoRead) speech.speak(q.q + '. התשובה המוצעת: ' + q.o[cand]);
    }

    function finish() {
      streak = SRS.updateStreak(streak); save();
      // סופרים רק את הניסיון הראשון בכל שאלה
      let firstOk = 0, total = 0;
      items.forEach((it, k) => { if (!it.retry) { total++; if (results[k]) firstOk++; } });
      const after = snapshot();
      const st = SRS.currentStreak(streak);
      const station = opts.station ? JOURNEY.BY_ID[opts.station] : null;
      if (station && station.kind === 'review' && firstOk >= JOURNEY.reviewPass(total)) { journey.review[station.id] = true; saveJourney(); }
      const jr = journeyAfter(after);
      app.innerHTML = `
        ${jr.newly.length ? '<div class="confetti"></div>' : ''}
        <div class="done-emoji">${jr.newly.length ? '🚩' : firstOk === total ? '🏆' : firstOk >= total / 2 ? '🎉' : '💪'}</div>
        <h1 class="center">${jr.newly.length ? (jr.newly.length > 1 ? 'תחנות ' + jr.newly.join(', ') + ' הושלמו!' : 'תחנה ' + jr.newly[0] + ' הושלמה!') : 'סיימת!'}</h1>
        <div class="big-score">${firstOk}/${total}</div>
        ${journeyResult(station, jr, firstOk, total)}
        ${progressSummary(before, after)}
        ${st > 1 ? `<p class="center streak">🔥 ${st} ימים ברצף</p>` : ''}
        <div class="grow"></div>
        ${jr.newly.length ? '<button class="btn big" id="b-map">ממשיכים במסע ⛰️</button>' : ''}
        <button class="btn${jr.newly.length ? ' ghost' : ''}" id="b-more">${station && !jr.newly.length ? 'עוד סבב בתחנה' : 'עוד סבב'}</button>
        <button class="btn ghost" id="b-home">${station && !jr.newly.length ? '🗺️ חזרה למסע' : 'מספיק להיום 👋'}</button>`;
      if (jr.newly.length) { confetti(); celebrateSound(); }
      const bm = app.querySelector('#b-map'); if (bm) bm.onclick = () => { homeTab = 'map'; go('home'); };
      // אחרי שתחנה הושלמה, "עוד סבב" ממשיך לתחנה הבאה
      const nextOpts = station && jr.newly.length && jr.ev.current && JOURNEY.BY_ID[jr.ev.current].kind !== 'summit' ? { station: jr.ev.current } : opts;
      app.querySelector('#b-more').onclick = () => go('session', nextOpts);
      app.querySelector('#b-home').onclick = () => { if (station) homeTab = 'map'; go('home'); };
    }

    show();
  }

  // ---------- תרגול בשמע ----------
  // מדמה את מבחן השמע: השאלה מוקראת, עונים במספר 1–4
  function startAudio(opts) {
    const exam = opts.exam || null;
    let items = exam ? exam.items : SRS.pickSession(Q, progress, settings.len, {});
    let i = 0;
    const results = [];
    const before = SRS.stats(Q, progress);
    let alive = true;
    cleanup = () => { alive = false; exam && exam.stopClock && exam.stopClock(); };

    function show() {
      const q = items[i];
      const order = SRS.optionOrder(q);
      app.innerHTML = `
        <div class="top"><button class="iconbtn" id="b-x">✕</button>
          <b>${exam ? 'מבחן בשמע' : 'תרגול בשמע'} · ${i + 1}/${items.length}</b>
          <span class="muted" id="clock" style="min-width:48px">${exam ? exam.clockText() : ''}</span></div>
        <p class="muted center">🎧 מקשיבים, ואז לוחצים על מספר התשובה</p>
        ${q.img ? `<img class="qimg" src="img/${q.img}" alt="תמונה לשאלה">` : ''}
        <details class="card"><summary class="muted">להציג את הטקסט</summary>
          <p><b>${esc(q.q)}</b></p><ol>${order.map(oi => `<li>${esc(q.o[oi])}</li>`).join('')}</ol></details>
        <div class="audio-pad">${order.map((oi, k) => `<button class="btn ghost" data-oi="${oi}">${k + 1}</button>`).join('')}</div>
        <button class="btn" id="b-replay">🔁 להשמיע שוב</button>
        <div id="fb"></div>`;
      app.querySelector('#b-x').onclick = confirmQuit;
      app.querySelector('#b-replay').onclick = () => speech.speak(questionSpeech(q, order));
      if (exam) exam.bindClock(app.querySelector('#clock'));
      let locked = false;
      app.querySelectorAll('.audio-pad .btn').forEach(b => b.onclick = () => {
        if (locked) return; locked = true;
        speech.stop();
        const oi = +b.dataset.oi;
        const correct = oi === q.c;
        if (exam) { exam.answer(q, oi); i++; return i >= items.length ? exam.finish() : show(); }
        progress[q.id] = SRS.grade(progress[q.id], correct); save();
        results.push(correct); haptic(correct ? 'ok' : 'bad');
        const right = order.indexOf(q.c) + 1;
        app.querySelector('#fb').innerHTML = `<div class="feedback ${correct ? 'ok' : 'bad'}">${correct ? pick(PRAISE) : 'התשובה הנכונה: ' + right + ' — ' + esc(q.o[q.c])}${q.e ? `<div class="why">💡 ${esc(q.e)}</div>` : ''}${signNotes(q)}</div>
          <button class="btn" id="b-next">${i + 1 >= items.length ? 'סיום' : 'הבא ←'}</button>`;
        if (!correct) speech.speak('התשובה הנכונה היא ' + right + '. ' + q.o[q.c]);
        app.querySelector('#b-next').scrollIntoView({ behavior: 'smooth', block: 'end' });
        app.querySelector('#b-next').onclick = () => { i++; i >= items.length ? done() : show(); };
      });
      setTimeout(() => { if (alive) speech.speak(questionSpeech(q, order)); }, 300);
    }
    function done() {
      streak = SRS.updateStreak(streak); save();
      const ok = results.filter(Boolean).length;
      const after = snapshot();
      app.innerHTML = `<div class="done-emoji">🎧</div><h1 class="center">סיימת סבב שמע!</h1>
        <div class="big-score">${ok}/${results.length}</div>${progressSummary(before, after)}<div class="grow"></div>
        <button class="btn" id="b-more">עוד סבב בשמע</button><button class="btn ghost" id="b-home">לבית</button>`;
      app.querySelector('#b-more').onclick = () => go('audio', {});
      app.querySelector('#b-home').onclick = () => go('home');
    }
    show();
  }

  // ---------- מבחן דמה ----------
  function startExam(opts) {
    const items = SRS.pickExam(Q, 30);
    const answers = {};
    const before = SRS.stats(Q, progress);
    const endAt = Date.now() + 40 * 60 * 1000;
    let clockEl = null;
    let tick = null;
    const clockText = () => {
      const s = Math.max(0, Math.round((endAt - Date.now()) / 1000));
      return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
    };
    const startClock = () => {
      tick = setInterval(() => {
        if (clockEl) clockEl.textContent = clockText();
        if (Date.now() >= endAt) { clearInterval(tick); toast('נגמר הזמן'); finish(); }
      }, 1000);
    };
    const stopClock = () => clearInterval(tick);
    let finished = false;

    function finish() {
      if (finished) return; finished = true;
      stopClock(); speech.stop();
      let ok = 0;
      const wrong = [];
      for (const q of items) {
        const a = answers[q.id];
        const correct = a === q.c;
        if (correct) ok++; else wrong.push(q);
        if (a !== undefined) progress[q.id] = SRS.grade(progress[q.id], correct);
      }
      streak = SRS.updateStreak(streak); save();
      const after = snapshot();
      const pass = ok >= 26;
      if (pass && !journey.examPassed) { journey.examPassed = true; saveJourney(); }
      const jr = journeyAfter(after);
      app.innerHTML = `${jr.newly.length ? '<div class="confetti"></div>' : ''}<div class="done-emoji">${pass ? '🚗' : '📚'}</div>
        <h1 class="center">${pass ? 'עברת!' : 'עוד לא — אבל מתקרבים'}</h1>
        <div class="big-score">${ok}/30</div>
        <p class="center muted">צריך 26 כדי לעבור</p>
        ${journeyResult(null, jr, ok, 30)}
        ${progressSummary(before, after)}
        <button class="btn" id="b-home">${jr.newly.length ? 'ממשיכים במסע ⛰️' : 'לבית'}</button>
        ${wrong.length ? '<h2>מה פספסת</h2>' + wrong.map(q => `<div class="card mistake"><b>${esc(q.q)}</b>
          ${q.img ? `<img class="qimg" src="img/${q.img}">` : ''}
          <p>✅ ${esc(q.o[q.c])}</p>${answers[q.id] !== undefined ? `<p class="muted">❌ ענית: ${esc(q.o[answers[q.id]])}</p>` : '<p class="muted">לא נענתה</p>'}
          ${q.e ? `<p class="muted">💡 ${esc(q.e)}</p>` : ''}${signNotes(q)}</div>`).join('') : ''}`;
      if (jr.newly.length) { confetti(); celebrateSound(); }
      app.querySelector('#b-home').onclick = () => { if (jr.newly.length) homeTab = 'map'; go('home'); };
      cleanup = null;
    }

    if (opts.audio) {
      startClock();
      return startAudio({ exam: {
        items, clockText, stopClock, finish,
        bindClock: el => { clockEl = el; },
        answer: (q, oi) => { answers[q.id] = oi; }
      } });
    }

    let i = 0;
    cleanup = stopClock;
    startClock();
    function show() {
      const q = items[i];
      const order = SRS.optionOrder(q);
      app.innerHTML = `<div class="top"><button class="iconbtn" id="b-x">✕</button><b>שאלה ${i + 1}/30</b><span class="muted" id="clock">${clockText()}</span></div>
        <div class="bar"><i style="width:${(i / 30) * 100}%"></i></div>
        <div class="question">${esc(q.q)}</div>${q.img ? `<img class="qimg" src="img/${q.img}">` : ''}
        ${order.map((oi, k) => `<button class="opt ${answers[q.id] === oi ? 'picked' : ''}" data-oi="${oi}"><span class="n">${LETTERS[k]}</span><span>${esc(q.o[oi])}</span></button>`).join('')}
        <div style="display:flex;gap:10px">
          <button class="btn ghost" id="b-prev" ${i === 0 ? 'disabled' : ''}>→ הקודמת</button>
          <button class="btn" id="b-next">${i === 29 ? 'הגשה' : 'הבאה ←'}</button></div>
        <button class="btn ghost small" id="b-say">🔊 להקריא</button>`;
      clockEl = app.querySelector('#clock');
      app.querySelector('#b-x').onclick = confirmQuit;
      app.querySelector('#b-say').onclick = () => speech.speak(questionSpeech(q, order));
      app.querySelectorAll('.opt').forEach(b => b.onclick = () => {
        answers[q.id] = +b.dataset.oi;
        app.querySelectorAll('.opt').forEach(x => x.classList.toggle('picked', x === b));
      });
      app.querySelector('#b-prev').onclick = () => { if (i > 0) { i--; show(); } };
      app.querySelector('#b-next').onclick = () => {
        if (i < 29) { i++; show(); return; }
        const missing = items.filter(x => answers[x.id] === undefined).length;
        if (!missing) return finish();
        modal(`<h2>להגיש?</h2><p>${missing} שאלות עוד בלי תשובה.</p>
          <button class="btn" id="m-sub">להגיש</button><button class="btn ghost" id="m-back">לחזור</button>`, m => {
          m.querySelector('#m-sub').onclick = () => { closeModal(); finish(); };
          m.querySelector('#m-back').onclick = closeModal;
        });
      };
    }
    show();
  }

  // ---------- הגדרות ----------
  function seg(key, opts) {
    return `<div class="seg" data-key="${key}">${opts.map(([v, l]) =>
      `<button data-v="${v}" class="${String(settings[key]) === String(v) ? 'on' : ''}">${l}</button>`).join('')}</div>`;
  }
  function renderSettings() {
    const time = String(settings.remindHour).padStart(2, '0') + ':' + String(settings.remindMin).padStart(2, '0');
    app.innerHTML = `<div class="top"><button class="iconbtn" id="b-back">→</button><b>הגדרות</b><span style="width:48px"></span></div>
      <div class="card">
        <div class="setting"><span>שאלות בסבב</span>${seg('len', [[3, '3'], [5, '5'], [7, '7'], [10, '10']])}</div>
        <div class="setting"><span>גודל טקסט</span>${seg('fs', [['normal', 'רגיל'], ['large', 'גדול'], ['huge', 'ענק']])}</div>
        <div class="setting"><span>ריווח אותיות<br><span class="muted">עוזר לחלק מבעלי דיסלקציה</span></span>${seg('spacing', [[false, 'כבוי'], [true, 'פועל']])}</div>
      </div>
      <div class="card">
        <div class="setting"><span>הקראה אוטומטית</span>${seg('autoRead', [[false, 'כבוי'], [true, 'פועל']])}</div>
        <div class="setting"><span>קצב הקראה</span>${seg('rate', [['slow', 'איטי'], ['normal', 'רגיל']])}</div>
        <button class="btn ghost small" id="b-test">🔊 בדיקת הקראה</button>
      </div>
      <div class="card">
        <div class="setting"><span>תזכורת יומית</span>${seg('remind', [[false, 'כבוי'], [true, 'פועל']])}</div>
        <div class="setting"><span>שעה</span><input type="time" id="rtime" value="${time}" style="font:inherit;padding:8px;border-radius:10px;border:2px solid var(--line);background:var(--card);color:var(--ink)"></div>
      </div>
      <button class="btn ghost" id="b-reset" style="color:var(--bad)">איפוס כל ההתקדמות</button>`;
    app.querySelector('#b-back').onclick = () => go('home');
    app.querySelectorAll('.seg').forEach(s => s.querySelectorAll('button').forEach(b => b.onclick = () => {
      const k = s.dataset.key; let v = b.dataset.v;
      if (v === 'true') v = true; else if (v === 'false') v = false; else if (/^\d+$/.test(v)) v = +v;
      settings[k] = v; save(); applyLook();
      if (k === 'remind') scheduleReminder(true);
      renderSettings();
    }));
    app.querySelector('#rtime').onchange = e => {
      const [h, m] = e.target.value.split(':').map(Number);
      settings.remindHour = h; settings.remindMin = m; save(); scheduleReminder(true);
    };
    app.querySelector('#b-test').onclick = () => speech.speak('שלום! ככה אני נשמעת. בהצלחה במבחן.');
    app.querySelector('#b-reset').onclick = () => modal(`<h2>לאפס הכול?</h2><p>כל ההתקדמות והרצף יימחקו.</p>
      <button class="btn" id="m-no">לא, טעות</button><button class="btn ghost" id="m-yes" style="color:var(--bad)">כן, לאפס</button>`, m => {
      m.querySelector('#m-no').onclick = closeModal;
      m.querySelector('#m-yes').onclick = () => { progress = {}; streak = null; history = {}; settings.examUnlockedOnce = false; save(); journey = { done: {}, review: {}, examPassed: false }; saveJourney(); homeTab = 'map'; closeModal(); toast('אופס. מתחילים מחדש'); go('home'); };
    });
  }

  async function scheduleReminder(announce) {
    const LN = P.LocalNotifications;
    if (!LN) { if (announce && settings.remind) toast('תזכורות עובדות רק באפליקציה בטלפון'); return; }
    try {
      await LN.cancel({ notifications: [{ id: 1 }] });
      if (!settings.remind) return;
      const perm = await LN.requestPermissions();
      if (perm.display !== 'granted') { toast('צריך לאשר התראות כדי לקבל תזכורת'); settings.remind = false; save(); return; }
      await LN.schedule({ notifications: [{
        id: 1, title: 'תאוריה בקטנה', body: '2 דקות? יש לך כמה שאלות שמחכות 🙂',
        schedule: { on: { hour: settings.remindHour, minute: settings.remindMin }, allowWhileIdle: true }
      }] });
      if (announce) toast('תזכורת נקבעה ל-' + String(settings.remindHour).padStart(2, '0') + ':' + String(settings.remindMin).padStart(2, '0'));
    } catch (e) { toast('לא הצלחתי לקבוע תזכורת'); }
  }

  // ---------- המסע ----------
  const J = JOURNEY;
  const jEl = document.getElementById('journey');
  let mountain = null, mountainFailed = false, focused = null, jev = null, pendingWalk = null, hintHidden = false;

  // מעריך את המסע אחרי סבב, שומר תחנות שהושלמו, ומכין אנימציית נסיעה לתחנה הבאה
  function journeyAfter(S) {
    const ev = J.evaluate(Q, progress, journey, S);
    if (ev.newlyDone.length) {
      journey.done = ev.done; saveJourney();
      pendingWalk = { from: ev.newlyDone[0], to: ev.current || 30 };
    }
    return { ev, newly: ev.newlyDone };
  }

  // שורת "איפה אני במסע" במסך סיום
  function journeyResult(station, jr, ok, total) {
    const ev = jr.ev;
    let html = '';
    if (jr.newly.length) {
      const next = ev.current ? J.BY_ID[ev.current] : null;
      const zFrom = J.zoneOf(jr.newly[0]), zTo = next ? J.zoneOf(next.id) : null;
      html += `<div class="card next-box">${zTo && zFrom.id !== zTo.id ? `<div class="nz">🗺️ אזור חדש נפתח: <b>${zTo.he}</b></div>` : ''}
        ${next ? `התחנה הבאה: <b>${next.icon} ${next.id} · ${esc(next.name)}</b>` : 'הגעת לפסגה! אתה מוכן למבחן התאוריה. 🏔️🪪'}</div>`;
    } else if (station && station.kind === 'learn') {
      const li = ev.info[station.id];
      const left = Math.max(0, li.goal - li.known);
      html += `<div class="card"><div class="stat-row"><span>${station.icon} ${esc(station.name)}</span><b><span dir="ltr">${li.known} / ${li.goal}</span></b></div>
        <div class="bar"><i style="width:${Math.min(100, li.known / li.goal * 100).toFixed(1)}%"></i></div>
        <p class="muted">${left ? `עוד ${left} שאלות שאתה יודע — והתחנה נפתחת.` : 'עברת את היעד של התחנה ✓'}</p></div>`;
    } else if (station && station.kind === 'review' && !jr.ev.done[station.id]) {
      html += `<div class="card"><p>${station.icon} כדי לעבור את תחנת החזרה צריך <b>${J.reviewPass(total)}</b> מתוך ${total} בניסיון הראשון. היה ${ok}.</p>
        <p class="muted">כל סבב שם קודם את הטעויות — הן הולכות ומתמעטות.</p></div>`;
    }
    return html;
  }

  // כרטיס קטן במסך הלוח
  function journeyMini(ev) {
    const cur = ev.current ? J.BY_ID[ev.current] : null;
    const doneN = J.STATIONS.filter(s => ev.status[s.id] === 'done' || ev.status[s.id] === 'weak').length;
    return `<button class="topic" id="b-journey"><span class="name">🗺️ המסע לרישיון<br><span class="muted">${cur ? `תחנה ${cur.id}/30 · ${cur.icon} ${esc(cur.name)}` : 'הגעת לפסגה 🏔️'}</span></span>
      <span class="bar"><i style="width:${(doneN / 30 * 100).toFixed(1)}%"></i></span><span class="pct"><span dir="ltr">${doneN}/30</span></span></button>`;
  }

  function hideJourney() {
    jEl.hidden = true;
    app.hidden = false;
    document.getElementById('tabs').hidden = true;
    document.body.classList.remove('has-tabs', 'on-map');
    if (mountain) mountain.pause();
  }

  function renderJourney() {
    app.innerHTML = ''; app.hidden = true;
    jEl.hidden = false; document.body.classList.add('on-map');
    const S = snapshot();
    jev = J.evaluate(Q, progress, journey, S);
    jev.S = S;
    // תחנות שהושלמו מחוץ למסע (למשל ב"תן לי משהו") — נשמרות ומקבלות נסיעה
    if (jev.newlyDone.length) {
      journey.done = jev.done; saveJourney();
      if (!pendingWalk) pendingWalk = { from: jev.newlyDone[0], to: jev.current || 30, announce: true };
    }
    const walk = pendingWalk; pendingWalk = null;
    const cur = jev.current || 30;
    if (focused === null || walk) focused = walk ? walk.to : cur;
    renderHud();
    renderStationCard();
    withMountain(m => {
      if (walk && walk.from !== walk.to) {
        m.walkTo(walk.from, walk.to, () => {
          m.setStatus(jev.status, cur);
          const st = J.BY_ID[walk.to];
          toast(walk.announce ? `🚩 תחנה ${walk.from} הושלמה! ממשיכים ל${st.name}` : `ברוך הבא לתחנה ${st.id}: ${st.name}`);
        });
        m.setStatus(jev.status, cur);
      } else {
        m.setStatus(jev.status, cur);
        m.focusStation(focused, !m._shown);
      }
      m._shown = true;
      m.resume();
    });
  }

  function renderHud() {
    const cur = jev.current ? J.BY_ID[jev.current] : null;
    const doneN = J.STATIONS.filter(s => jev.status[s.id] === 'done' || jev.status[s.id] === 'weak').length;
    document.getElementById('levelChip').innerHTML = cur
      ? `תחנה <b>${cur.id}</b>/30 · ${J.zoneOf(cur.id).he} · מוכנות ${pctD(jev.S.readiness)}`
      : `🏆 הגעת לפסגה · מוכנות ${pctD(jev.S.readiness)}`;
    document.getElementById('pfill').style.width = (doneN / 30 * 100).toFixed(1) + '%';
    document.getElementById('btnMe').onclick = () => { focused = jev.current || 30; mountain ? mountain.focusStation(focused) : renderStationCard(); renderStationCard(); };
  }

  function stationMeta(st) {
    const s = jev.status[st.id];
    if (st.kind === 'learn') {
      const li = jev.info[st.id];
      return `יודע <span dir="ltr">${li.known}/${li.goal}</span> · ${li.total} שאלות בתחנה`;
    }
    if (st.kind === 'review') return s === 'done' ? 'סבב חזרה על כל האזור · עברת ✓' : `סבב חזרה על כל האזור · צריך 80% בניסיון הראשון`;
    return `ציון צפוי ${expD(jev.S)}${showChance(jev.S) ? ` · סיכוי ${pctD(jev.S.passChance)} (צריך 70%)` : ''} · מבחן דמה ${journey.examPassed ? '✓' : '✗'}`;
  }
  function stationLabel(st) {
    const s = jev.status[st.id];
    return s === 'done' ? '✅ הושלמה' : s === 'weak' ? '🔵 כדאי לחזור — טעית פה לאחרונה' : s === 'current' ? '🔥 התחנה הנוכחית שלך' : `🔒 נפתחת אחרי תחנה ${st.id - 1}`;
  }

  function renderStationCard() {
    const st = J.BY_ID[focused] || J.BY_ID[1];
    const s = jev.status[st.id];
    const z = J.zoneOf(st.id);
    const card = document.getElementById('stationCard');
    const btn = s === 'locked' ? '<button class="btn small" disabled>🔒</button>'
      : st.kind === 'summit' ? '<button class="btn small" id="btnEnter">📝 מבחן</button>'
      : `<button class="btn small" id="btnEnter">${s === 'current' ? '▶ סבב' : '🔁 תרגול'}</button>`;
    card.innerHTML = `<div class="sc-num ${s}">${st.id}</div>
      <div class="sc-body" id="scBody">
        <div class="sc-zone" style="color:${z.color}">${z.he} · אזור ${z.id}/6</div>
        <div class="sc-name">${st.icon} ${esc(st.name)}</div>
        <div class="sc-meta">${stationLabel(st)}</div>
        <div class="sc-meta">${stationMeta(st)}</div>
        ${st.kind === 'learn' ? `<div class="bar thin"><i style="width:${Math.min(100, jev.info[st.id].known / jev.info[st.id].goal * 100).toFixed(1)}%"></i></div>` : ''}
      </div>${btn}`;
    const b = document.getElementById('btnEnter');
    if (b) b.onclick = () => enterStation(st.id);
    document.getElementById('scBody').onclick = () => stationSheet(st.id);
  }

  function enterStation(id) {
    const st = J.BY_ID[id];
    if (jev.status[id] === 'locked') return toast(`התחנה נפתחת אחרי תחנה ${id - 1}`);
    if (st.kind === 'summit') return examGate(jev.S);
    go('session', { station: id });
  }

  // פרטי תחנה (לחיצה על תחנה בהר)
  function stationSheet(id) {
    const st = J.BY_ID[id];
    const s = jev.status[id];
    const z = J.zoneOf(id);
    const what = st.kind === 'learn' ? `<p>סבבים קצרים רק מהנושא הזה. התחנה נפתחת כשאתה יודע <b>${jev.info[id].goal}</b> שאלות ממנה.</p>
        <p class="muted">"יודע" = ענית נכון בפעם הראשונה, או תיקנת טעות ואז ענית נכון שוב ביום אחר. טעות מורידה את הספירה.</p>`
      : st.kind === 'review' ? `<p>סבב מעורב מכל תחנות "${z.he}". קודם השאלות שטעית בהן, אחר כך מה שמחכה לחזרה.</p><p class="muted">עוברים ב-80% בניסיון הראשון.</p>`
      : `<p>הפסגה = מוכן למבחן לפי המד החכם:</p><ul class="plain"><li>סיכוי לעבור 70% ומעלה — בערך ציון צפוי של 26.4 מתוך 30 (עכשיו: ${expD(jev.S)}${showChance(jev.S) ? `, סיכוי ${pctD(jev.S.passChance)}` : ''})</li><li>לעבור מבחן דמה אחד — 26 מתוך 30 ${journey.examPassed ? '✓' : ''}</li></ul>`;
    modal(`<div class="muted">${z.he} · תחנה ${id}/30</div><h2>${st.icon} ${esc(st.name)}</h2>
      <p class="muted">${stationLabel(st)}</p>${what}
      ${s === 'locked' ? '<button class="btn ghost" id="m-x">סגור</button>' : `<button class="btn" id="m-go">${st.kind === 'summit' ? '📝 למבחן דמה' : '▶ סבב בתחנה'}</button><button class="btn ghost" id="m-x">סגור</button>`}`, m => {
      m.querySelector('#m-x').onclick = closeModal;
      const g = m.querySelector('#m-go'); if (g) g.onclick = () => { closeModal(); enterStation(id); };
    });
  }

  // טעינת ההר בתלת-ממד. אם אין WebGL — רשימת תחנות פשוטה
  function withMountain(cb) {
    if (mountainFailed) return renderStationList();
    if (mountain) return cb(mountain);
    const create = () => {
      if (mountain || mountainFailed) return mountain && !jEl.hidden && cb(mountain);
      try {
        mountain = new window.Mountain(document.getElementById('map3d'), {
          stations: J.STATIONS, zones: J.ZONES,
          onSelect: id => { focused = id; renderStationCard(); stationSheet(id); },
          onFocus: id => { focused = id; renderStationCard(); }
        });
        document.getElementById('map3d').addEventListener('pointerdown', () => {
          if (!hintHidden) { hintHidden = true; document.getElementById('dragHint').classList.add('hide'); }
        });
        if (jEl.hidden) mountain.pause(); else cb(mountain);
      } catch (e) {
        mountainFailed = true; renderStationList();
      }
    };
    if (window.Mountain) return create();
    window.addEventListener('mountain-ready', create, { once: true });
    setTimeout(() => { if (!window.Mountain && !mountainFailed) { mountainFailed = true; if (!jEl.hidden) renderStationList(); } }, 6000);
  }

  function renderStationList() {
    const box = document.getElementById('map3d');
    document.getElementById('dragHint').hidden = true;
    document.getElementById('btnMe').hidden = true;
    box.className = 'jlist';
    box.innerHTML = J.ZONES.map(z => `<div class="jzone" style="color:${z.color}">${z.he}</div>` +
      J.STATIONS.filter(s => s.id >= z.from && s.id <= z.to).map(s =>
        `<button class="jrow ${jev.status[s.id]}" data-id="${s.id}"><span class="sc-num ${jev.status[s.id]}">${s.id}</span><span>${s.icon} ${esc(s.name)}</span></button>`).join('')).join('');
    box.querySelectorAll('.jrow').forEach(b => b.onclick = () => { focused = +b.dataset.id; renderStationCard(); stationSheet(focused); });
  }

  // חגיגה
  function confetti() {
    const c = app.querySelector('.confetti'); if (!c) return;
    for (let i = 0; i < 70; i++) {
      const d = document.createElement('i');
      d.style.left = Math.random() * 100 + '%';
      d.style.animationDelay = Math.random() * 1.2 + 's';
      d.style.background = ['#ffd166', '#ff8a2a', '#46d39a', '#6fb7ff', '#ff6b9a'][i % 5];
      c.appendChild(d);
    }
    setTimeout(() => c.remove(), 4500);
  }
  function celebrateSound() {
    haptic('ok');
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      [[784, 0], [1046, 0.14]].forEach(([f, t]) => {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.frequency.value = f; g.gain.value = 0.08;
        o.connect(g); g.connect(ctx.destination);
        o.start(ctx.currentTime + t); o.stop(ctx.currentTime + t + 0.16);
      });
    } catch (e) { /* ignore */ }
  }

  // ---------- מידע ----------
  function renderInfo() {
    app.innerHTML = `<div class="top"><button class="iconbtn" id="b-back">→</button><b>מידע</b><span style="width:48px"></span></div>
      <div class="card"><h2>איך זה עובד</h2>
        <ul class="plain">
          <li>סבבים קצרים: כמה שאלות ונגמר. אפשר תמיד עוד סבב.</li>
          <li>שאלה שטעית בה חוזרת עוד באותו סבב, ואחר כך אחרי יום.</li>
          <li>שאלה שאתה יודע חוזרת אחרי 3, 7, 16 ו-35 יום — ככה זה נשאר בזיכרון.</li>
          <li>"תן לי משהו" בוחר לבד מה הכי חשוב עכשיו.</li>
        </ul></div>
      <div class="card"><h2>🎧 מבחן תאוריה בשמע</h2>
        <p>מי שאובחנה אצלו לקות שמשפיעה על מבחן בכתב (למשל דיסלקציה) עשוי להיות זכאי להיבחן במערכת שמע: השאלה מושמעת באוזניות ומסמנים במחשב. אפשרי בעברית ובערבית, לרישיון B ו-C1.</p>
        <p>צריך להביא אבחון פסיכודידקטי ו/או מסמך מנוירולוג. בזמן הזמנת התור צריך לבקש מבחן בשמע.</p>
        <p class="muted">מצב "תרגול בשמע" באפליקציה מדמה את המבחן הזה. כדאי לבדוק את הפרטים העדכניים באתר משרד התחבורה או ב"כל זכות".</p></div>
      <div class="card"><h2>המבחן</h2><p>30 שאלות, 40 דקות, צריך 26 נכונות.</p></div>
      <div class="card"><h2>מקורות</h2>
        <p class="muted">${Q.length} שאלות לרישיון B מהמאגר הרשמי של משרד התחבורה והבטיחות בדרכים (data.gov.il, רישיון CC-BY). העיבוד וההסברים הראשונים — מפרויקט LAMED+ (רישיון MIT).</p></div>`;
    app.querySelector('#b-back').onclick = () => go('home');
  }

  // ---------- התחלה ----------
  if (isNative) scheduleReminder(false);
  go('home');
})();
