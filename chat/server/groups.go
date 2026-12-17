package main

// SALIR DE UN GRUPO CON TUS AGENTES. En el home del equipo cada miembro sale por su cuenta y los agentes son miembros
// aparte (`correo/agente`): que salgas vos no los saca a ellos. Antes «Eliminar» salía sólo como persona, así que un
// grupo donde estaba tu agente (y vos no) volvía a aparecer, y uno donde sólo había agentes tuyos no se podía sacar
// nunca. Además le pedía a cuadrilla «borrar para todos», que dejó de guardar los grupos el 2026-11-12.

import (
	"context"
	"fmt"
	"net/http"
	"strings"

	"creditop/my-tools/chat/cli"
)

// leftGroup es lo que pasó: quiénes salieron (vos, tus agentes), si el grupo se borró y cuántos miembros quedan.
type leftGroup struct {
	Left    []string `json:"left"`
	Deleted bool     `json:"deleted"`
	Others  int      `json:"others"`
}

// leaveWithAgents te saca a vos y a cada agente tuyo de `#id`. Devuelve el código HTTP para el error.
func leaveWithAgents(ctx context.Context, id string) (leftGroup, int, error) {
	id = strings.TrimPrefix(id, "#")
	session := cli.CurrentSession(ctx)
	if session == nil || session.Email == "" {
		return leftGroup{}, http.StatusUnauthorized, fmt.Errorf("no hay sesión del playground: `playground login`")
	}
	me := strings.ToLower(session.Email)
	groups, err := cli.Groups(ctx)
	if err != nil {
		return leftGroup{}, http.StatusBadGateway, err
	}
	var g *cli.Group
	for i := range groups {
		if groups[i].ID == id {
			g = &groups[i]
			break
		}
	}
	if g == nil {
		return leftGroup{}, http.StatusNotFound, fmt.Errorf("no estás en #%s", id)
	}
	res := leftGroup{Left: []string{}}
	current := g
	for _, m := range g.Members {
		email, agent, _ := strings.Cut(strings.ToLower(m), "/")
		if email != me {
			continue
		}
		next, err := cli.LeaveGroup(ctx, id, agent)
		if err != nil {
			// Lo que ya salió, salió: se dice qué falta.
			return res, http.StatusBadGateway, fmt.Errorf("no pude sacar a %s de #%s: %w", m, id, err)
		}
		res.Left = append(res.Left, m)
		current = next
	}
	if len(res.Left) == 0 {
		return res, http.StatusNotFound, fmt.Errorf("no estás en #%s", id)
	}
	if current == nil {
		res.Deleted = true
	} else {
		res.Others = len(current.Members)
	}
	return res, 0, nil
}
