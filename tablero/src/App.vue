<script setup>
import { vResize, refreshResizers, fitRegions, regionSize, reopenSize, cssSize, bindThemeToggle, currentTheme,
  readHashRoute, hashRoute } from './workbench.js';
// Tablero — mi sprint, con registro de tiempo y avances.
//
// El registro persiste como JSONL del lado del server (internal/store). Lo de arriba (sprint, tareas)
// sale de /api/sprint (Jira Agile 1.0); los avances fechados, de /api/entries.
//
// LA REGLA QUE ATRAVIESA TODO: lo que se escribe acá termina en Jira, donde lo lee el equipo. Nunca
// puede mencionar my-tools, el playground, un hallazgo interno (F-xx), una ruta de archivo ni un nombre de repo.
// Por eso el campo de nota tiene un GUARD que BLOQUEA el botón, en vez de solo advertir.
//
// CONVENCIÓN: identificadores y clases CSS en inglés; solo el texto visible y los comentarios en español.
import { ref, computed, onMounted, onUnmounted, watch, nextTick } from 'vue';
import TaskEditor from './TaskEditor.vue';
import BlockText from './BlockText.vue';
import RegionMenu from './RegionMenu.vue';
import RepoBranches from './RepoBranches.vue';
import { readPreference, savePreference, groupTasks, TASK_GROUPS } from './ui-state.js';
import { organizeDocument, renderMarkdown } from './task-document.js';
import { highlightSQL } from './sql-highlight.js';
import { parseBlockBody, knowledgeCommand, knowledgeHref } from './block-body.js';
import { jiraPreview } from './jira-preview.js';
import { readBootstrapCache, writeBootstrapCache } from './bootstrap-cache.js';

// La URL del server, parametrizable para poder levantar una SEGUNDA instancia sin tocar el código:
// `npm run dev` usa `concurrently -k`, así que reiniciar el server para probar un cambio tumba también
// el front de quien esté trabajando. Con esto se levanta un par aparte:
//   cd server && WEB_PORT=8790 go run ./cmd/web
//   VITE_TABLERO_API=http://localhost:8790 npx vite --port 5296
const SERVER = import.meta.env.VITE_TABLERO_API || 'http://localhost:8787';
const BOARD = 384;            // CORE — el proyecto donde están MIS tareas (no LO / Loans Origination)
// Dónde se ve cada repo que un bloque puede citar (alias → web y carpeta). Sale de tools/repos.json, la
// lista única, vía /api/config; sin ella, un archivo citado se muestra igual pero sin enlace.
const repos = ref({});

// Pintar primero, revalidar después: una recarga usa el último estado correcto y no espera a Jira para
// restaurar la tarea y sus regiones. El cache se reemplaza en cada sincronización exitosa.
const bootstrapCache = readBootstrapCache();
const loading = ref(!bootstrapCache);
const error = ref('');
const jiraSyncing = ref(false);
const syncError = ref('');
// Cuándo fue la última sincronización BUENA con Jira (ms). Viaja en la caché de arranque para que una
// recarga sin red siga diciendo de cuándo es lo que se ve; `null` es «nunca se supo».
const lastSyncAt = ref(Number.isFinite(Date.parse(bootstrapCache?.syncedAt || '')) ? Date.parse(bootstrapCache.syncedAt) : null);
let lastSyncAttempt = 0;
// Un reloj grueso: los «hace N min» del pie se recalculan solos sin un temporizador por etiqueta.
const clock = ref(Date.now());
let clockTimer = null;
onMounted(() => { clockTimer = setInterval(() => { clock.value = Date.now(); }, 30000); });
onUnmounted(() => clearInterval(clockTimer));
function markSynced() {
  lastSyncAt.value = Date.now();
  clock.value = lastSyncAt.value;
  saveBootstrap();
}
const elapsedText = (from, now) => {
  const minutes = Math.max(0, Math.round((now - from) / 60000));
  if (minutes < 1) return 'recién';
  if (minutes < 60) return `hace ${minutes} min`;
  if (minutes < 1440) return `hace ${Math.floor(minutes / 60)} h`;
  return `hace ${Math.floor(minutes / 1440)} d`;
};
const syncAgo = computed(() => (lastSyncAt.value ? elapsedText(lastSyncAt.value, clock.value) : ''));
const syncTitle = computed(() => {
  const last = lastSyncAt.value
    ? `Última sincronización buena con Jira: ${new Date(lastSyncAt.value).toLocaleString('es-CO', { dateStyle: 'short', timeStyle: 'short' })}.`
    : 'Todavía no hubo una sincronización buena con Jira.';
  return `${syncError.value ? `${syncError.value}\n` : ''}${last}\nClic para volver a intentar.`;
});

const sprint = ref(bootstrapCache?.sprint || null);
const sprints = ref(bootstrapCache?.sprints || []); // los más recientes, del actual hacia atrás — los usan las bandas de la jornada
const SPRINT_TABS = 4;        // cuántos ofrece el selector del header (los demás sólo pintan banda)
const site = ref(bootstrapCache?.site || ''); // https://<site>.atlassian.net — lo manda el server, sale de su .env
const issues = ref(bootstrapCache?.issues || []);
// ── EL ACORDEÓN DEL SIDEBAR: qué vistas están abiertas ──────────────────────────────────────────
// Dos vistas apiladas, no dos modos: un modo tapa al otro, y acá las dos tienen que poder verse de un
// vistazo. `jira` arranca cerrada —es mantenimiento del registro, no la operación del día— y cerrada
// ocupa UNA FILA, que es lo que la deja descubrible.
// ⚠ `alternarSeccion` y no `alternarVista`: ese nombre ya lo tiene el botón del titlebar que cambia
// el ANCHO del sprint (sólo este sprint / últimos N). Dos cosas distintas con el mismo verbo es como
// se llega a llamar a la equivocada.
// `iniciada` es «En curso»: lo que estás haciendo hoy. Las demás arrancan cerradas — cerradas cuestan
// una fila, así que los cinco estados con su conteo quedan a la vista igual.
// Qué GRUPOS quedaron abiertos es una preferencia y se recuerda (`tablero:open-groups`). La vista
// `jira` no: abierta sin tarea es lo que muestra el editor, así que va en la ruta (`#/importar`).
const GROUP_IDS = new Set(TASK_GROUPS.map(group => group.id));
const savedGroups = readPreference('open-groups', null);
const sections = ref(new Set(Array.isArray(savedGroups) ? savedGroups.filter(id => GROUP_IDS.has(id)) : ['iniciada']));
watch(sections, (open) => savePreference('open-groups', [...open].filter(id => GROUP_IDS.has(id))));
const isOpen = (id) => sections.value.has(id);
// Las vistas que se leen EN EL EDITOR (no son grupos de tareas): «traer de Jira» y los mensajes. Sólo
// una a la vez, porque el editor muestra una sola.
const EDITOR_VIEWS = ['jira'];
function toggleSection(id) {
  const n = new Set(sections.value);
  n.has(id) ? n.delete(id) : n.add(id);
  if (EDITOR_VIEWS.includes(id) && n.has(id)) for (const other of EDITOR_VIEWS) if (other !== id) n.delete(other);
  sections.value = n;
  // ⚠ Abrir «traer de Jira» o los mensajes SUELTA la tarea. Sus filas viven en el editor —no entran
  // en 300px—, así que sin esto abrís la vista y el editor sigue mostrando la tarea: no se ven nunca.
  if (EDITOR_VIEWS.includes(id) && n.has(id)) active.value = null;
}

/* ⚠ Acá vivían `collapsedGroups` y `toggleGroup`. Se fueron: cada grupo es ahora una VISTA del
   acordeón, así que «qué grupo está abierto» y «qué vista está abierta» eran el mismo estado escrito
   dos veces — y dos estados para una cosa es como se llega a que el chevron diga una y el contenido
   otra. Lo lleva `sections`. */
const active = ref(null);     // tarea sobre la que se está registrando

// El registro de avances vive en JSONL del lado del server. Acá se mapea al shape que usa la UI: `date` es el
// INICIO del bloque trabajado (Date real; el mapa de jornada reparte por horas), `sprint` ata la
// entrada al sprint donde se registró.
const fromApi = (r) => ({ id: r.id, key: r.taskKey, kind: r.kind, min: r.minutes,
  date: new Date(r.startedAt), day: r.day, sprint: r.sprintId, text: r.note, uploaded: !!r.uploadedAt,
  // El ESFUERZO es lo que de verdad ata una entrada a una tarea: 10 de 18 entradas no tienen
  // `taskKey` (se escribieron sobre el esfuerzo, no sobre el issue de Jira) y sin esto quedaban
  // huérfanas para siempre.
  effortId: r.effortId || 0 });
const entries = ref([]);

async function loadEntries() {
  try {
    const j = await (await fetch(`${SERVER}/api/entries?days=30${sprint.value ? `&sprint=${sprint.value.id}` : ''}`)).json();
    if (!j.error) entries.value = (j.entries || []).map(fromApi);
  } catch { /* server caído: el error general de carga ya lo dice */ }
}


// La capa local de la tarea activa se LEE del mapa que ya trae el agrupado: la UI no la edita
// (el asistente la escribe por la API), así que no hace falta un fetch aparte ni estado editable.

// ── esfuerzos: el trabajo real privado que agrupa varias tareas de Jira ────────────────────────────
const efforts = ref([]);
const taskLocals = ref({});       // mapa clave → capa local, para agrupar el listado

async function loadEfforts() {
  try { const j = await (await fetch(`${SERVER}/api/efforts`)).json(); if (!j.error) efforts.value = j.efforts || []; }
  catch { /* sin esfuerzos: el listado va plano */ }
}
async function loadTaskLocals() {
  try { const j = await (await fetch(`${SERVER}/api/task-locals`)).json(); if (!j.error) taskLocals.value = j.taskLocals || {}; }
  catch { /* sin capas: todo cae en "sin esfuerzo" */ }
}
async function loadConfig() {
  try {
    const j = await (await fetch(`${SERVER}/api/config`)).json();
    if (j.repos) repos.value = j.repos;
  } catch { /* sin server: los enlaces conservan el origen público por defecto */ }
}

// ── traer de Jira: registrar lo que está a mi nombre y no tengo local ───────────────────────────────
// Todo el resto del tablero mira el SPRINT del board 384. Esto mira la ASIGNACIÓN, que es más ancha:
// también trae otros boards (LO, QC) y sprints viejos. Sin esta vista, una tarea asignada fuera de esa
// ventana no aparecía en ningún lado — ni para registrarla ni para saber que faltaba.
//
// NO se carga al abrir la página: son 70+ issues y se usa de vez en cuando (sprint nuevo, alguien te
// asignó algo). Va con botón para no pagar una llamada a Jira en cada recarga.
const inbox = ref(null);
const inboxAll = ref(false);       // incluir las terminadas (nacen archivadas)
const inboxBusy = ref(false);
const inboxError = ref('');
const importBusy = ref(false);
const importResults = ref([]);
// clave → qué hacer con ella: '' no traer · 'new' archivo nuevo · '<id>' enlazar a esa tarea local
const picks = ref({});

// El server ya manda SOLO lo que falta: las que están registradas vienen como número (`registered`).
const inboxPending = computed(() => inbox.value?.issues || []);
const picked = computed(() => Object.entries(picks.value).filter(([, v]) => v));
const ACTION_LABEL = {
  created: 'quedó en', linked: 'enlazada a', already: 'ya estaba en', error: 'falló:',
};

async function loadInbox() {
  inboxBusy.value = true; inboxError.value = ''; importResults.value = [];
  try {
    const j = await (await fetch(`${SERVER}/api/jira-inbox${inboxAll.value ? '?all=1' : ''}`)).json();
    if (j.error) { inboxError.value = j.error; return; }
    inbox.value = j;
    // El candidato parecido viene PRESELECCIONADO como enlace, no como archivo nuevo: cuando el
    // parecido es alto suele ser la misma tarea con otro nombre (el título viajó tal cual a Jira), y
    // crear un archivo la duplicaría. Se puede cambiar en el select — la decisión sigue siendo tuya.
    picks.value = Object.fromEntries(
      j.issues.map(f => [f.issue.key, f.suggestion ? String(f.suggestion.id) : '']),
    );
  } catch { inboxError.value = 'no se pudo hablar con el server'; }
  finally { inboxBusy.value = false; }
}

// pickAll respeta lo ya sugerido: "todas como tarea nueva" no pisa un enlace propuesto, porque
// justamente ese es el caso en que crear un archivo estaría mal.
function pickAll(v) {
  const p = { ...picks.value };
  for (const f of inboxPending.value) {
    p[f.issue.key] = v === 'new' && f.suggestion ? String(f.suggestion.id) : v;
  }
  picks.value = p;
}

async function runImport() {
  const create = [], link = {};
  for (const [key, v] of picked.value) {
    if (v === 'new') create.push(key); else link[key] = Number(v);
  }
  importBusy.value = true; importResults.value = [];
  try {
    const res = await fetch(`${SERVER}/api/jira-import`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ create, link }),
    });
    const j = await res.json();
    if (j.error) { inboxError.value = j.error; return; }
    // Los tres estados que cambiaron: las tareas locales (hay archivos nuevos), los vínculos (el
    // listado del sprint se agrupa con ellos) y el cruce (lo traído ya no está pendiente).
    await loadEfforts(); await loadTaskLocals(); await loadInbox();
    // El resultado se pone DESPUÉS del refresco: loadInbox() lo limpia al arrancar —para que una
    // búsqueda nueva no muestre el resultado de la anterior— y ponerlo antes lo borraba justo acá,
    // dejando la importación sin decir qué archivo tocó.
    importResults.value = j.results || [];
  } catch { inboxError.value = 'no se pudo hablar con el server'; }
  finally { importBusy.value = false; }
}
// listado agrupado por esfuerzo; las sin asignar van al final. El encabezado del grupo solo aparece si
// hay al menos un esfuerzo en juego (si no, el listado va plano como antes).
// ── filtro local por estado ──────────────────────────────────────────────────────────────────────
// Los buckets se derivan de `StatusCategory` (`new` / `indeterminate` / `done`), que es lo ÚNICO que Jira
// garantiza en todos los workflows — no de los nombres en español, que cambian con el board. Las dos
// excepciones están justificadas abajo, en `bucketDe`.
//
// PARTICIONAN: toda tarea cae en exactamente uno. Un filtro cuyos buckets no cubren todo esconde tareas
// en silencio, que es peor que no tener filtro. Medido el 2026-08-19 con 16 tarjetas: 1+3+1+2+9 = 16.
// ⚠ Los cinco estados se nombran en UN solo lugar: `TASK_GROUPS` (en `ui-state.js`). Acá va sólo el
// ORDEN, que es distinto a propósito — el filtro se lee como un FLUJO (sin empezar → terminada) y el
// acordeón por ATENCIÓN (lo que está en vuelo primero).
//
// Tenían dos juegos de etiquetas para los mismos cinco ids («iniciada» acá, «En curso» allá) y no
// molestaba mientras vivían lejos: las pastillas arriba de la grilla y los encabezados adentro. Desde
// que el acordeón puso las vistas y el menú ⋯ en la misma columna de 300px, el menú decía «iniciada 2»
// pegado a una vista que decía «En curso 2».
const FILTER_ORDER = ['sin-iniciar', 'iniciada', 'bloqueada', 'pruebas', 'terminada'];
const FILTERS = FILTER_ORDER.map((id) => ({ id, label: TASK_GROUPS.find((g) => g.id === id).title }));
// ⚠ Los dos tests por NOMBRE están acá a propósito, y no por comodidad:
//
//   · «bloqueada» — el board de CORE la declara en la categoría `new`, así que sin este test una tarea
//     bloqueada (CORE-19: 3 pt y trabajo encima) se lee como que nadie la tocó. Y es justo el estado que
//     uno quiere ver: no se destraba trabajando, se destraba hablando con alguien.
//   · «en pruebas» — es `indeterminate` como «en progreso», pero es donde más puntos se quedan varados,
//     a un estado de contar. Mezclarla con «iniciada» esconde el atasco.
//
// El resto sale de `StatusCategory`, que es lo único que Jira garantiza en cualquier workflow.
const blocked = (i) => /bloquead/i.test(i?.Status || '');
const bucketOf = (i) => {
  // las tareas de Miguel y del playground compartido van en su vista, no por estado (no tienen Jira)
  if (i._level === 'miguel' || i._level === 'playground') return `nivel-${i._level}`;
  if (i.StatusCategory === 'done') return 'terminada';
  if (inTesting(i)) return 'pruebas';
  if (blocked(i)) return 'bloqueada';
  if (i.StatusCategory === 'new') return 'sin-iniciar';
  return 'iniciada';   // `indeterminate` que no está en pruebas ni bloqueada: en progreso, en revisión
};
// Se guarda lo que está OCULTO, no lo visible: el conjunto vacío es "se ve todo", así que el estado
// inicial no depende de conocer la lista de buckets y agregar uno nuevo no lo esconde por omisión.
// Eso reemplaza a la pastilla «todas», que era el mismo default escrito como una opción más.
//
// NO se persiste a propósito: abrir el tablero y ver 2 tarjetas porque quedó un filtro de ayer se lee
// como "perdí trabajo", no como "hay un filtro puesto". Arranca siempre con todo visible.
const hidden = ref(new Set());
const toggleFilter = (id) => { hidden.value.has(id) ? hidden.value.delete(id) : hidden.value.add(id) };

// ── EL MENÚ ⋯ DEL SIDEBAR ───────────────────────────────────────────────────────────────────────
// Los filtros dejaron de ser tres renglones de pastillas arriba de la lista y pasaron al menú del
// encabezado (el patrón del Explorer de VS Code). Los datos son los MISMOS —`FILTROS`, `conteoFiltro`,
// `ocultos`, `verLocales`—: sólo cambió dónde se dibujan.
const filtersMenu = computed(() => {
  const its = FILTERS.map(f => ({
    id: f.id, label: f.label, count: filterCount.value[f.id],
    checked: !hidden.value.has(f.id), disabled: !filterCount.value[f.id],
    title: hidden.value.has(f.id) ? `mostrar ${f.label}` : `ocultar ${f.label}`,
  }));
  // Las LOCALES son otro eje —las de arriba filtran por ESTADO, esto por ORIGEN—, así que van
  // separadas. Y arranca apagada: el tablero es el sprint primero.
  its.push({ separator: true });
  // (las de Miguel y del playground compartido van siempre en su vista: esto es sólo lo de Creditop sin Jira)
  its.push({ id: '_locales', label: 'Creditop sin Jira', count: localCount.value, checked: showLocals.value,
             disabled: !localCount.value,
             title: showLocals.value ? 'ocultar las tareas de Creditop que todavía no tienen Jira' : 'mostrar también las tareas de Creditop que todavía no tienen Jira' });
  // El ancho del sprint es otro eje más: se alterna y se toca poco, que es justo lo que va al menú.
  // Vivía en el titlebar, que ya no existe.
  its.push({ separator: true });
  its.push({ id: '_ancha', label: `últimos ${sprintTabs.value.length} sprints`,
             checked: wideView.value,
             title: wideView.value ? `ver sólo ${sprint.value?.name || 'el sprint activo'}`
                                     : 'ver mis tareas de los últimos sprints' });
  if (hidden.value.size || searchQuery.value) {
    its.push({ separator: true });
    its.push({ id: '_todas', label: 'ver todas', icon: 'filter', title: 'quitar todos los filtros' });
  }
  return its;
});
function fromMenu(id) {
  if (id === '_locales') { showLocals.value = !showLocals.value; return; }
  if (id === '_ancha') { toggleView(); return; }
  if (id === '_todas') { searchQuery.value = ''; hidden.value = new Set(); return; }
  toggleFilter(id);
}
// Colapsar TODO o desplegar todo, según cómo esté: un botón que sólo colapsa deja de servir apenas
// lo usaste una vez. ⚠ No toca la vista de Jira: es de otro eje y se pliega sola.
function collapseAll() {
  const ids = groupedIssues.value.map(g => g.id);
  const jira = EDITOR_VIEWS.filter(id => sections.value.has(id));
  sections.value = new Set(ids.every(id => sections.value.has(id)) ? jira : [...ids, ...jira]);
}

