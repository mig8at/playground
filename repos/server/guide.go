package main

// La guía del editor: cuando un repo no se puede poner al día con el botón, por qué, y el paso a paso con los comandos
// de git puestos para ESE repo (su rama, su upstream, sus archivos). Pedido de Miguel (2026-12-10): conoce poco de git y
// los conflictos se los delegaba a Claude; quiere entender qué hay que hacer y por qué antes de hacerlo.
//
// Los comandos NO se corren desde acá: la interfaz los pega en la consola del repo y Miguel aprieta Enter. Lo único que
// Muelle hace solo es el avance rápido del botón (update en git.go), que nunca mezcla ni reescribe.

import (
	"context"
	"fmt"
	"strings"
)

// Step es un paso de la guía: qué se hace, por qué, y el comando (vacío si es algo a mano, como editar un archivo).
type Step struct {
	Title string `json:"title"`
	Why   string `json:"why"`
	Cmd   string `json:"cmd,omitempty"`
}

// Guide es lo que muestra el editor para un repo.
type Guide struct {
	Sync    string   `json:"sync"`
	Tone    string   `json:"tone"` // ok · warn · bad
	Title   string   `json:"title"`
	Summary string   `json:"summary"`
	Files   []string `json:"files,omitempty"` // los archivos de los que habla (en conflicto, o que chocan)
	Steps   []Step   `json:"steps,omitempty"`
	Notes   []string `json:"notes,omitempty"`
}

// sharedBranches son las ramas de integración: en los repos de Creditop no se sube directo a ellas, va por PR.
var sharedBranches = map[string]bool{"main": true, "master": true, "qa": true, "develop": true, "staging": true, "lab": true}

func commits(n int) string { return fmt.Sprintf("%d %s", n, plural(n, "commit", "commits")) }
func files(n int) string   { return fmt.Sprintf("%d %s", n, plural(n, "archivo", "archivos")) }

// localBase: la rama local de integración (qa, develop, main…), sin «origin/».
func localBase(r Repo) string {
	if b := strings.TrimPrefix(r.Base, "origin/"); b != "" {
		return b
	}
	return "main"
}

var stashStep = Step{
	Title: "Guardá aparte lo que no commiteaste",
	Why: "Git necesita el árbol limpio para mover la rama. `stash` guarda tus cambios (también los archivos nuevos, por " +
		"el `-u`) en una caja aparte y deja todo como en el último commit; al final se recuperan con `git stash pop`.",
	Cmd: `git stash push -u -m "muelle: antes de poner al día"`,
}

var popStep = Step{
	Title: "Recuperá lo que guardaste",
	Why: "Vuelve a poner tus cambios encima de la rama ya al día. Si alguno choca con lo que llegó, git lo marca como " +
		"conflicto (se resuelve igual que arriba) y el stash queda guardado: cuando esté resuelto, `git stash drop` lo borra.",
	Cmd: "git stash pop",
}

func conflictSteps(op string) []Step {
	which := "Arriba de `=======` está lo que ya estaba en la rama; abajo, lo que llega."
	if op == "rebase" {
		which = "En un rebase es al revés de lo que uno espera: arriba de `=======` (HEAD) está lo nuevo de GitHub y abajo " +
			"tu commit, el que se está reaplicando."
	}
	return []Step{
		{Title: "Mirá qué archivos chocan", Why: "Los que dicen «both modified» (o «both added») son los que hay que resolver.", Cmd: "git status"},
		{Title: "Resolvé cada archivo a mano",
			Why: "Abrilo y buscá los marcadores `<<<<<<<`, `=======` y `>>>>>>>`: encierran las dos versiones de las " +
				"mismas líneas. " + which + " Dejá lo que tiene que quedar (una, la otra o las dos combinadas) y borrá " +
				"los tres marcadores. Si no sabés cuál va, este es el momento de pedirle a Claude que lo mire."},
		{Title: "Marcá el archivo como resuelto", Why: "`git add` le dice a git que ese archivo ya quedó bien. Uno por archivo.", Cmd: "git add <archivo>"},
	}
}

