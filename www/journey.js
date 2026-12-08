// המסע לרישיון — 30 תחנות על ההר. בלי תלות ב-DOM, כדי שאפשר יהיה לבדוק ב-node.
// שלושה סוגי תחנות:
//   learn  — נושא משנה. עוברים כשיודעים מספיק שאלות ממנו (goal). טעות מורידה את הספירה.
//   review — תחנת חזרה בסוף כל אזור: סבב מכל האזור, קודם טעויות. עוברים ב-80% בניסיון הראשון.
//   summit — הפסגה: סיכוי לעבור את המבחן 70% ומעלה + מבחן דמה אחד שעברת.
(function (root) {
  const ZONES = [
    { id: 1, he: 'עמק ההתחלה', color: '#6fbf73', from: 1, to: 5 },
    { id: 2, he: 'מדרון ההרגלים', color: '#a5b84a', from: 6, to: 10 },
    { id: 3, he: 'יער הצמתים', color: '#2f7d4f', from: 11, to: 15 },
    { id: 4, he: 'הצוקים', color: '#a07a5a', from: 16, to: 20 },
    { id: 5, he: 'הרכס', color: '#7d8ea3', from: 21, to: 25 },
    { id: 6, he: 'הפסגה', color: '#c9dcf5', from: 26, to: 30 },
  ];

  const L = (id, name, topic, icon) => ({ id, kind: 'learn', name, topic, icon });
  const R = (id, name) => ({ id, kind: 'review', name, icon: '🔁', label: '🔁' + id });
  const STATIONS = [
    L(1, 'מושגי יסוד', 'laws', '📘'),
    L(2, 'תמרורי אזהרה', 'signs', '⚠️'),
    L(3, 'הכר את הרכב', 'vehicle', '🔧'),
    L(4, 'מקומך בכביש ונתיבים', 'laws', '🛣️'),
    R(5, 'חזרה: עמק ההתחלה'),

    L(6, 'רמזורים וסימוני כביש', 'signs', '🚦'),
    L(7, 'זכות קדימה', 'laws', '🤝'),
    L(8, 'שמירת מרחק ומראות', 'safety', '↔️'),
    L(9, 'אורות, צופר ואיתות', 'laws', '💡'),
    R(10, 'חזרה: מדרון ההרגלים'),

    L(11, 'צמתים ופניות', 'laws', '↪️'),
    L(12, 'תמרורי הוריה וקדימה', 'signs', '🔵'),
    L(13, 'עקיפה', 'laws', '🏎️'),
    L(14, 'מהירות וכוחות על הרכב', 'safety', '⏱️'),
    R(15, 'חזרה: יער הצמתים'),

    L(16, 'עצירה, העמדה וחנייה', 'laws', '🅿️'),
    L(17, 'תמרורי איסור והגבלה', 'signs', '⛔'),
    L(18, 'הולכי רגל, אופניים ותחבורה ציבורית', 'laws', '🚶'),
    L(19, 'צמיגים, בלמים ומערכות בטיחות', 'vehicle', '🛞'),
    R(20, 'חזרה: הצוקים'),

    L(21, 'רכבת, דרך מהירה ורכב מיוחד', 'laws', '🚆'),
    L(22, 'לילה, גשם וערפל', 'safety', '🌧️'),
    L(23, 'תמרורי מודיעין וחנייה', 'signs', 'ℹ️'),
    L(24, 'חגורות, ילדים וציוד חובה', 'laws', '🧒'),
    R(25, 'חזרה: הרכס'),

    L(26, 'תאונות, אלכוהול ואכיפה', 'laws', '🚓'),
    L(27, 'הנהג: עייפות והסחות', 'safety', '😴'),
    L(28, 'רישיון, מסמכים ונהג חדש', 'laws', '🪪'),
    L(29, 'קריאת מצבים בדרך', 'safety', '👀'),
    { id: 30, kind: 'summit', name: 'מוכן למבחן', icon: '🏁', label: '🏁30' },
  ];
  const BY_ID = Object.fromEntries(STATIONS.map(s => [s.id, s]));

  const KNOWN_BOX = 2;                    // "יודע" = קופסה 2 ומעלה (כמו בסטטיסטיקה הכללית)
  const REVIEW_PASS = 0.8;                // תחנת חזרה: 80% בניסיון הראשון
  const SUMMIT_CHANCE = 0.7;              // פסגה: סיכוי לעבור 70% ומעלה

  const zoneOf = id => ZONES.find(z => id >= z.from && id <= z.to);
  // יעד תחנת לימוד: חצי מהשאלות, לכל היותר 12 (שני סבבים קצרים בערך)
  const goalFor = n => Math.max(1, Math.min(12, Math.ceil(n * 0.5)));
  const reviewPass = n => Math.ceil(n * REVIEW_PASS);

  function pool(questions, st) {
    if (st.kind === 'learn') return questions.filter(q => q.s === st.id);
    if (st.kind === 'review') {
      const z = zoneOf(st.id);
      return questions.filter(q => q.s >= z.from && q.s < z.to);
    }
    return questions;
  }

  // התקדמות בתחנת לימוד
  function learnInfo(questions, progress, st, now = Date.now()) {
    const p = pool(questions, st);
    let known = 0, seen = 0, due = 0;
    for (const q of p) {
      const s = progress[q.id];
      if (!s || s.s === 0) continue;
      seen++;
      if (s.b >= KNOWN_BOX) known++;
      if (s.d <= now) due++;
    }
    return { total: p.length, seen, known, due, goal: goalFor(p.length) };
  }

  // סבב חזרה: קודם טעויות מהאזור, אחר כך מה שמחכה לחזרה, אחר כך שאלות שכבר ראית, ורק בסוף חדשות
  function pickReview(questions, progress, st, n, opts = {}) {
    const now = opts.now || Date.now();
    const rnd = opts.rnd || Math.random;
    const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
    const p = pool(questions, st);
    const g = { mist: [], due: [], seen: [], fresh: [] };
    for (const q of p) {
      const s = progress[q.id];
      if (!s || s.s === 0) g.fresh.push(q);
      else if (s.w > 0 && s.b < 3) g.mist.push(q);
      else if (s.d <= now) g.due.push(q);
      else g.seen.push(q);
    }
    // לא יותר מחצי סבב טעויות — כדי שהחזרה לא תרגיש כמו עונש
    const half = Math.ceil(n / 2);
    let out = shuffle(g.mist).slice(0, half);
    for (const k of ['due', 'seen', 'fresh', 'mist']) {
      if (out.length >= n) break;
      out = out.concat(shuffle(g[k].filter(q => !out.includes(q))).slice(0, n - out.length));
    }
    return shuffle(out);
  }

  // מצב המסע כולו.
  // jst = { done: {id: ts}, review: {id: true}, examPassed: bool }  (נשמר באפליקציה)
  // מחזיר: status לכל תחנה (done / weak / current / locked), current, ו-newlyDone — תחנות שהושלמו עכשיו
  function evaluate(questions, progress, jst, S, now = Date.now()) {
    const done = Object.assign({}, jst.done || {});
    const status = {}, info = {};
    const newlyDone = [];
    let current = null;
    for (const st of STATIONS) {
      let ok = false;
      if (st.kind === 'learn') {
        const li = learnInfo(questions, progress, st, now);
        info[st.id] = li;
        ok = li.known >= li.goal;
      } else if (st.kind === 'review') {
        ok = !!(jst.review && jst.review[st.id]);
      } else {
        ok = S.passChance >= SUMMIT_CHANCE && !!jst.examPassed;
      }
      if (done[st.id]) {
        // תחנה שהושלמה נשארת פתוחה. אם הידע בה ירד מתחת ליעד — מסומנת "צריך חזרה"
        status[st.id] = st.kind === 'learn' && !ok ? 'weak' : 'done';
      } else if (current === null && ok) {
        done[st.id] = now; newlyDone.push(st.id);
        status[st.id] = 'done';
      } else if (current === null) {
        current = st.id; status[st.id] = 'current';
      } else {
        status[st.id] = 'locked';
      }
    }
    return { status, info, current, finished: current === null, done, newlyDone };
  }

  const api = { ZONES, STATIONS, BY_ID, KNOWN_BOX, REVIEW_PASS, SUMMIT_CHANCE, zoneOf, goalFor, reviewPass, pool, learnInfo, pickReview, evaluate };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.JOURNEY = api;
})(this);