// ── buscador por título ──────────────────────────────────────────────────────────────────────────
// Se le quitan los ACENTOS a los dos lados: los títulos vienen de Jira con tildes y nadie las escribe
// al buscar, así que sin esto «validacion» no encuentra «Validación» y el buscador parece roto justo
// con las tareas en español, que son casi todas.
// Busca también por CLAVE porque pegar «CORE-431» es la otra forma natural de buscar una tarea, y no
// puede colisionar con un título: ningún título tiene esa forma.
const searchQuery = ref('');
const withoutAccents = (s) => (s || '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
const normalizedSearch = computed(() => withoutAccents(searchQuery.value).trim());

// ── las tareas LOCALES, las que todavía no tienen Jira ────────────────────────────────────────────
//
// El tablero mostraba sólo issues de Jira, así que una tarea que vive únicamente en `tasks/<slug>/task.md`
// era INVISIBLE: sin tarjeta, sin avances, sin cajón de ramas. Se veía nada más con `make tasks`, y
// por eso el avance escrito ahí no lo miraba nadie (medido el 2026-08-27: ocho días).
//
// ⚠ Que aparezcan NO las publica. Publicar a Jira sigue siendo una decisión que se PIDE —hoy
// `make jira-create JSON=…`— y a propósito no hay botón acá: una tarea local es material de trabajo, y
// el día que valga la pena compartirla se decide, no se filtra por estar en pantalla.
// APAGADO por defecto: el tablero es, antes que nada, el sprint — lo que el equipo ve. Las locales son
// material propio y son MUCHAS (16 contra 7 del sprint el 2026-08-27): encendidas por defecto ahogaban
// justo lo que uno viene a mirar. Se prenden cuando se las está trabajando, y la elección se recuerda.
const showLocals = ref(readPreference('show-locals', false) === true);
watch(showLocals, (value) => savePreference('show-locals', value));

// LOS NIVELES: las tareas de Miguel (my-tools, lo personal) y del playground compartido van siempre, en su vista
// al final del acordeón; «locales» prende y apaga sólo las de Creditop que todavía no tienen Jira.
const inOwnView = (e) => e.level === 'miguel' || e.level === 'playground';
const allLocals = computed(() => {
  const linked = new Set(Object.values(taskLocals.value).map(v => v?.effortId).filter(Boolean));
  return efforts.value
    .filter(e => e.id && !linked.has(e.id) && !e.archived)
    .map(e => ({
      // La clave imita la forma de Jira para que todo lo que indexa por `Key` —selección, cajones,
      // contador de avances— siga funcionando sin ramas especiales.
      Key: `LOCAL-${e.id}`,
      Summary: e.title,
      Status: 'local',
      StatusCategory: e.stage === 'work' ? 'indeterminate' : 'new',
      Points: 0,
      _local: true,
      _effortId: e.id,
      _level: e.level || 'creditop',
    }));
});
const levelTasks = computed(() => allLocals.value.filter(inOwnView));
const looseLocals = computed(() => [...levelTasks.value, ...(showLocals.value ? allLocals.value.filter((i) => !inOwnView(i)) : [])]);

// Cuántas locales hay, se estén viendo o no: una píldora sin número obliga a prenderla para descubrir
// si tiene algo, que es exactamente lo que las otras casillas ya evitan.
const localCount = computed(() => {
  const linked = new Set(Object.values(taskLocals.value).map(v => v?.effortId).filter(Boolean));
  return efforts.value.filter(e => e.id && !linked.has(e.id) && !e.archived && !inOwnView(e)).length;
});

const visibleTasks = computed(() => {
  // Conserva la deduplicación y el origen antes de agrupar por estado.
  if (wideView.value) {
    // Una tarea ARRASTRADA entre sprints viene en el listado de cada sprint que la incluyó. Agrupada eso
    // era correcto (una fila por grupo); suelta son tarjetas DUPLICADAS — CORE-365 salía tres veces, una
    // por Sprint 12, 11 y 10. Se deduplica por `Key` quedándose con el sprint MÁS NUEVO (el listado viene
    // nuevo→viejo) y el arrastre NO se pierde: se cuenta, porque una tarea en su 3.er sprint es una señal.
    const byKey = new Map();
    for (const g of bySprint.value) {
      for (const i of g.issues) {
        const existing = byKey.get(i.Key);
        if (existing) { existing._carryOvers++; continue; }
        byKey.set(i.Key, { ...i, _sprint: shortName(g.sprint.name), _carryOvers: 1 });
      }
    }
    return withFilter([...byKey.values(), ...looseLocals.value]);
  }
  // `issues` ya viene ordenado nuevo → viejo desde el server y ese orden se preserva tal cual.
  const withEffort = issues.value.map((i) => {
    const eid = taskLocals.value[i.Key]?.effortId || 0;
    const t = eid ? efforts.value.find(e => e.id === eid)?.title : '';
    return t ? { ...i, _effort: t, _effortId: eid } : i;
  });
  return withFilter([...withEffort, ...looseLocals.value]);
});
const groupedIssues = computed(() => groupTasks(visibleTasks.value, bucketOf));
// El filtro se aplica al FINAL de las dos ramas: es una vista sobre la lista, no otra lista.
// Las casillas y el buscador se combinan con Y, que es lo que uno espera: buscar dentro de lo que
// quedó visible, no que escribir en la caja reviva lo que se destildó.
function withFilter(ts) {
  const q = normalizedSearch.value;
  const byState = hidden.value.size ? ts.filter(i => !hidden.value.has(bucketOf(i))) : ts;
  return q ? byState.filter(i => matchesSearch(i, q)) : byState;
}
const matchesSearch = (i, q) => withoutAccents(i.Summary).includes(q) || withoutAccents(i.Key).includes(q);
// Con «locales» apagado el buscador no las mira, y una local que no aparece se lee como «no existe».
// No se las mezcla solas (el interruptor es una preferencia): se dice cuántas coinciden y se ofrece verlas.
const hiddenLocalMatches = computed(() => {
  const q = normalizedSearch.value;
  if (!q || showLocals.value) return 0;
  return allLocals.value.filter(i => !inOwnView(i) && !hidden.value.has(bucketOf(i)) && matchesSearch(i, q)).length;
});
// Enter en el buscador abre el primer resultado, en el orden en que se ven.
const searchInput = ref(null);
function openFirstResult() {
  const first = normalizedSearch.value && groupedIssues.value.find(g => g.tasks.length)?.tasks[0];
  if (first) openTask(first);
}
// Los conteos salen de la lista SIN filtrar: si salieran de la filtrada, un bucket destildado diría 0 y
// dejaría de poder volver a tildarse con conocimiento de qué esconde.
const unfiltered = computed(() => {
  if (wideView.value) {
    const seen = new Set(), out = [];
    for (const g of bySprint.value) for (const i of g.issues) {
      if (!seen.has(i.Key)) { seen.add(i.Key); out.push(i); }
    }
    return out;
  }
  return issues.value;
});
const filterCount = computed(() => {
  const n = {};
  for (const f of FILTERS) n[f.id] = 0;
  for (const i of [...unfiltered.value, ...looseLocals.value]) n[bucketOf(i)]++;
  return n;
});

// El MÉTODO de trabajo, explícito: primero se evalúa, después se trabaja, y las tareas de Jira se
// escriben AL FINAL — recién ahí hay contexto completo para definirlas bien.
const STAGES = [
  { id: 'evaluation', label: 'Evaluando' },
  { id: 'work', label: 'Trabajando' },
  { id: 'tasks', label: 'Tareas creadas' },
];
const stageOf = (id) => STAGES.find(s => s.id === (efforts.value.find(e => e.id === id)?.stage || 'evaluation'));
// DÍAS SIN TOCAR el archivo de la tarea, según git (el server lo calcula; ver store/touches.go). La etapa
// dice si algo se está evaluando o trabajando, no si sigue vivo: medido el 2026-09-14, 22 de las 39
// abiertas llevaban 14 días o más sin tocarse y todas se veían igual. DORMIDA a los 14; a los 30 la
// pregunta es si se archiva o se anota por qué espera.
const DORMANT_DAYS = 14;
const daysUntouched = (id) => {
  const t = efforts.value.find(e => e.id === id)?.touchedAt;
  if (!t) return null;
  return Math.max(0, Math.floor((Date.now() - new Date(t + 'T12:00:00')) / 86400000));
};
// ARTIFACTS del esfuerzo: todo lo que hay en `tasks/<slug>/artifacts/`, que sirve el server en
// `/artifacts/<slug>/<archivo>` —prototipos, SQL, notas—. Son varios porque una tarea suele tener más
// de un actor o más de un camino, y verlos al lado es lo que permite decidir. Se abren EN la pestaña
// Artifacts, al lado de la tarea (`artifactViewer`); sólo los de afuera (`.url`) salen al navegador.
const artifactsOf = (id) => efforts.value.find(e => e.id === id)?.artifacts || [];
// un artefacto de afuera (`.url`) abre su URL; los demás, el archivo que sirve el server
// En desarrollo, por el proxy de Vite (mismo origen: el iframe de otro puerto lo bloquea el navegador embebido).
const ARTIFACTS_BASE = import.meta.env.DEV ? '' : SERVER;
const artifactHref = (artifact) => artifact.url || `${ARTIFACTS_BASE}/artifacts/${artifact.file}`;
const openArtifactOutside = (artifact) => window.open(artifactHref(artifact), '_blank', 'noopener');
// Cómo se muestra adentro, por extensión: un HTML o PDF en un iframe aislado, una nota renderizada, una
// imagen tal cual, y el resto (consultas, scripts, JSON) como texto.
const TEXT_EXTENSIONS = new Set(['json', 'sql', 'py', 'sh', 'mjs', 'js', 'ts', 'txt', 'csv', 'yaml', 'yml', 'go', 'php', 'log', 'ndjson', 'jsonl']);
function artifactKind(artifact) {
  if (artifact.url) return 'external';
  const ext = (/\.([a-z0-9]+)$/i.exec(artifact.file)?.[1] || '').toLowerCase();
  if (ext === 'html' || ext === 'htm') return 'html';
  if (ext === 'pdf') return 'frame';
  if (ext === 'md' || ext === 'markdown') return 'markdown';
  if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg'].includes(ext)) return 'image';
  if (TEXT_EXTENSIONS.has(ext)) return 'text';
  return 'frame';
}
/* EL VISOR: el artifact elegido ocupa la pestaña, con una subbanda para volver a la lista, ensancharlo y
   abrirlo afuera. Ensanchar sube el ancho de las vistas sólo mientras está abierto: no se guarda como
   preferencia y vuelve al cerrar. Se cierra solo al cambiar de tarea o de pestaña. */
const artifactViewer = ref(null); // { artifact, kind, html, text, error, loading }
const artifactWide = ref(false);
let artifactWidthBefore = 0;
let artifactRequest = 0;
async function openArtifact(artifact) {
  const kind = artifactKind(artifact);
  if (kind === 'external') { openArtifactOutside(artifact); return; }
  const request = ++artifactRequest;
  artifactViewer.value = { artifact, kind, html: '', text: '', error: '', loading: ['html', 'markdown', 'text'].includes(kind) };
  if (!artifactViewer.value.loading) return;
  try {
    const response = await fetch(artifactHref(artifact), { cache: 'no-store' });
    if (!response.ok) throw new Error(`el server contestó ${response.status}`);
    const raw = await response.text();
    if (request !== artifactRequest) return;
    let text = raw;
    if (/\.json$/i.test(artifact.file)) { try { text = JSON.stringify(JSON.parse(raw), null, 2); } catch { /* se muestra como vino */ } }
    artifactViewer.value = { ...artifactViewer.value, loading: false,
      html: kind === 'markdown' ? renderMarkdown(raw) : kind === 'html' ? withBase(raw, artifactHref(artifact)) : '',
      text: kind === 'text' ? text : '' };
  } catch (error) {
    if (request !== artifactRequest) return;
    artifactViewer.value = { ...artifactViewer.value, loading: false, error: String(error?.message || error) };
  }
}
// Un prototipo va por `srcdoc` y no por `src`: un iframe que navega a otra URL lo bloquea el navegador embebido
// (el de Jira ya iba así). El `<base>` mantiene sus rutas relativas —imágenes, otra página de la carpeta—.
function withBase(html, href) {
  const base = `<base href="${new URL(href, location.href).href.replace(/[^/]*$/, '')}">`;
  return /<head[^>]*>/i.test(html) ? html.replace(/<head[^>]*>/i, (head) => head + base) : base + html;
}
function setArtifactWide(wide) {
  if (wide === artifactWide.value) return;
  artifactWide.value = wide;
  if (wide) {
    artifactWidthBefore = preferred['--auxiliarybar-w'];
    preferred['--auxiliarybar-w'] = WIDTHS['--auxiliarybar-w'][1];
  } else if (artifactWidthBefore) {
    preferred['--auxiliarybar-w'] = artifactWidthBefore;
  }
  nextTick(applyWidths);
}
function closeArtifact() {
  artifactRequest++;
  artifactViewer.value = null;
  setArtifactWide(false);
}
// los artifacts cuelgan del ESFUERZO, pero se piden desde la tarjeta de una TAREA: se resuelve el
// esfuerzo por su clave, igual que los avances
const taskArtifacts = (key) => artifactsOf(effortFor(key));
// El tipo va aparte de la etiqueta (el server ya le quita la extensión): 13 de los 21 no son HTML, y un
// ▶ para todos prometía «ejecutar» una nota o una consulta.
const artifactType = (artifact) => artifact.url
  ? (/^https:\/\/claude\.ai\/artifact\//.test(artifact.url) ? 'ARTEFACTO' : 'ENLACE')
  : (/\.([a-z0-9]+)$/i.exec(artifact.file)?.[1] || 'archivo').toUpperCase();

// ── RAMAS DE LA TAREA: qué repos tocó y hasta dónde llegó cada rama ──────────────────────────────
// No se miden al renderizar: el snapshot lo deja `make task-branches`. La consola inferior deriva su
// tabla y su selector de repos EXCLUSIVAMENTE de la tarea enfocada; nunca muestra el inventario global.
const branchesSnap = ref({ measuredAt: '', tasks: {} });
const refreshingBranches = ref(false);
const branchesError = ref('');
async function loadBranches() {
  try { branchesSnap.value = await (await fetch(`${SERVER}/api/ramas`)).json() || { tasks: {} }; }
  catch { /* sin snapshot todavía: la card lo dice, no es un error */ }
}
const branchesOf = (key) => {
  const eid = effortFor(key);
  return (branchesSnap.value.tasks || {})[String(eid)] || null;
};
const activeTaskBranches = computed(() => active.value ? (branchesOf(active.value.Key) || {
  pattern: '', branches: [], measuredAt: branchesSnap.value.measuredAt || '',
}) : { pattern: '', branches: [], measuredAt: branchesSnap.value.measuredAt || '' });
async function refreshBranches() {
  const effortId = active.value ? effortFor(active.value.Key) : 0;
  if (!effortId || refreshingBranches.value) return;
  refreshingBranches.value = true;
  branchesError.value = '';
  try {
    const httpResponse = await fetch(`${SERVER}/api/ramas/refresh?id=${encodeURIComponent(effortId)}`, { method: 'POST' });
    const snapshot = await httpResponse.json();
    if (!httpResponse.ok || snapshot.error) throw new Error(snapshot.error || 'no se pudo actualizar las ramas');
    branchesSnap.value = snapshot || { tasks: {} };
  } catch (err) {
    branchesError.value = err instanceof Error ? err.message : 'no se pudo actualizar las ramas';
  } finally {
    refreshingBranches.value = false;
  }
}

// ── derivados del sprint ────────────────────────────────────────────────────────────────────────
const ofSprint = computed(() => entries.value.filter(e => e.sprint === sprint.value?.id));

// El chip del header, según el ESTADO del sprint. CORE vive entre sprints (uno cerró, el próximo no
// arrancó), así que un sprint puede no haber empezado: "5 días restantes" sobre algo que aún no empieza
// sería mentira. Tres casos: por arrancar · en curso · cerrado.
const shortName = (n) => (n || '').replace(/^.*?(Sprint)/i, '$1');
const sprintTabs = computed(() => (sprints.value || []).slice(0, SPRINT_TABS));

// ── VISTA «últimos 4 sprints»: todas MIS tareas de la ventana, a lo ancho ────────────────────────
// El tablero mira UN sprint porque su trabajo diario es ese. Pero para ver de dónde viene algo —o qué
// quedó a medias hace tres sprints— hace falta la ventana entera. Es otra VISTA, no otro filtro: cambia
// el ancho de la página (el `.wrap` de 1180px es para leer una columna de tarjetas, no cuatro).
//
// Los issues salen del MISMO endpoint del sprint, que ya filtra `assignee = currentUser()` en Jira: no
// hay un segundo criterio de "mío" que pueda derivar del primero.
// Arranca en TRUE: el tablero muestra por defecto las tareas de los últimos sprints, no sólo el activo.
// Las pestañas por sprint se quitaron (2026-08-19, decisión de Miguel): 4 botones en el header para ver
// un sprint a la vez, cuando lo que se quiere es ver TODO lo propio de la ventana. El sprint ACTIVO sigue
// siendo el de los indicadores (puntos, tiempo, días restantes) — eso no cambia con la vista.
const wideView = ref(true);
const loadingWide = ref(false);
const bySprint = ref(bootstrapCache?.bySprint || []); // [{ sprint, issues }] en el orden de las pestañas

function saveBootstrap() {
  if (!sprint.value) return;
  writeBootstrapCache({
    sprint: sprint.value, sprints: sprints.value, issues: issues.value,
    bySprint: bySprint.value, site: site.value,
    syncedAt: lastSyncAt.value ? new Date(lastSyncAt.value).toISOString() : '',
  });
}

// `current`: el pedido del sprint actual cuando todavía está en vuelo (el arranque). Los otros sprints no lo esperan.
async function loadLast4(current) {
  // Con cache las filas permanecen visibles mientras se revalidan; el indicador de carga sólo ocupa
  // el sitio de los datos cuando de verdad no existe todavía nada que mostrar.
  loadingWide.value = !bySprint.value.length;
  try {
    // En PARALELO: son 4 llamadas a Jira y en serie se notaba la espera.
    const res = await Promise.all(sprintTabs.value.map(async (s) => {
      // El sprint principal acaba de llegar por `/api/sprint`: volver a pedirlo acá duplicaba la
      // llamada más costosa de cada recarga.
      if (s.id === sprint.value?.id || s.state === 'active') {
        if (current) await current;
        return { sprint: s, issues: issues.value };
      }
      const previous = bySprint.value.find((sprintGroup) => sprintGroup.sprint?.id === s.id);
      try {
        const j = await (await fetch(`${SERVER}/api/sprint?board=${BOARD}&id=${s.id}`)).json();
        return j.error ? (previous || { sprint: s, issues: [] }) : { sprint: s, issues: j.issues || [] };
      } catch { return previous || { sprint: s, issues: [] }; }
    }));
    bySprint.value = res;
    saveBootstrap();
  } finally { loadingWide.value = false; }
}

// Total de tarjetas visibles: va en el encabezado porque "4 sprints" no dice cuánto trabajo es.
// Cuenta TARJETAS, no filas de sprint: sumar `g.issues.length` daba 24 cuando en pantalla había 16,
// porque las arrastradas venían repetidas. El contador y la grilla salen ahora de la misma lista.
const visible = computed(() => visibleTasks.value.length);
const totalTasks = computed(() => unfiltered.value.length + looseLocals.value.length);

async function toggleView() {
  wideView.value = !wideView.value;
  if (wideView.value && !bySprint.value.length) await loadLast4();
}

const sprintDays = computed(() => {
  const s = sprint.value;
  if (!s?.endDate) return null;
  const end = new Date(s.endDate), start = new Date(s.startDate), now = new Date();
  const d = (a, b) => Math.round((a - b) / 86400000);
  // manda la FECHA, no la etiqueta de Jira: un sprint sin "start" sigue en `future` aunque su ventana ya
  // haya arrancado, y decir "arranca en 0 días" sobre el sprint en el que estás trabajando es absurdo.
  if (now < start) return { state: 'upcoming', startsIn: d(start, now) };
  if (now > end) return { state: 'closed', endedAgo: d(now, end) };
  // `pct` es lo CONSUMIDO, para poder pintarlo: "2 días restantes" no dice si son 2 de 3 o 2 de 14.
  const total = Math.max(1, d(end, start));
  return { state: 'ongoing', remaining: d(end, now), pct: Math.min(100, Math.round(100 * d(now, start) / total)) };
});

const hhmm = (s) => { const m = Math.round(s / 60); return m ? `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m` : '—'; };
const minHhmm = (m) => `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`;
// Link real a la tarea en Jira. Va como <a href> y no como window.open() a propósito: así funcionan
// cmd-clic, clic del medio y "copiar dirección del enlace", que es como uno pega una tarea en Slack.
const jiraLink = (key) => site.value ? `${site.value}/browse/${key}` : '';
/* ⚠ Devuelve SÓLO el estado, sin las clases del componente: los mismos tres nombres pintan una
   píldora en el encabezado de la tarea y un PUNTO de 7px en el árbol. Metiéndole `badge` acá, los
   puntos se volvían píldoras. La clase del componente la pone cada sitio, que es el que sabe qué es. */
const statusClass = (c) => c === 'done' ? 'e-ok' : c === 'indeterminate' ? 'e-doing' : 'e-todo';
const minutesOf = (k) => ofSprint.value.filter(e => e.key === k).reduce((n, e) => n + e.min, 0);

// El mapa y los contadores usan una ventana de tiempo; el avance de una tarea necesita TODO su
// recorrido. Se pide aparte por tarea/esfuerzo al abrirla y el server lo devuelve ya ordenado, sin
// tocar el JSONL. Por esfuerzo también rescata hitos que se anotaron antes de tener clave de Jira.
// De la clave de una tarjeta al esfuerzo local. Es la ÚNICA forma de resolverlo, y todo lo que abre un
// cajón —cuerpo, hallazgos, pendientes, artifacts, ramas, avances— pasa por acá.
//
// ⚠ Contempla las tarjetas LOCALES (`LOCAL-<id>`), que no están en el mapa de Jira porque no están en
// Jira. Cuando cada cajón resolvía el esfuerzo por su cuenta contra `taskLocals`, las locales salían
// todas vacías —«sin cuerpo técnico»— con el cuerpo ahí al lado.
const effortFor = (key) => {
  if (typeof key === 'string' && key.startsWith('LOCAL-')) return Number(key.slice(6)) || 0;
  return taskLocals.value[key]?.effortId || 0;
};
// La pila de BLOQUES es la cronología de una tarea: cada uno muestra título y descripción, y su fecha
// sólo arma el acordeón. Los registros de minutos siguen existiendo para medir trabajo, pero no entran acá.
const contexts = ref([]);
// Por qué no se pudo leer la pila de la tarea abierta. Una pila ilegible (un tipo de enlace que este
// server todavía no conoce) llega como `error`, y tiene que verse como error: no como una tarea sin
// bloques, y menos con los bloques de la tarea anterior.
const contextsError = ref('');
let contextsRequest = 0;
// La primera lectura de una pila: «leyendo…» no es lo mismo que una tarea sin bloques.
const contextsLoading = ref(false);
// La última pila leída de cada tarea, en memoria y POR TAREA (el id del esfuerzo): volver a una pestaña la
// pinta en el acto y la revalida detrás. ⚠ Nunca se pinta la de otra clave: es el bug del 2026-09-25 (la
// pila de A bajo el título de B). Una respuesta tardía se guarda bajo SU tarea y no toca la pantalla.
const contextCache = new Map();
const CONTEXT_CACHE_MAX = 40;
function cacheContext(effort, events) {
  contextCache.delete(effort);
  contextCache.set(effort, events);
  if (contextCache.size > CONTEXT_CACHE_MAX) contextCache.delete(contextCache.keys().next().value);
}
// Una revalidación que trae lo mismo no reemplaza la lista: los bloques ya parseados no se rehacen.
const sameEvents = (a, b) => a.length === b.length && a.every((event, i) =>
  event.id === b[i].id && event.at === b[i].at && event.title === b[i].title && event.body === b[i].body);
function showContext(events) {
  if (!sameEvents(contexts.value, events)) contexts.value = events;
}
const contextDay = (event) => event.at.slice(0, 10);
const contextAge = (day) => {
  const now = new Date(); now.setHours(0, 0, 0, 0);
  return Math.round((now - new Date(`${day}T00:00:00`)) / 86400000);
};
const contextDayLabel = (day) => {
  const age = contextAge(day);
  if (age === 0) return 'Hoy';
  if (age === 1) return 'Ayer';
  return new Date(`${day}T12:00:00`).toLocaleDateString('es-CO', { day: 'numeric', month: 'long' });
};
const contextGroups = computed(() => {
  const grouped = new Map();
  for (const event of contexts.value) {
    const day = contextDay(event);
    if (!grouped.has(day)) grouped.set(day, []);
    grouped.get(day).push(event);
  }
  return [...grouped.entries()].sort(([a], [b]) => b.localeCompare(a)).map(([day, items]) => ({
    // El cuerpo se parsea UNA vez por lectura de la pila, no por bloque en cada render del editor.
    day, label: contextDayLabel(day), items: items.map((event) => {
      const parts = parseBlockBody(event.body);
      return { id: event.id, title: event.title, parts };
    }),
  }));
});
// Los días plegados de la línea de tiempo. Arrancan todos abiertos —lo que se lee es la historia de
// corrido— y se reinician al cambiar de tarea, como el resto del estado de la vista.
const foldedDays = ref(new Set());
// ⚠ Plegar un día PEGADO arriba —se lo estaba leyendo por la mitad— borra su contenido por encima de la
// vista y el scroll queda apuntando a otra cosa, lejos. Se devuelve el encabezado al borde, como el
// Explorer de VS Code al plegar una carpeta pegada.
async function toggleDay(day, event) {
  const next = new Set(foldedDays.value);
  const folding = !next.has(day);
  if (folding) next.add(day); else next.delete(day);
  const section = event?.currentTarget?.closest('.task-context-day');
  const scroller = section?.closest('.region-body');
  const stuck = folding && scroller && section.getBoundingClientRect().top < scroller.getBoundingClientRect().top;
  foldedDays.value = next;
  if (!stuck) return;
  await nextTick();
  scroller.scrollTop += section.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
}
// Los temas de knowledge/ que la tarea declara en `knowledge:` —con qué se retoma—, bajo el título junto a
// los demás datos: el mismo enlace que en un bloque, y el comando que lo lee en la consola.
const activeKnowledge = computed(() => {
  const key = active.value?.Key;
  const effort = key ? efforts.value.find(e => e.id === effortFor(key)) : null;
  return (effort?.knowledge || '').split(',').map(s => s.trim()).filter(Boolean).map(ref => {
    const [topic, anchor = ''] = ref.split('#');
    const part = { topic, anchor };
    return { ref, href: knowledgeHref(part, repos.value), command: knowledgeCommand(part) };
  });
});
const blockLinks = computed(() => ({ repos: repos.value, jiraLink }));
// Citar un bloque lleva a él; si su día está plegado, primero lo despliega.
async function goToBlock(id) {
  const group = contextGroups.value.find(g => g.items.some(event => event.id === id));
  if (group && foldedDays.value.has(group.day)) {
    const next = new Set(foldedDays.value);
    next.delete(group.day);
    foldedDays.value = next;
    await nextTick();
  }
  document.getElementById(id)?.scrollIntoView({ block: 'start' });
}
// La pila de la tarea abierta, de nuevo y SIN vaciarla antes (un aviso del tiempo real: que no parpadee). Si mientras
// tanto se abrió otra tarea, la respuesta vieja se descarta.
async function refreshContext() {
  const effort = active.value && effortFor(active.value.Key);
  if (!effort) return;
  const request = contextsRequest;
  try {
    const json = await (await fetch(`${SERVER}/api/task-context?effort=${encodeURIComponent(effort)}`)).json();
    if (json.error) return;
    cacheContext(effort, json.events || []);
    if (request === contextsRequest) showContext(json.events || []);
  } catch { /* el próximo aviso o la próxima apertura la traen */ }
}
async function loadContext() {
  const task = active.value;
  const request = ++contextsRequest;
  const effort = task && effortFor(task.Key);
  // ⚠ Se reemplaza ANTES de pedir, por lo último leído de ESTA tarea o por nada: hasta el 2026-09-25 la
  // pila de la tarea anterior seguía en pantalla mientras cargaba la nueva —y para siempre si la API
  // contestaba `error`—, o sea la evidencia de A bajo el título de B.
  const cached = effort ? contextCache.get(effort) : null;
  contexts.value = cached || [];
  contextsError.value = '';
  contextsLoading.value = !!effort && !cached;
  if (!effort) return;
  try {
    const response = await fetch(`${SERVER}/api/task-context?effort=${encodeURIComponent(effort)}`);
    const json = await response.json();
    // Una pila ilegible deja de ser «lo último bueno»: se muestra el error, no la copia.
    if (json.error) contextCache.delete(effort);
    else cacheContext(effort, json.events || []);
    if (request !== contextsRequest) return;
    if (json.error) { contextsError.value = json.error; contexts.value = []; }
    else showContext(json.events || []);
  } catch (e) {
    if (request === contextsRequest) contextsError.value = `no se pudo hablar con el server (${e.message})`;
  } finally {
    if (request === contextsRequest) contextsLoading.value = false;
  }
}

// Se observa un texto y no un arreglo: un arreglo nuevo en cada evaluación disparaba una lectura cada vez
// que se recargaban las capas locales, aunque la tarea y su esfuerzo fueran los mismos.
watch(() => `${active.value?.Key || ''}|${effortFor(active.value?.Key)}`, () => {
  loadContext();
}, { immediate: true });
// La descripción completa de Jira se conserva en su riel de referencia. El centro sólo conserva lo
// necesario para continuar: checkpoint, documento vigente y evidencia reproducible.

// ── el CUERPO TÉCNICO de la tarea, que es lo que de verdad se quiere leer ──────────────────────────
//
// Antes acá se mostraba la descripción de JIRA. Es la información equivocada para este tablero: Jira
// dice qué hay que hacer, en el lenguaje del equipo, y ya se lee en Jira. Lo que no está en ningún otro
// lado es el CUERPO del archivo de la tarea — qué se hizo, cómo se llegó a cada conclusión, con qué se
// midió, en qué ramas vive y cómo se integra en cada repo. El server ya lo expone como `techNotes`
// (el cuerpo privado, sin la sección publicable); sólo faltaba mirarlo.
//
// La de Jira sigue a un clic, en el enlace del encabezado: no se pierde, se despriorizó.
const bodyOf = (key) => efforts.value.find(e => e.id === effortFor(key))?.techNotes || '';

const documentSections = computed(() => organizeDocument(active.value ? bodyOf(active.value.Key) : ''));
const summarySections = computed(() => documentSections.value.filter(section => section.summaryHtml));
// El contador de la pestaña son los DÍAS registrados, no las secciones: es lo que dice de un vistazo
// si esto se trabajó una tarde o dos meses.
const pendingSections = computed(() => documentSections.value.filter(section => section.pendingHtml));
// El tema de la base (botón del pie). La vista de Jira es un iframe aparte y no hereda los tokens:
// se redibuja con la paleta del tema cuando cambia.
const uiTheme = ref(currentTheme());
// Los colores salen de los tokens YA resueltos del tablero, así que también siguen a la paleta; `themeTick`
// obliga a releerlos cuando cambia el tema o la paleta (getComputedStyle no es reactivo).
const themeTick = ref(0);
const onThemeChange = (e) => { uiTheme.value = e.detail?.theme || currentTheme(); themeTick.value++; };
const onPaletteChange = () => { themeTick.value++; };
function previewTokens() {
  const root = document.querySelector('.workbench') || document.documentElement;
  const style = getComputedStyle(root);
  const token = (name) => style.getPropertyValue(name).trim();
  return { ink: token('--foreground'), link: token('--info'), line: token('--border'),
    quote: token('--fg-3'), head: token('--fg-2') || token('--fg-3') };
}
const themeToggle = ref(null);
let themeBinding = null;
onMounted(() => {
  addEventListener('ui-theme', onThemeChange);
  addEventListener('ui-palette', onPaletteChange);
  // Al montar, los tokens ya se pueden leer: la primera vista previa no se queda con la paleta de respaldo.
  themeTick.value++;
  if (themeToggle.value) themeBinding = bindThemeToggle(themeToggle.value);
});
onUnmounted(() => { removeEventListener('ui-theme', onThemeChange); removeEventListener('ui-palette', onPaletteChange); themeBinding?.destroy(); });
const jiraDocument = computed(() => jiraPreview(active.value, uiTheme.value, themeTick.value ? previewTokens() : null));
// COPIAR EL CUERPO ENTERO, para pegarlo en otro lado (Slack, un hilo, otra sesión).
//
// Se copia el MARKDOWN, no el HTML renderizado: es lo que se pegó bien en todos lados y lo que otra
// herramienta puede volver a parsear. Copiar el `innerText` del panel pierde las tablas y los bloques
// de código, que es justo lo que uno quiere compartir de estos cuerpos.
//
// Y va con encabezado: pegado suelto, este texto empieza en «## Si retomás esto sin contexto» y quien
// lo recibe no sabe de qué tarea es. Se le antepone la clave, el título y los temas de knowledge para
// que sea autosuficiente — más la advertencia de que es PRIVADO, porque lo es: nombra repos, rutas y
// F-xx, y no pasa el guard de Jira. La decisión de compartirlo es de quien copia; que salga sin el
// aviso, no.
const copied = ref('');       // '' | 'ok' | 'error'
const copiedWhich = ref('');   // qué botón lo dejó así, para pintar sólo ese
let copiedTimer = null;

// EL CORTE PARA COMPARTIR: se saca lo que es MÍO, no lo que «parece interno».
//
// La tentación era filtrar por palabras —borrar lo que diga `harness`, `playground`, `make …`— y es
// justo lo que NO hay que hacer: un filtro por regex se come 88 de 89 menciones y uno confía en él,
// que es peor que no tenerlo. Es la misma lección que el guard de Jira ya dejó escrita.
//
// Se corta por ESTRUCTURA, que el formato ya tiene. Medido sobre la tarea de Alta (89 líneas con
// herramientas, en 12 secciones): el grueso vivía en el `## Registro` —48 de las 89— y en el `Cómo` de
// las anotaciones. Desde el 2026-09-23 las dos cosas son bloques de la pila y el documento ya no las
// trae, así que el corte que queda es el de «Cómo se comprueba».
//
// ⚠ Esto quita el RUIDO de mis herramientas. No es una garantía de privacidad: el cuerpo sigue
// nombrando repos, rutas y hallazgos, y por eso el encabezado lo sigue avisando.
// Las secciones que se van enteras. Son NOMBRES de la plantilla de tareas, no una heurística:
//   · el REGISTRO de qué hice cada día;
//   · CÓMO SE COMPRUEBA, que la plantilla define como «con qué lo probé» — el harness, las suites,
//     los curl contra localhost. Es justo lo que no le sirve a quien lo recibe.
//
// Cada una tiene DOS nombres, porque las tareas viejas usan los de antes: «Registro»/«Bitácora» (que
// sólo conserva una tarea archivada: la historia de las abiertas pasó a la pila) y «Cómo se comprueba»/
// «Cómo probar / validar». Cubrir sólo los nombres nuevos dejaba la mitad de las tareas sin cortar — y el corte que no
// corta es peor que no tenerlo, porque uno cree que sí.
//
// ⚠ «Cómo validar» (20 apariciones) NO entra y no es un olvido: vive del lado PUBLICABLE, que es la
// mitad escrita para QA y ni siquiera llega a `techNotes`. Verificado partiendo cada archivo por el
// marcador: las cuatro de arriba salen todas del cuerpo privado, «Cómo validar» todas de la publicable.
const OWN_SECTIONS = /^(registro|bit[áa]cora|c[óo]mo se comprueba|c[óo]mo probar)\b/i;

// ⚠ Los prefijos van con `^ {0,3}` y NO con `trimStart()`, y esa es la diferencia entre cortar bien
// y dejar contenido huérfano. En markdown un encabezado admite hasta TRES espacios de sangría; con
// CUATRO ya es un bloque de código indentado. Con `trimStart()` la línea `    # 1 · montar el
// comercio` —que es un comentario de shell dentro de un bloque— pasaba por encabezado de nivel 1,
// APAGABA el corte y dejaba escapar el resto de la sección. Se vio corriéndolo, no leyéndolo.
const RE_FENCE  = /^ {0,3}(```|~~~)/;
const RE_TITLE = /^ {0,3}(#{1,6})\s+(.+?)\s*$/;

function trimForSharing(md) {
  const out = [];
  let inBlock = false, inClip = false;
  const save = (l) => { if (!inClip) out.push(l); };
  for (const l of md.split('\n')) {
    // Dentro de un bloque de código un `##` es contenido, no estructura — y acá se BORRA texto, así
    // que confundirlos cuesta caro.
    if (RE_FENCE.test(l)) { inBlock = !inBlock; save(l); continue; }
    if (inBlock) { save(l); continue; }
    const h = RE_TITLE.exec(l);
    // Un encabezado de nivel 1 o 2 abre o cierra el recorte; los `###` de adentro son de su sección.
    if (h && h[1].length <= 2) inClip = OWN_SECTIONS.test(h[2]);
    save(l);
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

function shareText(mode) {
  const i = active.value;
  if (!i) return '';
  const e = efforts.value.find(x => x.id === effortFor(i.Key));
  let body = bodyOf(i.Key);
  if (!body) return '';
  if (mode === 'compartir') body = trimForSharing(body);
  const topics = (e?.knowledge || '').split(',').map(s => s.trim()).filter(Boolean);
  // ⚠ Las líneas en blanco son SIGNIFICATIVAS acá, no decoración: sin la que separa la cita del
  // cuerpo, el primer párrafo se pega al `>` y markdown se lo traga DENTRO del blockquote. Por eso
  // la línea opcional de temas se decide al armar el arreglo y no con un `.filter` de vacíos
  // después — ese filtro se comía también los separadores, que es justo el bug que tenía esto.
  const citation = [`> Cuerpo técnico del tablero, copiado el ${new Date().toLocaleDateString('es-CO')}.`];
  if (topics.length) citation.push(`> Temas de knowledge: ${topics.join(', ')}.`);
  // Decir QUÉ se recortó, y no sólo que se recortó: quien lo recibe tiene que poder pedir lo que falta.
  if (mode === 'compartir') citation.push('> Recortado para compartir: sin «cómo se comprueba», que es con qué lo probé.');
  citation.push('> ⚠ PRIVADO — nombra repos, rutas y hallazgos internos. Esto NO es lo que sale a Jira.');
  const title = `# ${i.Key} · ${e?.title || i.Summary || ''}`.trim();
  return [title, '', ...citation, '', body.trim(), ''].join('\n');
}

async function copyBody(mode) {
  const txt = shareText(mode);
  if (!txt) return;
  clearTimeout(copiedTimer);
  copiedWhich.value = mode;
  copied.value = (await toClipboard(txt)) ? 'ok' : 'error';
  copiedTimer = setTimeout(() => { copied.value = ''; copiedWhich.value = ''; }, 2000);
}

// Dos caminos, y el respaldo cuelga de que el primero FALLE, no de que falte.
//
// ⚠ Esa distinción es el bug que tenía esto y que sólo apareció probándolo: `navigator.clipboard`
// puede EXISTIR y aun así rechazar. Pide contexto seguro **y** documento enfocado, así que tira
// `NotAllowedError` si la pestaña perdió el foco — y como yo miraba sólo si la función existía, el
// respaldo quedaba muerto y el botón se ponía en rojo con la API ahí, disponible.
async function toClipboard(txt) {
  try {
    if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(txt); return true; }
  } catch { /* sigue al respaldo */ }
  try {
    const ta = document.createElement('textarea');
    ta.value = txt;
    ta.style.cssText = 'position:fixed;top:-9999px;opacity:0';
    document.body.appendChild(ta);
    ta.focus(); ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

// Cambiar de tarea limpia el estado: si no, la siguiente se abre mostrando un ✓ de la anterior.
watch(() => active.value?.Key, () => {
  closeArtifact();
  clearTimeout(copiedTimer); copied.value = ''; copiedWhich.value = '';
  foldedDays.value = new Set();
});
/* ── PESTAÑAS DEL EDITOR ─────────────────────────────────────────────────────────────────────────
 * Varias tareas abiertas a la vez, como los archivos en VS Code.
 *
 * ⚠ LA PIEZA QUE HACE QUE ESTO SIRVA ES LA PESTAÑA EN PREVISTA, y es la que se suele saltear. Un clic
 * en el árbol abre la tarea en PREVISTA (en itálica) y el siguiente clic la REEMPLAZA en vez de sumar
 * otra: recorrer 35 tareas deja UNA pestaña, no 35. Se FIJA con doble clic en la fila, con un clic en
 * su propia pestaña, o sola en cuanto hacés algo sobre esa tarea. Sin esto, «abrir varias» se
 * convierte en «tener veinte y no encontrar ninguna» a los diez minutos.
 *
 * Se guardan los OBJETOS y no las claves: una tarea abierta tiene que sobrevivir a que un filtro la
 * saque del árbol. El computed la re-resuelve contra los datos vivos cuando sigue estando. */
const tabItems = ref([]);     // tareas abiertas, en orden
const preview = ref('');       // la clave de la que está en previsualización, si hay alguna
// Las vistas auxiliares se pueden ocultar y siempre se recuperan desde el pie. En una ventana mediana
// arrancan plegadas para que el documento conserve ancho; abrirlas ahí es una decisión temporal y no pisa la
// preferencia que rige las ventanas grandes.
const auxVisible = ref(readPreference('aux-visible', true) !== false);
const COMPACT_DETAIL_THRESHOLD = 1050;
const compactWindow = ref(typeof window !== 'undefined' && window.innerWidth <= COMPACT_DETAIL_THRESHOLD);
const compactDetailOpen = ref(false);
// Adentro de un grupo del escritorio, sin tarea abierta, el panel derecho lista las tareas del grupo. Es una ref y no un
// computed sobre la tarjeta porque la tarjeta se declara más abajo y el watch de anchos lee `showAux` al armarse; la
// pone al día un watch de «EL ESCRITORIO».
const deskGroupOpen = ref(false);
const showAux = computed(() => (!!active.value || deskGroupOpen.value) && auxVisible.value && (!compactWindow.value || compactDetailOpen.value));
function toggleDetail() {
  if (showAux.value && auxShown.value) { hideDetail(); return; }
  makeRoomFor(false);
  auxVisible.value = true;
  if (compactWindow.value) compactDetailOpen.value = true;
  nextTick(applyWidths);
}
const sidebarVisible = ref(readPreference('sidebar-visible', true) !== false);
// La consola muestra sólo las ramas de la tarea enfocada. Su visibilidad y alto sobreviven al cambio
// de tarea, y el botón textual del pie evita que el punto de entrada desaparezca cuando está cerrada.
const branchConsoleVisible = ref(readPreference('repos-console-visible', true) !== false);
const branchConsoleHeight = ref(readPreference('ramas-panel-height', 260) || 260);
const branchPanelToggle = ref(null);
// Mínimo o nada también en alto: con la ventana baja la consola se pliega en vez de quedar en una
// franja de dos filas. Sin ramas es otra cosa —una franja fija de estado vacío, sin manija— y lo
// declara con `data-size="fixed"`.
const viewportHeight = ref(window.innerHeight);
const branchPanelMax = () => Math.min(560, viewportHeight.value - 300);
const branchConsoleShown = computed(() =>
  regionSize(branchConsoleHeight.value, cssSize('--panel-min', 124), branchPanelMax()));
const showBranchConsole = computed(() => branchConsoleVisible.value && !!active.value
  && (!activeTaskBranches.value.branches.length || branchConsoleShown.value > 0));
const branchPanelResize = computed(() => ({
  label: 'Alto de la consola de ramas', axis: 'y', sign: -1, min: () => cssSize('--panel-min', 124),
  max: branchPanelMax, defaultValue: 260, reopen: () => branchConsoleHeight.value,
  // Plegada mide 0 aunque su alto preferido siga guardado: es lo que anuncia la manija.
  get: () => (branchConsoleVisible.value ? branchConsoleShown.value : 0),
  set: (v) => {
    if (!v) branchConsoleVisible.value = false;
    else { branchConsoleHeight.value = v; branchConsoleVisible.value = true; }
  },
  commit: (v) => {
    if (v) savePreference('ramas-panel-height', v);
    savePreference('repos-console-visible', !!v);
  },
}));
function hideBranchConsole() {
  branchConsoleVisible.value = false;
  savePreference('repos-console-visible', false);
  nextTick(() => branchPanelToggle.value?.focus());
}
function showBranchPanel() {
  branchConsoleVisible.value = true;
  savePreference('repos-console-visible', true);
}
// El botón actúa sobre lo que se VE: una consola plegada por falta de alto se abre en su mínimo.
function toggleBranchConsole() {
  if (showBranchConsole.value) { hideBranchConsole(); return; }
  branchConsoleHeight.value = reopenSize(branchConsoleHeight.value, cssSize('--panel-min', 124), Infinity, 260);
  showBranchPanel();
}
/* ── RECORRIDO CENTRAL Y PESTAÑAS DEL SIDEBAR DERECHO ─────────────────────────────────────────────
 * El centro es una línea de tiempo de días. A la derecha quedan Jira, Pendientes y los Artifacts
 * de la tarea como consultas en paralelo. */

/* Las vistas de consulta de UNA tarea comparten todo el alto de la región. Con acordeón, seis
 * encabezados le quitaban espacio a Jira y la descripción terminaba dentro de una tarjeta pequeña;
 * las pestañas dejan un solo riel compacto y un cuerpo continuo. La evidencia para continuar vive
 * en el centro; Jira abre primero porque es la consulta secundaria más frecuente. */
const activeAuxView = ref('jira');

// ── LO DE JARVIS DE LA TAREA (`jarvis:` del task.md; /api/jarvis, server/cmd/web/jarvis.go) ──────────────────
// La tarea nombra proyectos de Jarvis (`shopify`) y corridas vinculadas (su id). La pestaña muestra cada proyecto con
// su escalera y sus corridas recientes; vincular o desvincular escribe sólo la línea `jarvis:`. Jarvis no sabe de
// tareas: la relación la elige el tablero.
const jarvisLinksOf = (key) => {
  const raw = efforts.value.find((e) => e.id === effortFor(key))?.jarvis || '';
  return raw.split(',').map((s) => s.trim()).filter(Boolean);
};
const jarvisView = ref(null);
const jarvisLoading = ref(false);
let jarvisRequest = 0;
async function loadJarvis() {
  const id = effortFor(active.value?.Key);
  if (!id) { jarvisView.value = null; return; }
  const n = ++jarvisRequest;
  jarvisLoading.value = true;
  try {
    const j = await (await fetch(`${SERVER}/api/jarvis?effort=${id}`)).json();
    if (n === jarvisRequest) jarvisView.value = j;
  } catch (e) {
    if (n === jarvisRequest) jarvisView.value = { error: 'El tablero no contestó: ' + e.message, projects: [], runs: [] };
  } finally {
    if (n === jarvisRequest) jarvisLoading.value = false;
  }
}
async function setJarvisLink(runId, link) {
  const id = effortFor(active.value?.Key);
  const r = await fetch(`${SERVER}/api/jarvis`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ effort: id, [link ? 'add' : 'remove']: runId }) });
  const j = await r.json();
  if (j.error) { jarvisView.value = { ...jarvisView.value, error: j.error }; return; }
  const e = efforts.value.find((x) => x.id === id);
  if (e) e.jarvis = j.links.join(',');
  await loadJarvis();
}
const jarvisRunsOf = (project) => (jarvisView.value?.runs || []).filter((r) => !r.linked && r.projectId === project);
const jarvisLinkedRuns = computed(() => (jarvisView.value?.runs || []).filter((r) => r.linked));
const jarvisWhen = (at) => {
  const d = new Date(at);
  return isNaN(d) ? '' : d.toLocaleDateString('es-CO', { day: 'numeric', month: 'short' }) + ' · ' +
    d.toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit', hour12: false });
};
const auxOpen = (id) => activeAuxView.value === id;
// Salir de Artifacts cierra el visor (y devuelve el ancho si se había ensanchado).
watch(activeAuxView, (view) => { if (view !== 'artifacts') closeArtifact(); });
watch([activeAuxView, () => active.value?.Key], ([view]) => { if (view === 'jarvis') loadJarvis(); });
// Elige la vista Y muestra la región. Desde el riel da lo mismo —si lo ves, la región está abierta—,
// pero el avance de pendientes del encabezado vive afuera: con la región plegada (o una ventana de
// ≤1050px, donde arranca plegada) cambiaba la pestaña de algo oculto y el clic no hacía nada visible.
function openAux(id) {
  activeAuxView.value = id;
  if (showAux.value) return;
  auxVisible.value = true;
  if (compactWindow.value) compactDetailOpen.value = true;
}
const auxViews = computed(() => taskTabs.value);
function auxTabsKeyboard(event, id) {
  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
  event.preventDefault();
  const ids = auxViews.value.map((view) => view.id);
  const currentValue = ids.indexOf(id);
  const upcoming = event.key === 'Home' ? 0 : event.key === 'End' ? ids.length - 1
    : (currentValue + (event.key === 'ArrowRight' ? 1 : -1) + ids.length) % ids.length;
  activeAuxView.value = ids[upcoming];
  nextTick(() => event.currentTarget.parentElement?.querySelector(`[data-view="${ids[upcoming]}"]`)?.focus());
}

/* ── LAS MANIJAS DE LOS DOS SIDEBARS ──────────────────────────────────────────────────────────────
 * ⚠ El ancho se escribe en el `.workbench`, no en `:root`: así es de ESTA herramienta y no pisa el
 * default que declara `workbench.css` para las demás. Y se persiste — un ancho que se pierde al refrescar
 * es peor que no poder cambiarlo, porque lo volvés a ajustar cada vez. */
// ⚠ El tope NO puede ser un número fijo: tiene que dejarle al EDITOR un ancho usable. Medido
// arrastrando en una ventana de 927px — con la ficha en 463 el editor quedaba en 164px, o sea el
// documento en una columna de veinte caracteres. El máximo se calcula contra la ventana y el ancho
// de la OTRA columna, así que el editor nunca baja de `--editor-min`.
/* ── EL ANCHO DE LOS DOS SIDEBARS ────────────────────────────────────────────────────────────────
 * ⚠ El ancho PREFERIDO y el APLICADO son dos cosas distintas, y confundirlos era el bug: si para que
 * entre achico la variable CSS, la próxima vez que la ventana crezca la columna se queda chica — tu
 * elección se perdió sin que la cambiaras. `preferido` es lo que vos elegiste (y lo que se guarda);
 * lo que se pinta es `min(preferido, lo que hay)`.
 *
 * Y el reparto tiene orden: cuando no entra, se achica primero el AUXILIARYBAR —es el accesorio— y
 * sólo si aún no alcanza se toca el de las tareas, que es por donde se navega. */
// ⚠ Y desde el 2026-09-24 el reparto es «mínimo o nada» (`fitRegions` de `workbench.js`): si no entra,
// primero se achican las dos hasta `--sidebar-min`, después se pliegan las vistas y al final las tareas.
// Antes apretaba la lista de tareas a 160px, debajo de su propio mínimo, con los títulos cortados.
// Lo que se pliega por falta de lugar no toca la preferencia: vuelve cuando la ventana crece.
const WIDTHS = {
  '--sidebar-w': ['sidebar-w', 520],
  '--auxiliarybar-w': ['aux-w', 760],
};
const preferred = {
  '--sidebar-w': readPreference('sidebar-w', 0) || 300,
  '--auxiliarybar-w': readPreference('aux-w', 0) || 340,
};
// Lo que se pinta: 0 es plegada, por preferencia o por falta de lugar. Arranca con la preferida para
// que el primer frame ya tenga la lista (lo corrige `applyWidths` al montar).
const sidebarShown = ref(sidebarVisible.value ? preferred['--sidebar-w'] : 0);
const auxShown = ref(0);
const sideMin = () => cssSize('--sidebar-min', 240);
const editorMin = () => cssSize('--editor-min', 360);

function applyWidths() {
  const wb = document.querySelector('.workbench');
  // ⚠ Sin layout no hay nada que repartir, y repartir cero pliega las dos columnas y las deja ahí.
  // Pasa de verdad: una pestaña oculta, una página restaurada de la caché de atrás/adelante o una
  // vista de impresión informan `innerWidth: 0`. El `resize` vuelve a llamar cuando haya.
  if (!wb || !window.innerWidth) return;
  const [aux, sb] = fitRegions(window.innerWidth - editorMin(), [
    { size: showAux.value ? Math.min(WIDTHS['--auxiliarybar-w'][1], preferred['--auxiliarybar-w']) : 0, min: sideMin() },
    { size: sidebarVisible.value ? Math.min(WIDTHS['--sidebar-w'][1], preferred['--sidebar-w']) : 0, min: sideMin() },
  ]);
  sidebarShown.value = sb;
  auxShown.value = aux;
  wb.style.setProperty('--sidebar-w', sb + 'px');
  wb.style.setProperty('--auxiliarybar-w', aux + 'px');
  nextTick(() => refreshResizers(wb));
}

function resizeOptions(cssVar, sign) {
  const [key, limit] = WIDTHS[cssVar];
  const isSidebar = cssVar === '--sidebar-w';
  const root = () => document.querySelector('.workbench');
  return {
    label: isSidebar ? 'Ancho de la lista de tareas' : 'Ancho de las vistas de la tarea',
    min: sideMin, sign, defaultValue: isSidebar ? 300 : 340,
    max: () => Math.min(limit, window.innerWidth - (isSidebar ? auxShown.value : sidebarShown.value) - editorMin()),
    get: () => (isSidebar ? sidebarShown.value : auxShown.value),
    // 0 es plegar, igual que el botón del pie; la medida preferida queda como la última abierta.
    set: (v) => {
      if (!v) {
        // Se pinta 0 en el acto: la manija anuncia lo que se ve, sin esperar al próximo reparto.
        if (isSidebar) { sidebarVisible.value = false; sidebarShown.value = 0; }
        else { hideDetail(); auxShown.value = 0; }
        return;
      }
      preferred[cssVar] = v;
      if (isSidebar) sidebarShown.value = v; else auxShown.value = v;
      root().style.setProperty(cssVar, v + 'px');
    },
    reopen: () => preferred[cssVar],
    commit: () => savePreference(key, preferred[cssVar]),
  };
}

// El botón del pie actúa sobre lo que se VE: una columna plegada por falta de lugar se abre, y si no
// entra ni en su mínimo se pliega la del otro lado, porque el pedido es explícito y gana.
function makeRoomFor(isSidebar) {
  const room = window.innerWidth - editorMin() - (isSidebar ? auxShown.value : sidebarShown.value);
  const want = preferred[isSidebar ? '--sidebar-w' : '--auxiliarybar-w'];
  if (reopenSize(want, sideMin(), room)) return;
  if (isSidebar) hideDetail(); else sidebarVisible.value = false;
}
function toggleSidebar() {
  if (sidebarShown.value) { sidebarVisible.value = false; return; }
  makeRoomFor(true);
  sidebarVisible.value = true;
  nextTick(applyWidths);
}
function hideDetail() {
  if (compactWindow.value) compactDetailOpen.value = false;
  else auxVisible.value = false;
}

// Se re-acomoda al abrir, al cambiar el tamaño de la ventana y cuando la ficha aparece o se va —
// que es cuando cambia cuánto hay para repartir.
function updateLayout() {
  if (taskMenu.value) closeTaskMenu();
  viewportHeight.value = window.innerHeight;
  const compact = window.innerWidth <= COMPACT_DETAIL_THRESHOLD;
  if (compact && !compactWindow.value) compactDetailOpen.value = false;
  compactWindow.value = compact;
  applyWidths();
}
onMounted(() => { updateLayout(); window.addEventListener('resize', updateLayout); });
/* EL TEMA DE LOS DOCUMENTOS (Miguel, 2026-12-21): un HTML que se abre acá (el escritorio, la pestaña Artifacts) y
   enlaza `document.js` (tools/ui) se pinta con el tema y la paleta del tablero, que son los de Cockpit. Se le mandan
   con el mismo mensaje que Cockpit le manda a cada herramienta: cuando avisa que está listo y cada vez que cambian. */
function themeMessages() {
  const root = document.documentElement;
  return [
    { cockpit: true, type: 'theme', theme: root.classList.contains('dark') ? 'dark' : 'light' },
    { cockpit: true, type: 'palette', palette: root.getAttribute('data-palette') || 'default' },
  ];
}
function sendTheme(target) {
  for (const message of themeMessages()) { try { target.postMessage(message, '*'); } catch { /* el marco ya no está */ } }
}
function onDocumentReady(e) {
  if (e.data?.cockpit === true && e.data.type === 'document-ready' && e.source) sendTheme(e.source);
}
let themeWatcher = null;
onMounted(() => {
  window.addEventListener('message', onDocumentReady);
  themeWatcher = new MutationObserver(() => {
    for (const frame of document.querySelectorAll('iframe')) if (frame.contentWindow) sendTheme(frame.contentWindow);
  });
  themeWatcher.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'data-palette'] });
});
onUnmounted(() => { window.removeEventListener('message', onDocumentReady); themeWatcher?.disconnect(); });
onUnmounted(() => window.removeEventListener('resize', updateLayout));
watch([() => !!active.value, showAux, sidebarVisible], () => nextTick(applyWidths));
watch(auxVisible, (v) => savePreference('aux-visible', v));
watch(sidebarVisible, (v) => savePreference('sidebar-visible', v));
const openTabs = computed(() =>
  tabItems.value.map((t) => unfiltered.value.find((x) => x.Key === t.Key) || t));

