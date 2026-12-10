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
