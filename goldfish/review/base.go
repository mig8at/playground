package review

// Contra qué base se revisa. Goldfish compara la rama con origin/<base> (por defecto main), pero los PRs de Miguel van
// a qa o lab en los monolitos y el front, y a develop en los microservicios: con la base equivocada el diff trae todo lo
// que esa otra base tiene y main no (2026-12-12: qa contra main en legacy-backend, 336 archivos y +33.202 líneas), y
// los goldfish revisan un cambio ajeno. Acá, sin red y en milisegundos: los avisos para antes de revisar y de qué día
// es la base contra la que se mide.

import (
	"context"
	"fmt"
	"strconv"
	"strings"
)

// BaseBranches: las ramas de integración y de ambiente. Una rama de trabajo nunca se llama así.
var BaseBranches = []string{"main", "master", "qa", "lab", "develop", "staging"}

// IsBaseBranch: si name (con o sin «origin/») es una de BaseBranches.
func IsBaseBranch(name string) bool {
	name = strings.TrimPrefix(name, "origin/")
	for _, b := range BaseBranches {
		if name == b {
			return true
		}
	}
	return false
}

// BaseInfo: el commit (corto) de ref y su fecha de commit (AAAA-MM-DD). Vacíos si ref no existe en el clon.
func BaseInfo(ctx context.Context, clone, ref string) (sha, date string) {
	out, err := git(ctx, clone, "log", "-1", "--format=%h %cs", ref, "--")
	if err != nil {
		return "", ""
	}
	sha, date, _ = strings.Cut(strings.TrimSpace(out), " ")
	return sha, date
}

// BaseLine: «origin/qa @ abc1234, commit del 2026-12-11», para el informe y la consola.
func BaseLine(ctx context.Context, clone, ref string) string {
	sha, date := BaseInfo(ctx, clone, ref)
	if sha == "" {
		return ref + " (no está en el clon)"
	}
	return fmt.Sprintf("%s @ %s, commit del %s", ref, sha, date)
}

// BaseWarnings: los avisos antes de revisar head contra origin/<base>, sin red (lo que el clon ya tiene):
//   - head ES una rama base (el clon parado en qa, sin -branch): el diff no es de nadie;
//   - otra base del clon está mucho más cerca de head que la pedida (la rama salió de qa y se mide contra main): lo
//     más probable es que el PR vaya a esa otra.
//
// head vacío o «HEAD» es la rama en la que está el clon.
func BaseWarnings(ctx context.Context, clone, head, base string) []string {
	base = strings.TrimPrefix(base, "origin/")
	ref := head
	if head == "" || head == "HEAD" {
		ref = "HEAD"
		head, _ = git(ctx, clone, "branch", "--show-current")
	}
	if IsBaseBranch(head) && head == base {
		return []string{fmt.Sprintf("la rama a revisar es «%s», la misma base contra la que se mide: no hay cambio de nadie. "+
			"Pasá la rama de trabajo (GIT_BRANCH=… en make, -branch en la consola)", head)}
	}
	if IsBaseBranch(head) {
		return []string{fmt.Sprintf("la rama a revisar es «%s», una rama base: el diff contra origin/%s no es el cambio de nadie "+
			"(es lo que %s tiene y %s no). Pasá la rama de trabajo (GIT_BRANCH=… en make, -branch en la consola)", head, base, head, base)}
	}
	ahead := func(b string) (int, bool) {
		out, err := git(ctx, clone, "rev-list", "--count", "origin/"+b+".."+ref)
		if err != nil {
			return 0, false
		}
		n, err := strconv.Atoi(strings.TrimSpace(out))
		return n, err == nil
	}
	mine, ok := ahead(base)
	if !ok {
		return nil
	}
	best, bestN := "", mine
	for _, b := range BaseBranches {
		if b == base {
			continue
		}
		if n, ok := ahead(b); ok && n < bestN {
			best, bestN = b, n
		}
	}
	// «mucho más cerca»: por lo menos 10 commits menos y la mitad o menos. Una rama que salió de qa, contra main,
	// arrastra todo lo de qa que main no tiene (cientos de commits).
	if best == "" || mine-bestN < 10 || bestN*2 > mine {
		return nil
	}
	return []string{fmt.Sprintf("contra origin/%s la rama trae %d commits; contra origin/%s, %d: lo más probable es que salió de %s "+
		"y el PR va ahí (BASE=%s). Los de los monolitos y el front van a qa o lab; los de los microservicios, a develop",
		base, mine, best, bestN, best, best)}
}
