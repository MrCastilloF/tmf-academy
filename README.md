# TMF Academy

Aplicación web de entrenamiento y evaluación sobre el proyecto
[**tecnotree-architecture-console**](https://github.com/MrCastilloF/tecnotree-architecture-console):
BSS/OSS, TM Forum, Open APIs, modelo SID y los flujos de integración de Tecnotree.

**Demo:** <https://mrcastillof.github.io/tmf-academy/>

Formato tipo curso: **4 cursos · 12 módulos · 35 lecciones · 151 preguntas**.
Cada respuesta se explica y cita el archivo del repositorio del que sale.

> **Sin dependencias, sin backend, sin build.** HTML, CSS y JavaScript estándar.
> El progreso se guarda en `localStorage`.

---

## 1. Qué hace

| Requisito | Cómo se resuelve |
|---|---|
| Cursos, módulos y lecciones | 4 cursos con progresión Base → Intermedio → Avanzado; cada lección tiene explicación y práctica |
| Elegir cantidad | Pantalla de configuración: ámbito (todo, curso o lección) y 5/10/15/20/todas |
| Sin repetición | Selección por ciclos: no repite dentro de la sesión ni entre sesiones hasta agotar el banco |
| Feedback inmediato | Acierto/error, explicación y **fuente** (`index.html → SCENARIOS[alta] · paso 6`) |
| Progreso guardado | `localStorage` con preguntas vistas, aciertos, fallos, temas y 20 sesiones de historial |
| Resumen | Puntaje, anillo de progreso, desglose por tema, fuertes/débiles y repaso de falladas |
| Pruebas | 12 pruebas con `node --test` sobre selección, ciclos, puntaje y dominio |

---

## 2. Cómo ejecutarla

### Opción A — abrir el archivo

```bash
# Windows
start index.html
# macOS
open index.html
```

Funciona porque los scripts son clásicos (no módulos ES) y no hay peticiones de red.

### Opción B — servidor local (recomendado)

```bash
python -m http.server 8080
# http://localhost:8080
```

o

```bash
npx serve .
```

---

## 3. Pruebas

```bash
npm test
# equivalente a: node --test tests
```

Salida esperada: **12 tests, 12 pass**. Cubren:

- `filterPool`: filtrado por curso, módulo y lección.
- `planSession`: cantidad pedida, ausencia de duplicados y prioridad a lo no visto.
- Ciclos: al agotar el banco se abre uno nuevo.
- Relleno: si el ciclo no alcanza, completa con lo visto hace más tiempo.
- `applyAnswer`: contadores por pregunta y por tema, sin mutar el estado.
- `masteryStatus`: umbrales de dominio.
- `summarize` y `globalStats`: puntaje, pendientes y precisión.

---

## 4. Despliegue en GitHub Pages

```bash
git init -b main
git add .
git commit -m "TMF Academy"
git remote add origin https://github.com/MrCastilloF/tmf-academy.git
git push -u origin main
```

Después, en el repositorio: **Settings → Pages → Source: Deploy from a branch → `main` / `root`**.
La app queda en `https://mrcastillof.github.io/tmf-academy/`.

No hay variables de entorno ni pasos de compilación: lo que se sube es lo que se sirve.

---

## 5. Estructura

```
tmf-academy/
├── index.html              Estructura de la página y contenedor #app
├── css/styles.css          Tema claro, tipografía editorial, responsive
├── js/
│   ├── data.js             Cursos, módulos, lecciones y 151 preguntas
│   ├── quiz-core.js        Lógica pura (UMD: navegador y Node)
│   └── app.js              Router, vistas y persistencia
├── tests/
│   └── quiz-core.test.cjs  12 pruebas de la lógica
├── package.json            Scripts test/start, sin dependencias
├── LICENSE                 MIT
└── README.md
```

### Por qué `quiz-core.js` es UMD

Se carga como `<script>` normal en el navegador (expone `window.QuizCore`) y como
CommonJS en Node (`module.exports`). Así las mismas funciones que usa la interfaz se
prueban sin transpiladores ni frameworks de test.

---

## 6. Modelo de contenido

Cada pregunta es un objeto:

```js
{
  id: "q113",
  course: "c4", module: "c4m1", lesson: "c4m1l1",
  topic: "Flujos",        // se usa para el dominio por tema
  level: 2,               // dificultad 1..3
  prompt: "¿Qué APIs usa el canal para crear el cliente?",
  options: ["TMF632 y TMF629", "..."],
  answer: 0,
  why: "Party (632) y Customer (629) son el par de alta...",
  src: "index.html → SCENARIOS[alta] · paso 2"
}
```

Para añadir preguntas basta editar `js/data.js`: la app calcula los contadores de cada
lección y curso a partir de los campos `course`, `module` y `lesson`.

### Procedencia del contenido

Todo el material sale del repositorio citado (commit `dab1cf9`):

- `README.md` — estructura, entregables y niveles de confianza.
- `index.html` — constantes `SOLUTIONS` (14), `APIS` (40), `SID` (16 entidades),
  `ARCH`, `INTEGRATIONS` (17), `SCENARIOS` (4), `ETOM` (12), `COVERAGE`, `CONF`.
- `academia.html` — los 9 diagramas didácticos.
- `docs/guia-aprendizaje-bss-oss.md` — glosario, marco, mapeo y flujos.

**No se incluyó** el capítulo de configuración simulada (`§7` de esa guía) porque sus
valores son ficticios: entrenar con datos inventados como si fueran reales contradice
el propósito de la aplicación.

---

## 7. Cómo funciona la selección

`planSession(progress, pool, count)`:

1. Filtra el banco por ámbito.
2. Toma las preguntas **no vistas en el ciclo actual**.
3. Si el ciclo está agotado, incrementa `cycle` y reutiliza el banco completo.
4. Ordena por precisión ascendente (refuerza lo débil) con desempate aleatorio.
5. Si faltan para llegar a la cantidad pedida, completa con las vistas **hace más tiempo**.

Cada respuesta marca `lastCycle = cycle`, de modo que una pregunta no reaparece hasta
que todo el ámbito se haya recorrido.

---

## 8. Progreso y privacidad

- Clave: `tmf-academy:progress:v1`.
- Estructura: `{ version, cycle, sessions, questions{}, topics{}, history[], updatedAt }`.
- Se guarda tras **cada respuesta**, no al final: cerrar el navegador no pierde nada.
- No hay cuentas, ni envío de datos, ni analítica. Borrar los datos del sitio reinicia el progreso.

---

## 9. Accesibilidad y rendimiento

- Navegación por teclado: `1`–`4` responde, `Enter` avanza, `Esc` no se intercepta.
- Foco visible, `aria-live` en el bloque de feedback y `aria-label` en los grupos de opciones.
- Sin fuentes externas, sin imágenes y sin frameworks: ~160 KB en total, la mayor parte el banco de preguntas.
- Respeta `prefers-reduced-motion`.

---

## 10. Licencia

MIT. Ver [LICENSE](LICENSE).

El contenido reproduce hechos publicados en el repositorio de origen; las marcas
mencionadas pertenecen a sus titulares.
