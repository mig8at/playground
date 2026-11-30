// El mensaje para la primera conversación con un comercio. Lo escribe Claude en la conversación con Miguel —con lo que
// imprime `message <comercio>`, que es el brief— y lo guarda `message <comercio> --channel … --to … --body …`. La app
// lo muestra al fondo de «Por dónde llegar» con «Copiar». Sabueso no lo envía.
package main

import (
	"encoding/json"
	"fmt"
	"io"
	"os"
	"strings"
	"time"
)

const messageUsage = `bin/sabueso message <nombre|id>              el brief para escribir el mensaje: el comercio, por dónde
                                              llegar, lo medido en CreditOp y las reglas (--json para un agente)
bin/sabueso message <nombre|id> --channel email|whatsapp|phone|web|linkedin --to '<a quién>'
        [--subject '<asunto>'] (--body '<texto>' | --body-file <archivo> | --body-file -)
                                              guarda el mensaje (reemplaza el que había)
bin/sabueso message <nombre|id> --clear       lo borra
`

// Las reglas que salen del paquete de growth de Andrés (tarea 136): a quién se le habla y qué no se dice.
var messageRules = []string{
	"Personalizado para ESTA marca: qué vende, cuántos puntos tiene, dónde. Nada que sirva igual para otra.",
	"Al gerente comercial (o a quien decide), por la venta que se pierde cuando el cliente no tiene cómo pagar; al dueño, en un segundo toque.",
	"No decir «más entidades = más aprobación»: está refutado (menos de un punto). Lo que sube la aprobación es CreditopX.",
	"Sólo cifras que estén en este brief o medidas en prod; nada inventado sobre el comercio ni sobre CreditOp.",
	"Pedir una cosa: una conversación corta o que lo pasen con quien decide.",
	"WhatsApp o LinkedIn: 3 o 4 líneas, sin asunto. Correo: asunto concreto y hasta ~120 palabras.",
	"Firma: Miguel · CreditOp. Sabueso no lo envía: Miguel lo copia y lo manda.",
}

// usageErr: el comando existe pero lo llamaron mal; sale con 2 y el uso (tools/CLAUDE.md, «La ayuda de un CLI»).
type usageErr string

func (e usageErr) Error() string { return string(e) + "\n" + messageUsage }

func findCompany(st *state, q string) (*company, error) {
	var hit *company
	ql := strings.ToLower(q)
	for i := range st.Companies {
		c := &st.Companies[i]
		if c.ID == q || (c.NIT != "" && c.NIT == q) || strings.Contains(strings.ToLower(c.Name), ql) {
			if hit != nil && hit.ID != c.ID {
				return nil, fmt.Errorf("«%s» coincide con más de uno (%s, %s): usá el id", q, hit.Name, c.Name)
			}
			hit = c
		}
	}
	if hit == nil {
		return nil, fmt.Errorf("«%s» no está en Sabueso: bin/sabueso list", q)
	}
	return hit, nil
}

func messageCmd(args []string) error {
	var q []string
	opt := map[string]string{}
	clear, asJSON := false, false
	for i := 0; i < len(args); i++ {
		a := args[i]
		switch a {
		case "--clear":
			clear = true
		case "--json":
			asJSON = true
		case "--channel", "--to", "--subject", "--body", "--body-file":
			if i+1 >= len(args) {
				return usageErr("falta el valor de " + a)
			}
			opt[a] = args[i+1]
			i++
		default:
			if strings.HasPrefix(a, "--") {
				return usageErr("no conozco " + a)
			}
			q = append(q, a)
		}
	}
	if len(q) == 0 {
		return usageErr("falta el comercio")
	}
	st, err := load()
	if err != nil {
		return err
	}
	c, err := findCompany(st, strings.Join(q, " "))
	if err != nil {
		return err
	}
	switch {
	case clear:
		if err := call("DELETE", "/api/companies/"+c.ID+"/message", nil, nil, 30*time.Second); err != nil {
			return err
		}
		fmt.Printf("→ %s: mensaje borrado\n", c.Name)
		return nil
	case len(opt) > 0:
		return saveMessage(c, opt)
	default:
		return brief(st, c, asJSON)
	}
}

func saveMessage(c *company, opt map[string]string) error {
	body := opt["--body"]
	if f := opt["--body-file"]; f != "" {
		var b []byte
		var err error
		if f == "-" {
			b, err = io.ReadAll(os.Stdin)
		} else {
			b, err = os.ReadFile(f)
		}
		if err != nil {
			return err
		}
		body = string(b)
	}
	m := map[string]string{"to": opt["--to"], "channel": opt["--channel"], "subject": opt["--subject"], "body": body}
	if m["channel"] == "" || m["to"] == "" || strings.TrimSpace(body) == "" {
		return usageErr("para guardar hacen falta --channel, --to y el texto (--body o --body-file)")
	}
	if err := call("PUT", "/api/companies/"+c.ID+"/message", m, nil, 30*time.Second); err != nil {
		return err
	}
	fmt.Printf("→ %s: mensaje guardado para %s (%s). Se ve al fondo de «Por dónde llegar».\n", c.Name, m["to"], m["channel"])
	return nil
}

