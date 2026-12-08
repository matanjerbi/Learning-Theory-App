const assert = require('assert');
const S = require('../www/srs.js');
const J = require('../www/journey.js');
global.window = {}; require('../www/questions.js'); const Q = window.QUESTIONS;
const now = Date.UTC(2026, 11, 8, 10);

// 30 תחנות, מספור רציף, 6 אזורים שמכסים הכול
assert.equal(J.STATIONS.length, 30);
J.STATIONS.forEach((s, i) => assert.equal(s.id, i + 1));
assert.equal(J.ZONES[0].from, 1); assert.equal(J.ZONES[J.ZONES.length - 1].to, 30);
// לכל שאלה יש תחנת לימוד, ולכל תחנת לימוד יש שאלות
for (const q of Q) assert(J.BY_ID[q.s] && J.BY_ID[q.s].kind === 'learn', 'question ' + q.id + ' station ' + q.s);
for (const st of J.STATIONS.filter(s => s.kind === 'learn')) assert(J.pool(Q, st).length >= 10, st.name);
// סבב לפי תחנה
const ses = S.pickSession(Q, {}, 8, { now, stations: [2] });
assert.equal(ses.length, 8); assert(ses.every(q => q.s === 2));

// התחלה: תחנה 1 נוכחית, השאר נעולות
const stats0 = S.stats(Q, {}, now);
let ev = J.evaluate(Q, {}, {}, stats0, now);
assert.equal(ev.current, 1); assert.equal(ev.status[2], 'locked'); assert.deepEqual(ev.newlyDone, []);

// יודעים מספיק בתחנה 1 -> היא מושלמת ו-2 נוכחית
const p = {};
const st1 = J.BY_ID[1];
const goal1 = J.learnInfo(Q, p, st1, now).goal;
J.pool(Q, st1).slice(0, goal1).forEach(q => p[q.id] = S.grade(null, true, now));
ev = J.evaluate(Q, p, {}, S.stats(Q, p, now), now);
assert.deepEqual(ev.newlyDone, [1]); assert.equal(ev.current, 2);

// התקדמות בתחנה נעולה לא מדלגת על התחנות שלפניה
J.pool(Q, J.BY_ID[3]).forEach(q => p[q.id] = S.grade(null, true, now));
ev = J.evaluate(Q, p, { done: { 1: now } }, S.stats(Q, p, now), now);
assert.equal(ev.current, 2); assert.equal(ev.status[3], 'locked');

// טעות בתחנה שהושלמה -> "צריך חזרה", אבל לא ננעלת
const q1 = J.pool(Q, st1)[0];
p[q1.id] = S.grade(p[q1.id], false, now);
ev = J.evaluate(Q, p, { done: { 1: now } }, S.stats(Q, p, now), now);
assert.equal(ev.status[1], 'weak'); assert.equal(ev.current, 2);

// כמה תחנות ברצף נפתחות יחד (2,3,4 ואז נעצרים בתחנת החזרה 5)
J.pool(Q, J.BY_ID[2]).forEach(q => p[q.id] = S.grade(null, true, now));
J.pool(Q, J.BY_ID[4]).forEach(q => p[q.id] = S.grade(null, true, now));
ev = J.evaluate(Q, p, { done: { 1: now } }, S.stats(Q, p, now), now);
assert.deepEqual(ev.newlyDone, [2, 3, 4]); assert.equal(ev.current, 5);
ev = J.evaluate(Q, p, { done: ev.done, review: { 5: true } }, S.stats(Q, p, now), now);
assert.equal(ev.current, 6);

// סבב חזרה: רק מהאזור, טעויות קודם, בלי כפילויות
const rv = J.pickReview(Q, p, J.BY_ID[5], 10, { now });
assert.equal(rv.length, 10); assert.equal(new Set(rv.map(q => q.id)).size, 10);
assert(rv.every(q => q.s >= 1 && q.s <= 4));
assert(rv.includes(q1), 'mistake comes first');
assert.equal(J.reviewPass(10), 8);

// פסגה: צריך גם סיכוי 70% וגם מבחן דמה שעבר
const all = {}; Q.forEach(q => all[q.id] = { b: 5, d: now + 9e9, s: 3, w: 0 });
const done29 = {}; const rev = {};
J.STATIONS.forEach(s => { if (s.id < 30) done29[s.id] = now; if (s.kind === 'review') rev[s.id] = true; });
const Sall = S.stats(Q, all, now);
assert(Sall.passChance >= 0.7);
ev = J.evaluate(Q, all, { done: done29, review: rev }, Sall, now);
assert.equal(ev.current, 30);
ev = J.evaluate(Q, all, { done: done29, review: rev, examPassed: true }, Sall, now);
assert(ev.finished); assert.deepEqual(ev.newlyDone, [30]);

console.log('journey tests passed');
