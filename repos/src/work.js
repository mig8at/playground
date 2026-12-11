// Tu trabajo abierto en un repo: las ramas tuyas sin mergear y los PRs abiertos que no cuelgan de ninguna de ellas.
// Lo usan la fila (la cuenta al lado del nombre) y el árbol de ramas.

// Un PR sin movimiento hace más de 2 meses sigue abierto, pero no es el trabajo de hoy: va plegado y no se cuenta.
export const OLD_PR_MS = 60 * 24 * 3600 * 1000
export const isOldPR = (pr) => Date.now() - new Date(pr.updated) > OLD_PR_MS

export function loosePRs(repo) {
  const shown = new Set((repo.branches || []).map((b) => b.name))
  return (repo.prs || []).filter((pr) => !shown.has(pr.head))
}

// Lo que dice la cuenta: { branches, prs (recientes, sin rama acá), old (los viejos), total (las dos primeras) }.
export function openWork(repo) {
  const loose = loosePRs(repo)
  const old = loose.filter(isOldPR).length
  const branches = repo.branches?.length || 0
  const prs = loose.length - old
  return { branches, prs, old, total: branches + prs }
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

/* El peor estado de los PRs que se ven en el árbol del repo (los que cuelgan de una rama y los sueltos recientes): los
 * viejos, plegados, no lo pintan, para que un PR olvidado no deje el repo en rojo para siempre. */
export function repoHealth(repo) {
  const shown = new Set((repo.branches || []).map((b) => b.name))
  const prs = (repo.prs || []).filter((pr) => shown.has(pr.head) || !isOldPR(pr))
  if (prs.some((pr) => pr.health === 'bad')) return prs.filter((pr) => pr.health === 'bad')
  return prs.filter((pr) => pr.health === 'attention')
}