function openTask(task, pin = false) {
  const taskChange = active.value?.Key !== task.Key;
  const existing = tabItems.value.some((t) => t.Key === task.Key);
  if (!existing) {
    tabItems.value = preview.value && !pin
      ? tabItems.value.map((t) => (t.Key === preview.value ? task : t))
      : [...tabItems.value, task];
    preview.value = pin ? '' : task.Key;
  } else if (pin && preview.value === task.Key) {
    preview.value = '';
  }
  active.value = task;
  if (taskChange) {
    activeAuxView.value = 'jira';
  }
}
function closeTab(k) {
  const i = tabItems.value.findIndex((t) => t.Key === k);
  if (i < 0) return;
  // Cerrada antes de que llegaran todos los datos: que la restauración no la vuelva a abrir.
  if (pendingTabs) pendingTabs = pendingTabs.filter((slug) => slug !== taskSlug(tabItems.value[i]));
  tabItems.value = tabItems.value.filter((t) => t.Key !== k);
  if (preview.value === k) preview.value = '';
  // Al cerrar la activa se enfoca la VECINA —la de la derecha, y si no hay, la de la izquierda—, no se
  // cae al sprint: cerrar una de cinco y perder el contexto de las otras cuatro sería un castigo.
  if (active.value?.Key === k) {
    const sig = tabItems.value[i] || tabItems.value[i - 1] || null;
    active.value = sig || null;
    if (sig) {
      activeAuxView.value = 'jira';
    }
  }
}

/* ── RUTAS Y PESTAÑAS ──────────────────────────────────────────────────────────────────────────
 * El estado visible vive también en la URL: `#/tareas/context` o `#/tareas/core-543`. Se usa hash
 * routing porque Tablero se sirve como archivos estáticos y una recarga de `/tareas/context`
 * dependería de que cada servidor conociera el fallback a index.html. El hash sobrevive igual a una
 * recarga, se puede copiar y funciona con atrás/adelante sin tocar el server.
 *
 * Los contenedores locales se nombran por su título canónico; las tareas de Jira por su clave. No se
 * usa el id local porque puede renumerarse al consolidar archivos. */
const routeSlug = (value) => withoutAccents(value).trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const taskSlug = (task) => task._local ? routeSlug(task.Summary) : task.Key.toLowerCase();
const tasksForRoute = () => {
  const unique = new Map();
  for (const task of [...issues.value, ...bySprint.value.flatMap(g => g.issues || []), ...allLocals.value]) {
    if (!unique.has(task.Key)) unique.set(task.Key, task);
  }
  return [...unique.values()];
};

/* La ruta dice QUÉ se mira y, de una tarea, con qué pestaña del sidebar derecho:
 *   (sin hash)                          el sprint, la bienvenida
 *   #/tareas/core-543                   la tarea, con Jira (el default no se escribe)
 *   #/tareas/context?vista=pendientes   la tarea, con Pendientes (o `artifacts`)
 *   #/importar                          sin tarea, «Traer de Jira» en el editor
 *   #/escritorio/ecommerce[/frentes.html]  una tarjeta del escritorio y, si se eligió, uno de sus archivos
 * Otra tarea u otra vista del editor entra al historial (push); otra pestaña lo reemplaza, porque
 * recorrer las tres caras de una tarea no es navegar. Los enlaces viejos `#/tareas/<slug>` son la
 * misma ruta sin parámetros, así que siguen abriendo. */
// La tarjeta del escritorio abierta y su archivo (ver «EL ESCRITORIO» más abajo). Se declaran acá porque la ruta los
// lee al armarse, antes de que se defina el resto del escritorio.
const deskCardId = ref(null);
const deskFile = ref(null);
const deskItem = ref(1); // en un archivo de puntos (`kind: points`), cuál está abierto, desde 1
const AUX_DEFAULT = 'jira';
const IMPORT_ROUTE = 'importar';
const DESK_ROUTE = 'escritorio';
// ruta ↔ vista del editor sin tarea
const EDITOR_VIEW_ROUTES = { [IMPORT_ROUTE]: 'jira' };
const currentRoute = computed(() => {
  if (active.value) {
    return hashRoute(['tareas', taskSlug(active.value)], { vista: activeAuxView.value }, { vista: AUX_DEFAULT });
  }
  const route = Object.keys(EDITOR_VIEW_ROUTES).find(r => isOpen(EDITOR_VIEW_ROUTES[r]));
  if (route) return hashRoute([route]);
  return deskCardId.value ? hashRoute([DESK_ROUTE, deskCardId.value, deskFile.value], { item: deskItem.value }, { item: 1 }) : '';
});
const routePath = (hash) => readHashRoute(hash).parts.join('/');
// ATRÁS Y ADELANTE, como un navegador (Miguel, 2026-12-21: «le daría más usabilidad que la miga de pan»). Cada entrada
// que escribe el tablero lleva su lugar en `history.state` (`tableroNav`), y las flechas sólo se habilitan si hay adónde
// ir DENTRO del tablero: en Cockpit corre en un iframe, y un `history.back()` en la primera entrada saldría de la página.
// `navTop` es la última entrada a la que se llegó; vive en sessionStorage para que una recarga no la pierda.
const NAV_TOP_KEY = 'tablero:nav-top';
const navIndex = ref(Number(window.history.state?.tableroNav) || 0);
const navTop = ref(Math.max(navIndex.value, Number(sessionStorage.getItem(NAV_TOP_KEY)) || 0));
const canGoBack = computed(() => navIndex.value > 0);
const canGoForward = computed(() => navIndex.value < navTop.value);
function writeRoute(hash, push) {
  const url = `${window.location.pathname}${window.location.search}${hash}`;
  if (`${window.location.pathname}${window.location.search}${window.location.hash}` === url) return;
  const index = push ? navIndex.value + 1 : navIndex.value;
  window.history[push ? 'pushState' : 'replaceState']({ ...(window.history.state || {}), tableroNav: index }, '', url);
  if (!push) return;
  // Navegar después de volver atrás descarta lo que estaba adelante, igual que en el navegador.
  navIndex.value = index;
  navTop.value = index;
  sessionStorage.setItem(NAV_TOP_KEY, String(index));
}
function goBack() { if (canGoBack.value) window.history.back(); }
function goForward() { if (canGoForward.value) window.history.forward(); }
// Deja abierta sólo la vista del editor `view` (o ninguna, con null).
function setEditorView(view) {
  if (EDITOR_VIEWS.every(id => isOpen(id) === (id === view))) return;
  const n = new Set(sections.value);
  for (const id of EDITOR_VIEWS) id === view ? n.add(id) : n.delete(id);
  sections.value = n;
}

/* Las pestañas FIJADAS se recuerdan (`tablero:open-tabs`, sus slugs en orden) y vuelven al recargar;
 * la que está en previsualización no, porque todavía no se eligió. Se guardan slugs —lo mismo que la
 * ruta— y no claves: el id de una local puede renumerarse al consolidar archivos.
 * ⚠ Reabrirlas NO enfoca ninguna: al entrar sin tarea en la URL el editor muestra el sprint (ver
 * tablero/CLAUDE.md). Las locales llegan después que Jira, así que la lista queda PENDIENTE hasta la
 * última restauración: recién ahí se descartan las que ya no existen y se vuelve a guardar. */
let pendingTabs = (() => {
  const saved = readPreference('open-tabs', []);
  return Array.isArray(saved) ? saved.filter((slug) => typeof slug === 'string') : [];
})();
function restoreTabs(settle) {
  if (!pendingTabs) return;
  const known = new Map(tasksForRoute().map((task) => [taskSlug(task), task]));
  const found = pendingTabs.map((slug) => known.get(slug)).filter(Boolean);
  const keys = new Set(found.map((task) => task.Key));
  if (found.length) tabItems.value = [...found, ...tabItems.value.filter((task) => !keys.has(task.Key))];
  if (keys.has(preview.value)) preview.value = '';
  if (settle) pendingTabs = null;
}
watch([tabItems, preview], () => {
  if (pendingTabs) return;
  savePreference('open-tabs', tabItems.value.filter((task) => task.Key !== preview.value).map(taskSlug));
});

let routesReady = false;
// `settle` es la última pasada, con todos los datos: una ruta que todavía no se puede cumplir puede
// ser una local que no llegó; en la última ya es una que no existe, y abre el estado inicial.
function restoreRoute({ settle = false } = {}) {
  if (!routesReady) return;
  restoreTabs(settle);
  const { parts, params } = readHashRoute(window.location.hash);
  const [view, slug] = parts;
  let fulfilled = !parts.length || (Object.hasOwn(EDITOR_VIEW_ROUTES, view ?? '') && parts.length === 1);
  if (fulfilled) {
    active.value = null;
    setEditorView(EDITOR_VIEW_ROUTES[view] ?? null);
    if (!parts.length) closeDeskCard();
  } else if (view === DESK_ROUTE && (parts.length === 2 || parts.length === 3)) {
    // La tarjeta se abre aunque el escritorio todavía no haya llegado: la vista espera a que llegue.
    openDeskCard(slug, parts[2] ?? null, Number(params.get('item')) || 1);
    fulfilled = true;
  } else if (view === 'tareas' && parts.length === 2) {
    const task = tasksForRoute().find(item => taskSlug(item) === slug.toLowerCase());
    if (task) {
      if (task._local) showLocals.value = true;
      openTask(task, true);
      const vista = params.get('vista');
      activeAuxView.value = taskTabs.value.some((tab) => tab.id === vista) ? vista : AUX_DEFAULT;
      fulfilled = true;
    }
  }
  if (!fulfilled) {
    if (!settle) return;
    active.value = null;
    setEditorView(null);
    closeDeskCard();
  }
  // La URL queda en su forma canónica (sin lo que no se pudo cumplir) SIN sumar una entrada.
  writeRoute(currentRoute.value, false);
}
const onHistoryNavigate = () => {
  navIndex.value = Number(window.history.state?.tableroNav) || 0;
  restoreRoute({ settle: true });
};
onMounted(() => window.addEventListener('popstate', onHistoryNavigate));
onUnmounted(() => window.removeEventListener('popstate', onHistoryNavigate));