// briefT: lo que necesita quien escribe el mensaje, en un solo lugar.
type briefT struct {
	Company struct {
		ID, Name, Country, Sector, Region, Website, Summary string
		Points                                              int
		FitWhy                                              []string
	}
	Ways     []way
	CreditOp struct {
		Sector        string
		Disbursed180d int
		Merchants180d int
		Note          string
	}
	Current *messageT `json:",omitempty"`
	Rules   []string
}

type way struct{ Kind, Value, Who, Source string }

func brief(st *state, c *company, asJSON bool) error {
	var b briefT
	b.Company.ID, b.Company.Name, b.Company.Country, b.Company.Region, b.Company.Website = c.ID, c.Name, c.Country, c.Region, c.Website
	b.Company.Points, b.Company.FitWhy = c.Points, c.FitWhy
	if c.Research != nil {
		b.Company.Summary = c.Research.Summary
	}
	b.CreditOp.Note = "créditos desembolsados y comercios con solicitudes en los últimos 180 días, medidos en prod, de TODOS los países juntos: no citarlos como si fueran del país del comercio"
	for _, s := range st.Sectors {
		if s.ID == c.Sector {
			b.Company.Sector, b.CreditOp.Sector = s.Name, strings.TrimSpace(s.Industry) // la industria de CreditOp: puede juntar varios sectores (Movilidad: motos y carros)
			b.CreditOp.Disbursed180d, b.CreditOp.Merchants180d = s.Disbursed, s.Merchants
		}
	}
	if c.People != nil {
		for _, p := range c.People.People {
			who := p.Name + " · " + p.Role
			if p.Email != "" {
				b.Ways = append(b.Ways, way{"email", p.Email, who, p.ContactSource})
			}
			if p.Phone != "" {
				b.Ways = append(b.Ways, way{"phone", p.Phone, who, p.ContactSource})
			}
			if p.Profile != "" {
				b.Ways = append(b.Ways, way{"linkedin", p.Profile, who, "perfil público"})
			}
		}
	}
	if c.Research != nil {
		for _, ct := range c.Research.Contacts {
			kind := ct.Channel
			if kind == "form" {
				kind = "web"
			}
			b.Ways = append(b.Ways, way{kind, ct.Value, "la empresa · " + ct.Area, ct.Source})
		}
	}
	if len(b.Ways) == 0 && c.Website != "" {
		b.Ways = append(b.Ways, way{"web", c.Website, "la empresa · su sitio", ""})
	}
	b.Current, b.Rules = c.Message, messageRules
	if asJSON {
		e := json.NewEncoder(os.Stdout)
		e.SetIndent("", "  ")
		return e.Encode(b)
	}
	fmt.Printf("%s · %s · %s · %d puntos de venta\n", b.Company.Name, b.Company.Sector, b.Company.Region, b.Company.Points)
	if b.Company.Website != "" {
		fmt.Println("  sitio:", b.Company.Website)
	}
	if b.Company.Summary != "" {
		fmt.Println("  " + b.Company.Summary)
	}
	for _, w := range b.Company.FitWhy {
		fmt.Println("  encaja:", w)
	}
	fmt.Println("\nPor dónde llegar")
	for _, w := range b.Ways {
		fmt.Printf("  %-9s %-34s %s\n", w.Kind, trim(w.Value, 34), w.Who)
	}
	if b.CreditOp.Sector != "" {
		fmt.Printf("\nEn CreditOp, la industria %s: %d créditos desembolsados en %d comercios (180 días, prod, todos los países: no son del país del comercio)\n", b.CreditOp.Sector, b.CreditOp.Disbursed180d, b.CreditOp.Merchants180d)
	}
	if b.Current != nil {
		fmt.Printf("\nMensaje actual (%s, para %s):\n", b.Current.Channel, b.Current.To)
		if b.Current.Subject != "" {
			fmt.Println("  Asunto:", b.Current.Subject)
		}
		fmt.Println("  " + strings.ReplaceAll(b.Current.Body, "\n", "\n  "))
	}
	fmt.Println("\nReglas")
	for _, r := range b.Rules {
		fmt.Println("  - " + r)
	}
	fmt.Printf("\nGuardarlo: bin/sabueso message %s --channel <canal> --to '<a quién>' [--subject '…'] --body-file -\n", c.ID)
	return nil
}
