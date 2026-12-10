/**
 * app.js — controlador de la interfaz.
 *
 * Responsabilidades:
 *   - Enrutar por hash (#/cursos, #/leccion/:id, #/quiz...).
 *   - Pintar las vistas a partir de ACADEMY (js/data.js).
 *   - Persistir el progreso en localStorage y reanudarlo.
 *
 * La lógica de selección y de progreso vive en js/quiz-core.js y está probada
 * con `npm test`. Aquí solo se orquesta.
 */
(function () {
  "use strict";

  const DATA = window.ACADEMY;
  const Core = window.QuizCore;
  const STORE_KEY = "tmf-academy:progress:v1";

  /* ---------- índices ---------- */
  const questions = DATA.questions;
  const qById = {};
  questions.forEach((q) => { qById[q.id] = q; });

  const courses = DATA.courses;
  const courseById = {};
  const moduleById = {};
  const lessonById = {};

  courses.forEach((c) => {
    courseById[c.id] = c;
    c.modules.forEach((m) => {
      moduleById[m.id] = Object.assign({}, m, { courseId: c.id });
      m.lessons.forEach((l) => {
        lessonById[l.id] = Object.assign({}, l, { courseId: c.id, moduleId: m.id });
      });
    });
  });

  function questionsOf(predicate) {
    return questions.filter(predicate);
  }

  /* ---------- estado ---------- */
  const state = {
    route: "inicio",
    params: [],
    progress: loadProgress(),
    session: null,
    lastSummary: null,
    setup: { scope: { type: "all" }, count: 10 },
  };

  /* ---------- almacenamiento ---------- */
  function loadProgress() {
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (!raw) return Core.emptyProgress();
      const saved = JSON.parse(raw);
      return Object.assign(Core.emptyProgress(), saved);
    } catch (err) {
      console.warn("Progreso ilegible, se reinicia:", err);
      return Core.emptyProgress();
    }
  }

  function saveProgress() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(state.progress));
    } catch (err) {
      console.warn("No se pudo guardar el progreso:", err);
    }
  }

  /* ---------- utilidades ---------- */
  const esc = (s) =>
    String(s == null ? "" : s).replace(/[&<>"]/g, (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])
    );

  const courseColor = (id) => {
    const map = { c1: "var(--c1)", c2: "var(--c2)", c3: "var(--c3)", c4: "var(--c4)" };
    return map[id] || "var(--primary)";
  };

  const LETTERS = ["A", "B", "C", "D"];

  function parseScope(str) {
    if (!str || str === "all") return { type: "all" };
    const [type, id] = str.split(":");
    return { type, id };
  }

  function scopeLabel(scope) {
    if (scope.type === "all") return "Todo el banco";
    if (scope.type === "course") return courseById[scope.id] ? courseById[scope.id].title : "Curso";
    if (scope.type === "module") return moduleById[scope.id] ? moduleById[scope.id].title : "Módulo";
    if (scope.type === "lesson") return lessonById[scope.id] ? lessonById[scope.id].title : "Lección";
    if (scope.type === "retry") return "Repaso de falladas";
    return "Ámbito";
  }

  function scopePool(scope) {
    return Core.filterPool(questions, scope);
  }

  function shuffle(list) {
    const a = list.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function fmtDate(ts) {
    try {
      return new Date(ts).toLocaleString("es", {
        day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit",
      });
    } catch (e) {
      return "—";
    }
  }

  /* ---------- router ---------- */
  function parseHash() {
    const raw = location.hash.replace(/^#\/?/, "");
    const parts = raw.split("/").filter(Boolean);
    return { route: parts[0] || "inicio", params: parts.slice(1) };
  }

  function go(hash) {
    if (location.hash === hash) render();
    else location.hash = hash;
  }

  function render(opts) {
    const { route, params } = parseHash();
    state.route = route;
    state.params = params;

    const views = {
      inicio: viewHome,
      cursos: viewCourses,
      curso: viewCourse,
      leccion: viewLesson,
      practicar: viewSetup,
      quiz: viewQuiz,
      resumen: viewSummary,
      progreso: viewProgress,
    };

    const view = views[route] || viewHome;
    const app = document.getElementById("app");
    app.innerHTML = view(params);

    if (!opts || opts.scroll !== false) window.scrollTo({ top: 0, behavior: "instant" });
    markNav(route);
    updateTopStat();
  }

  function markNav(route) {
    document.querySelectorAll("[data-nav]").forEach((a) => {
      const key = a.getAttribute("data-nav");
      const active =
        key === route ||
        (key === "cursos" && (route === "curso" || route === "leccion")) ||
        (key === "practicar" && (route === "quiz" || route === "resumen"));
      a.classList.toggle("on", active);
    });
  }

  function updateTopStat() {
    const g = Core.globalStats(state.progress, questions);
    const el = document.getElementById("topPct");
    if (el) el.textContent = g.attempts ? g.pct + "%" : "—";
  }

  /* ============================================================
     VISTA · INICIO
     ============================================================ */
  function viewHome() {
    const g = Core.globalStats(state.progress, questions);
    const totalLessons = Object.keys(lessonById).length;

    return `
      <section class="hero">
        <div class="wrap">
          <div class="kicker">Entrenamiento · BSS / OSS · TM Forum</div>
          <h1>Domina el mapa <em>Tecnotree</em>, una pregunta a la vez.</h1>
          <p class="lead">Cuatro cursos, 35 lecciones y ${questions.length} preguntas extraídas del
          proyecto <b>tecnotree-architecture-console</b>. Cada respuesta se explica y cita el archivo
          del que sale. Sin repetir hasta agotar el banco.</p>
          <div class="hero-actions">
            <a class="btn btn-primary" href="#/practicar">Empezar una sesión</a>
            <a class="btn" href="#/cursos">Explorar los cursos</a>
          </div>
          <div class="hero-stats">
            <div><b>${courses.length}</b><span>cursos</span></div>
            <div><b>${totalLessons}</b><span>lecciones</span></div>
            <div><b>${questions.length}</b><span>preguntas</span></div>
            <div><b>${g.attempts ? g.pct + "%" : "—"}</b><span>tu precisión</span></div>
          </div>
        </div>
      </section>

      <section class="section">
        <div class="wrap">
          <div class="section-head">
            <div>
              <h2>Cursos</h2>
              <p>De los fundamentos al diseño de integración. Cada lección termina con práctica.</p>
            </div>
            <a class="more" href="#/cursos">Ver todos →</a>
          </div>
          <div class="courses">
            ${courses.map(courseCard).join("")}
          </div>
        </div>
      </section>

      <section class="section" style="background:#fff;border-top:1px solid var(--line)">
        <div class="wrap">
          <div class="section-head"><div><h2>Cómo funciona</h2><p>Tres pasos, sin registro.</p></div></div>
          <div class="courses" style="grid-template-columns:repeat(3,minmax(0,1fr))">
            <div class="course" style="--cc:var(--c1)">
              <h3 style="font-size:17px">1 · Elige el ámbito</h3>
              <p>Todo el banco, un curso o una lección concreta. Después decides cuántas preguntas responder.</p>
            </div>
            <div class="course" style="--cc:var(--c2)">
              <h3 style="font-size:17px">2 · Responde y aprende</h3>
              <p>Cada respuesta trae explicación y la ruta del archivo de donde sale el dato.</p>
            </div>
            <div class="course" style="--cc:var(--c3)">
              <h3 style="font-size:17px">3 · Vuelve sin repetir</h3>
              <p>Tu progreso se guarda en el navegador. Las preguntas ya vistas no reaparecen hasta agotar el banco.</p>
            </div>
          </div>
          <div class="note info" style="margin-top:22px">
            <span class="i">i</span>
            <div><b>Fuente única.</b> Todo el contenido proviene de
            <code>github.com/MrCastilloF/tecnotree-architecture-console</code> (commit dab1cf9).
            Si un tema no está en ese repositorio, no aparece aquí.</div>
          </div>
        </div>
      </section>`;
  }

  function courseCard(c) {
    const qs = questionsOf((q) => q.course === c.id);
    const seen = qs.filter((q) => state.progress.questions[q.id]).length;
    const lessons = c.modules.reduce((n, m) => n + m.lessons.length, 0);
    return `
      <a class="course" href="#/curso/${c.id}" style="--cc:${courseColor(c.id)}">
        <div class="top">
          <span class="code">CURSO ${c.code}</span>
          <span class="level">${esc(c.level)}</span>
        </div>
        <h3>${esc(c.title)}</h3>
        <p>${esc(c.summary)}</p>
        <div class="meta">
          <span><b>${lessons}</b> lecciones</span>
          <span><b>${qs.length}</b> preguntas</span>
          <span><b>${seen}</b> vistas</span>
        </div>
      </a>`;
  }

  /* ============================================================
     VISTA · CURSOS
     ============================================================ */
  function viewCourses() {
    return `
      <div class="wrap" style="padding-top:34px">
        <div class="crumbs"><a href="#/inicio">Inicio</a><span class="sep">/</span><span>Cursos</span></div>
        <div class="section-head">
          <div><h2>Plan de estudio</h2><p>${courses.length} cursos · progresión de base a avanzado.</p></div>
        </div>
        ${courses
          .map(
            (c, i) => `
          <div style="margin-bottom:26px">
            <div style="display:flex;align-items:center;gap:10px;margin-bottom:10px">
              <span style="width:10px;height:10px;border-radius:50%;background:${courseColor(c.id)}"></span>
              <b style="font:600 15px var(--sans)">${esc(c.title)}</b>
              <span style="font:11px var(--mono);color:var(--muted)">${i + 1} de ${courses.length}</span>
            </div>
            <a class="course" href="#/curso/${c.id}" style="--cc:${courseColor(c.id)}">
              <div class="top"><span class="code">CURSO ${c.code}</span><span class="level">${esc(c.level)}</span></div>
              <h3>${esc(c.title)}</h3>
              <p>${esc(c.summary)}</p>
              <div class="meta">
                <span><b>${c.modules.length}</b> módulos</span>
                <span><b>${c.modules.reduce((n, m) => n + m.lessons.length, 0)}</b> lecciones</span>
                <span><b>${questionsOf((q) => q.course === c.id).length}</b> preguntas</span>
              </div>
            </a>
          </div>`
          )
          .join("")}
      </div>`;
  }

  /* ============================================================
     VISTA · CURSO
     ============================================================ */
  function viewCourse(params) {
    const c = courseById[params[0]];
    if (!c) return notFound("Curso no encontrado");

    return `
      <div class="wrap" style="padding-top:34px">
        <div class="crumbs">
          <a href="#/inicio">Inicio</a><span class="sep">/</span>
          <a href="#/cursos">Cursos</a><span class="sep">/</span>
          <span>${esc(c.title)}</span>
        </div>
        <div class="section-head">
          <div>
            <h2>${esc(c.title)}</h2>
            <p>${esc(c.summary)}</p>
          </div>
          <a class="btn btn-sm" href="#/practicar" data-scope="course:${c.id}">Practicar este curso</a>
        </div>
        ${c.modules
          .map(
            (m) => `
          <div class="module">
            <header>
              <div>
                <h3>${esc(m.title)}</h3>
                <p>${esc(m.summary)}</p>
              </div>
              <span class="count">${m.lessons.length} lecciones</span>
            </header>
            ${m.lessons.map(lessonRow).join("")}
          </div>`
          )
          .join("")}
      </div>`;
  }

  function lessonRow(l) {
    const total = questionsOf((q) => q.lesson === l.id).length;
    const seen = questionsOf((q) => q.lesson === l.id && state.progress.questions[q.id]).length;
    const done = seen === total && total > 0;
    return `
      <a class="lesson ${done ? "done" : ""}" href="#/leccion/${l.id}">
        <span class="ico">${done ? "✓" : total}</span>
        <span><b>${esc(l.title)}</b><small>${l.minutes} min · ${seen}/${total} preguntas vistas</small></span>
        <span class="go">Abrir →</span>
      </a>`;
  }

  /* ============================================================
     VISTA · LECCIÓN
     ============================================================ */
  function viewLesson(params) {
    const l = lessonById[params[0]];
    if (!l) return notFound("Lección no encontrada");
    const c = courseById[l.courseId];
    const total = questionsOf((q) => q.lesson === l.id).length;

    return `
      <div class="wrap" style="padding-top:34px">
        <div class="crumbs">
          <a href="#/inicio">Inicio</a><span class="sep">/</span>
          <a href="#/curso/${c.id}">${esc(c.title)}</a><span class="sep">/</span>
          <span>${esc(l.title)}</span>
        </div>
        <article class="reader narrow">
          <div class="eyebrow">Lección · ${l.minutes} min</div>
          <h1>${esc(l.title)}</h1>
          <p class="intro">${esc(l.intro)}</p>
          <ul class="points">
            ${l.points.map((p) => `<li>${esc(p)}</li>`).join("")}
          </ul>
          <div class="source-note">Fuente en el proyecto: <b>${esc(l.source)}</b></div>
          <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:22px">
            <a class="btn btn-primary" href="#/practicar" data-scope="lesson:${l.id}">
              Practicar esta lección (${total})
            </a>
            <a class="btn" href="#/curso/${c.id}">Volver al curso</a>
          </div>
        </article>
      </div>`;
  }

  /* ============================================================
     VISTA · CONFIGURACIÓN DE SESIÓN
     ============================================================ */
  function viewSetup() {
    const scope = state.setup.scope;
    const pool = scopePool(scope);
    const available = Core.availableCount(state.progress, pool);
    const cycleExhausted = available === 0;

    const countOptions = [5, 10, 15, 20].filter((n) => n < pool.length);
    const selected = Math.min(state.setup.count, pool.length);

    return `
      <div class="wrap" style="padding-top:34px">
        <div class="crumbs"><a href="#/inicio">Inicio</a><span class="sep">/</span><span>Practicar</span></div>

        <div class="setup-card narrow">
          <h2>Configura tu sesión</h2>
          <p class="sub">Elige el ámbito y cuántas preguntas quieres responder. No se repite ninguna dentro de la sesión.</p>

          <div class="field-label">Ámbito</div>
          <div class="scope-grid">
            <button class="scope ${scope.type === "all" ? "on" : ""}" data-act="scope" data-scope="all">
              <b>Todo el banco</b><span>${questions.length} preguntas</span>
            </button>
            ${courses
              .map(
                (c) => `
              <button class="scope ${scope.type === "course" && scope.id === c.id ? "on" : ""}"
                      data-act="scope" data-scope="course:${c.id}">
                <b>${esc(c.title)}</b><span>${questionsOf((q) => q.course === c.id).length} preguntas</span>
              </button>`
              )
              .join("")}
          </div>

          ${
            scope.type === "lesson"
              ? `<div class="note info"><span class="i">i</span><div>Ámbito fijado: <b>${esc(
                  scopeLabel(scope)
                )}</b> · <a href="#/practicar" data-act="scope" data-scope="all">quitar</a></div></div>`
              : ""
          }
          ${
            scope.type === "module"
              ? `<div class="note info"><span class="i">i</span><div>Ámbito fijado: <b>${esc(
                  scopeLabel(scope)
                )}</b> · <a href="#/practicar" data-act="scope" data-scope="all">quitar</a></div></div>`
              : ""
          }

          <div class="field-label">Cantidad de preguntas</div>
          <div class="counts">
            ${countOptions
              .map(
                (n) => `<button class="count ${selected === n && n !== pool.length ? "on" : ""}" data-act="count" data-n="${n}">
                  ${n}<small>preguntas</small></button>`
              )
              .join("")}
            <button class="count ${selected === pool.length ? "on" : ""}"
                    data-act="count" data-n="${pool.length}" aria-label="Todas las preguntas">
              ${pool.length}<small>todas</small></button>
          </div>

          <div class="note ${cycleExhausted ? "" : "info"}">
            <span class="i">${cycleExhausted ? "!" : "i"}</span>
            <div>
              ${
                cycleExhausted
                  ? `<b>Ya viste todas las preguntas de este ámbito.</b> Al empezar se abrirá un ciclo nuevo y volverán a aparecer, priorizando las que peor llevas.`
                  : `<b>${available}</b> preguntas sin ver en este ciclo. La sesión usará primero esas y, si no alcanzan, completará con las vistas hace más tiempo.`
              }
            </div>
          </div>

          <div class="setup-foot">
            <span class="hint">Tu progreso se guarda en este navegador. Puedes cerrar y volver cuando quieras.</span>
            <button class="btn btn-primary" data-act="start">Empezar ${selected} preguntas</button>
          </div>
        </div>
      </div>`;
  }

  /* ============================================================
     VISTA · QUIZ
     ============================================================ */
  function viewQuiz() {
    const s = state.session;
    if (!s || !s.ids.length) {
      return notFound("No hay una sesión activa", "Empieza una nueva desde Practicar.");
    }
    const q = qById[s.ids[s.idx]];
    const answered = s.answered;
    const picked = s.picked;
    const pctDone = Math.round(((s.idx + (answered ? 1 : 0)) / s.ids.length) * 100);

    return `
      <div class="wrap narrow" style="padding-top:30px">
        <div class="quiz-head">
          <span class="chip topic">${esc(q.topic)}</span>
          <div class="progress"><div class="bar"><i style="width:${pctDone}%"></i></div></div>
          <span class="counter">${s.idx + 1} / ${s.ids.length}</span>
        </div>

        <div class="qcard">
          <div class="qtopic">
            <span class="chip">${esc(courseById[q.course] ? courseById[q.course].title : "Curso")}</span>
            <span class="chip">Dificultad ${q.level}/3</span>
          </div>
          <h2>${esc(q.prompt)}</h2>

          <div class="options" role="group" aria-label="Opciones de respuesta">
            ${q.options
              .map((opt, i) => {
                let cls = "opt";
                if (answered) {
                  if (i === q.answer) cls += " correct";
                  else if (i === picked) cls += " wrong";
                  else cls += " dim";
                }
                return `<button class="${cls}" data-act="answer" data-opt="${i}" ${answered ? "disabled" : ""}>
                  <span class="letter">${LETTERS[i]}</span>
                  <span>${esc(opt)}</span>
                  <span class="mark">${answered && i === q.answer ? "✓" : answered && i === picked ? "✕" : ""}</span>
                </button>`;
              })
              .join("")}
          </div>

          ${
            answered
              ? `<div class="feedback ${picked === q.answer ? "ok" : "bad"}" aria-live="polite">
                  <div class="fb-title">${picked === q.answer ? "✓ Correcto" : "✕ No exactamente"}</div>
                  <p>${esc(q.why)}</p>
                  <div class="src"><b>Fuente:</b> ${esc(q.src)}</div>
                </div>`
              : ""
          }

          <div class="quiz-foot">
            <span class="kb">${answered ? "<kbd>Enter</kbd> para continuar" : "<kbd>1</kbd>–<kbd>4</kbd> para responder"}</span>
            ${
              answered
                ? `<button class="btn btn-primary" data-act="next">
                    ${s.idx + 1 === s.ids.length ? "Ver resultados" : "Siguiente pregunta →"}
                  </button>`
                : `<button class="btn" disabled>Selecciona una opción</button>`
            }
          </div>
        </div>

        <div style="display:flex;justify-content:space-between;margin-top:14px;font:11px var(--mono);color:var(--muted)">
          <a href="#/practicar" data-act="abandon">← Abandonar sesión</a>
          <span>${esc(scopeLabel(s.scope))}</span>
        </div>
      </div>`;
  }

  /* ============================================================
     VISTA · RESUMEN
     ============================================================ */
  function viewSummary() {
    const data = state.lastSummary;
    if (!data) return notFound("Todavía no hay resultados", "Completa una sesión para ver tu resumen.");

    const { summary, answers } = data;
    const circ = 2 * Math.PI * 78;
    const dash = (circ * summary.pct) / 100;

    const strong = summary.topics.filter((t) => t.pct >= 80);
    const weak = summary.topics.filter((t) => t.pct < 60);

    const wrong = answers
      .filter((a) => !a.correct)
      .map((a) => qById[a.id])
      .filter(Boolean);

    return `
      <div class="wrap narrow" style="padding-top:34px">
        <div class="crumbs"><a href="#/inicio">Inicio</a><span class="sep">/</span><span>Resultados</span></div>

        <div class="score-hero">
          <div class="ring">
            <svg width="180" height="180" viewBox="0 0 180 180" aria-hidden="true">
              <circle cx="90" cy="90" r="78" fill="none" stroke="#e9edf4" stroke-width="14"/>
              <circle cx="90" cy="90" r="78" fill="none" stroke="url(#g1)" stroke-width="14"
                      stroke-linecap="round" stroke-dasharray="${dash} ${circ}"/>
              <defs><linearGradient id="g1" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stop-color="#4f46e5"/><stop offset="1" stop-color="#0ea5e9"/>
              </linearGradient></defs>
            </svg>
            <div class="val"><div><b>${summary.pct}%</b><span>aciertos</span></div></div>
          </div>
          <div>
            <h2>${summary.correct} de ${summary.total} correctas</h2>
            <p>${summary.pct >= 80 ? "Sesión sólida. El siguiente paso es subir dificultad o cambiar de ámbito." : summary.pct >= 50 ? "Base razonable: conviene repasar los temas con barra ámbar o roja." : "Toca reforzar. Repite las falladas y vuelve a la lección antes de la siguiente sesión."}</p>
            <div class="tags">
              ${strong.map((t) => `<span class="chip" style="border-color:#bfe3d5;background:#eefaf5;color:#047857">${esc(t.topic)} ${t.pct}%</span>`).join("")}
              ${weak.map((t) => `<span class="chip" style="border-color:#f3c3cf;background:#fdf0f3;color:#be123c">${esc(t.topic)} ${t.pct}%</span>`).join("")}
            </div>
          </div>
        </div>

        <div class="section-head" style="margin-top:34px;margin-bottom:6px">
          <div><h2 style="font-size:22px">Por tema</h2><p>Dónde estás fuerte y dónde conviene volver.</p></div>
        </div>
        <div class="topic-grid">
          ${summary.topics
            .map(
              (t) => `
            <div class="topic-row">
              <div class="t"><b>${esc(t.topic)}</b><span>${t.correct}/${t.total} · ${t.pct}%</span></div>
              <div class="bar"><i class="${t.pct >= 80 ? "ok" : t.pct >= 50 ? "mid" : "low"}" style="width:${t.pct}%"></i></div>
            </div>`
            )
            .join("")}
        </div>

        ${
          wrong.length
            ? `<div class="review">
                <h3>Para repasar (${wrong.length})</h3>
                ${wrong
                  .map(
                    (q) => `
                  <div class="review-item">
                    <div class="q">${esc(q.prompt)}</div>
                    <div class="a"><b>Correcta:</b> ${esc(q.options[q.answer])}</div>
                    <div class="src">${esc(q.src)}</div>
                  </div>`
                  )
                  .join("")}
              </div>`
            : `<div class="note info" style="margin-top:22px"><span class="i">★</span><div>Sesión perfecta: no hay nada que repasar.</div></div>`
        }

        <div style="display:flex;gap:10px;flex-wrap:wrap;margin:26px 0 10px">
          <a class="btn btn-primary" href="#/practicar">Nueva sesión</a>
          ${wrong.length ? `<button class="btn" data-act="retry-wrong">Repetir las ${wrong.length} falladas</button>` : ""}
          <a class="btn btn-ghost" href="#/progreso">Ver mi progreso</a>
        </div>
      </div>`;
  }

  /* ============================================================
     VISTA · PROGRESO
     ============================================================ */
  function viewProgress() {
    const g = Core.globalStats(state.progress, questions);
    const topics = Object.entries(state.progress.topics || {})
      .map(([topic, stat]) => ({ topic, stat, status: Core.masteryStatus(stat), pct: Math.round((stat.correct / stat.seen) * 100) }))
      .sort((a, b) => b.stat.seen - a.stat.seen || a.pct - b.pct);

    const mastered = topics.filter((t) => t.status === "dominado").length;
    const weak = topics.filter((t) => t.status === "a-reforzar").length;
    const history = state.progress.history || [];

    return `
      <div class="wrap" style="padding-top:34px">
        <div class="crumbs"><a href="#/inicio">Inicio</a><span class="sep">/</span><span>Progreso</span></div>
        <div class="section-head">
          <div><h2>Tu progreso</h2><p>Guardado en este navegador. Ciclo actual: ${g.cycle}.</p></div>
          <button class="btn btn-sm" data-act="reset">Reiniciar progreso</button>
        </div>

        <div class="stat-grid">
          <div class="stat"><b>${g.pct}%</b><span>Precisión</span><small>${g.correct} de ${g.attempts} intentos</small></div>
          <div class="stat"><b>${g.answered}</b><span>Respondidas</span><small>de ${questions.length} del banco</small></div>
          <div class="stat"><b>${mastered}</b><span>Temas dominados</span><small>≥80% con 3+ intentos</small></div>
          <div class="stat"><b>${g.sessions}</b><span>Sesiones</span><small>${weak} temas por reforzar</small></div>
        </div>

        <div class="section-head" style="margin-top:34px;margin-bottom:6px">
          <div><h2 style="font-size:22px">Temas</h2><p>Solo aparecen los que ya has practicado.</p></div>
        </div>
        ${
          topics.length
            ? `<div class="topic-grid">
                ${topics
                  .map(
                    (t) => `
                  <div class="topic-row">
                    <div class="t"><b>${esc(t.topic)}</b><span>${t.stat.correct}/${t.stat.seen} · ${t.pct}%</span></div>
                    <div class="bar"><i class="${t.status === "dominado" ? "ok" : t.status === "en-progreso" ? "mid" : "low"}" style="width:${t.pct}%"></i></div>
                    <div style="font:10.5px var(--mono);color:var(--muted);margin-top:6px">${t.status === "dominado" ? "Dominado" : t.status === "en-progreso" ? "En progreso" : "A reforzar"}</div>
                  </div>`
                  )
                  .join("")}
              </div>`
            : `<div class="empty"><b>Aún no hay datos</b>Completa una sesión para ver tu dominio por tema.</div>`
        }

        <div class="section-head" style="margin-top:34px;margin-bottom:6px">
          <div><h2 style="font-size:22px">Historial</h2><p>Últimas 20 sesiones.</p></div>
        </div>
        ${
          history.length
            ? `<div style="background:#fff;border:1px solid var(--line);border-radius:14px;overflow:hidden">
                <table class="history">
                  <thead><tr><th>Fecha</th><th>Sesión</th><th>Aciertos</th><th>Puntaje</th></tr></thead>
                  <tbody>
                    ${history
                      .map(
                        (h) => `<tr>
                          <td>${fmtDate(h.at)}</td>
                          <td>${h.total} preguntas</td>
                          <td>${h.correct}/${h.total}</td>
                          <td class="pct ${h.pct >= 80 ? "good" : h.pct >= 50 ? "mid" : "bad"}">${h.pct}%</td>
                        </tr>`
                      )
                      .join("")}
                  </tbody>
                </table>
              </div>`
            : `<div class="empty"><b>Sin sesiones todavía</b>Cuando termines una, aparecerá aquí.</div>`
        }

        <div class="note" style="margin-top:22px">
          <span class="i">!</span>
          <div><b>El progreso vive en este navegador.</b> Si borras los datos del sitio o usas otro equipo,
          empezarás de cero. No hay cuentas ni servidor.</div>
        </div>
      </div>`;
  }

  function notFound(title, hint) {
    return `
      <div class="wrap narrow" style="padding-top:60px">
        <div class="empty">
          <b>${esc(title)}</b>
          ${esc(hint || "Vuelve al inicio para continuar.")}
          <div style="margin-top:18px"><a class="btn btn-primary" href="#/inicio">Ir al inicio</a></div>
        </div>
      </div>`;
  }

  /* ============================================================
     ACCIONES
     ============================================================ */
  function startSession() {
    const scope = state.setup.scope;
    const pool = scopePool(scope);
    const count = Math.min(state.setup.count, pool.length);
    if (!pool.length) return;

    const plan = Core.planSession(state.progress, pool, count);
    if (!plan.ids.length) return;

    state.progress = Core.startSession(state.progress, plan.cycle);
    saveProgress();

    state.session = {
      ids: plan.ids,
      idx: 0,
      answers: [],
      answered: false,
      picked: null,
      scope,
    };
    state.lastSummary = null;
    go("#/quiz");
  }

  function startCustomSession(ids) {
    state.session = {
      ids: shuffle(ids),
      idx: 0,
      answers: [],
      answered: false,
      picked: null,
      scope: { type: "retry" },
    };
    state.lastSummary = null;
    go("#/quiz");
  }

  function answerQuestion(optIndex) {
    const s = state.session;
    if (!s || s.answered) return;
    const q = qById[s.ids[s.idx]];
    if (!q) return;

    s.answered = true;
    s.picked = optIndex;

    const correct = optIndex === q.answer;
    s.answers.push({ id: q.id, correct, picked: optIndex });

    state.progress = Core.applyAnswer(state.progress, q, correct, Date.now());
    saveProgress();
    render({ scroll: false });
  }

  function nextQuestion() {
    const s = state.session;
    if (!s || !s.answered) return;

    if (s.idx + 1 < s.ids.length) {
      s.idx += 1;
      s.answered = false;
      s.picked = null;
      render();
      return;
    }

    const summary = Core.summarize(s.answers, qById);
    state.progress.history = state.progress.history || [];
    state.progress.history.unshift({
      at: Date.now(),
      total: summary.total,
      correct: summary.correct,
      pct: summary.pct,
      ids: s.ids.slice(),
    });
    state.progress.history = state.progress.history.slice(0, 20);
    saveProgress();

    state.lastSummary = { summary, answers: s.answers.slice() };
    state.session = null;
    go("#/resumen");
  }

  /* ---------- delegación de eventos ---------- */
  document.addEventListener("click", function (e) {
    const target = e.target.closest("[data-act]");
    if (!target) return;

    const act = target.getAttribute("data-act");

    if (act === "scope") {
      e.preventDefault();
      state.setup.scope = parseScope(target.getAttribute("data-scope"));
      render({ scroll: false });
      return;
    }

    if (act === "count") {
      const n = Number(target.getAttribute("data-n"));
      state.setup.count = n;
      render({ scroll: false });
      return;
    }

    if (act === "start") {
      startSession();
      return;
    }

    if (act === "answer") {
      answerQuestion(Number(target.getAttribute("data-opt")));
      return;
    }

    if (act === "next") {
      nextQuestion();
      return;
    }

    if (act === "retry-wrong") {
      const wrong = (state.lastSummary ? state.lastSummary.answers : [])
        .filter((a) => !a.correct)
        .map((a) => a.id);
      if (wrong.length) startCustomSession(wrong);
      return;
    }

    if (act === "abandon") {
      if (window.confirm("¿Abandonar la sesión? Las respuestas dadas ya están guardadas.")) {
        state.session = null;
        go("#/practicar");
      }
      return;
    }

    if (act === "reset") {
      if (window.confirm("Se borrará todo tu progreso en este navegador. ¿Continuar?")) {
        localStorage.removeItem(STORE_KEY);
        state.progress = Core.emptyProgress();
        state.lastSummary = null;
        state.session = null;
        render();
      }
      return;
    }
  });

  /* Los botones con data-scope en curso/lección también fijan el ámbito. */
  document.addEventListener("click", function (e) {
    const link = e.target.closest("a[data-scope]");
    if (!link) return;
    state.setup.scope = parseScope(link.getAttribute("data-scope"));
  });

  /* ---------- teclado ---------- */
  document.addEventListener("keydown", function (e) {
    if (state.route !== "quiz" || !state.session) return;
    if (e.target.matches("input, textarea")) return;

    if (/^[1-4]$/.test(e.key)) {
      const i = Number(e.key) - 1;
      if (!state.session.answered) answerQuestion(i);
      return;
    }
    if (e.key === "Enter" && state.session.answered) {
      e.preventDefault();
      nextQuestion();
    }
  });

  /* ---------- arranque ---------- */
  window.addEventListener("hashchange", function () { render(); });
  if (!location.hash) location.replace("#/inicio");
  render();
})();