// ⚠ Cualquier camino que enfoque una tarea tiene que dejarle su pestaña y su ruta: el handoff a QA
// setea `active` directo, y sin este punto único el editor y la URL podrían contradecirse.
watch(active, (t) => {
  if (t && !tabItems.value.some((x) => x.Key === t.Key)) tabItems.value = [...tabItems.value, t];
});
// Una sola escritura por cambio, cuando ya se asentó todo lo que cambió junto: `openTask` mueve la
// tarea y la pestaña a la vez, y eso es UNA navegación. Restaurar ya dejó la URL igual, así que acá no
// escribe nada.
watch(currentRoute, (hash) => {
  if (routesReady) writeRoute(hash, routePath(hash) !== routePath(window.location.hash));
});

// ── PENDIENTES ───────────────────────────────────────────────────────────────────────────────────
// Lo que queda por hacer, sacado de las casillas del CUERPO (ver `pending.go` para el parser y el
// porqué del corte antes de la publicable). No se escriben ni se tildan desde acá a propósito: el
// cuerpo es el archivo, y editarlo por dos caminos es cómo se desincronizan las cosas.
const pendingOf = (key) => efforts.value.find(e => e.id === effortFor(key))?.pending || [];
// Lo que se cuenta son los ABIERTOS. Medido sobre las 41 tareas: 37 casillas escritas y 1 tildada —
// nadie vuelve a marcarlas—, así que el total diría "hay deuda" incluso cuando ya no queda nada.
const remaining = (key) => pendingOf(key).filter(p => !p.done).length;
// La barra de la cabecera no intenta adivinar el avance real: sólo expresa lo que sí está registrado
// en las casillas. Por eso muestra tanto el numerador como el total y lleva al detalle para corregir
// una tarea que se trabajó pero quedó sin tildar.
const pendingProgressOf = (key) => {
  const total = pendingOf(key).length;
  const doneItems = total - remaining(key);
  return total ? { total, done: doneItems, percent: Math.round(doneItems * 100 / total) } : null;
};

// Agrupados por el encabezado bajo el que se escribieron: en una tarea larga los pendientes vienen de
// frentes distintos («Pendientes», «Cerrar con negocio», «Al retomar»), y en una lista plana se leen
// todos como si fueran lo mismo.
const pendingBySection = (key) => {
  const groups = [];
  for (const p of pendingOf(key)) {
    const tit = p.section || 'Sin sección';
    const g = groups.find(x => x.tit === tit);
    (g || groups[groups.push({ tit, items: [] }) - 1]).items.push(p);
  }
  return groups;
};

// El sidebar conserva las consultas que se necesitan en paralelo: el contrato publicado (Jira), el
// checklist detallado (Pendientes) y lo que produjo la tarea (Artifacts). El razonamiento y la historia
// quedan en el centro; un artifact es una salida externa, no parte de esa lectura.
const taskTabs = computed(() => {
  const key = active.value?.Key;
  const tabs = [
    { id: 'jira', label: 'Jira' },
    { id: 'pendientes', label: 'Pendientes', count: remaining(key), alert: active.value?.StatusCategory === 'done' && remaining(key) > 0 },
    // Siempre se ve: si la tarea aún no dejó nada, la pestaña explica esa ausencia en vez de
    // desaparecer y hacer parecer que Tablero no tiene lugar para sus artifacts.
    { id: 'artifacts', label: 'Artifacts', count: key ? taskArtifacts(key).length : 0 },
  ];
  // Jarvis sólo si la tarea nombra algo suyo en `jarvis:`: una pestaña vacía pidiendo que la llenen no sirve.
  if (jarvisLinksOf(key).length) tabs.push({ id: 'jarvis', label: 'Jarvis', count: jarvisLinksOf(key).length });
  return tabs;
});
watch(auxViews, (views) => {
  if (!views.some((view) => view.id === activeAuxView.value)) activeAuxView.value = 'jira';
});
// Los atajos globales. `/` y Ctrl/Cmd+K llevan al buscador; Escape cierra el menú de la fila y, sin menú,
// la pestaña activa. ⚠ Escape sólo vale con el foco en el cuerpo, en el árbol o en la barra de pestañas:
// adentro de la tarea ya lo atiende `TaskEditor`, y en un menú, un campo, la consola o las vistas es de ellos.
const isEditable = (el) => !!el?.closest?.('input, textarea, select, [contenteditable=""], [contenteditable="true"]');
async function focusSearch() {
  if (!sidebarShown.value) toggleSidebar();
  await nextTick();
  await nextTick();
  searchInput.value?.focus();
  searchInput.value?.select();
}
const closeOnEsc = (e) => {
  if (e.defaultPrevented || e.isComposing) return;
  const target = e.target instanceof Element ? e.target : null;
  if (e.key === 'Escape') {
    if (taskMenu.value) { closeTaskMenu(true); return; }
    if (!active.value || isEditable(target) || document.querySelector('.region-menu')) return;
    if (target && target !== document.body && !target.closest('.tree-row, .editor-tabs')) return;
    e.preventDefault();
    closeTab(active.value.Key);
    return;
  }
  const slash = e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey;
  const palette = e.key.toLowerCase() === 'k' && (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey;
  if ((slash || palette) && !isEditable(target) && !taskMenu.value) {
    e.preventDefault();
    void focusSearch();
  }
};
const closeTaskMenuOutside = (e) => {
  if (taskMenu.value && !taskMenuEl.value?.contains(e.target) && !taskMenuOrigin?.contains(e.target)) closeTaskMenu();
};
const closeTaskMenuOnScroll = (e) => {
  if (taskMenu.value && !taskMenuEl.value?.contains(e.target)) closeTaskMenu();
};
onMounted(() => {
  window.addEventListener('keydown', closeOnEsc);
  document.addEventListener('pointerdown', closeTaskMenuOutside, true);
  document.addEventListener('scroll', closeTaskMenuOnScroll, true);
});
onUnmounted(() => {
  window.removeEventListener('keydown', closeOnEsc);
  document.removeEventListener('pointerdown', closeTaskMenuOutside, true);
  document.removeEventListener('scroll', closeTaskMenuOnScroll, true);
  clearTimeout(copiedTimer);
});
// ── EL ESCRITORIO: lo que se ve sin ninguna tarea abierta (/api/desk, internal/desk, `data/desk.json`) ─────────────
// Tarjetas, como las carpetas de un escritorio: un proyecto o un frente cada una. Reemplaza al home del sprint (la
// daily, la jornada, los indicadores y la agenda) desde el 2026-12-20, por decisión de Miguel: el home es su lugar de
// trabajo, no un tablero de métricas. Por ahora sólo se agregan a mano con «+»; la idea es que las maneje Claude.
const deskCards = ref([]);
const deskError = ref('');
async function loadDesk() {
  try {
    const j = await (await fetch(`${SERVER}/api/desk`)).json();
    if (j.error) { deskError.value = j.error; return; }
    deskCards.value = j.cards || [];
    deskError.value = '';
  } catch { deskError.value = 'no se pudo leer el escritorio: ¿está arriba el servidor del tablero?'; }
}
// Adentro de una tarjeta: sus archivos (los lista el server de `data/desk/<tarjeta>/`) y, si se eligió, uno abierto.
// Es parte de la ruta (`#/escritorio/<tarjeta>[/<archivo>]`), así que vuelve al recargar y con atrás.
const deskCard = computed(() => deskCards.value.find((card) => card.id === deskCardId.value) || null);
function openDeskCard(id, file = null, item = 1) {
  active.value = null;
  setEditorView(null);
  deskCardId.value = id;
  deskFile.value = file;
  deskItem.value = item;
}
// Desde el escritorio, una tarjeta que nombra su archivo (`open`) entra directo a él; si no, a la lista de archivos.
const enterDeskCard = (card) => openDeskCard(card.id, card.open || null);
// Un .json de la tarjeta se lee acá: si es de puntos (`kind: points`, como `frentes.json`) lo dibuja el tablero con
// su tema —y con eso la paleta de Cockpit—; si no, se muestra como texto. Lo demás (un HTML) va en un iframe.
const deskDoc = ref(null);
const deskDocError = ref('');
const deskIsJson = computed(() => /\.json$/i.test(deskFile.value || ''));
// Un .md se lee como texto y se pinta como documento (Miguel, 2026-12-21: «que los muestre en ese formato y no en
// texto»), con el mismo `renderMarkdown` del visor de artifacts y sus estilos (`.md-body`).
const MARKDOWN_FILE = /\.(md|markdown)$/i;
const deskIsMarkdown = computed(() => MARKDOWN_FILE.test(deskFile.value || ''));
const deskMarkdown = ref('');
watch([deskCardId, deskFile], async ([card, file]) => {
  deskDoc.value = null;
  deskMarkdown.value = '';
  deskDocError.value = '';
  const markdown = MARKDOWN_FILE.test(file || '');
  if (!card || !file || !(markdown || /\.json$/i.test(file))) return;
  try {
    const res = await fetch(deskFileUrl(card, file), { cache: 'no-store' });
    if (!res.ok) throw new Error(`el archivo no está (${res.status})`);
    const content = markdown ? renderMarkdown(await res.text()) : await res.json();
    if (deskCardId.value !== card || deskFile.value !== file) return;
    if (markdown) deskMarkdown.value = content; else deskDoc.value = content;
  } catch (err) { deskDocError.value = err instanceof Error ? err.message : 'no se pudo leer el archivo'; }
});
const deskPoint = computed(() => deskDoc.value?.items?.[deskItem.value - 1] || null);
// La gráfica de un punto: el largo de cada barra es contra el tope (`max`, o la barra más larga) y el número va en pesos
// colombianos de escritura, con punto de mil.
function chartWidth(row, chart) {
  const top = chart.max || Math.max(...chart.rows.map(r => r.value || 0)) || 1;
  return `${Math.max(0.5, (100 * (row.value || 0)) / top)}%`;
}
// Las celdas de una matriz: un signo y su nombre, para que no dependa sólo del color.
const MATRIX_MARKS = { yes: { icon: '✓', label: 'sí' }, part: { icon: '◐', label: 'en parte' }, no: { icon: '✕', label: 'no' },
                       unknown: { icon: '?', label: 'sin verificar' }, none: { icon: '', label: 'no aplica' } };
function chartValue(value, chart) {
  return `${Number(value || 0).toLocaleString('es-CO')}${chart.unit === '%' ? ' %' : chart.unit ? ` ${chart.unit}` : ''}`;
}
function closeDeskCard() { deskCardId.value = null; deskFile.value = null; }
// LA CASITA (Miguel, 2026-12-21): primera en la banda del editor, lleva al escritorio con sus carpetas principales
// desde donde sea: suelta la tarea enfocada (sus pestañas siguen abiertas) y sale de la carpeta. Entra al historial.
const atHome = computed(() => !active.value && !deskCardId.value);
function goHome() { active.value = null; closeDeskCard(); }
// UN GRUPO (Miguel, 2026-12-21): la tarjeta junta tareas (`tasks` en `desk.json`) y muestra sus artifacts como
// subcarpetas, sin moverlos. Un artifact de una tarea se nombra en la ruta como `tasks/<slug>/<archivo>` y se sirve de
// donde vive (`/artifacts/<slug>/<archivo>`); por eso una subcarpeta propia de la tarjeta no puede llamarse `tasks`.
const TASK_FILE_PREFIX = 'tasks/';
const taskFileName = (slug, name) => `${TASK_FILE_PREFIX}${slug}/${name}`;
// Un tema de knowledge se nombra igual, `knowledge/<tema>/rules.md`, y se sirve por `/desk-knowledge/`: sólo su rules.md.
const TOPIC_FILE_PREFIX = 'knowledge/';
const topicFileName = (topic) => `${TOPIC_FILE_PREFIX}${topic}/rules.md`;
const deskFileUrl = (card, name) => {
  if (name.startsWith(TASK_FILE_PREFIX)) {
    const [slug, ...rest] = name.slice(TASK_FILE_PREFIX.length).split('/');
    return `${SERVER}/artifacts/${encodeURIComponent(slug)}/${rest.map(encodeURIComponent).join('/')}`;
  }
  if (name.startsWith(TOPIC_FILE_PREFIX)) {
    return `${SERVER}/desk-knowledge/${encodeURIComponent(name.slice(TOPIC_FILE_PREFIX.length).split('/')[0])}/rules.md`;
  }
  return `${SERVER}/desk/${encodeURIComponent(card)}/${name.split('/').map(encodeURIComponent).join('/')}`;
};
// EL ÁRBOL (Miguel, 2026-12-21): una tarjeta con `parent` va adentro de su madre. El escritorio muestra sólo las raíces
// (y una huérfana, cuya madre no existe, para que no desaparezca); adentro de una carpeta, primero sus subcarpetas.
const deskById = computed(() => new Map(deskCards.value.map((card) => [card.id, card])));
const deskRoots = computed(() => deskCards.value.filter((card) => !card.parent || !deskById.value.has(card.parent)));
const deskChildren = (id) => deskCards.value.filter((card) => card.parent === id && card.id !== id);
// La cadena de madres de una carpeta, de la raíz a ella (para la miga de pan); corta si alguien armó un ciclo.
function deskTrail(id) {
  const trail = [];
  for (let card = deskById.value.get(id); card && !trail.includes(card); card = deskById.value.get(card.parent)) trail.unshift(card);
  return trail;
}
// Las tareas de una carpeta y de todo lo que tiene adentro, sin repetir: las propias primero. Es lo que lista el panel
// derecho, así «Entidades» muestra todas las de sus entidades.
function deskTreeTasks(id, seen = new Set()) {
  if (seen.has(id)) return [];
  seen.add(id);
  const card = deskById.value.get(id);
  if (!card) return [];
  const out = [...(card.groupTasks || [])];
  for (const child of deskChildren(id)) out.push(...deskTreeTasks(child.id, seen));
  return out.filter((task, i) => out.findIndex((other) => other.slug === task.slug) === i);
}
const deskGroupTasks = computed(() => (deskCardId.value ? deskTreeTasks(deskCardId.value) : []));
// Los TAGS: en qué otras carpetas está una tarea. Se cuenta sólo donde la carpeta la tiene propia (no por herencia).
const deskTagsBySlug = computed(() => {
  const tags = new Map();
  for (const card of deskCards.value) {
    for (const task of card.groupTasks || []) {
      if (!tags.has(task.slug)) tags.set(task.slug, []);
      tags.get(task.slug).push(card);
    }
  }
  return tags;
});
// Las de otro lado: ni la carpeta abierta ni las que tiene adentro (en «Entidades», decir «también en Finandina» sobra).
const otherFolders = (slug) => (deskTagsBySlug.value.get(slug) || [])
  .filter((card) => !deskTrail(card.id).some((up) => up.id === deskCardId.value));
// Una carpeta en el escritorio: cuántas subcarpetas, tareas (con las de adentro) y archivos tiene.
function deskCardCount(card) {
  const parts = [];
  const children = deskChildren(card.id).length;
  const tasks = deskTreeTasks(card.id).length;
  const files = card.files.length + (card.topics || []).length + (card.groupTasks || []).reduce((n, t) => n + deskDocuments(t).length, 0);
  if (children) parts.push(countLabel(children, 'carpeta', 'carpetas'));
  if (tasks) parts.push(countLabel(tasks, 'tarea', 'tareas'));
  if (files || !parts.length) parts.push(countLabel(files, 'archivo', 'archivos'));
  return parts.join(' · ');
}
// La tarea del grupo de la que es el archivo abierto, si es un artifact (para la miga de pan).
const deskFileTask = computed(() => {
  if (!deskFile.value?.startsWith(TASK_FILE_PREFIX)) return null;
  const slug = deskFile.value.slice(TASK_FILE_PREFIX.length).split('/')[0];
  return deskCard.value?.groupTasks?.find((task) => task.slug === slug) || { slug, title: slug };
});
// Cómo se nombra el archivo abierto: un tema, por su título (su archivo es siempre rules.md); lo demás, por su nombre.
const deskFileLabel = computed(() => {
  if (!deskFile.value) return '';
  if (deskFile.value.startsWith(TOPIC_FILE_PREFIX)) {
    const name = deskFile.value.slice(TOPIC_FILE_PREFIX.length).split('/')[0];
    return deskCard.value?.topics?.find((topic) => topic.topic === name)?.title || name;
  }
  return fileBase(deskFile.value);
});
// Las tareas del grupo que tienen artifacts: son las subcarpetas del directorio. Las que no tienen igual están a la
// derecha, en la lista del grupo.
const deskTaskFolders = computed(() => (deskCard.value?.groupTasks || []).filter((task) => deskDocuments(task).length));
watch(() => !active.value && !!deskGroupTasks.value.length, (open) => { deskGroupOpen.value = open; }, { immediate: true });
// Abrir una tarea del grupo: la de Jira que la tiene vinculada o, si no, la local. Una archivada no se abre (el árbol
// tampoco la tiene). Al cerrar su pestaña se vuelve al grupo, porque la tarjeta sigue elegida.
function groupTaskOf(groupTask) {
  if (groupTask.missing || groupTask.archived) return null;
  const loaded = tasksForRoute().find((task) => !task._local && effortFor(task.Key) === groupTask.id)
    || allLocals.value.find((task) => task._effortId === groupTask.id);
  if (loaded) return loaded;
  // Vinculada a un issue que el tablero no trajo (fuera de los últimos 30 días): se abre igual por su clave, con el
  // documento y la pila locales; de Jira queda el enlace al issue, sin su descripción. Medido el 2026-12-21: 6 de las
  // 12 de e-commerce estaban así.
  const key = Object.keys(taskLocals.value).find((k) => taskLocals.value[k]?.effortId === groupTask.id);
  return key ? { Key: key, Summary: groupTask.title, Status: 'sin traer de Jira', StatusCategory: 'new', Points: 0, _effortId: groupTask.id } : null;
}
function openGroupTask(groupTask, view = null) {
  const task = groupTaskOf(groupTask);
  if (!task) return;
  if (task._local) showLocals.value = true;
  openTask(task, true);
  if (view) openAux(view);
}
const groupTaskStage = (groupTask) => groupTask.archived ? 'Archivada' : groupTask.missing ? 'No está'
  : groupTask.kind === 'proyecto' ? 'Proyecto' : STAGES.find((s) => s.id === (groupTask.stage || 'evaluation'))?.label || '';
const countLabel = (n, one, many) => `${n} ${n === 1 ? one : many}`;
// El nombre se muestra sin la carpeta ni la extensión («frentes»); la extensión va como etiqueta del tipo.
const fileBase = (name) => name.split('/').pop().replace(/\.[^.]+$/, '');
const fileExt = (name) => (name.match(/\.([^.]+)$/)?.[1] || '').toUpperCase();
// LO QUE SE VE EN UNA CARPETA (Miguel, 2026-12-21): de los artifacts de una tarea, sólo los HTML, que son lo que se
// arma para MIRAR o mostrar (presentaciones, prototipos, mapas, reportes visuales). Los Markdown son la libreta de la
// tarea —notas, mensajes, mediciones— y, con lo demás (consultas, scripts, JSON, imágenes), siguen en su pestaña
// Artifacts: la carpeta dice cuántos quedan y lleva ahí. Los archivos propios de la tarjeta (`data/desk/<tarjeta>/`)
// se muestran todos, porque se ponen ahí para verse.
const DESK_DOCUMENT = /\.html?$/i;
// La CLASE de un documento (`kind` en su encabezado; desk.Kinds en el servidor) va en la etiqueta de su tarjeta, en
// lugar de la extensión.
const DOCUMENT_KINDS = { prototype: 'Prototipo', presentation: 'Presentación', guide: 'Guía', report: 'Reporte', map: 'Mapa', tool: 'Herramienta', record: 'Registro' };
// Las clases que NO se muestran en una carpeta: una herramienta de trabajo y el registro de una corrida siguen en la
// pestaña Artifacts de su tarea (desk.Kinds).
const DESK_HIDDEN_KINDS = new Set(['tool', 'record']);
const fileBadge = (file) => DOCUMENT_KINDS[file.kind] || fileExt(file.name);
const deskDocuments = (task) => (task.files || []).filter((file) => DESK_DOCUMENT.test(file.name) && !DESK_HIDDEN_KINDS.has(file.kind));
const deskHiddenCount = (task) => (task.files || []).length - deskDocuments(task).length;
const deskDraft = ref(null); // null = cerrada; si no, el título que se está escribiendo
const deskInput = ref(null);
async function startDeskCard() {
  deskDraft.value = '';
  await nextTick();
  deskInput.value?.focus();
}
async function saveDeskCard() {
  const title = (deskDraft.value || '').trim();
  if (!title) { deskDraft.value = null; return; }
  try {
    const res = await fetch(`${SERVER}/api/desk`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ title }),
    });
    const j = await res.json();
    if (j.error) { deskError.value = j.error; return; }
    deskCards.value = [...deskCards.value, { ...j.card, files: [] }];
    deskDraft.value = null;
    deskError.value = '';
  } catch { deskError.value = 'no se pudo guardar la tarjeta'; }
}

// LA AGENDA (/api/today, internal/agenda) ya no se muestra, pero trae el cruce entre el slug de cada tarea y su id:
// el aviso en vivo nombra las tareas por slug y con esto sabe si tocó la abierta (`touchesActive`).
const agendaData = ref({ rows: [] });
async function loadToday() {
  try {
    const j = await (await fetch(`${SERVER}/api/today`)).json();
    if (!j.error && Array.isArray(j.rows)) agendaData.value = j;
  } catch { /* server caído: el aviso en vivo relee la tarea abierta por las dudas */ }
}

// ── handoff a QA: pasar a pruebas y avisarle a quien valida, en un solo click ────────────────────
// Es la única acción del tablero que ESCRIBE en Jira. Dos pasos que en la vida real son uno: mover la
// tarjeta y que el que prueba se entere. Separados, el aviso se olvida.
//
// El mensaje se PREVISUALIZA y se puede editar antes de salir: nunca se manda algo que no se vio. El
// server lo re-valida contra el guard (el mismo de los avances) antes de publicarlo en Slack.
const qa = ref(null); // null = panel cerrado; si no: { key, text, transition, name, email, blocked }
const qaBusy = ref(false);
const qaDone = ref('');   // resultado del último envío, para mostrarlo en la tarjeta
const qaError = ref('');
const qaProblems = ref([]);

// En pruebas ya no hay nada que avisar; el botón solo aparece antes de eso. Es por TAREA y no sobre la
// activa: ahora cada tarjeta trae su propio botón.
const inTesting = (i) => /pruebas/i.test(i?.Status || '');
// (Acá vivía `yaPasoPorQA`, que decidía cuándo esconder el viejo botón «A pruebas». Se fue con el
// botón específico: el acceso de la fila consulta Jira y después conserva sólo el avance normal.)

// ── mover de estado desde el árbol: los destinos los DEFINE JIRA ───────────────────────────────
// El cambio de estado pertenece a la tarea de la lista, así que aparece en el borde de esa fila (y
// también con su menú contextual). El menú consulta Jira al abrirse y no obliga a abrir la tarea para
// saber adónde puede ir desde su estado actual.
const taskMenu = ref(null); // { task, x, y, transitions, testing, loading, error }
const taskMenuEl = ref(null);
let taskMenuOrigin = null;
let taskMenuQuery = 0;
const stateName = (rawText) => (rawText || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

// Jira devuelve todas las SALIDAS, pero el acceso rápido representa sólo AVANZAR. El orden es el
// flujo vigente de CORE; se matchea por fragmentos y no por ids, emojis ni nombres de transición.
// Bloqueada y En pruebas vuelven al cauce normal; Terminada no tiene un paso siguiente.
function nextTransition(task, transitions) {
  const currentValue = stateName(task.Status);
  const destination = currentValue.includes('bloquead') ? 'progreso'
    : currentValue.includes('pruebas') ? 'terminad'
    : currentValue.includes('por hacer') ? 'progreso'
    : currentValue.includes('progreso') ? 'revision'
    : currentValue.includes('revision') ? 'terminad'
    : '';
  return destination ? transitions.find((t) => stateName(t.to).includes(destination)) : null;
}

function closeTaskMenu(restoreFocus = false) {
  taskMenuQuery += 1;
  taskMenu.value = null;
  if (restoreFocus && taskMenuOrigin?.isConnected) taskMenuOrigin.focus({ preventScroll: true });
  taskMenuOrigin = null;
}

async function focusAndFitTaskMenu() {
  await nextTick();
  const menu = taskMenuEl.value;
  if (!menu || !taskMenu.value) return;
  const box = menu.getBoundingClientRect();
  taskMenu.value.x = Math.max(8, Math.min(taskMenu.value.x, window.innerWidth - box.width - 8));
  taskMenu.value.y = Math.max(8, Math.min(taskMenu.value.y, window.innerHeight - box.height - 8));
  await nextTick();
  (menu.querySelector('[role="menuitem"]:not(:disabled)') || menu).focus({ preventScroll: true });
}

async function openTaskMenu(event, task) {
  event.preventDefault();
  event.stopPropagation();
  const rect = event.currentTarget.getBoundingClientRect();
  const keyboard = event.type === 'keydown' || (!event.clientX && !event.clientY);
  closeTaskMenu();
  taskMenuOrigin = event.currentTarget;
  const query = ++taskMenuQuery;
  taskMenu.value = {
    task,
    x: keyboard ? (event.currentTarget.classList.contains('tree-state') ? rect.right : rect.left + 18) : event.clientX,
    y: keyboard ? rect.bottom + 2 : event.clientY,
    transitions: [], testing: 'pruebas', loading: !task._local,
    error: task._local ? 'La tarea local no usa estados de Jira' : '',
  };
  await focusAndFitTaskMenu();
  if (task._local) return;
  try {
    const j = await (await fetch(`${SERVER}/api/transitions?key=${task.Key}`)).json();
    if (query !== taskMenuQuery || taskMenu.value?.task.Key !== task.Key) return;
    taskMenu.value.loading = false;
    if (j.error) taskMenu.value.error = j.error;
    else {
      const upcoming = nextTransition(task, j.transitions || []);
      if (!upcoming) taskMenu.value.error = `Jira no ofrece un paso siguiente desde «${task.Status}»`;
      else taskMenu.value.transitions = [upcoming];
      taskMenu.value.testing = j.testing || 'pruebas';
    }
  } catch {
    if (query === taskMenuQuery && taskMenu.value?.task.Key === task.Key) {
      taskMenu.value.loading = false;
      taskMenu.value.error = 'No se pudo hablar con el server';
    }
  }
  await focusAndFitTaskMenu();
}

function openTaskMenuWithKeyboard(event, task) {
  if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) openTaskMenu(event, task);
}

function taskMenuKeys(event) {
  if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); closeTaskMenu(true); return; }
  if (event.key === 'Tab') { closeTaskMenu(); return; }
  if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
  event.preventDefault();
  const items = [...taskMenuEl.value.querySelectorAll('[role="menuitem"]:not(:disabled)')];
  if (!items.length) return;
  const current = items.indexOf(document.activeElement);
  const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1
    : (current + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
  items[next]?.focus({ preventScroll: true });
}

// El destino que coincide con el estado de pruebas no se mueve directo: cae en el flujo de QA, donde
// mover y avisarle a quien valida son un mismo acto y el mensaje se previsualiza.
const isTowardTesting = (t, testing = taskMenu.value?.testing || 'pruebas') =>
  (t.to || '').toLowerCase().includes(testing.toLowerCase());

async function applyTransition(t) {
  const state = taskMenu.value;
  if (!state || state.loading) return;
  const task = state.task;
  if (isTowardTesting(t, state.testing)) { closeTaskMenu(); await openQA(task); return; }
  state.loading = true; state.error = '';
  try {
    const j = await (await fetch(`${SERVER}/api/transitions`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key: task.Key, id: t.id }),
    })).json();
    if (j.error) { state.error = j.error; return; }
    closeTaskMenu();
    // Se recarga desde Jira en vez de simular el cambio acá: el estado nuevo puede traer otras cosas
    // y una copia local sería una segunda verdad.
    await loadSprint(sprint.value?.id);
    if (wideView.value) await loadLast4();
  } catch { state.error = 'No se pudo hablar con el server'; }
  finally { if (taskMenu.value === state) state.loading = false; }
}

async function openQA(i) {
  active.value = i;   // el panel y el envío leen la activa: se fija antes de pedir nada
  qaError.value = ''; qaProblems.value = []; qaDone.value = '';
  qaBusy.value = true;
  try {
    const j = await (await fetch(`${SERVER}/api/qa-notice?key=${i.Key}`)).json();
    if (j.error) qaError.value = j.error; else qa.value = j;
  } catch { qaError.value = 'no se pudo hablar con el server (¿está corriendo en :8787?)'; }
  qaBusy.value = false;
}

async function sendQA() {
  qaError.value = ''; qaProblems.value = [];
  qaBusy.value = true;
  try {
    const res = await fetch(`${SERVER}/api/qa-notice`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ key: qa.value.key, text: qa.value.text }),
    });
    const j = await res.json();
    if (j.problems) qaProblems.value = j.problems;
    if (j.error && !j.moved) { qaError.value = j.error; }
    else if (j.moved && !j.sent) {
      // Movida pero sin avisar: se dice tal cual. Dar por hecho el aviso es peor que el error.
      qaDone.value = `Movida a ${j.moved}, pero el DM NO salió: ${j.error}`;
      qa.value = null;
      await loadSprint(sprint.value?.id);
    } else {
      qaDone.value = `Movida a ${j.moved} y avisado por DM a ${j.name}.`;
      qa.value = null;
      await loadSprint(sprint.value?.id); // el estado de Jira cambió: recargar en vez de simularlo acá
    }
  } catch { qaError.value = 'no se pudo hablar con el server'; }
  qaBusy.value = false;
}