// guide arma la guía de un repo ya leído con status.
func guide(ctx context.Context, r Repo) Guide {
	up := r.Upstream
	b := r.Branch
	dirty := len(r.Dirty) > 0
	g := Guide{Sync: r.Sync}

	switch r.Sync {
	case "error":
		g.Tone, g.Title, g.Summary = "bad", "No se pudo leer el repo", r.Error

	case "current":
		g.Tone, g.Title = "ok", "Al día"
		g.Summary = fmt.Sprintf("%s tiene todo lo de %s (según lo último que se trajo de GitHub).", b, up)
		if dirty {
			g.Summary += fmt.Sprintf(" Tenés %s cambiados sin commitear: no molestan para poner al día.", files(len(r.Dirty)))
		}
		if sharedBranches[b] {
			g.Notes = []string{fmt.Sprintf("Para empezar una rama nueva desde acá, `git switch -c <rama>`: %s ya está al día, así que la rama nace con lo último.", b)}
		}

	case "behind":
		g.Tone, g.Title = "ok", "Se puede poner al día"
		g.Summary = fmt.Sprintf("A %s sólo le faltan %s de %s y no tiene nada propio: avanzar no mezcla nada.", b, commits(r.Behind), up)
		if dirty {
			g.Summary += " Tus cambios sin commitear no tocan lo que llega, así que se conservan."
		}
		g.Steps = []Step{
			{Title: "Traé lo último de GitHub", Why: "Baja las ramas remotas sin tocar tus archivos.", Cmd: "git fetch origin"},
			{Title: "Avanzá la rama", Why: "`--ff-only` sólo mueve la rama hacia adelante; si hubiera que mezclar algo, se niega en vez de hacerlo.", Cmd: "git merge --ff-only " + up},
		}
		g.Notes = []string{"Es lo mismo que hace el botón de la fila."}
		if sharedBranches[b] {
			g.Notes = append(g.Notes, fmt.Sprintf("Antes de sacar una rama de %s, ponela al día: si no, la rama nace vieja y después hay que rebasarla.", b))
		}

	case "ahead":
		g.Tone, g.Title = "ok", "Tenés commits sin subir"
		g.Summary = fmt.Sprintf("%s tiene %s que %s no tiene y no le falta nada: no hay nada que traer. Queda subirlos, cuando quieras.", b, commits(r.Ahead), up)
		g.Steps = []Step{{Title: "Mirá qué vas a subir", Why: "Lista tus commits que GitHub todavía no tiene.", Cmd: fmt.Sprintf("git log --oneline %s..HEAD", up)}}
		g.Steps = append(g.Steps, pushStep(ctx, r, false))
		g.Notes = pushNotes(r)
		if n := parkNote(r); n != "" {
			g.Notes = append(g.Notes, n)
		}

	case "diverged":
		g.Tone, g.Title = "warn", "No se puede poner al día: tu rama y "+up+" se separaron"
		g.Summary = fmt.Sprintf("%s tiene %s que %s no tiene, y le faltan %s de %s. Avanzar no alcanza: hay que poner tus "+
			"commits encima de lo nuevo (rebase). Para una rama tuya es lo más limpio: la historia queda en línea, como si "+
			"hubieras empezado hoy.", b, commits(r.Ahead), up, commits(r.Behind), up)
		if dirty {
			g.Steps = append(g.Steps, stashStep)
		}
		g.Steps = append(g.Steps,
			Step{Title: "Traé lo último de GitHub", Why: "El rebase se hace contra lo que hay en GitHub ahora.", Cmd: "git fetch origin"},
			Step{Title: "Mirá cuáles son tus commits", Why: "Son los que se van a reaplicar encima. Si alguno no es tuyo o no lo querés, frená acá.", Cmd: fmt.Sprintf("git log --oneline %s..HEAD", up)},
			Step{Title: "Poné tus commits encima de lo nuevo",
				Why: fmt.Sprintf("Git aparta %s, lleva la rama hasta %s y %s. Si un commit "+
					"tuyo y uno nuevo tocan las mismas líneas, para y deja el conflicto: seguí con los pasos de abajo.",
					plural(r.Ahead, "tu commit", fmt.Sprintf("tus %d commits", r.Ahead)), up, plural(r.Ahead, "lo vuelve a aplicar", "los vuelve a aplicar uno por uno")),
				Cmd: "git rebase " + up})
		for _, s := range conflictSteps("rebase") {
			s.Title = "Si para por un conflicto: " + strings.ToLower(s.Title[:1]) + s.Title[1:]
			g.Steps = append(g.Steps, s)
		}
		g.Steps = append(g.Steps,
			Step{Title: "Seguí con el commit siguiente", Why: "Cuando todos los archivos están resueltos y marcados, el rebase sigue. Puede volver a parar en otro commit: se repite.", Cmd: "git rebase --continue"},
			Step{Title: "Si algo se ve mal, volvé atrás", Why: "Cancela el rebase y deja la rama exactamente como estaba antes de empezar. No se pierde nada.", Cmd: "git rebase --abort"})
		if dirty {
			g.Steps = append(g.Steps, popStep)
		}
		g.Steps = append(g.Steps, pushStep(ctx, r, true))
		g.Notes = pushNotes(r)
		if n := parkNote(r); n != "" {
			g.Notes = append(g.Notes, n)
		}

	case "blocked":
		g.Tone, g.Title = "warn", "No se puede poner al día: tus cambios chocan con lo que llega"
		g.Summary = fmt.Sprintf("A %s le faltan %s de %s, pero %s que cambiaste sin commitear también cambian ahí. Git no "+
			"avanza para no pisarte el trabajo.", b, commits(r.Behind), up, files(len(r.Overlap)))
		g.Files = r.Overlap
		g.Steps = []Step{stashStep,
			{Title: "Avanzá la rama", Why: "Con el árbol limpio, la rama sólo se mueve hacia adelante (lo mismo que el botón).", Cmd: "git merge --ff-only " + up},
			popStep}
		g.Notes = []string{"Si esos cambios no te importan, `git restore <archivo>` los descarta y después funciona el botón. Lo descartado no se recupera."}

	case "conflict":
		g.Tone = "bad"
		switch r.Op {
		case "rebase":
			g.Title = "Hay un rebase a medio camino"
		case "merge":
			g.Title = "Hay una mezcla a medio camino"
		case "cherry-pick":
			g.Title = "Hay un cherry-pick a medio camino"
		case "revert":
			g.Title = "Hay un revert a medio camino"
		default:
			g.Title = "Hay archivos en conflicto"
		}
		g.Summary = "Git paró porque dos cambios tocan las mismas líneas y no sabe cuál dejar. Hasta resolverlo, el repo queda en este estado y no se puede poner al día."
		if len(r.ConflictFiles) == 0 && r.Op != "" {
			g.Summary = fmt.Sprintf("Quedó un %s sin terminar (no hay archivos en conflicto: falta seguir o cancelarlo).", r.Op)
		}
		g.Files = r.ConflictFiles
		if len(r.ConflictFiles) > 0 {
			g.Steps = conflictSteps(r.Op)
		}
		if r.Op != "" {
			g.Steps = append(g.Steps,
				Step{Title: "Seguí", Why: "Con todo resuelto y marcado, git termina lo que estaba haciendo (en un rebase puede volver a parar en el commit siguiente).", Cmd: fmt.Sprintf("git %s --continue", r.Op)},
				Step{Title: "O cancelá todo", Why: fmt.Sprintf("Deja el repo como estaba antes del %s. No se pierde nada de lo que ya estaba commiteado.", r.Op), Cmd: fmt.Sprintf("git %s --abort", r.Op)})
		} else {
			g.Notes = []string{"Si el conflicto vino de un `git stash pop`, el stash sigue guardado: cuando esté resuelto, `git stash drop` lo borra."}
		}

	case "detached":
		base := localBase(r)
		g.Tone, g.Title = "warn", "Está en un commit suelto, sin rama"
		g.Summary = fmt.Sprintf("HEAD apunta directo al commit %s, no a una rama (pasa al hacer checkout de un commit o de un tag). Sin rama no hay nada que poner al día.", r.Head)
		g.Steps = []Step{
			{Title: "Si hiciste commits acá y los querés, dales una rama", Why: "Crea una rama en este commit y te pasa a ella: lo que hiciste queda a salvo con nombre.", Cmd: "git switch -c <nombre-de-la-rama>"},
			{Title: "Si no, volvé a tu rama", Why: fmt.Sprintf("Te devuelve a %s; después el botón la pone al día.", base), Cmd: "git switch " + base},
		}

	case "unpublished":
		base := r.Base
		g.Tone, g.Title = "ok", "La rama nunca se subió"
		g.Summary = fmt.Sprintf("%s no sigue ninguna rama de GitHub, así que no hay contra qué ponerla al día.", b)
		if base != "" {
			g.Summary += fmt.Sprintf(" Contra %s: le faltan %s y tiene %s propios.", base, commits(r.BaseBehind), fmt.Sprint(r.BaseAhead))
		}
		if base != "" && r.BaseBehind > 0 {
			if dirty {
				g.Steps = append(g.Steps, stashStep)
			}
			g.Steps = append(g.Steps,
				Step{Title: "Traé lo último de GitHub", Cmd: "git fetch origin", Why: "Para poner tu rama encima de lo más nuevo."},
				Step{Title: "Poné tus commits encima de " + base, Why: fmt.Sprintf("Así el PR sale contra lo último de %s y sin commits que no son tuyos. Si para por un conflicto, se resuelve con `git status`, editando los archivos, `git add` y `git rebase --continue` (o `git rebase --abort` para volver).", base), Cmd: "git rebase " + base})
			if dirty {
				g.Steps = append(g.Steps, popStep)
			}
		}
		g.Steps = append(g.Steps, Step{Title: "Subila", Why: fmt.Sprintf("La crea en GitHub y la deja siguiendo a origin/%s: desde ahí ya se puede poner al día y abrir el PR.", b), Cmd: "git push -u origin " + b})
		g.Notes = pushNotes(r)
		if n := parkNote(r); n != "" {
			g.Notes = append(g.Notes, n)
		}

	case "gone":
		base := localBase(r)
		g.Tone, g.Title = "warn", "La rama de GitHub ya no existe"
		g.Summary = fmt.Sprintf("%s seguía a %s, que ya no está en GitHub. Casi siempre es porque se mergeó el PR y se borró la rama: lo suyo ya debería estar en %s.", b, up, base)
		if dirty {
			g.Notes = append(g.Notes, fmt.Sprintf("Tenés %s sin commitear: al cambiar de rama viajan con vos. Si son de esta rama, commitealos o guardalos con `git stash push -u` antes.", files(len(r.Dirty))))
		}
		g.Steps = []Step{
			{Title: "Pasate a " + base, Why: "La rama de integración, donde quedó lo mergeado.", Cmd: "git switch " + base},
			{Title: "Ponela al día", Why: "Trae lo nuevo, también lo que se mergeó de tu rama (o usá el botón).", Cmd: "git fetch origin && git merge --ff-only origin/" + base},
			{Title: "Borrá la rama vieja", Why: fmt.Sprintf("`-d` (minúscula) sólo la borra si sus commits ya están en %s. Si dice «not fully merged», no la fuerces: un PR mergeado con «squash» da ese mensaje aunque esté todo; pedile a Claude que lo compruebe.", base), Cmd: "git branch -d " + b},
		}
	}
	return g
}

