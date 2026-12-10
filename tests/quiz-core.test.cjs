/**
 * Pruebas de la lógica de selección y de progreso.
 * Ejecutar con: npm test   (node --test tests)
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const Core = require("../js/quiz-core.js");

/** Banco de prueba mínimo: 10 preguntas de dos cursos. */
const bank = [
  { id: "q1", course: "c1", module: "c1m1", lesson: "c1m1l1", topic: "BSS" },
  { id: "q2", course: "c1", module: "c1m1", lesson: "c1m1l1", topic: "BSS" },
  { id: "q3", course: "c1", module: "c1m2", lesson: "c1m2l1", topic: "eTOM" },
  { id: "q4", course: "c1", module: "c1m2", lesson: "c1m2l1", topic: "eTOM" },
  { id: "q5", course: "c1", module: "c1m2", lesson: "c1m2l2", topic: "SID" },
  { id: "q6", course: "c2", module: "c2m1", lesson: "c2m1l1", topic: "Charging" },
  { id: "q7", course: "c2", module: "c2m1", lesson: "c2m1l1", topic: "Charging" },
  { id: "q8", course: "c2", module: "c2m1", lesson: "c2m1l2", topic: "Billing" },
  { id: "q9", course: "c2", module: "c2m2", lesson: "c2m2l1", topic: "SID" },
  { id: "q10", course: "c2", module: "c2m2", lesson: "c2m2l1", topic: "TMF622" },
];

/** Generador determinista para que las pruebas no dependan del azar. */
function seeded(seed) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

test("filterPool filtra por curso, módulo y lección", () => {
  assert.equal(Core.filterPool(bank, { type: "all" }).length, 10);
  assert.equal(Core.filterPool(bank, { type: "course", id: "c1" }).length, 5);
  assert.equal(Core.filterPool(bank, { type: "module", id: "c1m2" }).length, 3);
  assert.equal(Core.filterPool(bank, { type: "lesson", id: "c2m1l1" }).length, 2);
});

test("planSession respeta la cantidad pedida y no repite", () => {
  const progress = Core.emptyProgress();
  const { ids } = Core.planSession(progress, bank, 6, seeded(1));
  assert.equal(ids.length, 6);
  assert.equal(new Set(ids).size, 6);
});

test("planSession prioriza preguntas nunca vistas", () => {
  let progress = Core.emptyProgress();
  // Se responde una pregunta: el resto sigue sin ver.
  progress = Core.applyAnswer(progress, bank[0], true, 1000);
  const { ids } = Core.planSession(progress, bank, 5, seeded(2));
  assert.ok(!ids.includes("q1"), "no debe repetir la ya vista si hay nuevas");
  assert.equal(ids.length, 5);
});

test("planSession completa con las vistas hace más tiempo si el ciclo no alcanza", () => {
  let progress = Core.emptyProgress();
  // Se ven 8 de 10.
  for (let i = 0; i < 8; i++) progress = Core.applyAnswer(progress, bank[i], true, 1000 + i);
  const { ids, startedNewCycle } = Core.planSession(progress, bank, 5, seeded(3));
  assert.equal(startedNewCycle, false);
  assert.equal(ids.length, 5);
  // Debe incluir las dos nuevas (q9, q10) y tres ya vistas.
  assert.ok(ids.includes("q9") && ids.includes("q10"));
});

test("al agotar el banco se abre un ciclo nuevo", () => {
  let progress = Core.emptyProgress();
  for (const q of bank) progress = Core.applyAnswer(progress, q, true, 1000);
  const { ids, cycle, startedNewCycle } = Core.planSession(progress, bank, 3, seeded(4));
  assert.equal(startedNewCycle, true);
  assert.equal(cycle, 2);
  assert.equal(ids.length, 3);
});

test("cantidad mayor que el banco devuelve todo el banco", () => {
  const progress = Core.emptyProgress();
  const { ids } = Core.planSession(progress, bank, 50, seeded(5));
  assert.equal(ids.length, bank.length);
  assert.equal(new Set(ids).size, bank.length);
});

test("applyAnswer actualiza pregunta y tema sin mutar el original", () => {
  const progress = Core.emptyProgress();
  const next = Core.applyAnswer(progress, bank[0], false, 1234);
  assert.equal(progress.questions.q1, undefined, "el original no debe mutar");
  assert.deepEqual(next.questions.q1, {
    seen: 1, correct: 0, wrong: 1, lastSeenAt: 1234, lastCycle: 1,
  });
  assert.deepEqual(next.topics.BSS, { seen: 1, correct: 0, wrong: 1 });
});

test("applyAnswer acumula aciertos y fallos", () => {
  let p = Core.emptyProgress();
  p = Core.applyAnswer(p, bank[0], true, 1);
  p = Core.applyAnswer(p, bank[0], true, 2);
  p = Core.applyAnswer(p, bank[0], false, 3);
  assert.equal(p.questions.q1.seen, 3);
  assert.equal(p.questions.q1.correct, 2);
  assert.equal(p.questions.q1.wrong, 1);
});

test("masteryStatus distingue dominado, en progreso y a reforzar", () => {
  assert.equal(Core.masteryStatus(null), "sin-datos");
  assert.equal(Core.masteryStatus({ seen: 5, correct: 4 }), "dominado");
  assert.equal(Core.masteryStatus({ seen: 2, correct: 2 }), "en-progreso");
  assert.equal(Core.masteryStatus({ seen: 4, correct: 1 }), "a-reforzar");
});

test("summarize calcula puntaje y desglose por tema", () => {
  const byId = Object.fromEntries(bank.map((q) => [q.id, q]));
  const answers = [
    { id: "q1", correct: true },
    { id: "q2", correct: false },
    { id: "q6", correct: true },
  ];
  const s = Core.summarize(answers, byId);
  assert.equal(s.total, 3);
  assert.equal(s.correct, 2);
  assert.equal(s.pct, 67);
  const bss = s.topics.find((t) => t.topic === "BSS");
  assert.equal(bss.total, 2);
  assert.equal(bss.correct, 1);
  assert.equal(bss.pct, 50);
});

test("globalStats cuenta respondidas, pendientes y precisión", () => {
  let p = Core.emptyProgress();
  p = Core.applyAnswer(p, bank[0], true, 1);
  p = Core.applyAnswer(p, bank[1], false, 2);
  const g = Core.globalStats(p, bank);
  assert.equal(g.answered, 2);
  assert.equal(g.pending, 8);
  assert.equal(g.attempts, 2);
  assert.equal(g.pct, 50);
});

test("availableCount baja a medida que se responden preguntas del ciclo", () => {
  const p0 = Core.emptyProgress();
  assert.equal(Core.availableCount(p0, bank), 10);
  let p = Core.emptyProgress();
  p = Core.applyAnswer(p, bank[0], true, 1);
  assert.equal(Core.availableCount(p, bank), 9);
});