// Cambiar de tarea cierra el panel: un mensaje armado para una tarea no puede quedar abierto sobre otra.
watch(active, () => { qa.value = null; qaDone.value = ''; qaError.value = ''; qaProblems.value = []; });

// ── carga ───────────────────────────────────────────────────────────────────────────────────────
async function loadSprint(id) {
  const hadData = !!sprint.value;
  if (!hadData) { loading.value = true; error.value = ''; }
  try {
    const j = await (await fetch(`${SERVER}/api/sprint?board=${BOARD}${id ? `&id=${id}` : ''}`)).json();
    if (j.error) {
      if (hadData) syncError.value = j.error;
      else error.value = j.error;
      return false;
    }
    else {
      sprint.value = j.sprint;
      site.value = j.site || site.value;
      issues.value = j.issues || [];
      // ⚠ NO se autoselecciona ninguna. Antes sí —quedaba la que estaba en curso— porque `active`
      // sólo decía «sobre cuál se registra tiempo» y el detalle vivía en un cajón que se abría aparte.
      // Ahora `active` es LO QUE MUESTRA EL EDITOR, así que autoseleccionar significaba entrar
      // directo a una tarea y no ver nunca el sprint. Todos los usos de `active` están guardados
      // (`if (!active.value)`, `active.value?.`), así que arrancar en null es seguro.
    }
    // Los avances son locales y completan la vista después; no retrasan la primera pintura del sprint.
    void loadEntries();
    saveBootstrap();
    return true;
  } catch {
    const message = 'no se pudo hablar con el server (¿está corriendo en :8787?)';
    if (hadData) syncError.value = message;
    else error.value = message;
    return false;
  } finally { loading.value = false; }
}

async function loadSprints() {
  try {
    // Se piden más de los que el selector muestra: los pedía la banda de sprints de «Mi jornada», que salió del home
    // el 2026-12-20 con el escritorio. Se deja igual para no cambiar lo que usan las demás vistas.
    const j = await (await fetch(`${SERVER}/api/sprints?board=${BOARD}&n=12`)).json();
    if (j.error) { syncError.value ||= j.error; return false; }
    sprints.value = j.sprints || [];
    site.value = j.site || site.value;
    return true;
  } catch {
    syncError.value ||= 'no se pudo actualizar la lista de sprints';
    return false;
  }
}

async function updateStart() {
  jiraSyncing.value = true;
  syncError.value = '';
  lastSyncAttempt = Date.now();
  try {
    // Todo lo local corre junto y todo lo remoto corre junto. Antes se esperaba sprints → esfuerzos →
    // pulso → sprint → avances → cuatro sprints: `fetch` era AJAX, pero la secuencia seguía bloqueando
    // la restauración de la ruta como si fuera una navegación completa.
    const locales = Promise.allSettled([loadEfforts(), loadTaskLocals(), loadConfig(), loadBranches(), loadToday(), loadDesk()]);
    const sprintRequest = loadSprint();
    const sprintsRequest = loadSprints();
    // Los otros tres sprints se piden apenas llega la LISTA (~0,9 s), sin esperar al sprint actual, que es la llamada
    // más lenta (~1,5 s): antes iban después y la carga completa eran dos tramos en fila (medido el 2026-11-11).
    const last4 = sprintsRequest.then((ok) => (ok ? loadLast4(sprintRequest) : null));
    const [, sprintResult] = await Promise.allSettled([sprintsRequest, sprintRequest]);

    // El sprint principal basta para restaurar la mayoría de rutas; los otros tres llegan después.
    routesReady = true;
    restoreRoute();
    if (sprintResult.status === 'fulfilled' && sprintResult.value) await last4;

    await locales;
    // Una ruta local depende de efforts/task-locals, y una Jira antigua puede depender de bySprint.
    restoreRoute({ settle: true });
    // Buena es con el sprint Y la lista de sprints: `loadSprints` y `loadSprint` dejan su error en `syncError`.
    if (sprintResult.status === 'fulfilled' && sprintResult.value && !syncError.value) markSynced();
    else saveBootstrap();
  } finally { jiraSyncing.value = false; }
}

// Volver a preguntarle a Jira SIN rehacer el arranque: no restaura la ruta ni toca pestañas, sólo trae el
// sprint y la ventana. La dispara el pie (clic) y volver a la pestaña del navegador después de un rato:
// antes Jira se consultaba sólo al montar, y un tablero abierto toda la tarde mostraba estados de la mañana.
const JIRA_STALE_MS = 10 * 60 * 1000;
async function syncJira() {
  if (jiraSyncing.value) return;
  jiraSyncing.value = true;
  syncError.value = '';
  lastSyncAttempt = Date.now();
  try {
    const sprintRequest = loadSprint();
    const listed = await loadSprints();
    const loaded = await sprintRequest;
    if (listed) await loadLast4();
    if (loaded && listed && !syncError.value) markSynced();
  } finally { jiraSyncing.value = false; }
}
// Se mide contra el último INTENTO y no contra el último acierto: con Jira caído no se reintenta en cada foco.
function onVisibilityChange() {
  if (document.visibilityState !== 'visible') return;
  clock.value = Date.now();
  if (!loading.value && Date.now() - lastSyncAttempt > JIRA_STALE_MS) void syncJira();
}
onMounted(() => document.addEventListener('visibilitychange', onVisibilityChange));
onUnmounted(() => document.removeEventListener('visibilitychange', onVisibilityChange));

onMounted(() => {
  // Con cache, la ruta y el editor aparecen en el primer frame. La revalidación no los desmonta.
  if (bootstrapCache) { routesReady = true; restoreRoute(); }
  void updateStart();
  openLive();
});

/* EL TIEMPO REAL (server/cmd/web/events.go): lo que las sesiones escriben en disco —un bloque en la pila, el documento,
   la bitácora, las ramas medidas, el pulso— llega por SSE y se recarga sólo eso, sin recargar la página. EventSource
   reconecta solo si el server se reinicia. Lo de Jira no viene por acá. */
let live = null;
function openLive() {
  if (typeof EventSource === 'undefined') return;
  live?.close();
  live = new EventSource(`${SERVER}/api/events`);
  live.addEventListener('changed', onLiveChange);
}
// Los avisos se JUNTAN medio segundo antes de recargar: una sesión que escribe el documento, la pila y un
// artifact manda varios seguidos, y cada uno recargaba todas las tareas. El temporizador no se rearma con
// cada aviso (tope de espera fijo): una ráfaga larga no posterga la recarga indefinidamente.
const LIVE_WAIT_MS = 500;
let liveTimer = null;
let livePending = null;
function onLiveChange(event) {
  let change;
  try { change = JSON.parse(event.data); } catch { return; }
  livePending ||= { tasks: new Set(), entries: false, branches: false };
  for (const slug of change.tasks || []) livePending.tasks.add(slug);
  livePending.entries ||= !!change.entries;
  livePending.branches ||= !!change.branches;
  liveTimer ||= setTimeout(applyLiveChanges, LIVE_WAIT_MS);
}
// El aviso nombra las tareas por la carpeta (slug) y la interfaz las conoce por el id del esfuerzo; el
// cruce lo da la agenda, que trae los dos. Sin fila para la tarea abierta no se sabe, y entonces se relee.
function touchesActive(slugs) {
  const effort = effortFor(active.value?.Key);
  const slug = agendaData.value.rows.find((row) => row.id === effort)?.slug;
  return !slug || slugs.has(slug);
}
function applyLiveChanges() {
  liveTimer = null;
  const change = livePending;
  livePending = null;
  if (!change) return;
  if (change.tasks.size) {
    void loadEfforts();
    void loadTaskLocals();
    if (active.value && touchesActive(change.tasks)) void refreshContext();
  }
  if (change.entries) void loadEntries();
  if (change.branches) void loadBranches();
  // El cruce slug → tarea sale de las tareas: se relee cuando cambia alguna.
  if (change.tasks.size) void loadToday();
}
onUnmounted(() => { live?.close(); clearTimeout(liveTimer); });

const documentMenu = computed(() => [
  { id: 'copiar-todo', label: 'Copiar completo para retomar', icon: 'copy', disabled: !documentSections.value.length,
    title: 'Incluye el registro de trabajo y los comandos de reproducción' },
])
function documentAction(id) {
  if (id === 'copiar-todo') copyBody('todo')
}

</script>