// pushStep: cómo se sube la rama. rewritten = después de un rebase (puede hacer falta --force-with-lease).
func pushStep(ctx context.Context, r Repo, rewritten bool) Step {
	b := r.Branch
	if r.Upstream == "origin/"+b {
		return Step{Title: "Subí tus commits", Why: "Los manda a " + r.Upstream + ".", Cmd: "git push"}
	}
	_, err := gitOut(ctx, r.Path, "rev-parse", "--verify", "-q", "refs/remotes/origin/"+b)
	if err == nil && rewritten {
		return Step{Title: "Subí la rama reescrita",
			Why: fmt.Sprintf("El rebase cambió tus commits, así que GitHub rechaza un push normal de origin/%s. `--force-with-lease` "+
				"la pisa sólo si nadie subió algo nuevo ahí mientras tanto.", b),
			Cmd: "git push --force-with-lease origin " + b}
	}
	return Step{Title: "Subí tu rama",
		Why: fmt.Sprintf("Tu rama sigue a %s pero se sube con su propio nombre (origin/%s): desde GitHub se abre el PR contra %s.", r.Upstream, b, strings.TrimPrefix(r.Upstream, "origin/")),
		Cmd: "git push origin " + b}
}

// parkNote: la otra salida para una rama propia, la que Miguel usa (2026-12-10): no seguir con ella ahora y volver a la
// base al día. Los commits quedan en su rama; lo sin commitear, en un stash con nombre.
func parkNote(r Repo) string {
	if sharedBranches[r.Branch] || r.Base == "" {
		return ""
	}
	base := localBase(r)
	cmd := fmt.Sprintf("git switch %s && git merge --ff-only %s", base, r.Base)
	if len(r.Dirty) > 0 {
		cmd = fmt.Sprintf(`git stash push -u -m "lo de %s" && `, r.Branch) + cmd
	}
	return fmt.Sprintf("¿No vas a seguir con %s ahora? Volvé a %s al día con `%s`: tus commits quedan en la rama y se retoman con `git switch %s`.", r.Branch, base, cmd, r.Branch)
}

func pushNotes(r Repo) []string {
	if r.Name == "my-tools" {
		return []string{"Subir es decisión tuya."}
	}
	if sharedBranches[r.Branch] {
		return []string{fmt.Sprintf("Ojo: %s es una rama compartida. En los repos de Creditop no se sube directo: se trabaja en una rama propia y va por PR.", r.Branch)}
	}
	return []string{"Subir es decisión tuya; después va el PR."}
}
