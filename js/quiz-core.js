/**
 * quiz-core.js — lógica pura de la aplicación (sin DOM, sin almacenamiento).
 *
 * Se carga como script clásico en el navegador (expone window.QuizCore) y como
 * CommonJS en Node (module.exports), de modo que las mismas funciones se prueban
 * con `node --test` sin necesidad de compilación ni dependencias.
 *
 * Responsabilidades:
 *   1. Filtrar el banco por ámbito (todo, curso, módulo o lección).
 *   2. Planificar una sesión sin repetir preguntas hasta agotar el ciclo.
 *   3. Registrar respuestas y calcular dominio por tema.
 *   4. Resumir el desempeño de una sesión.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.QuizCore = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  /** Estado inicial de progreso. `cycle` cuenta vueltas completas al banco. */
  function emptyProgress() {
    return {
      version: 1,
      cycle: 1,
      sessions: 0,
      questions: {}, // id -> { seen, correct, wrong, lastSeenAt, lastCycle }
      topics: {},    // topic -> { seen, correct, wrong }
      history: [],   // [{ at, total, correct, pct, ids }]
      updatedAt: null,
    };
  }

  /** Copia profunda suficiente para no mutar el estado original. */
  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  /** Devuelve el banco filtrado por ámbito: { type, id }. */
  function filterPool(questions, scope) {
    if (!scope || scope.type === "all") return questions.slice();
    if (scope.type === "course") return questions.filter((q) => q.course === scope.id);
    if (scope.type === "module") return questions.filter((q) => q.module === scope.id);
    if (scope.type === "lesson") return questions.filter((q) => q.lesson === scope.id);
    return questions.slice();
  }

  /** Preguntas del banco que todavía no se han visto en el ciclo actual. */
  function unseenInCycle(progress, pool) {
    const cycle = (progress && progress.cycle) || 1;
    const stats = (progress && progress.questions) || {};
    return pool.filter((q) => {
      const rec = stats[q.id];
      return !rec || (rec.lastCycle || 0) < cycle;
    });
  }

  /**
   * Planifica una sesión.
   *
   * Reglas:
   *  - Nunca repite una pregunta dentro de la misma sesión.
   *  - Prioriza las no vistas en el ciclo; si el ciclo se agotó, abre uno nuevo.
   *  - Si quedan menos preguntas nuevas que las pedidas, completa con las vistas
   *    hace más tiempo (la más antigua primero).
   *
   * @param {object} progress estado actual
   * @param {Array} pool banco ya filtrado
   * @param {number} count preguntas deseadas
   * @param {Function} rng generador [0,1) inyectable para pruebas
   * @returns {{ids: string[], cycle: number, startedNewCycle: boolean}}
   */
  function planSession(progress, pool, count, rng) {
    const random = typeof rng === "function" ? rng : Math.random;
    const p = progress || emptyProgress();
    const size = Math.max(0, Math.min(Number(count) || 0, pool.length));
    let cycle = p.cycle || 1;
    let startedNewCycle = false;

    let candidates = unseenInCycle(p, pool);

    // Ciclo agotado: se abre uno nuevo y se reutiliza todo el banco.
    if (candidates.length === 0 && pool.length > 0) {
      cycle += 1;
      startedNewCycle = true;
      candidates = pool.slice();
    }

    // Orden: precisión más baja primero (refuerza lo débil) y desempate aleatorio.
    const ranked = candidates.map((q) => {
      const rec = (p.questions || {})[q.id];
      const accuracy = rec && rec.seen ? rec.correct / rec.seen : -1;
      return { id: q.id, accuracy, tie: random() };
    });
    ranked.sort((a, b) => a.accuracy - b.accuracy || a.tie - b.tie);

    const ids = ranked.slice(0, size).map((r) => r.id);

    // Completa con las vistas hace más tiempo si el ciclo no alcanza.
    if (ids.length < size) {
      const taken = new Set(ids);
      const rest = pool
        .filter((q) => !taken.has(q.id))
        .map((q) => ({ id: q.id, at: ((p.questions || {})[q.id] || {}).lastSeenAt || 0 }))
        .sort((a, b) => a.at - b.at);
      for (const r of rest) {
        if (ids.length >= size) break;
        ids.push(r.id);
      }
    }

    return { ids, cycle, startedNewCycle };
  }

  /** Número de preguntas disponibles sin repetir en el ciclo actual. */
  function availableCount(progress, pool) {
    return unseenInCycle(progress || emptyProgress(), pool).length;
  }

  /** Registra una respuesta y devuelve un progreso nuevo (inmutable). */
  function applyAnswer(progress, question, correct, now) {
    const p = clone(progress || emptyProgress());
    const ts = now || Date.now();

    const rec = p.questions[question.id] || {
      seen: 0, correct: 0, wrong: 0, lastSeenAt: 0, lastCycle: 0,
    };
    rec.seen += 1;
    if (correct) rec.correct += 1;
    else rec.wrong += 1;
    rec.lastSeenAt = ts;
    rec.lastCycle = p.cycle;
    p.questions[question.id] = rec;

    const topic = question.topic || "General";
    const t = p.topics[topic] || { seen: 0, correct: 0, wrong: 0 };
    t.seen += 1;
    if (correct) t.correct += 1;
    else t.wrong += 1;
    p.topics[topic] = t;

    p.updatedAt = ts;
    return p;
  }

  /** Marca el inicio de una sesión (cuenta la sesión y fija el ciclo). */
  function startSession(progress, cycle) {
    const p = clone(progress || emptyProgress());
    p.cycle = cycle || p.cycle || 1;
    p.sessions = (p.sessions || 0) + 1;
    return p;
  }

  /** Umbral de dominio por tema. */
  function masteryStatus(stat) {
    if (!stat || !stat.seen) return "sin-datos";
    const pct = (stat.correct / stat.seen) * 100;
    if (stat.seen >= 3 && pct >= 80) return "dominado";
    if (pct >= 50) return "en-progreso";
    return "a-reforzar";
  }

  /** Resumen de una sesión: puntaje global y desglose por tema. */
  function summarize(answers, questionsById) {
    const total = answers.length;
    const correct = answers.filter((a) => a.correct).length;
    const byTopic = {};

    answers.forEach((a) => {
      const q = questionsById[a.id];
      const topic = (q && q.topic) || "General";
      if (!byTopic[topic]) byTopic[topic] = { topic, total: 0, correct: 0 };
      byTopic[topic].total += 1;
      if (a.correct) byTopic[topic].correct += 1;
    });

    const topics = Object.values(byTopic)
      .map((t) => ({
        ...t,
        pct: Math.round((t.correct / t.total) * 100),
        status: masteryStatus({ seen: t.total, correct: t.correct }),
      }))
      .sort((a, b) => b.pct - a.pct);

    return {
      total,
      correct,
      pct: total ? Math.round((correct / total) * 100) : 0,
      topics,
      strong: topics.filter((t) => t.pct >= 80),
      weak: topics.filter((t) => t.pct < 60),
    };
  }

  /** Precisión global del usuario (para cabecera y panel de progreso). */
  function globalStats(progress, questions) {
    const p = progress || emptyProgress();
    const recs = Object.values(p.questions || {});
    const seen = recs.reduce((s, r) => s + r.seen, 0);
    const correct = recs.reduce((s, r) => s + r.correct, 0);
    const answered = recs.length;
    return {
      sessions: p.sessions || 0,
      answered,
      pending: Math.max(0, (questions ? questions.length : answered) - answered),
      attempts: seen,
      correct,
      pct: seen ? Math.round((correct / seen) * 100) : 0,
      cycle: p.cycle || 1,
    };
  }

  return {
    emptyProgress,
    filterPool,
    unseenInCycle,
    planSession,
    availableCount,
    applyAnswer,
    startSession,
    masteryStatus,
    summarize,
    globalStats,
  };
});