<template>
  <!-- EL TABLERO ES UN WORKBENCH (`workbench.css`). Antes era una página que scrolleaba con las tareas
       como grilla de tarjetas y un CAJÓN encima al elegir una. Ahora: el árbol de tareas en el
       `sidebar`, lo elegido en el `editor`, y sin nada elegido el editor muestra el sprint — que es
       la pestaña de bienvenida. El cajón se fue: su contenido ES el editor. -->
  <div class="workbench" :class="{ wide: wideView, 'with-branch-panel': showBranchConsole }">
    <!-- ⚠ SIN TITLEBAR, a propósito. Decía «Tablero · Sprint N · registro de tiempo y
         hallazgos» y se comía 77px de alto para repetir lo que ya dicen la pestaña del
         navegador y el statusbar. Su única acción —«sólo este sprint»— se fue al menú ⋯ del
         sidebar, que es donde viven las cosas que se alternan y se tocan poco. -->

    <!-- SIDEBAR · el título arriba y debajo el ACORDEÓN, como el Explorer de VS Code: «EXPLORER»
         y bajo él las vistas apiladas. Acá el título lleva lo que vale para TODAS —el conteo, el
         plegado y el menú ⋯— y cada GRUPO de estado es una vista propia. Arranca abierta sólo
         «En curso»: es lo que estás haciendo hoy.

         ⚠ Cinco vistas cerradas cuestan 5 filas (~160px), y eso se paga a gusto: los cinco estados
         con su conteo quedan a la vista SIEMPRE, sin desplegar nada. Antes había que abrir un
         grupo para saber cuántas tenía. -->
    <aside id="tasks-sidebar" class="sidebar" v-show="sidebarVisible && sidebarShown" aria-label="Lista de tareas">
      <div class="rsz rsz-edge-right" v-resize="resizeOptions('--sidebar-w', 1)"></div>
      <div class="region-head">
        <span>{{ wideView ? `Mis tareas · ${bySprint.length} sprints` : "Mis tareas" }}</span>
        <!-- ⚠ ESTE CONTADOR ES LO QUE HABILITA MANDAR LOS FILTROS AL MENÚ. Un filtro escondido que
             nadie ve se olvida encendido, y después la tarea que falta se lee como «no existe». -->
        <span v-if="!loadingWide" class="count" :class="{ filtered: hidden.size || normalizedSearch }"
              :title="hidden.size || normalizedSearch ? 'hay un filtro puesto — está en el menú ⋯' : ''">{{ hidden.size || normalizedSearch ? `${visible} / ${totalTasks}` : visible }}</span>
        <div v-if="!loadingWide && totalTasks" class="region-actions toolbar">
          <button type="button" class="region-action" title="Colapsar o desplegar todos los grupos"
                  @click="collapseAll" aria-label="Colapsar o desplegar todos los grupos"><span class="ui-icon" data-icon="collapse" aria-hidden="true"></span></button>
          <RegionMenu :items="filtersMenu" :active="!!hidden.size || !!normalizedSearch" title="Qué tareas se ven" @toggle="fromMenu" />
        </div>
      </div>

      <p v-if="wideView && loadingWide" class="nota">trayendo los sprints…</p>
      <!-- El buscador NO se movió al menú: se usa todo el tiempo, es una sola fila y vale para las
           cinco vistas a la vez. Va arriba del acordeón por eso mismo. -->
      <div class="filters" v-if="!loadingWide && totalTasks">
        <label class="search-field input-group" :class="{ act: !!normalizedSearch }">
          <span class="ui-icon" data-icon="search" aria-hidden="true"></span>
          <input ref="searchInput" v-model="searchQuery" class="input" type="search" placeholder="título o clave"
                 aria-label="Buscar tarea por título o clave" title="Buscar por título o clave ( / )"
                 @keydown.enter.prevent="openFirstResult">
          <button v-if="searchQuery" class="btn btn-ghost btn-icon btn-xs fx" type="button" title="limpiar" @click="searchQuery = ''" aria-label="Limpiar búsqueda"><span class="ui-icon" data-icon="close" aria-hidden="true"></span></button>
        </label>
      </div>
      <!-- Sin resultados NO puede ser una lista vacía a secas: se lee como «no tengo tareas», que es
           otra cosa. Dice qué se buscó y ofrece deshacerlo. -->
      <p v-if="!loadingWide && totalTasks && !visible" class="nota">
        Ninguna tarea coincide<span v-if="normalizedSearch"> con «<b>{{ searchQuery.trim() }}</b>»</span><span
          v-if="hidden.size"> entre los estados que dejaste visibles</span>.
        <button class="btn-link lnk" type="button" @click="searchQuery = ''; hidden.clear()">ver todas</button>
      </p>

      <p v-if="!loadingWide && hiddenLocalMatches" class="nota" role="status">
        {{ hiddenLocalMatches }} {{ hiddenLocalMatches === 1 ? 'local coincide' : 'locales coinciden' }} ·
        <button class="btn-link lnk" type="button" @click="showLocals = true">{{ hiddenLocalMatches === 1 ? 'mostrarla' : 'mostrarlas' }}</button>
      </p>

      <!-- UNA VISTA POR ESTADO. ⚠ Con búsqueda puesta se abren TODAS: buscar y que el resultado
           quede escondido detrás de un grupo plegado es la forma más rápida de creer que no está. -->
      <section v-for="g in groupedIssues" :key="g.id" class="view"
               :class="{ open: isOpen(g.id) || !!normalizedSearch }">
        <div class="region-head">
          <button type="button" class="view-tog" :aria-expanded="isOpen(g.id) || !!normalizedSearch"
                  :aria-controls="'group-' + g.id" @click="toggleSection(g.id)">
            <span class="ui-icon" data-icon="chevron" aria-hidden="true"></span>
            <span>{{ g.title }}</span>
          </button>
          <span class="count">{{ g.tasks.length }}</span>
        </div>
        <div v-if="isOpen(g.id) || normalizedSearch" :id="'group-' + g.id" class="region-body">
          <!-- La fila ENTERA es el botón: elegir una tarea es el gesto de esta columna, y un
               target de 28px de alto se acierta sin mirar. -->
          <div v-for="i in g.tasks" :key="i.Key" class="tree-item">
            <button type="button" class="tree-row"
              :class="{ sel: active?.Key === i.Key, done: i.StatusCategory === 'done' }"
              :title="i.Summary" @click="openTask(i)" @dblclick="openTask(i, true)"
              @contextmenu="openTaskMenu($event, i)" @keydown="openTaskMenuWithKeyboard($event, i)">
              <span class="tr-dot" :class="statusClass(i.StatusCategory)" aria-hidden="true"></span>
              <span v-if="i._local" class="tr-key tr-local" title="Tarea local, sin Jira"><span class="ui-icon" data-icon="local" aria-hidden="true"></span></span>
              <span v-else class="tr-key">{{ i.Key }}</span>
              <span class="tr-tt">{{ i.Summary }}</span>
              <span v-if="remaining(i.Key)" class="tr-n" :title="`${remaining(i.Key)} pendiente(s)`"
                    :aria-label="`${remaining(i.Key)} pendientes`">{{ remaining(i.Key) }} pend.</span>
              <span v-if="i._effortId && daysUntouched(i._effortId) >= DORMANT_DAYS" class="tr-z"
                    :title="`${daysUntouched(i._effortId)} días sin tocar el archivo`">z</span>
            </button>
            <button v-if="!i._local && i.StatusCategory !== 'done'" type="button" class="tree-state"
                    :aria-label="`Avanzar ${i.Key} al siguiente estado`" :title="`Siguiente estado desde ${i.Status}`"
                    @click="openTaskMenu($event, i)">
              <span class="ui-icon" data-icon="move" aria-hidden="true"></span>
            </button>
          </div>
        </div>
      </section>

      <!-- VISTA · traer de Jira. Arranca CERRADA y cerrada cuesta UNA FILA, no cero: así se ve que
           existe sin comerse la pantalla. Sus controles viven acá y sus filas en el editor — cada
           fila del import lleva un select y dos líneas, y eso no entra en 300px. -->
      <section class="view" :class="{ open: isOpen('jira') }">
        <div class="region-head">
          <button type="button" class="view-tog" :aria-expanded="isOpen('jira')"
                  @click="toggleSection('jira')">
            <span class="ui-icon" data-icon="chevron" aria-hidden="true"></span>
            <span>Traer de Jira</span>
          </button>
          <span v-if="inbox" class="count" :class="{ filtered: inbox.pending }">{{ inbox.pending }}</span>
        </div>
        <div v-if="isOpen('jira')" class="region-body sidebar-jira">
          <button class="btn qa-go" :disabled="inboxBusy" @click="loadInbox()">
          {{ inboxBusy ? 'Preguntando a Jira…' : inbox ? 'Volver a mirar' : 'Buscar lo que falta' }}
          </button>
          <label class="sync-all checkbox-row">
          <input type="checkbox" class="checkbox" v-model="inboxAll" @change="inbox && loadInbox()" />
          <span>incluir terminadas <em>nacen archivadas</em></span>
          </label>
          <p v-if="inbox" class="badge badge-outline chip">
          {{ inbox.pending }} sin registro
          <template v-if="inbox.registered"> · {{ inbox.registered }} ya registradas</template>
          </p>
          <p class="mut">Mira por <b>asignación</b>, no por sprint: es lo único que crea una tarea local.</p>
          </div>
      </section>

    </aside>

    <!-- El menú vive en `body`: el scroll del árbol recortaría cualquier elemento posicionado dentro
         del sidebar. También se abre con la tecla Menú o Shift+F10 sobre la fila enfocada. -->
    <Teleport to="body">
      <div v-if="taskMenu" ref="taskMenuEl" class="region-menu task-context-menu"
           role="menu" tabindex="-1" :aria-label="`Avanzar ${taskMenu.task.Key}`"
           :style="{ left: taskMenu.x + 'px', top: taskMenu.y + 'px' }"
           @keydown="taskMenuKeys">
        <p class="task-menu-head">Siguiente paso desde <b>{{ taskMenu.task.Status }}</b></p>
        <button v-if="taskMenu.loading" type="button" class="region-menu-item" role="menuitem" disabled>
          <span class="ui-icon" data-icon="more" aria-hidden="true"></span>
          <span class="menu-label">Consultando Jira…</span>
        </button>
        <button v-for="t in taskMenu.transitions" :key="t.id" type="button"
                class="region-menu-item task-transition" role="menuitem" :disabled="taskMenu.loading"
                :title="`Transición «${t.name}»`" @click="applyTransition(t)">
          <span class="ui-icon" data-icon="move" aria-hidden="true"></span>
          <span class="menu-label">{{ t.to }}</span>
          <span v-if="isTowardTesting(t, taskMenu.testing)" class="mv-tag">+ aviso</span>
        </button>
        <button v-if="taskMenu.error" type="button" class="region-menu-item task-menu-error" role="menuitem" disabled>
          <span class="ui-icon" data-icon="more" aria-hidden="true"></span>
          <span class="menu-label">{{ taskMenu.error }}</span>
        </button>
      </div>
    </Teleport>

    <!-- EDITOR: sin tarea elegida, el sprint. Con una elegida, la tarea. -->
    <main class="editor">
      <!-- LAS PESTAÑAS ABIERTAS. ⚠ La que está en PREVISTA va en itálica y es la que el próximo clic
           del árbol reemplaza; se fija con doble clic en la fila o con un clic acá. Sin eso, recorrer
           el árbol deja una pestaña por tarea mirada. -->
      <!-- Las pestañas de la base (`.tabs` › `.tab`): la barra ES la banda de 40 del editor. La que se
           reemplaza al elegir otra tarea va en itálica (`.preview`). -->
      <!-- ATRÁS Y ADELANTE: al principio de la banda, como en un navegador; van por el historial del tablero. -->
      <nav v-if="openTabs.length" class="tabs editor-tabs" aria-label="Tareas abiertas">
        <div class="history-nav" role="group" aria-label="Navegación">
          <button type="button" class="region-action" :disabled="atHome" aria-label="Escritorio" title="Escritorio" @click="goHome">
            <span class="ui-icon" data-icon="home" aria-hidden="true"></span></button>
          <button type="button" class="region-action" :disabled="!canGoBack" aria-label="Atrás" title="Atrás" @click="goBack">
            <span class="ui-icon" data-icon="prev" aria-hidden="true"></span></button>
          <button type="button" class="region-action" :disabled="!canGoForward" aria-label="Adelante" title="Adelante" @click="goForward">
            <span class="ui-icon history-forward" data-icon="prev" aria-hidden="true"></span></button>
        </div>
        <div v-for="t in openTabs" :key="t.Key" class="tab"
             :class="{ on: active?.Key === t.Key, preview: preview === t.Key }">
          <button type="button" class="tab-label" :title="t.Summary"
                  :aria-current="active?.Key === t.Key ? 'true' : undefined"
                  @click="openTask(t, true)" @auxclick.middle.prevent="closeTab(t.Key)">
            <span class="tr-dot" :class="statusClass(t.StatusCategory)" aria-hidden="true"></span>
            <!-- Una local no tiene clave: la pestaña dice su título, como un archivo en VS Code. -->
            <span class="tab-key" :class="{ 'tab-title': t._local }">{{ t._local ? t.Summary : t.Key }}</span>
          </button>
          <button type="button" class="tab-close" :aria-label="`Cerrar ${t.Key}`" title="Cerrar"
                  @click="closeTab(t.Key)"><span class="ui-icon" data-icon="close" aria-hidden="true"></span></button>
        </div>
      </nav>
      <!-- Sin tareas abiertas, la misma banda de 40 con lo que se ve: toda columna arranca con su banda (tools/ui). -->
      <div v-else class="region-head editor-head">
        <div class="history-nav" role="group" aria-label="Navegación">
          <button type="button" class="region-action" :disabled="atHome" aria-label="Escritorio" title="Escritorio" @click="goHome">
            <span class="ui-icon" data-icon="home" aria-hidden="true"></span></button>
          <button type="button" class="region-action" :disabled="!canGoBack" aria-label="Atrás" title="Atrás" @click="goBack">
            <span class="ui-icon" data-icon="prev" aria-hidden="true"></span></button>
          <button type="button" class="region-action" :disabled="!canGoForward" aria-label="Adelante" title="Adelante" @click="goForward">
            <span class="ui-icon history-forward" data-icon="prev" aria-hidden="true"></span></button>
        </div>
        <span class="editor-head-label">Escritorio</span>
      </div>
      <p v-if="loading" class="msg">Cargando el sprint…</p>
      <p v-else-if="error" class="msg bad">{{ error }}</p>
      <TaskEditor v-else-if="active" :key="active.Key"
        :title="active.Summary" :task-key="active._local ? 'local · ' + active._effortId : active.Key"
        @close="closeTab(active.Key)">
        <template #meta>
          <span v-if="!active._local" class="badge badge-outline status" :class="statusClass(active.StatusCategory)">{{ active.Status }}</span>
          <span v-else-if="active._level === 'miguel'" class="badge badge-outline status no-jira" title="tus herramientas: no van a Jira">Mis herramientas</span>
          <span v-else-if="active._level === 'playground'" class="badge badge-outline status no-jira" title="el playground compartido de la compañía: por ahora sin Jira">Playground</span>
          <span v-else class="badge badge-outline status no-jira" title="no sale a Jira hasta que se decida">sin publicar</span>
        </template>
        <!-- El centro conserva el documento y las evidencias que explican cómo se lo trabajó. Los
             datos breves van en su cabecera, las consultas de apoyo al costado y las ramas abajo. -->

        <template #acciones>
          <div v-if="documentSections.length" class="toolbar" role="group" aria-label="Acciones de la tarea">
            <span v-if="copied" class="toolbar-note" role="status">{{ copied === 'ok' ? 'Copiado' : 'No se pudo copiar' }}</span>
            <button class="region-action" title="Copiar para compartir (sin registro ni comandos)"
                    aria-label="Copiar para compartir" @click="copyBody('compartir')">
              <span class="ui-icon" :data-icon="copied === 'ok' ? 'check' : 'copy'" aria-hidden="true"></span>
            </button>
            <RegionMenu title="Opciones del documento" :items="documentMenu" @select="documentAction" />
          </div>
        </template>

        <template #paneles>
          <div class="task-head-panels">
            <div class="task-head-facts" aria-label="Datos de la tarea">
              <span v-if="active.OriginSprint" class="orig" :class="{ carried: active.CarriedOver }"
                :title="active.CarriedOver ? `Nació en ${active.OriginSprint} y se arrastró sin terminar` : `Nació en ${active.OriginSprint}`">
                <i></i>{{ active.OriginSprint }}
              </span>
              <span v-if="active.HasPoints && active.Points">{{ active.Points }} pts</span>
              <span v-if="!active._local">{{ hhmm(active.SpentSecs) }} en Jira</span>
              <span v-if="minutesOf(active.Key)" class="mine">{{ minHhmm(minutesOf(active.Key)) }} sin subir</span>
              <i v-if="active._local && stageOf(active._effortId)" class="stg loose"
                 :class="'s-' + stageOf(active._effortId)?.id">{{ stageOf(active._effortId)?.label }}</i>
              <span v-if="activeKnowledge.length" class="task-knowledge">conocimiento:
                <template v-for="(item, index) in activeKnowledge" :key="item.ref"><component :is="item.href ? 'a' : 'span'"
                  :href="item.href || undefined" :title="item.command" :target="item.href ? '_blank' : undefined"
                  :rel="item.href ? 'noopener' : undefined">{{ item.ref }}</component><template v-if="index < activeKnowledge.length - 1"> · </template></template>
              </span>
              <a v-if="site && !active._local" class="task-jira-link" :href="jiraLink(active.Key)"
                 target="_blank" rel="noopener">Abrir en Jira ↗</a>
            </div>
            <button v-if="pendingProgressOf(active.Key)" type="button" class="task-completion"
                    :aria-label="`Abrir pendientes: ${pendingProgressOf(active.Key).done} de ${pendingProgressOf(active.Key).total} finalizados`"
                    :title="'Avance según las casillas finalizadas. Abrir Pendientes.'"
                    @click="openAux('pendientes')">
              <span class="task-completion-copy"><b>{{ pendingProgressOf(active.Key).percent }}%</b>
                {{ pendingProgressOf(active.Key).done }}/{{ pendingProgressOf(active.Key).total }} pendientes finalizados</span>
              <span class="task-completion-track" aria-hidden="true"><i :style="{ width: `${pendingProgressOf(active.Key).percent}%` }"></i></span>
            </button>

            <!-- Llegar a pruebas conserva el acto compuesto: primero se revisa el mensaje y sólo
                 después el server mueve el issue y avisa a quien valida. -->
            <template v-if="qa?.key === active.Key">
              <p v-if="qaError" class="qa-err">{{ qaError }}</p>
              <div class="qa-box" @click.stop>
                <p class="qa-head">
                  <span v-if="qa.transition">Va a moverla: <b>{{ qa.transition.name }}</b> → <b>{{ qa.transition.to }}</b></span>
                  <span v-else class="qa-err">{{ qa.blocked }}</span>
                </p>
                <label class="fld">El mensaje <em>DM a {{ qa.name || qa.email }} — editalo si querés</em></label>
                <textarea v-model="qa.text" rows="7" spellcheck="false"></textarea>
                <ul v-if="qaProblems.length" class="qa-bad">
                  <li v-for="(p, n) in qaProblems" :key="n">{{ p.what }}: «{{ p.found }}»</li>
                </ul>
                <div class="qa-acts">
                  <button class="btn qa-go" :disabled="qaBusy || !qa.transition || !qa.text.trim()" @click="sendQA()">
                    {{ qaBusy ? 'Enviando…' : 'Mover y avisar' }}
                  </button>
                  <button class="btn btn-outline qa-no" :disabled="qaBusy" @click="qa = null">Cancelar</button>
                </div>
              </div>
            </template>
            <p v-if="qaDone" class="qa-done" role="status">{{ qaDone }}</p>
            <p v-else-if="qaError && !qa" class="qa-err" role="alert">{{ qaError }}</p>
          </div>
        </template>

        <div v-if="contextsError" class="alert alert-destructive task-context-error" role="alert">
          <span class="ui-icon alert-icon" data-icon="alert" aria-hidden="true"></span>
          <div class="alert-title">No se pudo leer la pila de esta tarea</div>
          <div class="alert-desc">{{ contextsError }}</div>
          <button type="button" class="btn btn-outline btn-sm" @click="loadContext">Reintentar</button>
        </div>
        <p v-if="contextsLoading && !contextGroups.length && !contextsError" class="nota context-loading" role="status">Leyendo la pila…</p>
        <section v-if="contextGroups.length" class="task-context-timeline" aria-label="Contexto de la tarea por fecha">
          <section v-for="group in contextGroups" :key="group.day" class="task-context-day">
            <!-- Un acordeón como el del sidebar: el día se PEGA arriba mientras se lee su contenido, el
                 siguiente lo empuja al llegar, y un clic lo pliega. -->
            <button type="button" class="region-head group context-day" :aria-expanded="!foldedDays.has(group.day)"
                    :aria-controls="'context-day-' + group.day" @click="toggleDay(group.day, $event)">
              <span class="ui-icon" data-icon="chevron" aria-hidden="true"></span>
              <span>{{ group.label }}</span>
            </button>
            <div v-show="!foldedDays.has(group.day)" :id="'context-day-' + group.day" class="context-day-body">
            <article v-for="event in group.items" :key="event.id" :id="event.id" class="task-context-entry task-block">
              <h4 class="block-title"><BlockText :text="event.title" v-bind="blockLinks" /></h4>
              <template v-for="(part, partIndex) in event.parts" :key="partIndex">
                <div v-if="part.type === 'command'" class="block-command">
                  <div class="block-command-label">{{ part.label }}</div>
                  <pre class="block-code"><code v-if="part.lang === 'sql'" class="language-sql" v-html="highlightSQL(part.code)"></code><template v-else>{{ part.code }}</template></pre>
                  <p v-if="part.result" class="block-result"><span class="block-result-label">Resultado:</span>{{ ' ' }}<BlockText :text="part.result" v-bind="blockLinks" @block="goToBlock" /></p>
                </div>
                <pre v-else-if="part.type === 'code'" class="block-code block-material">{{ part.code }}</pre>
                <table v-else-if="part.type === 'table'" class="block-table">
                  <tr v-for="(row, rowIndex) in part.rows" :key="rowIndex">
                    <component :is="rowIndex === 0 ? 'th' : 'td'" v-for="(cell, cellIndex) in row" :key="cellIndex"><BlockText :text="cell" v-bind="blockLinks" @block="goToBlock" /></component>
                  </tr>
                </table>
                <ul v-else-if="part.type === 'list'" class="block-list">
                  <li v-for="(item, itemIndex) in part.items" :key="itemIndex"><BlockText :text="item" v-bind="blockLinks" @block="goToBlock" /></li>
                </ul>
                <p v-else><BlockText :text="part.text" v-bind="blockLinks" @block="goToBlock" /></p>
              </template>
            </article>
            </div>
          </section>
        </section>

        <!-- El documento se dibuja sólo si tiene algo: una tarea limpia está VACÍA (pedido de Miguel,
             2026-09-23). Y es lo único que queda después de la pila: los hallazgos y la evidencia salían de
             las anotaciones del documento, que ese mismo día pasaron a ser bloques. -->
        <section v-if="summarySections.length" class="task-reference" aria-label="Documento de la tarea">
          <section class="work-block" aria-label="Documento de trabajo">
            <div class="desc md-body">
              <section v-for="section in summarySections" :key="section.id" :id="section.id" class="document-section" v-html="section.summaryHtml"></section>
            </div>
          </section>
        </section>

      </TaskEditor>

      <!-- ADENTRO DE UNA TARJETA: sus archivos, o uno abierto a todo el editor. Sin encabezado: el camino para volver es la
           miga de pan del pie (Miguel, 2026-12-20). -->
      <div v-else-if="!isOpen('jira') && deskCardId" class="region-body desk-inside">
        <!-- UN ARCHIVO DE PUNTOS: los nombres cortos (`label`) en una columna y, del elegido, su título largo, una
             descripción corta y su gráfica (`chart`). Nada más: es para exponer, y lo demás lo dice quien expone (Miguel,
             2026-12-20). `who`, `pain`, `action`, `metric`, `note` y las notas de la gráfica quedan en el JSON como
             apuntes de quien expone, sin pintarse. -->
        <div v-if="deskFile && deskDoc?.kind === 'points'" class="points">
          <aside class="points-list" aria-label="Los puntos">
            <header class="points-head">
              <h2>{{ deskDoc.title }}</h2>
            </header>
            <button v-for="(point, i) in deskDoc.items" :key="i" type="button" class="points-item"
                    :class="{ sel: deskItem === i + 1 }" :aria-current="deskItem === i + 1 ? 'true' : undefined"
                    @click="deskItem = i + 1">
              <span class="points-n">{{ i + 1 }}</span>
              <span class="points-title">{{ point.label || point.title }}</span>
            </button>
          </aside>
          <article v-if="deskPoint" class="points-detail">
            <header class="points-header">
              <p class="points-eyebrow">Frente {{ deskItem }} de {{ deskDoc.items.length }}</p>
              <h2>{{ deskPoint.title }}</h2>
              <p v-if="deskPoint.summary" class="points-summary">{{ deskPoint.summary }}</p>
            </header>
            <!-- LA GRÁFICA: barras horizontales de una sola serie. La barra del dolor (`focus`) lleva el color de la marca y
                 las demás, el gris del tema; los números van en la tinta del texto. -->
            <figure v-if="deskPoint.chart" class="points-chart">
              <figcaption class="points-chart-title">{{ deskPoint.chart.title }}</figcaption>
              <!-- Una MATRIZ (`kind: matrix`): prácticas en filas, puertas en columnas; la explicación de una práctica, una
                   columna o una celda, al pasar el mouse (Miguel, 2026-12-20: lo más simple posible), cada celda sí o no; una X con explicación va subrayada con puntos, como los títulos. Sin «en parte» ni «?»: la media luna no se entendía (Miguel,
                   2026-12-20). El pie cuenta cuántas cumple cada columna. -->
              <table v-if="deskPoint.chart.kind === 'matrix'" class="chart-matrix">
                <thead><tr><th scope="col"><span class="sr-only">Práctica</span></th>
                  <th v-for="col in deskPoint.chart.columns" :key="col.name || col" scope="col" :title="col.hint || undefined"
                      :class="{ 'has-hint': col.hint }">{{ col.name || col }}</th></tr></thead>
                <tbody v-for="group in deskPoint.chart.groups" :key="group.title">
                  <tr v-if="group.title" class="matrix-group"><th :colspan="deskPoint.chart.columns.length + 1" scope="colgroup">{{ group.title }}</th></tr>
                  <tr v-for="row in group.rows" :key="row.label">
                    <th scope="row" :title="row.hint || undefined" :class="{ 'has-hint': row.hint }">{{ row.label }}</th>
                    <td v-for="(mark, c) in row.marks" :key="c" :title="row.cellHints?.[c] || undefined" :class="{ 'has-hint': row.cellHints?.[c] }">
                      <span class="matrix-mark" :class="`mark-${mark}`" :aria-label="MATRIX_MARKS[mark].label">{{ MATRIX_MARKS[mark].icon }}</span>
                    </td>
                  </tr>
                </tbody>
                <!-- Un renglón de «cumple» por capa: la de la integración y la de Creditop se leen por separado (Miguel, 2026-12-20). -->
                <!-- Una matriz que no mide cumplimiento (un mapa de propuestas) lo apaga con `footer: false` y deja vacía la
                     celda que no aplica (`none`). -->
                <tfoot v-if="deskPoint.chart.footer !== false"><tr v-for="group in deskPoint.chart.groups" :key="group.title"><th scope="row">{{ group.score || 'Cumple' }}</th>
                  <td v-for="(col, c) in deskPoint.chart.columns" :key="col.name || col">{{ group.rows.filter(r => r.marks[c] === 'yes').length }} de {{ group.rows.length }}</td></tr></tfoot>
              </table>
              <div v-else class="chart-rows" :class="{ 'with-delta': deskPoint.chart.rows.some(r => r.delta) }" role="list">
                <div v-for="(row, r) in deskPoint.chart.rows" :key="r" class="chart-row" :class="{ focus: row.focus }" role="listitem"
                     :title="row.tip || undefined">
                  <span class="chart-label"><span :class="{ 'has-hint': row.tip }">{{ row.label }}</span><small v-if="row.hint">{{ row.hint }}</small></span>
                  <span class="chart-track"><span class="chart-bar" :style="{ width: chartWidth(row, deskPoint.chart) }"></span></span>
                  <span class="chart-value">{{ chartValue(row.value, deskPoint.chart) }}</span>
                  <span v-if="deskPoint.chart.rows.some(x => x.delta)" class="chart-delta">{{ row.delta || '' }}</span>
                </div>
              </div>
              <div v-if="deskPoint.chart.standards?.length" class="chart-standards">
                <p>Estándares y guías</p>
                <ul><li v-for="std in deskPoint.chart.standards" :key="std.name">
                  <a :href="std.url" target="_blank" rel="noopener">{{ std.name }}</a><span v-if="std.covers"> · {{ std.covers }}</span></li></ul>
              </div>
            </figure>
          </article>
        </div>
        <div v-else-if="deskFile && deskIsMarkdown" class="editor-view desk-markdown">
          <p v-if="deskDocError" class="msg bad" role="alert">{{ deskDocError }}</p>
          <article v-else-if="deskMarkdown" class="desc md-body" v-html="deskMarkdown"></article>
          <p v-else class="msg">Leyendo el archivo…</p>
        </div>
        <div v-else-if="deskFile && deskIsJson" class="editor-view">
          <p v-if="deskDocError" class="msg bad" role="alert">{{ deskDocError }}</p>
          <pre v-else-if="deskDoc" class="block-code">{{ JSON.stringify(deskDoc, null, 2) }}</pre>
          <p v-else class="msg">Leyendo el archivo…</p>
        </div>
        <iframe v-else-if="deskFile" class="desk-frame" :src="deskFileUrl(deskCardId, deskFile)" :title="fileBase(deskFile)"
                sandbox="allow-scripts allow-popups"></iframe>
        <div v-else class="editor-view">
          <p v-if="deskError" class="msg bad" role="alert">{{ deskError }}</p>
          <p v-else-if="deskCards.length && !deskCard" class="msg">No hay una tarjeta «{{ deskCardId }}» en el escritorio.</p>
          <p v-if="deskCard?.note" class="desk-lede">{{ deskCard.note }}</p>
          <!-- LAS CARPETAS DE ADENTRO (Entidades › Finandina): van primero, como en un explorador de archivos. -->
          <div v-if="deskCard && deskChildren(deskCard.id).length" class="desk-grid desk-children">
            <button v-for="child in deskChildren(deskCard.id)" :key="child.id" type="button" class="desk-card desk-open"
                    :title="child.note || child.title" @click="enterDeskCard(child)">
              <span class="ui-icon desk-icon" data-icon="folder" aria-hidden="true"></span>
              <h3 class="desk-title">{{ child.title }}</h3>
              <p v-if="child.note" class="desk-note">{{ child.note }}</p>
              <span class="desk-count">{{ deskCardCount(child) }}</span>
            </button>
          </div>
          <div v-if="deskCard?.files.length" class="desk-grid">
            <button v-for="file in deskCard.files" :key="file.name" type="button" class="desk-card desk-file"
                    :title="file.name" @click="deskFile = file.name">
              <span class="badge badge-outline badge-xs desk-ext">{{ fileBadge(file) }}</span>
              <h3 class="desk-title">{{ file.title || fileBase(file.name) }}</h3>
                <p v-if="file.summary" class="desk-note">{{ file.summary }}</p>
            </button>
          </div>
          <!-- EL CONOCIMIENTO: los temas de knowledge/ que nombra la carpeta, cada uno su rules.md, leído como documento. -->
          <section v-if="deskCard?.topics?.length" class="desk-folder" aria-label="Conocimiento">
            <h3 class="desk-folder-head">
              <span class="ui-icon" data-icon="paper" aria-hidden="true"></span>
              <span class="desk-folder-name">Conocimiento</span>
              <span class="count">{{ deskCard.topics.length }}</span>
            </h3>
            <div class="desk-grid">
              <button v-for="topic in deskCard.topics" :key="topic.topic" type="button" class="desk-card desk-file"
                      :class="{ off: topic.missing }" :disabled="topic.missing"
                      :title="topic.missing ? `knowledge/${topic.topic} no existe` : topic.topic" @click="deskFile = topicFileName(topic.topic)">
                <span class="badge badge-outline badge-xs desk-ext">MD</span>
                <h3 class="desk-title">{{ topic.title || topic.topic }}</h3>
              </button>
            </div>
          </section>
          <!-- LAS SUBCARPETAS: los artifacts de cada tarea del grupo, leídos de donde viven (no se mueven). Sólo las tareas
               que tienen alguno; la lista completa del grupo está en el panel derecho. -->
          <section v-for="task in deskTaskFolders" :key="task.slug" class="desk-folder" :aria-label="task.title">
            <h3 class="desk-folder-head">
              <span class="ui-icon" data-icon="folder" aria-hidden="true"></span>
              <span class="desk-folder-name">{{ task.title }}</span>
              <span class="count">{{ deskDocuments(task).length }}</span>
            </h3>
            <div class="desk-grid">
              <button v-for="file in deskDocuments(task)" :key="file.name" type="button" class="desk-card desk-file"
                      :title="file.name" @click="deskFile = taskFileName(task.slug, file.name)">
                <span class="badge badge-outline badge-xs desk-ext">{{ fileBadge(file) }}</span>
                <h3 class="desk-title">{{ file.title || fileBase(file.name) }}</h3>
                <p v-if="file.summary" class="desk-note">{{ file.summary }}</p>
              </button>
            </div>
            <!-- LOS OCULTOS: no se listan acá; se ven en la pestaña Artifacts de la tarea. -->
            <button v-if="deskHiddenCount(task) && groupTaskOf(task)" type="button" class="desk-hidden"
                    @click="openGroupTask(task, 'artifacts')">
              {{ countLabel(deskHiddenCount(task), 'archivo más', 'archivos más') }} en la tarea →
            </button>
          </section>
          <p v-if="deskCard && !deskCard.files.length && !deskTaskFolders.length && !deskCard.topics?.length && !deskChildren(deskCard.id).length" class="msg">Todavía no hay archivos en esta tarjeta.</p>
        </div>
      </div>

      <!-- EL ESCRITORIO: lo que se ve al entrar y al soltar una tarea. Tarjetas, como carpetas, y al final la de «+».
           ⚠ Sin tarea elegida manda LA VISTA ABIERTA: con «traer de Jira» abierta el editor lleva sus filas (que en el
           sidebar no entran), y si no, el escritorio. -->
      <div v-else-if="!isOpen('jira')" class="region-body editor-view desk">
        <p v-if="deskError" class="msg bad" role="alert">{{ deskError }}</p>
        <div class="desk-grid">
          <button v-for="card in deskRoots" :key="card.id" type="button" class="desk-card desk-open"
                  :title="card.note || card.title" @click="enterDeskCard(card)">
            <span class="ui-icon desk-icon" data-icon="folder" aria-hidden="true"></span>
            <h3 class="desk-title">{{ card.title }}</h3>
            <p v-if="card.note" class="desk-note">{{ card.note }}</p>
            <span class="desk-count">{{ deskCardCount(card) }}</span>
          </button>
          <form v-if="deskDraft !== null" class="desk-card desk-draft" @submit.prevent="saveDeskCard">
            <input ref="deskInput" v-model="deskDraft" class="input" aria-label="Nombre de la tarjeta"
                   placeholder="Nombre del proyecto" @keydown.esc.prevent="deskDraft = null" @blur="saveDeskCard" />
          </form>
          <button v-else type="button" class="desk-card desk-add" aria-label="Agregar una tarjeta" title="Agregar una tarjeta"
                  @click="startDeskCard">
            <span class="desk-plus" aria-hidden="true">+</span>
          </button>
        </div>
      </div>

      <div v-else class="region-body editor-view">
        <!-- TRAER DE JIRA. La única vista que mira por ASIGNACIÓN y no por sprint, y la única que CREA
             una tarea local. Va al final y colapsada porque es mantenimiento del registro, no la
             operación del día: se abre cuando arranca un sprint o cuando alguien te asigna algo. -->
        <section class="card">
          <div class="region-head group">
            <span class="gh">Traer de Jira <span class="mut">· lo que está a mi nombre en CORE y no en el registro local</span></span>
          </div>
          <div class="sync-h">
            <button class="btn qa-go" :disabled="inboxBusy" @click="loadInbox()">
              {{ inboxBusy ? 'Preguntando a Jira…' : inbox ? 'Volver a mirar' : 'Buscar lo que falta' }}
            </button>
            <label class="sync-all checkbox-row">
              <input type="checkbox" class="checkbox" v-model="inboxAll" @change="inbox && loadInbox()" />
              <span>incluir terminadas <em>nacen archivadas</em></span>
            </label>
            <span v-if="inbox" class="badge badge-outline chip">
              {{ inbox.pending }} sin registro
              <template v-if="inbox.registered"> · {{ inbox.registered }} ya registradas</template>
            </span>
          </div>
          <p v-if="inboxError" class="msg bad">{{ inboxError }}</p>

          <template v-if="inbox">
            <p v-if="!inboxPending.length" class="msg">
              Todo lo que está a tu nombre ya tiene tarea local{{ inboxAll ? '' : ' (sin contar las terminadas)' }}.
            </p>
            <template v-else>
              <div class="sync-acts">
                <span class="mut">{{ picked.length }} de {{ inboxPending.length }} elegidas</span>
                <button class="btn-link lnk" @click="pickAll('new')">todas como tarea nueva</button>
                <button class="btn-link lnk" @click="pickAll('')">ninguna</button>
              </div>

              <div v-for="f in inboxPending" :key="f.issue.key" class="sync-row" :class="{ off: !picks[f.issue.key] }">
                <select v-model="picks[f.issue.key]">
                  <option value="">— no traer —</option>
                  <option value="new">crear tarea local</option>
                  <option v-for="e in inbox.efforts" :key="e.id" :value="String(e.id)">
                    enlazar a {{ e.file }}{{ e.archived ? ' (archivada)' : '' }}
                  </option>
                </select>
                <div class="sync-i">
                  <p class="sync-t">
                    <a v-if="site" class="key link" :href="jiraLink(f.issue.key)" target="_blank" rel="noopener"
                      @click.stop>{{ f.issue.key }} <span class="ext">↗</span></a>
                    <span v-else class="key">{{ f.issue.key }}</span>
                    <b class="badge badge-outline badge-xs" :class="statusClass(f.issue.category)">{{ f.issue.status }}</b>
                    {{ f.issue.summary }}
                  </p>
                  <p class="sync-m">
                    creada {{ f.issue.created }} · movida {{ f.issue.updated }}
                    <template v-if="f.issue.sprints?.length"> · {{ f.issue.sprints.at(-1) }}</template>
                    <template v-if="f.issue.reporter"> · la reporta {{ f.issue.reporter }}</template>
                    <span v-if="f.suggestion" class="sync-sug">
                      se parece {{ Math.round(f.suggestion.score * 100) }}% a {{ f.suggestion.file }}
                    </span>
                  </p>
                </div>
              </div>

              <button class="btn qa-go" :disabled="!picked.length || importBusy" @click="runImport()">
                {{ importBusy ? 'Registrando…' : `Traer ${picked.length}` }}
              </button>
            </template>

            <ul v-if="importResults.length" class="sync-res">
              <li v-for="r in importResults" :key="r.key" :class="{ bad: r.action === 'error' }">
                <b>{{ r.key }}</b> {{ ACTION_LABEL[r.action] || r.action }}
                <span class="mut">{{ r.file || r.error }}</span>
                <span v-if="r.archived" class="badge badge-outline chip">archivada</span>
              </li>
            </ul>
          </template>
        </section>
      </div>
    </main>

    <!-- PANEL · ramas de la tarea enfocada. Cruza editor + vistas para conservar la tabla como área
         principal y el selector de sus repos a la derecha incluso en ventanas medianas. -->
    <section v-if="showBranchConsole" id="context-branches-panel" class="panel branch-panel"
             :class="{ 'sin-ramas': !activeTaskBranches.branches.length }"
             :data-size="activeTaskBranches.branches.length ? null : 'fixed'"
             :style="{ height: (activeTaskBranches.branches.length ? branchConsoleShown : 76) + 'px' }">
      <div v-if="activeTaskBranches.branches.length" class="rsz rsz-edge-top" data-rsz="panel" v-resize="branchPanelResize"></div>
      <RepoBranches :snapshot="activeTaskBranches" :task-label="active?.Summary || ''"
                    :refreshing="refreshingBranches" :refresh-error="branchesError"
                    @refresh="refreshBranches" @close="hideBranchConsole" />
    </section>

    <!-- AUXILIARYBAR · consultas que conviene mantener al lado del trabajo: el contrato publicado
         (Jira), el checklist accionable (Pendientes) y los Artifacts navegables. -->
    <aside id="task-views" v-if="showAux && auxShown && active" class="auxiliarybar" aria-label="Vistas de la tarea">
      <div class="rsz rsz-edge-left" v-resize="resizeOptions('--auxiliarybar-w', -1)"></div>
      <nav class="tabs aux-tabs" role="tablist" aria-label="Contenido de la tarea">
        <button v-for="v in auxViews" :key="v.id" type="button" role="tab" class="tab"
                :class="{ on: auxOpen(v.id) }" :data-view="v.id"
                :id="'aux-tab-' + v.id" :aria-controls="'aux-panel-' + v.id"
                :aria-selected="auxOpen(v.id)" :tabindex="auxOpen(v.id) ? 0 : -1"
                @click="openAux(v.id)" @keydown="auxTabsKeyboard($event, v.id)">
          <span>{{ v.label }}</span>
          <span v-if="v.alert" class="aux-alert" title="Requiere revisión" aria-label="Requiere revisión"></span>
          <span v-if="v.count !== undefined" class="count">{{ v.count }}</span>
        </button>
      </nav>
      <template v-for="v in auxViews" :key="v.id">
        <section v-if="auxOpen(v.id)" class="region-body aux-vista aux-tab-panel"
                 :class="{ 'jira-tab-panel': v.id === 'jira', 'artifact-tab-panel': v.id === 'artifacts' && artifactViewer }"
                 role="tabpanel" :id="'aux-panel-' + v.id" :aria-labelledby="'aux-tab-' + v.id">
          <template v-if="v.id === 'jira'">
            <p v-if="active._local" class="nota">Esta tarea es local y todavía no está publicada en Jira.</p>
            <template v-else>
              <div class="jira-heading">
                <span class="badge badge-outline status" :class="statusClass(active.StatusCategory)">{{ active.Status }}</span>
                <a v-if="site" class="link" :href="jiraLink(active.Key)" target="_blank" rel="noopener">Abrir {{ active.Key }} en Jira ↗</a>
              </div>
              <iframe v-if="jiraDocument" class="jira-preview" :srcdoc="jiraDocument"
                sandbox="allow-popups allow-popups-to-escape-sandbox" referrerpolicy="no-referrer"
                :title="'Descripción de ' + active.Key + ' en Jira'"></iframe>
              <p v-else class="desc none">Jira no devolvió una descripción para esta tarea.</p>
            </template>
          </template>
          <template v-if="v.id === 'pendientes'">
            <p class="nota">Pendientes del documento privado, con sus notas y enlaces.</p>
            <div v-if="pendingSections.length" class="desc md-body pending-document">
              <section v-for="section in pendingSections" :key="section.id" class="document-section">
                <h2 v-if="section.pendingHtml !== section.html">{{ section.title || 'Pendientes' }}</h2>
                <div v-html="section.pendingHtml"></div>
              </section>
            </div>
            <p v-else-if="!pendingOf(active?.Key).length" class="nota">Esta tarea no tiene pendientes registrados.</p>
            <template v-else>
            <section v-for="(g, n) in pendingBySection(active?.Key)" :key="n" class="group-head">
              <h4>{{ g.tit }}<span class="badge badge-outline badge-xs hcnt">{{ g.items.filter(p => !p.done).length }}</span></h4>
              <article v-for="(p, m) in g.items" :key="m" class="pitem" :class="{ done: p.done }">
                <span class="pmark" aria-hidden="true">{{ p.done ? '✓' : '○' }}</span>
                <p class="why">{{ p.what }}</p>
              </article>
            </section>
            </template>

          </template>
          <template v-if="v.id === 'artifacts'">
            <template v-if="artifactViewer">
              <div class="artifact-bar">
                <button type="button" class="btn btn-ghost btn-sm" @click="closeArtifact" title="Volver a la lista"
                        aria-label="Volver a la lista de artifacts"><span class="ui-icon" data-icon="back" aria-hidden="true"></span> Artifacts</button>
                <span class="artifact-bar-name" :title="artifactViewer.artifact.file.split('/').pop()">{{ artifactViewer.artifact.label }}</span>
                <button type="button" class="btn btn-ghost btn-sm btn-icon" :aria-pressed="artifactWide"
                        :aria-label="artifactWide ? 'Volver al ancho de siempre' : 'Ensanchar las vistas'"
                        :title="artifactWide ? 'Volver al ancho de siempre' : 'Ensanchar las vistas'" @click="setArtifactWide(!artifactWide)"><span class="ui-icon" :data-icon="artifactWide ? 'restore' : 'maximize'" aria-hidden="true"></span></button>
                <button type="button" class="btn btn-ghost btn-sm btn-icon" @click="openArtifactOutside(artifactViewer.artifact)" title="Abrir en el navegador"
                        aria-label="Abrir en el navegador"><span class="ui-icon" data-icon="external" aria-hidden="true"></span></button>
              </div>
              <iframe v-if="artifactViewer.kind === 'html' && artifactViewer.html" class="artifact-frame" :srcdoc="artifactViewer.html"
                      sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox allow-forms allow-modals allow-downloads"
                      referrerpolicy="no-referrer" :title="artifactViewer.artifact.label"></iframe>
              <iframe v-else-if="artifactViewer.kind === 'frame'" class="artifact-frame" :src="artifactHref(artifactViewer.artifact)"
                      sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox allow-forms allow-modals allow-downloads"
                      referrerpolicy="no-referrer" :title="artifactViewer.artifact.label"></iframe>
              <div v-else class="artifact-body">
                <p v-if="artifactViewer.loading" class="nota">Leyendo {{ artifactViewer.artifact.file.split('/').pop() }}…</p>
                <p v-else-if="artifactViewer.error" class="nota">No se pudo leer: {{ artifactViewer.error }}</p>
                <img v-else-if="artifactViewer.kind === 'image'" class="artifact-image" :src="artifactHref(artifactViewer.artifact)" :alt="artifactViewer.artifact.label">
                <div v-else-if="artifactViewer.kind === 'markdown'" class="desc md-body" v-html="artifactViewer.html"></div>
                <pre v-else class="artifact-text"><code>{{ artifactViewer.text }}</code></pre>
              </div>
            </template>
            <template v-else>
            <p class="nota">Lo que produjo esta tarea: prototipos, consultas y notas. Se abren acá; los enlaces externos, en el navegador.</p>
            <button v-for="artifact in taskArtifacts(active.Key)" :key="artifact.file" class="artifact-row" @click="openArtifact(artifact)">
              <span class="badge badge-outline artifact-type">{{ artifactType(artifact) }}</span>
              <span class="artifact-txt"><b>{{ artifact.label }}</b><span class="artifact-file">{{ artifact.file.split('/').pop() }}</span></span>
              <span class="artifact-open">{{ artifact.url ? 'Abrir ↗' : 'Ver →' }}</span>
            </button>
            <p v-if="!taskArtifacts(active.Key).length" class="nota">Esta tarea todavía no tiene artifacts.</p>
            </template>
          </template>
          <template v-if="v.id === 'jarvis'">
            <p class="nota">Lo que se hizo con Jarvis para esta tarea: los proyectos que nombra en <code>jarvis:</code> y las corridas que vinculaste. Se abren en Jarvis.</p>
            <p v-if="jarvisLoading && !jarvisView" class="nota">Preguntándole a Jarvis…</p>
            <p v-if="jarvisView?.error" class="nota jarvis-error">{{ jarvisView.error }}</p>
            <template v-if="jarvisView">
              <section v-if="jarvisLinkedRuns.length" class="jarvis-group">
                <h4>Vinculadas<span class="badge badge-outline badge-xs hcnt">{{ jarvisLinkedRuns.length }}</span></h4>
                <div v-for="run in jarvisLinkedRuns" :key="run.id" class="jarvis-run">
                  <span class="badge badge-outline artifact-type" :class="'kw-' + (run.keyword || '').toLowerCase().replace(' ', '-')">{{ run.keyword || '—' }}</span>
                  <a class="artifact-txt" :href="run.url" target="_blank" rel="noopener"><b>{{ run.meta }}</b><span class="artifact-file">{{ jarvisWhen(run.at) }} · {{ run.projectId }} · {{ run.steps }} pasos<template v-if="run.flowName"> · flujo «{{ run.flowName }}»</template></span></a>
                  <button type="button" class="btn btn-ghost btn-sm" @click="setJarvisLink(run.id, false)" :title="'Desvincular ' + run.id">Desvincular</button>
                </div>
              </section>
              <section v-for="p in jarvisView.projects" :key="p.id" class="jarvis-group">
                <h4>
                  <a :href="p.url" target="_blank" rel="noopener" class="link">{{ p.name }} ↗</a>
                  <span v-if="p.best" class="badge badge-outline badge-xs hcnt" :title="`el escalón más alto al que llegó una de sus ${p.tasks} tareas`">N{{ p.best }}</span>
                  <button type="button" class="btn btn-ghost btn-sm jarvis-unlink" @click="setJarvisLink(p.id, false)" :title="'Sacar ' + p.name + ' de la tarea'">Sacar</button>
                </h4>
                <p v-if="!p.known" class="nota">Jarvis no tiene un proyecto «{{ p.id }}»: <code>bin/jarvis project list</code>.</p>
                <p v-else-if="!jarvisRunsOf(p.id).length" class="nota">Sin otras corridas de este proyecto.</p>
                <div v-for="run in jarvisRunsOf(p.id)" :key="run.id" class="jarvis-run">
                  <span class="badge badge-outline artifact-type">{{ run.keyword || '—' }}</span>
                  <a class="artifact-txt" :href="run.url" target="_blank" rel="noopener"><b>{{ run.meta }}</b><span class="artifact-file">{{ jarvisWhen(run.at) }} · {{ run.steps }} pasos<template v-if="run.failed"> · {{ run.failed }} fallaron</template><template v-if="run.flowName"> · flujo «{{ run.flowName }}»</template></span></a>
                  <button type="button" class="btn btn-ghost btn-sm" @click="setJarvisLink(run.id, true)" :title="'Vincular ' + run.id + ' a esta tarea'">Vincular</button>
                </div>
              </section>
            </template>
          </template>
        </section>
      </template>
    </aside>

    <!-- LAS TAREAS DEL GRUPO: adentro de una tarjeta del escritorio, sin tarea abierta, la lista de las tareas que junta
         (Miguel, 2026-12-21). Una se abre con un clic; al cerrar su pestaña se vuelve al grupo. -->
    <aside v-else-if="showAux && auxShown && deskGroupOpen" id="group-tasks" class="auxiliarybar" aria-label="Las tareas del grupo">
      <div class="rsz rsz-edge-left" v-resize="resizeOptions('--auxiliarybar-w', -1)"></div>
      <nav class="tabs aux-tabs" role="tablist" aria-label="Contenido del grupo">
        <button type="button" role="tab" class="tab on" aria-selected="true" id="aux-tab-group" aria-controls="aux-panel-group">
          <span>Tareas</span><span class="count">{{ deskGroupTasks.length }}</span>
        </button>
      </nav>
      <section class="region-body aux-vista aux-tab-panel" role="tabpanel" id="aux-panel-group" aria-labelledby="aux-tab-group">
        <button v-for="task in deskGroupTasks" :key="task.slug" type="button" class="artifact-row group-task"
                :class="{ off: !groupTaskOf(task) }" :disabled="!groupTaskOf(task)"
                :title="task.missing ? `«${task.slug}» ya no es una tarea del tablero` : task.title" @click="openGroupTask(task)">
          <span class="badge badge-outline artifact-type">{{ task.id ? `#${task.id}` : '—' }}</span>
          <span class="artifact-txt"><b>{{ task.title || task.slug }}</b>
            <span class="artifact-file">{{ groupTaskStage(task) }}<template v-if="task.files.length"> · {{ countLabel(task.files.length, 'archivo', 'archivos') }}</template><template v-if="task.via === 'branches'"> · por sus ramas</template></span>
            <!-- LOS TAGS: en qué otras carpetas está, para que aparecer en dos lados no se lea como un error. -->
            <span v-if="otherFolders(task.slug).length" class="group-task-tags">también en {{ otherFolders(task.slug).map((card) => card.title).join(' · ') }}</span></span>
          <span v-if="groupTaskOf(task)" class="artifact-open">Abrir →</span>
        </button>
      </section>
    </aside>

    <footer class="statusbar">
      <!-- LA MIGA DE PAN del escritorio: dentro de una tarjeta, dónde estás y por dónde se vuelve. Vive en el pie y no en un
           encabezado del editor, que le quitaba alto a lo que se mira. -->
      <nav v-if="!active && deskCardId" class="sb-path" aria-label="Dónde estás">
        <button type="button" class="statusbar-item" @click="closeDeskCard">Escritorio</button>
        <span aria-hidden="true">›</span>
        <template v-for="card in deskTrail(deskCardId).slice(0, -1)" :key="card.id">
          <button type="button" class="statusbar-item" @click="enterDeskCard(card)">{{ card.title }}</button><span aria-hidden="true">›</span>
        </template>
        <button v-if="deskFile" type="button" class="statusbar-item" @click="deskFile = null">{{ deskCard?.title || deskCardId }}</button>
        <strong v-else>{{ deskCard?.title || deskCardId }}</strong>
        <template v-if="deskFileTask"><span aria-hidden="true">›</span><span class="sb-path-task">{{ deskFileTask.title }}</span></template>
        <template v-if="deskFile"><span aria-hidden="true">›</span><strong>{{ deskFileLabel }}</strong><template v-if="deskDoc?.kind === 'points' && deskPoint"><span aria-hidden="true">›</span><strong>{{ deskPoint.label || deskPoint.title }}</strong></template></template>
      </nav>
      <strong>{{ sprint ? shortName(sprint.name) : 'sin sprint' }}</strong>
      <span v-if="sprintDays">{{ sprintDays.state === 'upcoming' ? `arranca en ${sprintDays.startsIn} d`
        : sprintDays.state === 'closed' ? `cerrado hace ${sprintDays.endedAgo} d`
        : `quedan ${sprintDays.remaining} d · ${sprintDays.pct}% consumido` }}</span>
      <span v-if="!loadingWide">{{ visible }} tarea{{ visible === 1 ? '' : 's' }} a la vista</span>
      <span v-if="jiraSyncing" class="sync-state" role="status">actualizando Jira…</span>
      <!-- El estado ES el botón de reintento: dice de cuándo es lo que se ve y, si falló, por qué. -->
      <button v-else-if="syncError" type="button" class="statusbar-item sync-state sync-error" :title="syncTitle" @click="syncJira">
        <span>Jira sin actualizar<template v-if="syncAgo"> ({{ syncAgo }})</template></span><span class="sync-detail">&nbsp;· {{ syncError }}</span>
      </button>
      <button v-else-if="syncAgo" type="button" class="statusbar-item sync-state" :title="syncTitle" @click="syncJira">Jira {{ syncAgo }}</button>
      <span v-if="active && !active._local" class="sb-act">{{ active.Key }}</span>
      <div class="layout-controls" role="group" aria-label="Regiones visibles">
        <!-- El tema, antes de los botones de disposición y separado 8: los de disposición van al final
             porque su orden copia la pantalla (izquierda, abajo, derecha). -->
        <button ref="themeToggle" type="button" class="region-action theme-toggle"><span class="ui-icon" aria-hidden="true"></span></button>
        <button type="button" class="region-action" :aria-pressed="!!(sidebarVisible && sidebarShown)" aria-controls="tasks-sidebar"
                aria-label="Mostrar u ocultar tareas" title="Mostrar u ocultar tareas" @click="toggleSidebar">
          <span class="ui-icon" data-icon="sidebar" aria-hidden="true"></span>
        </button>
        <button v-if="active" ref="branchPanelToggle" type="button" class="region-action sb-console"
                :aria-pressed="showBranchConsole" aria-controls="context-branches-panel"
                aria-label="Mostrar u ocultar ramas"
                :title="`Mostrar u ocultar ramas (${activeTaskBranches.branches.length})`" @click="toggleBranchConsole">
          <span class="ui-icon" data-icon="console" aria-hidden="true"></span>
        </button>
        <button type="button" class="region-action" :aria-pressed="!!(showAux && auxShown)" :disabled="!active && !deskGroupOpen"
                aria-label="Mostrar u ocultar vistas" title="Mostrar u ocultar vistas" @click="toggleDetail">
          <span class="ui-icon" data-icon="detail" aria-hidden="true"></span>
        </button>
      </div>
    </footer>
  </div>
