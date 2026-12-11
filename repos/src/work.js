// Tu trabajo abierto en un repo: las ramas tuyas sin mergear que salieron de su base. Lo usan la fila (la flecha para
// abrirlas) y el árbol de ramas. Los PRs que van a otra base o sin rama acá no se muestran (Miguel, 2026-12-10: «sólo
// las ramas que se crearon a partir de qa»; la línea de los PRs sin movimiento salió por ruido).
export function openWork(repo) {
  const branches = repo.branches?.length || 0
  return { branches, total: branches }
}

/* El estado del PR en GitHub, en el color del anillo (Miguel, 2026-12-10: «un rojito cuando no pasó Sonar o CodeRabbit,
 * para ir a ver qué pasa; naranjita si tengo comentarios»). El relleno sigue diciendo si falta subir algo. Lo calcula el
 * servidor (`health`): bad, un check falló o choca con su base; attention, alguien te dejó algo por contestar. */
export const prTone = (pr) => ({ bad: 'tone-bad', attention: 'tone-attention' })[pr?.health] || ''

export function prWhy(pr) {
  if (!pr) return []
  const why = []
  if (pr.checks === 'fail') why.push(`falló ${pr.failed?.length ? pr.failed.join(', ') : 'un check'}`)
  if (pr.conflict) why.push(`choca con ${pr.base}: hay que traer ${pr.base} y resolver`)
  if (pr.changes) why.push('un revisor pidió cambios')
  if (pr.threads) why.push(`${pr.threads} ${pr.threads === 1 ? 'hilo de revisión sin resolver' : 'hilos de revisión sin resolver'}`)
  if (pr.comments) why.push(`${pr.comments} ${pr.comments === 1 ? 'comentario nuevo' : 'comentarios nuevos'} desde tu último commit`)
  if (!why.length && pr.checks === 'pending') why.push('los checks están corriendo')
  if (!why.length && pr.checks === 'ok') why.push('los checks pasaron')
  return why
}

/* El peor estado de los PRs que se ven en el árbol del repo: sólo los de sus ramas (los de otra base no se muestran, y
 * no pintan la fila). */
export function repoHealth(repo) {
  const prs = (repo.branches || []).map((b) => b.pr).filter(Boolean)
  if (prs.some((pr) => pr.health === 'bad')) return prs.filter((pr) => pr.health === 'bad')
  return prs.filter((pr) => pr.health === 'attention')
}

// La tarea del tablero de una rama: su dirección, y abrirla. Dentro de Cockpit se le pide a la carcasa la app del
// tablero en esa ruta; fuera, otra pestaña.
const TABLERO = 'http://localhost:5191/'
const taskRoute = (t) => `#/tareas/${t.slug}`
export const taskURL = (t) => TABLERO + taskRoute(t)
export function openTask(e, t) {
  e.preventDefault()
  e.stopPropagation()
  if (window.parent === window) { window.open(taskURL(t), '_blank', 'noopener'); return }
  try { window.parent.postMessage({ cockpit: true, type: 'open', app: 'tablero', route: taskRoute(t) }, '*') } catch { /* sin Cockpit */ }
}