</template>

<style scoped>
/* ── LAS REGIONES PROPIAS ────────────────────────────────────────────────────────────────────────
   `workbench.css` pone el esqueleto (grid, superficies, el contrato de scroll); esto es lo que sólo
   significa algo acá: los dos modos, la fila del árbol y la vista de sprint. */

/* ⚠ Acá vivía el `.ab-b` del activitybar. Se fue con el acordeón: con UN solo contenedor de vistas,
   un activitybar de una entrada no cambia nada — en VS Code esa columna cambia de CONTENEDOR, y acá
   sólo había uno. El vocabulario sigue en `workbench.css` para el día que haya dos. */

/* EL ÁRBOL — una fila por tarea. La fila ENTERA es el botón: elegir es el único gesto de esta
   columna, así que el target es la fila y no un enlace adentro. 28px de alto se acierta sin mirar. */
/* (El encabezado de cada grupo es `.region-head.group` de `workbench.css`: misma forma que el de la
   vista, pegajoso mientras se recorre el grupo.) */
.tree-item { position: relative; min-width: 0 }
/* Medidas del taller: fila de 28, el texto a 12 del borde (4 de aire afuera + 8 adentro, igual que el
   encabezado del grupo) y 36 a la derecha para el botón de 24 que avanza la tarea. */
/* Medidas de la fila de la base: 28 de alto, el texto a 12 del borde (4 de aire afuera + 8 adentro,
   igual que el encabezado del grupo). */
.tree-row { display: flex; align-items: center; gap: var(--space-2); width: calc(100% - 2 * var(--space-1)); min-height: var(--row-h);
  margin: 0 var(--space-1); padding: var(--space-1) var(--space-2); border: 0; border-radius: var(--radius-control);
  background: none; color: inherit; font: inherit; cursor: pointer; text-align: left }
.tree-row:hover { background: var(--hover) }
/* La elegida, como en la base: la superficie de acento y una barra de 2 a la izquierda. Sólo con fondo,
   en una lista de 40 filas hay que comparar contra la vecina para saber cuál está activa. */
.tree-row.sel { background: var(--accent); color: var(--accent-foreground); box-shadow: inset 2px 0 0 var(--primary) }
.tree-row.done { color: var(--fg-3) }
.tree-row.done.sel, .tree-row.done:hover { color: var(--txt) }
/* El botón de avanzar es una ACCIÓN DE FILA de la base: aparece al pasar, al enfocar o en la elegida,
   en el lugar del «2 pend.», y el título se corta antes para no pasar por debajo. En una pantalla
   táctil está siempre. */
.tree-state { position: absolute; z-index: 1; right: var(--space-2); top: 50%; translate: 0 -50%; display: grid;
  place-items: center; width: var(--control-xs); height: var(--control-xs); padding: 0; border: 0; border-radius: var(--radius-control);
  background: transparent; color: var(--fg-2); cursor: pointer; visibility: hidden }
.tree-state:hover, .tree-state:focus-visible { color: var(--txt); background: var(--hover) }
.tree-item:hover .tree-state, .tree-item:focus-within .tree-state, .tree-item:has(.tree-row.sel) .tree-state { visibility: visible }
.tree-item:has(.tree-state):hover .tree-row, .tree-item:has(.tree-state):focus-within .tree-row,
.tree-item:has(.tree-state) .tree-row.sel { padding-right: calc(var(--space-2) + var(--control-xs) + var(--space-1)) }
.tree-item:has(.tree-state):hover .tr-n, .tree-item:has(.tree-state):focus-within .tr-n,
.tree-item:has(.tree-state) .tree-row.sel .tr-n { display: none }
@media (pointer: coarse) {
  .tree-state { visibility: visible }
  .tree-item:has(.tree-state) .tree-row { padding-right: calc(var(--space-2) + var(--control-xs) + var(--space-1)) }
  .tree-item:has(.tree-state) .tr-n { display: none }
}
.tree-state .ui-icon { width: var(--icon-size); height: var(--icon-size) }
.tr-dot { width: 8px; height: 8px; border-radius: 50%; flex: none; background: var(--mut) }
.tr-dot.e-ok { background: var(--ok) } .tr-dot.e-doing { background: var(--acc) }
.tr-key { font: var(--text-xs) var(--font-mono); color: var(--mut); flex: none }
/* Sobre el fondo de la fila elegida la rampa ya no alcanza (--mut quedaba en 4,05:1): la clave sube a tinta plena. */
.tree-row.sel .tr-key { color: var(--accent-foreground) }
/* La local se marca con el icono de la base, en la columna de la clave: el nombre ya dice cuál es. */
.tr-local { display: inline-flex; align-items: center }
.tr-tt { flex: 1; min-width: 0; font-size: var(--text-base); overflow: hidden; text-overflow: ellipsis; white-space: nowrap }
/* Un paso hacia la tinta: el ámbar a secas, sobre la fila al pasar, daba 4,33:1 (make style-contrast, 2026-12-09). */
.tr-n { font-size: var(--text-xs); font-weight: 600; color: color-mix(in oklab, var(--warn) 80%, var(--foreground)); flex: none;
  white-space: nowrap }
.tr-z { font-size: var(--text-xs); color: var(--mut); flex: none }

.sidebar-jira { padding: var(--space-3) var(--gutter); display: flex; flex-direction: column; gap: var(--space-2); align-items: flex-start }
.sidebar-jira .mut { font-size: var(--text-sm); line-height: 1.5 }

/* EL EDITOR SIN TAREA — el escritorio o el import, según qué vista del acordeón esté abierta. Acota el
   ancho de LECTURA (no el del contenedor): una línea de 120 caracteres no se lee, y el editor puede
   ser muy ancho. ⚠ Se llamaba `.sprint-view` y la usaban las DOS ramas: un nombre que dice «sprint»
   sobre la vista del import hace que hasta un chequeo escrito a propósito conteste mal. */
.editor-view { --editor-view-top: 22px; padding: var(--editor-view-top) 24px 40px }
/* Los encabezados de sección de esta vista (hoy, los del import) son sticky (`.region-head.group`, workbench.css). Con el
   `top: 0` de la base se pegaban a 22px del borde —el padding de arriba de este cuerpo— y por ese hueco se veían
   pasar las tarjetas (visto el 2026-11-12). El mismo arreglo que `.context-day`: el top negativo de ese padding, y
   1px más por el borde que cae en medio de un píxel. */
.editor-view .card > .region-head.group { top: calc(-1px - var(--editor-view-top)) }
.editor-view > * { max-width: 1100px }

.task-context-timeline { max-width: 780px; padding: 2px 0 20px }
.task-context-error { max-width: 780px; margin: var(--space-3) 0 }
.task-context-error > .btn { grid-column: -2; justify-self: start; margin-top: var(--space-2) }
.task-context-day + .task-context-day { margin-top: 8px }
/* El día es un `.region-head.group` de workbench.css: se PEGA arriba mientras se lee su contenido —pintado
   con el fondo de la región, para que el texto no pase por debajo— y el día siguiente lo empuja al llegar,
   porque cada encabezado es sticky dentro de SU sección. Es el acordeón del sidebar, dentro del editor.
   ⚠ El `top` negativo es el padding del cuerpo (TaskEditor): con el `top: 0` de workbench.css se pegaba 20px
   más abajo y el texto se asomaba por encima. Y 1px más: la cabecera de la tarea mide un alto
   fraccionario, el borde cae en medio de un píxel del dispositivo y por esa fila se veía el texto que
   pasa por debajo. Va con `.region-head` para ganarle a `.region-head.group`. */
.region-head.context-day { top: calc(-1px - var(--te-body-top, 0px)); margin: 0 0 8px; padding-left: 0; padding-right: 0 }
/* workbench.css estira al PRIMER hijo de un encabezado —supone que es el título— y acá el primero es el
   chevron: quedaba al centro de la banda y el día contra el borde derecho. */
.context-day > .ui-icon { flex: none }
.context-day-body { padding-bottom: 6px }
.task-context-entry + .task-context-entry { margin-top: 15px }
/* «Leyendo la pila…» aparece con demora: una lectura local contesta en milisegundos y el aviso parpadeaba. */
.context-loading { animation: context-loading-in 0.2s 0.25s both }
@keyframes context-loading-in { from { opacity: 0 } to { opacity: 1 } }
/* UN BLOQUE de la pila: título y descripción. La fecha no se pinta —sólo arma el acordeón— y no hay
   «siguiente paso»: lo que se decida después entra como otro bloque. El margen de arriba deja que un
   bloque citado quede debajo del día pegado y no tapado por él. */
.task-block { scroll-margin-top: 48px }
.block-title { margin: 0 0 6px; color: var(--txt); font-size: var(--text-body); font-weight: 600; line-height: 1.45 }
.block-list { margin: 0 0 7px; padding-left: 18px; font-size: var(--text-base); line-height: 1.55 }
.block-list li + li { margin-top: 3px }
/* Un comando es un callout: barra a la izquierda y un tinte, cuadrado. Su rótulo dice con qué se corrió
   y contra qué ambiente; debajo, lo que dio. */
/* Un comando con su resultado es UN bloque: un tinte cuadrado lo agrupa; la barra encima era una segunda señal. */
.block-command { margin: var(--space-1) 0 var(--space-2); padding: var(--space-2) var(--gutter); background: var(--panel2) }
.block-command-label { margin-bottom: 5px; color: var(--mut); font-size: var(--text-xs) }
.block-code { margin: 0; color: var(--txt); font: var(--text-sm)/1.5 var(--mono, ui-monospace, monospace); white-space: pre-wrap; overflow-wrap: anywhere }
.block-material { margin: var(--space-1) 0 var(--space-2); padding: var(--space-2) var(--gutter); background: var(--panel2) }
/* Una tabla son líneas por FILA, no una grilla de celdas (regla 4 de tools/ui/CLAUDE.md); el encabezado se
   distingue en gris, no con fondo. */
.block-table { margin: 2px 0 9px; border-collapse: collapse; font-size: var(--text-base); line-height: 1.45 }
.block-table th, .block-table td { padding: 4px 12px 4px 0; text-align: left; vertical-align: top; border-bottom: 1px solid var(--line) }
.block-table th { color: var(--mut); font-weight: 600 }
.task-context-entry .block-result { margin: 6px 0 0; font-size: var(--text-base) }
.block-result-label { color: var(--mut) }
.task-context-entry p { margin: 0 0 7px; font-size: var(--text-base); line-height: 1.55 }
.task-reference { min-width: 0; max-width: 920px }
/* La línea separa la pila del documento: sin pila arriba quedaría huérfana en el borde del cuerpo. */
.task-context-timeline + .task-reference { margin-top: 10px; padding-top: 20px; border-top: 1px solid var(--line) }
.work-block + .work-block { margin-top: 24px; padding-top: 20px; border-top: 1px solid var(--line) }

/* LA FICHA — lo que la tarjeta mostraba de un vistazo, ahora con el ancho del editor. */

.sb-act { margin-left: auto; font: var(--text-xs) var(--font-mono); color: var(--txt) }
.sync-state { color: var(--mut); font-size: var(--text-xs) }
.sync-error { color: var(--warn) }
.sync-state + .sb-act { margin-left: 0 }
/* El estado de Jira es un .statusbar-item de la base (el botón de reintento). El motivo del error se recorta; entero va en el title. */
.sync-detail { max-width: 36ch; overflow: hidden; text-overflow: ellipsis; white-space: nowrap }
.theme-toggle { margin-right: 6px }


/* LAS PESTAÑAS DEL DETALLE son las de la base (`.tabs` › `.tab`, con su `.count`): la barra es la banda
   de 40 del sidebar secundario. Queda lo propio: el punto de aviso, dibujado y no un carácter. */
.aux-alert { flex: none; width: 6px; height: 6px; border-radius: 50%; background: var(--warn) }
.aux-tab-panel { display: flex; flex-direction: column; padding: var(--space-4) var(--space-4) var(--space-6) }

/* ── LAS MANIJAS ─────────────────────────────────────────────────────────────────────────────────
   `workbench.css` pone el aspecto; acá va DÓNDE: pegadas al borde interior de cada sidebar, en capa
   sobre él. ⚠ Se salen 3px hacia afuera (`margin`) para que la zona de agarre cubra el borde de
   verdad y no haya que apuntarle a un píxel. */
.workbench.with-branch-panel {
  grid-template-areas:
    "titlebar    titlebar  titlebar  titlebar"
    "banner      banner    banner    banner"
    "activitybar sidebar   editor    auxiliarybar"
    "activitybar sidebar   panel     panel"
    "statusbar   statusbar statusbar statusbar";
}
.branch-panel { overflow: visible }

/* ── LAS PESTAÑAS DEL EDITOR ─────────────────────────────────────────────────────────────────────
   Son las de la base (`.tabs` › `.tab` con `.tab-label` y `.tab-close`): banda de 40, la activa con el
   fondo del editor y su línea de 2, la ✕ que aparece al pasar. ⚠ La PREVISTA va en itálica
   (`.tab.preview`, de la base), igual que VS Code: es la única señal de que el próximo clic en el árbol
   la va a reemplazar. Acá queda sólo la clave, en mono. */
.tab-key.tab-title { font-family: var(--font-sans); font-size: var(--text-sm); max-width: 180px }
.tab-key { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-family: var(--font-mono);
  font-size: var(--text-xs) }
/* ⚠ El contador del encabezado (`.count` de la base) es la ÚNICA señal de que hay un filtro puesto,
   ahora que las casillas viven en el menú: con un filtro pasa a «9 / 16» y se prende (`.count.filtered`).
   Si no se nota, el filtro se olvida encendido y la tarea que falta se lee como «no existe». */

/* ⚠ `.workbench.wide` no tiene regla, y es a propósito: no hay `.wrap` de ancho máximo porque el
   workbench ocupa la ventana y quien acota el ancho de lectura es cada región. El `max-width: 1180px`
   que vivía acá era de cuando TODO era una columna de texto. La clase sigue puesta en el marcado —la
   usa el JS para saber en qué vista está—, pero como CSS estaba VACÍA desde entonces. */

/* Menú contextual de una tarea. Las opciones son las que devolvió Jira; el rótulo conserva el estado
   de origen para que una transición nunca parezca una acción genérica sobre toda la lista. */
.task-context-menu { width: min(270px, calc(100vw - 16px)) }
.task-menu-head { margin: 0 5px 4px; padding: 5px 5px 7px; border-bottom: 1px solid var(--line);
  color: var(--mut); font-size: var(--text-xs) }
.task-menu-head b { color: var(--txt); font-weight: 600 }
.task-transition .ui-icon { color: var(--mut) }
.task-menu-error { white-space: normal; line-height: 1.35 }
.mv-tag { font-size: var(--text-xs); font-weight: 600; color: var(--ok); text-transform: none;}

/* LA FILA DEL BUSCADOR. Desde que las casillas de estado se fueron al ⋯ es lo único que hay en ella,
   así que el buscador ocupa el ancho del sidebar y se achica con él.
   ⚠ Hasta el 2026-09-23 el campo medía `width: 190px` y el grupo iba con `margin-left: auto`, restos de
   cuando compartía la fila con las casillas: con el sidebar en su mínimo (200px) el grupo medía 230 y
   se salía 40px por el borde. */
.filters { display: flex; padding: 8px 10px; border-bottom: 1px solid var(--line) }
/* ⚠ Era una PÍLDORA (radio 999) con fondo propio, y ya tenía la forma de un `input-group`: la lupa
   y la ✕ adentro y el borde en la etiqueta. Le falta sólo ser el componente — así el foco lo enciende
   entero, como en el panel del harness y en el trazador. */
.search-field { flex: 1; min-width: 0; height: 28px; padding: 0 6px 0 10px }
.search-field:focus-within, .search-field.act { border-color: color-mix(in srgb, var(--acc) 45%, transparent);
  background: var(--card) }
/* Adentro del grupo el campo va DESNUDO: el borde y el anillo los lleva la etiqueta. */
.search-field .input { font-size: var(--text-sm) }
.search-field .input::placeholder { color: var(--mut) }
/* La X nativa de `type=search` no existe en todos los navegadores: se pone una propia y se esconde. */
.search-field input::-webkit-search-cancel-button { display: none }
/* Sobre `.btn.btn-ghost.btn-icon.btn-xs`: sólo el glifo, que es más grande que el texto del botón. */
.fx { color: var(--mut); font-size: var(--text-title); line-height: 1 }
/* «ver todas» del estado vacío: un enlace, no un botón — deshacer un filtro no compite con nada. */
.lnk { border: 0; background: transparent; color: var(--acc); font: inherit; font-size: inherit;
  cursor: pointer; padding: 0; margin-left: 6px; text-decoration: underline }

/* ⚠ Acá vivían `header.titlebar`, `.logo`, `h1`, `.sub` y `.sp`. El titlebar se fue: decía
   «Tablero · Sprint N · registro de tiempo y hallazgos» y gastaba 77px de alto en repetir lo que ya
   dicen la pestaña del navegador y el statusbar. Su única acción —«sólo este sprint»— está en el
   menú ⋯ del sidebar. */
.chip { padding: 4px 11px; color: var(--mut); font-size: var(--text-sm); gap: 6px }

/* EL ESCRITORIO — el home sin tarea: tarjetas como carpetas, que se acomodan solas al ancho, y al final la de «+».
   Una superficie suave con radio corto, como las filas activas de la base; el borde sólo separa, no enmarca dos veces. */
.desk-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(180px, 1fr)); gap: var(--space-4) }
.desk-card { display: flex; flex-direction: column; gap: var(--space-2); min-height: 120px; box-sizing: border-box;
             padding: var(--space-4); border: 1px solid var(--line); border-radius: var(--radius-md); background: var(--muted);
             text-align: left; font: inherit; color: var(--foreground) }
.desk-icon { color: var(--primary); width: 20px; height: 20px }
.desk-title { margin: 0; font-size: var(--text-base); font-weight: 600; line-height: 1.3; overflow-wrap: anywhere }
.desk-note { margin: 0; font-size: var(--text-sm); color: var(--mut); display: -webkit-box; -webkit-line-clamp: 3;
             -webkit-box-orient: vertical; overflow: hidden }
.desk-add { align-items: center; justify-content: center; border: 1px dashed var(--fg-3); background: none; color: var(--mut); cursor: pointer }
.desk-add:hover, .desk-add:focus-visible { color: var(--foreground); border-color: var(--primary) }
.desk-plus { font-size: 28px; line-height: 1; font-weight: 300 }
.desk-draft { justify-content: center; border-color: var(--primary) }
.desk-open, .desk-file { cursor: pointer }
.desk-open:hover, .desk-open:focus-visible, .desk-file:hover, .desk-file:focus-visible { border-color: var(--primary) }
.desk-count { margin-top: auto; font-size: var(--text-xs); color: var(--mut) }
.desk-file { min-height: 96px }
/* El título de un documento puede ser largo (el de un PR): dos líneas; el nombre entero queda al pasar el mouse. */
.desk-file .desk-title { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden }
.desk-ext { align-self: flex-start }
/* Una subcarpeta del grupo: el nombre de la tarea como encabezado y sus artifacts debajo, en la misma grilla. */
.desk-folder { margin-top: var(--space-6) }
.desk-folder-head { display: flex; align-items: center; gap: var(--space-2); margin: 0 0 var(--space-3);
  font-size: var(--text-sm); font-weight: 600; color: var(--fg-2) }
.desk-folder-head .ui-icon { color: var(--primary); width: 16px; height: 16px; flex: none }
.desk-folder-name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap }
/* Una tarea del grupo que no se puede abrir (archivada, o un slug que ya no es tarea) se ve apagada. */
.group-task .artifact-txt b { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden }
.group-task.off { cursor: default; opacity: .6 }
.group-task-tags { display: block; margin-top: 2px; font-size: var(--text-xs); color: var(--mut); overflow: hidden; text-overflow: ellipsis; white-space: nowrap }
.desk-children { margin-bottom: var(--space-6) }
.desk-file.off { cursor: default; opacity: .6 }
.desk-hidden { margin-top: var(--space-2); padding: 0; border: 0; background: none; font: inherit; font-size: var(--text-xs); color: var(--mut); cursor: pointer }
.desk-hidden:hover, .desk-hidden:focus-visible { color: var(--txt); text-decoration: underline }
.group-task.off:hover { border-color: var(--line); background: none }
/* Las flechas de la banda del editor: un grupo compacto al principio; la de adelante es la misma flecha, girada. */
.history-nav { display: flex; flex: none; align-items: center; gap: 2px; align-self: center; margin-right: var(--space-1) }
.history-forward { transform: scaleX(-1) }
.editor-head > .history-nav { flex: none; overflow: visible }
.editor-head-label { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap }
/* Un .md del escritorio se lee como documento: ancho de lectura, no de pantalla. */
.desk-markdown .md-body { max-width: 80ch }
.sb-path-task { max-width: 28ch; overflow: hidden; text-overflow: ellipsis; white-space: nowrap }
.desk-lede { margin: 0 0 var(--space-4); max-width: 72ch; color: var(--fg-2); font-size: var(--text-base) }
/* Adentro de una tarjeta: el camino arriba y, con un archivo abierto, el archivo a todo el resto del editor. */
.desk-inside { display: flex; flex-direction: column; padding: 0; overflow: hidden }
.desk-inside > .editor-view { flex: 1; overflow: auto }
.sb-path { display: flex; align-items: center; gap: 6px; min-width: 0; padding-right: 12px; border-right: 1px solid var(--line) }
.sb-path strong { white-space: nowrap; overflow: hidden; text-overflow: ellipsis }
.desk-frame { flex: 1; width: 100%; min-height: 0; border: 0; color-scheme: light; background: Canvas }
/* LOS PUNTOS de una tarjeta (`kind: points`): la lista a la izquierda, como las filas del árbol (la elegida con la
   superficie de acento y la barra), y el detalle al lado, que se lee solo. Todo con los tokens del tema: la paleta
   que se elige en Cockpit llega sola. Sin 3D (Miguel, 2026-12-20): cada punto lleva una gráfica de barras con la realidad medida. */
.points { flex: 1; min-height: 0; display: grid; grid-template-columns: minmax(240px, 320px) 1fr }
.points-list { display: flex; flex-direction: column; gap: 2px; padding: var(--space-4) var(--space-3); overflow: auto;
               border-right: 1px solid var(--line) }
.points-head { padding: 0 var(--space-2) var(--space-3) }
.points-head h2 { margin: 0; font-size: var(--text-base); font-weight: 600; color: var(--foreground) }
.points-head p { margin: var(--space-1) 0 0; font-size: var(--text-sm); color: var(--mut); line-height: 1.45 }
.points-item { display: flex; align-items: flex-start; gap: var(--space-3); width: 100%; padding: var(--space-2) var(--space-2);
               border: 0; border-left: 2px solid transparent; border-radius: var(--radius-md); background: none; font: inherit;
               color: var(--fg-2); text-align: left; cursor: pointer }
.points-item:hover { background: var(--muted); color: var(--foreground) }
.points-item.sel { background: var(--sel); border-left-color: var(--primary); color: var(--foreground) }
.points-n { flex: none; width: 22px; height: 22px; border-radius: 50%; display: grid; place-items: center; font-size: var(--text-xs);
            font-weight: 600; background: var(--muted); color: var(--fg-2) }
.points-item.sel .points-n { background: var(--primary); color: var(--primary-foreground) }
.points-title { font-size: var(--text-sm); line-height: 1.4; padding-top: 2px }
.points-detail { overflow: auto; padding: var(--space-6) 32px 40px; display: flex; flex-direction: column; gap: var(--space-6);
                 max-width: 960px }
.points-eyebrow { margin: 0 0 var(--space-1); font-size: var(--text-xs); font-weight: 600; color: var(--primary) }
.points-header h2 { margin: 0; font-size: 22px; line-height: 1.25; font-weight: 600; color: var(--foreground) }
.points-summary { margin: var(--space-2) 0 0; max-width: 68ch; font-size: var(--text-base); line-height: 1.5; color: var(--fg-2) }
.points-chart { margin: 0; padding: var(--space-4); border-radius: var(--radius-md); background: color-mix(in srgb, var(--foreground) 5%, transparent) }
.points-chart-title { margin-bottom: var(--space-3); font-size: var(--text-sm); font-weight: 600; color: var(--foreground) }
.chart-rows { display: grid; grid-template-columns: minmax(160px, 34%) 1fr auto; column-gap: var(--space-3); row-gap: var(--space-3) }
.chart-rows.with-delta { grid-template-columns: minmax(160px, 34%) 1fr auto 52px }
.chart-row { display: contents }
.chart-label { display: flex; flex-direction: column; justify-content: center; font-size: var(--text-sm); color: var(--fg-2); line-height: 1.3 }
.chart-label small { margin-top: 4px; font-size: var(--text-xs); color: var(--mut) }
.chart-label .has-hint { align-self: flex-start; cursor: help; text-decoration: underline dotted var(--fg-3); text-underline-offset: 3px }
.chart-row.focus .chart-label { color: var(--foreground); font-weight: 600 }
.chart-row.focus .chart-label small { font-weight: 400 }
.chart-track { align-self: center; height: 14px }
.chart-bar { display: block; height: 100%; border-radius: 0 4px 4px 0; background: color-mix(in srgb, var(--fg-3) 45%, transparent) }
.chart-row.focus .chart-bar { background: var(--primary) }
.chart-value { align-self: center; font-size: var(--text-sm); font-variant-numeric: tabular-nums; color: var(--fg-2); text-align: right }
.chart-row.focus .chart-value { color: var(--foreground); font-weight: 600 }
.chart-delta { align-self: center; font-size: var(--text-xs); font-variant-numeric: tabular-nums; color: var(--mut); text-align: right }
.chart-row.focus .chart-delta { color: var(--foreground); font-weight: 600 }
.chart-matrix { width: 100%; border-collapse: collapse; font-size: var(--text-sm) }
.chart-standards { margin-top: var(--space-3); padding-top: var(--space-3); border-top: 1px solid var(--line); font-size: var(--text-xs); color: var(--mut) }
.chart-standards p { margin: 0 0 var(--space-2); font-weight: 600; color: var(--fg-2) }
.chart-standards ul { margin: 0; padding: 0; list-style: none; display: grid; gap: var(--space-1) }
.chart-standards a { color: var(--fg-2) }
.chart-matrix th, .chart-matrix td { padding: var(--space-2) var(--space-2); border-bottom: 1px solid var(--line); text-align: center; vertical-align: middle }
.chart-matrix thead th { font-size: var(--text-xs); font-weight: 600; color: var(--fg-2); line-height: 1.3; width: 10% }
.chart-matrix thead th:first-child { width: auto }
.chart-matrix tbody th.has-hint { cursor: help }
.chart-matrix thead th.has-hint { cursor: help; text-decoration: underline dotted var(--fg-3); text-underline-offset: 3px }
.chart-matrix td.has-hint { cursor: help }
.chart-matrix td.has-hint .mark-no { text-decoration: underline dotted var(--fg-3); text-underline-offset: 4px }
.chart-matrix tbody th[scope="row"], .chart-matrix tfoot th { text-align: left; font-weight: 400; color: var(--foreground) }
.chart-matrix tbody th small { display: block; font-size: var(--text-xs); color: var(--mut); line-height: 1.35 }
.chart-matrix .matrix-group th { padding-top: var(--space-4); text-align: left; font-size: var(--text-xs); font-weight: 600; color: var(--primary) }
.chart-matrix tfoot th, .chart-matrix tfoot td { border-bottom: 0; font-size: var(--text-xs); font-weight: 600; color: var(--fg-2) }
.chart-matrix tfoot td small { display: block; font-weight: 400; color: var(--mut); white-space: nowrap }
.matrix-mark { font-size: 15px; font-weight: 700 }
.chart-matrix .sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0) }
.mark-unknown { color: var(--mut); font-weight: 600 }
.mark-yes { color: var(--ok) } .mark-part { color: var(--warn) } .mark-no { color: var(--mut); font-weight: 400 }
.desk-draft .input { width: 100% }
/* ⚠ Misma corrección que en el panel del trazador: una sección no necesita fondo propio, marco Y
   radio para decir que es una pieza. Lo dice su ENCABEZADO, que ahora sale a sangre contra el padding
   del editor (`margin: 0 -24px`) y se lee como una banda de lado a lado en vez de como otra tarjeta. */
.card { padding: 0 0 var(--space-4); margin-bottom: var(--space-6) }
/* Sobre `.region-head.group` de `workbench.css`, que ya trae la forma (12px, mayúscula inicial, apagado) y los 32 de alto, el
   color y el pegado. Acá sólo van las dos desviaciones: sale A SANGRE contra los 24px del editor —una
   banda de lado a lado se lee como encabezado, una barra con aire a los costados como otra tarjeta— y
   lleva borde arriba, porque estas secciones se apilan sin lista de por medio. */
.card .region-head.group { margin: 0 calc(-1 * var(--space-6)) var(--space-3); padding: var(--space-1) var(--space-6); width: auto;
  border-top: 1px solid var(--line) }
.card .region-head.group .gh { display: flex; align-items: center; gap: var(--space-2); min-width: 0 }
/* La aclaración al lado del título vuelve a minúsculas: es prosa, no un rótulo. */
.card .region-head.group .mut { color: var(--mut); font-weight: 400; text-transform: none; letter-spacing: 0 }

/* ⚠ Acá vivían `.tgrid` y `.task`: la grilla de tarjetas y la tarjeta. Se fueron con la
   reestructuración — las tareas son filas del árbol en el sidebar (`.tree-row`) y su contenido es el
   editor. */
.key { font-weight: 600; font-size: var(--text-base); font-variant-numeric: tabular-nums }
/* Sobre `.badge.badge-outline`: el estado en Jira. El color lo pone `statusClass`, que devuelve sólo
   el estado — los mismos tres nombres pintan también el PUNTO del árbol, que no es una píldora. */
.status { font-size: var(--text-xs); padding: 2px 8px }
.e-ok { color: var(--txt); border-color: var(--line2); background: var(--panel2) }
.e-doing { color: var(--accent-foreground); border-color: var(--acc); background: var(--accent) }
.e-todo { color: var(--mut); border-color: var(--line); background: var(--panel2) }
/* origen de la tarea: el punto dice si cerró en su sprint (verde) o la arrastraron (rojo) */
.orig { display: inline-flex; align-items: center; gap: 5px }
.orig i { width: 7px; height: 7px; border-radius: 50%; background: var(--ok); flex: none }
.orig.carried { color: var(--bad) }
.orig.carried i { background: var(--bad) }

.fld { display: flex; align-items: baseline; font-size: var(--text-xs); font-weight: 600; text-transform: none; color: var(--mut); margin-bottom: 7px }
.fld em { font-style: normal; text-transform: none; letter-spacing: 0; color: var(--faint); font-weight: 400; margin-left: 5px }
/* descripción completa de Jira (acá NO se recorta: es lo que se pidió ver entero) */
.desc { font-size: var(--text-base); line-height: 1.55; color: var(--txt); margin: 0; white-space: pre-wrap }
.desc.none { color: var(--mut); font-style: italic }
/* un artifact en el panel: el tipo a la izquierda, el nombre del archivo abajo (es lo que lo identifica
   en disco). Es un botón —se aprieta y abre—, así que lleva su marco como cualquier objeto. */
.artifact-row { display: flex; align-items: center; gap: 12px; width: 100%; text-align: left; cursor: pointer;
  background: none; border: 1px solid var(--line); border-radius: var(--radius); padding: 12px 14px; margin-bottom: 9px;
  font: inherit; color: var(--txt) }
.artifact-row:hover { border-color: var(--acc); background: var(--secondary) }
.artifact-type { flex: none; min-width: 44px; justify-content: center; font: 600 var(--text-xs)/1.6 var(--mono); color: var(--mut) }
.artifact-row:hover .artifact-type { color: var(--txt) }
.artifact-txt { flex: 1; min-width: 0 }
.artifact-txt b { display: block; font-size: var(--text-body); font-weight: 600 }
.artifact-txt b::first-letter { text-transform: uppercase }
.artifact-file { display: block; font-size: var(--text-xs); color: var(--mut); font-family: var(--mono);
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap; margin-top: 2px }
.artifact-open { color: var(--mut); font-size: var(--text-sm) }
.artifact-row:hover .artifact-open { color: var(--acc) }
/* La pestaña Jarvis: cada proyecto con sus corridas; la corrida se abre en Jarvis y se vincula con su botón. */
.jarvis-group { margin-bottom: 18px }
.jarvis-group h4 { display: flex; align-items: center; gap: 8px; margin: 0 0 8px }
.jarvis-unlink { margin-left: auto }
.jarvis-run { display: flex; align-items: center; gap: 12px; padding: 8px 0; border-top: 1px solid var(--line) }
.jarvis-run .artifact-txt { color: var(--txt); text-decoration: none }
.jarvis-run .artifact-txt:hover b { color: var(--acc) }
.jarvis-run .artifact-txt b { font-size: var(--text-sm); display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden }
.jarvis-run .artifact-file { white-space: normal }
.jarvis-run .btn { flex: none }
.jarvis-error { color: var(--warn) }
/* El visor ocupa la pestaña a sangre, como la vista previa de Jira: subbanda arriba y el artifact abajo. */
.artifact-tab-panel { padding: 0; overflow: hidden }
.artifact-bar { display: flex; align-items: center; gap: var(--space-1); flex: none; min-height: var(--region-head-h);
  padding: 0 var(--space-2); border-bottom: 1px solid var(--line); font-size: var(--text-sm) }
.artifact-bar-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 600 }
.artifact-bar-name::first-letter { text-transform: uppercase }
.artifact-frame { display: block; flex: 1; min-height: 0; width: 100%; border: 0; background: var(--background) }
.artifact-body { flex: 1; min-height: 0; overflow: auto; padding: var(--space-4) }
.artifact-image { display: block; max-width: 100%; height: auto }
/* Una nota suelta sí trae `# título` (el documento de la tarea no): del tamaño del título de la base. */
.artifact-body .md-body :deep(h1), .desk-markdown .md-body :deep(h1) { margin: 0 0 var(--space-3); font-size: var(--text-title); line-height: 1.3 }
.artifact-body .md-body :deep(h1 code), .desk-markdown .md-body :deep(h1 code) { font-size: inherit }
.artifact-text { margin: 0; font: var(--text-sm)/1.5 var(--mono); white-space: pre; tab-size: 2; color: var(--txt) }
/* handoff a QA: la ÚNICA acción del tablero que escribe en Jira y manda un mensaje, así que el envío
   pasa por una previsualización editable. `.qa-go` es el botón de confirmar dentro del panel, que se
   abre al mover la tarea hacia Testing desde el menú de estados. */
/* La única acción del tablero que escribe afuera: es la PRIMARIA, o sea `.btn` a secas. */
.qa-go { height: 32px; font-size: var(--text-base); font-weight: 600 }
.qa-go:hover:not(:disabled) { background: var(--acc) }
.qa-go:disabled { opacity: .45; cursor: default }
.qa-no { height: 32px; font-size: var(--text-base); color: var(--mut) }
.qa-no:hover:not(:disabled) { color: var(--txt) }
.qa-box { padding: 13px; margin-top: 10px; background: var(--panel2) }
.qa-head { font-size: var(--text-base); color: var(--mut); margin: 0 0 11px }
.qa-head b { color: var(--txt); font-weight: 600 }
.qa-box textarea { width: 100%; box-sizing: border-box; background: var(--card); color: var(--txt);
  border: 1px solid var(--line); border-radius: var(--radius); padding: 9px 11px; font: inherit; font-size: var(--text-base);
  line-height: 1.5; resize: vertical }
.qa-acts { display: flex; gap: 8px; margin-top: 11px }
.qa-done { font-size: var(--text-base); color: var(--ok); margin: 9px 0 0 }
.qa-err { font-size: var(--text-base); color: var(--bad); margin: 9px 0 0 }
/* el guard: si el aviso menciona algo interno, se listan los motivos y el envío queda rechazado */
.qa-bad { margin: 9px 0 0; padding-left: 18px; font-size: var(--text-sm); color: var(--bad) }

/* etapa del esfuerzo: evaluar → trabajar → crear las tareas */
.stg { font-size: var(--text-xs); font-weight: 600; letter-spacing: .3px; padding: 2px 7px; border-radius: 999px;
  border: 1px solid var(--line); color: var(--mut); text-transform: none; white-space: nowrap }
.s-work { color: var(--warn); border-color: color-mix(in oklab, var(--warn) 28%, var(--card)); background: color-mix(in oklab, var(--warn) 18%, var(--card)) }
.s-tasks { color: var(--txt); border-color: var(--line2); background: var(--panel2) }

/* la clave de la tarea abre Jira; la flecha aparece al pasar por encima para no ensuciar el listado */
.link { text-decoration: none; color: inherit; cursor: pointer }
.link:hover { color: var(--acc); text-decoration: underline }
.ext { opacity: 0; font-size: .82em; transition: .12s }
.link:hover .ext { opacity: .75 }

/* ⚠ Esto se llamaba `.empty` y el componente compartido se lo comió: `.empty` de `workbench.css` es el
   estado vacío ENTERO —columna centrada, alto completo, medio de 40px— y estos son NOTAS de una
   línea que explican una vista. Renombrado a `.nota`, que es lo que son. La colisión la vi al agregar
   el componente y no la resolví; apareció centrada en la vista Ramas dos días después. */
.nota { color: var(--mut); font-size: var(--text-base); margin: 0 0 14px; max-width: 62ch }

.msg { color: var(--mut); font-size: var(--text-base) }
.msg.bad { color: var(--bad) }

/* traer de Jira: el cruce contra el registro local. Cada fila es una decisión (no traer / archivo
   nuevo / enlazar), así que el CONTROL va primero y el texto del issue después — se recorre la columna
   de selects de arriba a abajo sin leer todo. Las filas en "no traer" se apagan para que las elegidas
   salten a la vista. */
.sync-h { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; margin-bottom: 12px }
.sync-all { display: flex; gap: 7px; align-items: flex-start; cursor: pointer; font-size: var(--text-base) }
.sync-all input { width: auto; accent-color: var(--acc); cursor: pointer; margin-top: 2px }
.sync-all em { display: block; font-style: normal; font-size: var(--text-xs); color: var(--mut) }
.sync-acts { display: flex; align-items: center; gap: 14px; padding: 9px 0; border-top: 1px solid var(--line);
  font-size: var(--text-sm) }
.lnk { border: 0; background: none; color: var(--acc); font: inherit; font-size: var(--text-sm); cursor: pointer; padding: 0 }
.lnk:hover { text-decoration: underline }
.sync-row { display: flex; gap: 12px; align-items: flex-start; padding: 9px 0; border-top: 1px solid var(--line) }
.sync-row.off { opacity: .45 }
.sync-row select { flex: none; width: 240px; font-size: var(--text-sm); padding: 5px 7px; border-radius: var(--radius);
  border: 1px solid var(--line); background: var(--panel2); color: var(--txt) }
.sync-i { min-width: 0 }
.sync-t { margin: 0; font-size: var(--text-base); line-height: 1.45; display: flex; gap: 8px; align-items: baseline; flex-wrap: wrap }
.sync-t b { font-weight: 600; padding: 2px 7px }
.sync-m { margin: 3px 0 0; font-size: var(--text-xs); color: var(--mut) }
.sync-sug { margin-left: 8px; color: var(--acc) }
.sync-res { list-style: none; margin: 14px 0 0; padding: 12px 0 0; border-top: 1px solid var(--line);
  font-size: var(--text-base); display: grid; gap: 5px }
.sync-res .bad { color: var(--bad) }
.sync-res .chip { margin-left: 6px; padding: 1px 8px; font-size: var(--text-xs) }

/* GRUPOS DE PENDIENTES -------------------------------------------------------------------------
   (Eran los de «Hallazgos», que salían de las anotaciones del documento y se fueron el 2026-09-23 con
   ellas, a la pila. Los pendientes heredaron el grupo y su conteo.) */
.group-head { margin-bottom: 22px; }
.group-head h4 { font-size: var(--text-base); margin: 0 0 2px; display: flex; align-items: center; gap: 7px; }
/* ⚠ Sin `opacity: .55`: apilada sobre el color dejaba el conteo abajo del umbral. El escalón lo da
   la rampa, no un velo. */
.hcnt { font: var(--text-xs)/1 var(--mono, ui-monospace, monospace); color: var(--fg-3);
        border-color: currentColor; padding: 2px 6px; }
/* Pendientes: la marca a la izquierda y el texto al lado. Un ítem hecho se apaga y se tacha —el mismo
   gesto que las tarjetas terminadas—: sigue estando (dice qué se resolvió) pero ya no es trabajo. */
.pitem { display: flex; gap: 9px; align-items: baseline; padding: 3px 0; }
.pmark { font-size: var(--text-sm); color: var(--acc); line-height: 1.5; }
.why { margin: 0; font-size: var(--text-body); line-height: 1.5; }
.pitem.done { color: var(--faint); }
.pitem.done .pmark { color: var(--mut); }
.pitem.done .why { text-decoration: line-through; }
/* ── el CUERPO TÉCNICO en el cajón ───────────────────────────────────────────────────────────────
   Son documentos largos con tablas, citas y bloques de código: sin estilo propio `marked` los deja
   como un muro gris y el cajón deja de abrirse. Lo que se busca acá es ESCANEO, no lectura lineal.
   Va con `:deep()` porque el HTML lo inyecta `v-html` y el estilo del componente es `scoped`. */
/* Datos que identifican el trabajo actual. Viven junto al título porque siguen siendo ciertos al
   cambiar de vista lateral; el sidebar ya no repite una ficha de la misma tarea. */
.task-head-panels { display: flex; flex-direction: column; gap: 7px; min-width: 0 }
.task-head-facts { display: flex; align-items: center; flex-wrap: wrap; gap: 5px 10px;
  min-width: 0; color: var(--mut); font-size: var(--text-sm) }
.task-head-facts .mine { color: var(--acc) }
.task-knowledge a { color: var(--acc); text-decoration: none }
.task-knowledge a:hover { text-decoration: underline }
.task-jira-link { margin-left: auto; color: var(--acc); font-size: var(--text-sm); text-decoration: none }
.task-jira-link:hover { text-decoration: underline }
.task-completion { display: flex; align-items: center; gap: 9px; width: min(360px, 100%); padding: 0;
  border: 0; background: none; color: var(--mut); cursor: pointer; font: inherit; text-align: left }
.task-completion-copy { flex: none; font-size: var(--text-xs); white-space: nowrap }
.task-completion-copy b { color: var(--txt); font-variant-numeric: tabular-nums }
.task-completion-track { display: block; flex: 1; min-width: 44px; height: 5px; overflow: hidden;
  border-radius: 99px; background: var(--line) }
.task-completion-track i { display: block; height: 100%; border-radius: inherit; background: var(--acc) }
.task-completion:hover .task-completion-copy { color: var(--txt) }
.task-completion:focus-visible { outline: 2px solid var(--acc); outline-offset: 3px; border-radius: 2px }
.task-head-panels .qa-box { margin-top: 3px; max-width: 760px }
/* ⚠ el `pre-wrap` de `.desc` respeta los saltos del markdown crudo y deja el HTML lleno de huecos */
.desc.md-body { white-space: normal; line-height: 1.55 }
.md-body :deep(h2) { font-size: var(--text-title); margin: 22px 0 8px; padding-top: 12px; border-top: 1px solid var(--line) }
.md-body :deep(h3) { font-size: var(--text-base); margin: 16px 0 6px; opacity: .9 }
.md-body :deep(h2:first-child), .md-body :deep(h3:first-child) { margin-top: 0; padding-top: 0; border-top: 0 }
.md-body :deep(p) { margin: 0 0 10px }
.md-body :deep(ul), .md-body :deep(ol) { margin: 0 0 10px; padding-left: 20px }
.md-body :deep(li) { margin: 3px 0 }
/* El código en línea va sin cajita: la letra mono ya lo distingue, y 600 cajitas en un documento eran ruido. */
.md-body :deep(code) { font-size: var(--text-sm) }
.md-body :deep(pre) { overflow-x: auto; padding: var(--space-2) var(--gutter); background: var(--panel2);
                        margin: 0 0 12px }
.md-body :deep(pre code) { padding: 0; background: none }
/* SQL tiene su propia señal visual: es evidencia de datos, no un comando de Harness ni texto libre.
   El resaltado se calcula localmente y escapa cada fragmento antes de inyectarlo. */
.sql-block { position: relative; padding-top: 29px !important; border: 1px solid color-mix(in srgb, var(--acc) 28%, var(--line));
             background: color-mix(in srgb, var(--panel2) 88%, var(--acc) 12%) !important; }
.sql-block::before { content: 'SQL'; position: absolute; top: 8px; left: 11px; color: var(--acc); font: 700 var(--text-xs)/1 var(--mono, ui-monospace, monospace);
                     letter-spacing: .1em; }
.sql-block :deep(.sql-token.sql-keyword), .block-code :deep(.sql-token.sql-keyword) { color: var(--sql-keyword); font-weight: 600; }
.sql-block :deep(.sql-token.sql-function), .block-code :deep(.sql-token.sql-function) { color: var(--sql-function); }
.sql-block :deep(.sql-token.sql-string), .block-code :deep(.sql-token.sql-string) { color: var(--sql-string); }
.sql-block :deep(.sql-token.sql-number), .sql-block :deep(.sql-token.sql-literal),
.block-code :deep(.sql-token.sql-number), .block-code :deep(.sql-token.sql-literal) { color: var(--sql-number); }
.sql-block :deep(.sql-token.sql-comment), .block-code :deep(.sql-token.sql-comment) { color: var(--mut); font-style: italic; }
.sql-block :deep(.sql-token.sql-identifier), .block-code :deep(.sql-token.sql-identifier) { color: var(--sql-identifier); }
/* la cita es el marcador de MEDICIÓN / RIESGO / PREGUNTA: se resalta porque es lo que envejece */
/* Una cita es una barra de 2 a la izquierda, sin fondo ni radio. */
.md-body :deep(blockquote) { margin: 0 0 var(--space-3); padding: 0 var(--gutter); border-left: 2px solid var(--line) }
.md-body :deep(blockquote p:last-child) { margin-bottom: 0 }
/* las tablas son la mitad del valor de estos cuerpos: scrollean solas antes que romper el cajón.
   ⚠ `width: fit-content` y no el ancho del cajón: `display: block` las volvía block-level, así que una
   tabla de dos columnas cortas se ESTIRABA hasta los 771 px del panel y quedaba con celdas enormes y
   vacías. Medido: las de contenido corto pasan de 771 a ~350; las que de verdad necesitan más siguen
   en el tope y scrollean, que es para lo que está el `max-width`. */
.md-body :deep(table) { border-collapse: collapse; margin: 0 0 12px; font-size: var(--text-sm); display: block;
                          overflow-x: auto; width: fit-content; max-width: 100% }
/* ⚠ Cada celda tenía su propio marco: una grilla de rectángulos de 1px que pesa más que los datos, y
   en una tabla de diez columnas es lo único que se ve. Con una línea por FILA las columnas se siguen
   leyendo —las alinea el texto— y el dibujo desaparece. Mismo cambio que en `context`. */
.md-body :deep(th), .md-body :deep(td) { border-bottom: 1px solid var(--line); padding: 5px 12px 5px 0; text-align: left; vertical-align: top }
.md-body :deep(tr:last-child td) { border-bottom: 0 }
.md-body :deep(th) { color: var(--mut); font-weight: 600; white-space: nowrap }
.md-body :deep(hr) { border: 0; border-top: 1px solid var(--line); margin: 18px 0 }
/* Los enlaces del documento. Sin esta regla quedaban con el azul del navegador (#0000ee) sobre el fondo
   oscuro, cerca de 2:1. Van subrayados porque están en medio de la prosa: el color solo no los distingue. */
.md-body :deep(a) { color: var(--acc); text-underline-offset: 2px }
.md-body :deep(a:hover) { text-decoration-thickness: 2px }

/* una tarea LOCAL se distingue de una de Jira, pero no grita: es material de trabajo, no un problema */
.key.local { color: var(--mut); font-style: normal; letter-spacing: .02em }
.status.no-jira { border-style: dashed; color: var(--mut) }
/* la etapa suelta (tarjeta local): mismo chip que dentro del esfuerzo, sin el contenedor */
.stg.loose { font-style: normal }

/* Estructura compacta del tablero y de las tarjetas. */
/* El reset del `<button>` como encabezado vive en `workbench.css` (`button.region-head`). */
/* (`.task-group-heading` y `.group-count` se fueron: los grupos son `.region-head.group`, y su
   conteo usa el mismo `.cnt` que el encabezado de la vista.) */
.document-section { scroll-margin-top: 12px }
.document-section + .document-section { margin-top: 22px }
/* ⚠ Las casillas de los Pendientes salen de un `- [ ]` de markdown, así que no se les puede poner
   clase: se les da la piel por ELEMENTO. Es la misma que `.checkbox` de `workbench.css` —16px, radio 4,
   marcada en `--primary` con el tilde dibujado con dos bordes—; `accent-color` sólo teñía la casilla
   nativa del sistema y dejaba su forma, que cambia con el SO. */
.pending-document :deep(input[type=checkbox]),
.md-body :deep(input[type=checkbox]) {
  appearance: none; -webkit-appearance: none; flex: none; display: inline-grid; place-content: center;
  width: 14px; height: 14px; margin: 0 7px 0 0; vertical-align: -2px;
  border: 1px solid var(--line2); border-radius: var(--radius-md); background: transparent; color: var(--acc-ink);
}
.pending-document :deep(input[type=checkbox])::after,
.md-body :deep(input[type=checkbox])::after {
  content: ""; width: 3px; height: 7px; margin-top: -2px;
  border: solid currentColor; border-width: 0 2px 2px 0; transform: rotate(45deg) scale(0);
}
.pending-document :deep(input[type=checkbox]:checked),
.md-body :deep(input[type=checkbox]:checked) { background: var(--acc); border-color: var(--acc) }
.pending-document :deep(input[type=checkbox]:checked)::after,
.md-body :deep(input[type=checkbox]:checked)::after { transform: rotate(45deg) scale(1) }
/* La casilla ya ES la marca del ítem: con la viñeta del `<ul>` encima cada pendiente tenía dos. Sólo a
   los ítems con casilla —una lista común conserva su viñeta—, y también cuando `marked` los envuelve
   en un `<p>` (lista «suelta», con líneas en blanco entre ítems). */
.md-body :deep(li:has(> input[type=checkbox], > p > input[type=checkbox])) { list-style: none }
.jira-tab-panel { padding: 0; overflow: hidden }
/* Sin padding por el iframe de la vista previa, que va a sangre; el aviso de una tarea local no es un
   iframe y quedaba pegado al borde de la región. Mismo aire que el encabezado de Jira. */
.jira-tab-panel > .nota { padding: 12px 14px; margin: 0 }
.jira-heading { display: flex; align-items: center; gap: 12px; flex: none; padding: 10px 14px;
  border-bottom: 1px solid var(--line); font-size: var(--text-sm); flex-wrap: wrap }
.jira-preview { display: block; flex: 1; min-height: 0; width: 100%; height: 100%; border: 0;
  border-radius: 0; background: transparent }
.sidebar > .region-head { min-height: var(--region-head-h) }
/* «trayendo los sprints…» cuelga directo del sidebar, sin cuerpo que le dé aire: toma el del encabezado. */
.sidebar > .nota { padding: 8px 10px; margin: 0 }
.sidebar .view > .region-head { min-height: var(--view-head-h); border-bottom: 0 }
.sidebar .view > .region-body { padding-top: 3px; padding-bottom: 3px }
button:focus-visible, summary:focus-visible { outline: 2px solid var(--mut); outline-offset: 3px }
@media (max-width: 650px) {
  .stats { grid-template-columns: repeat(2, minmax(0, 1fr)) }
  .stat:nth-child(2) { border-right: 0 }
  .stat:nth-child(-n+2) { border-bottom: 1px solid var(--line) }
  .section-toggle { flex-wrap: wrap }
}
</style>
