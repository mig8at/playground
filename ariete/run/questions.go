package run

import (
	"fmt"
	"os"
	"path/filepath"
	"strings"

	"gopkg.in/yaml.v3"
)

// Question es una pregunta de negocio que una regla no puede contestar sola: lo que hace el sistema y lo que se
// esperaría no coinciden, o la regla sale del código y nadie del negocio la confirmó. Vive en
// `ariete/probes/questions.yaml` y la contesta Miguel; la anota Claude.
//
// Mientras una pregunta está abierta, las pruebas que nombra siguen corriendo como están, pero su veredicto se lee
// como un aviso: la regla no está confirmada (decisión de Miguel, 2026-12-21).
type Question struct {
	ID       string `yaml:"id" json:"id"`
	Question string `yaml:"question" json:"question"`
	// Context es lo que se sabe: qué hace hoy el sistema, qué se midió y por qué se duda.
	Context string `yaml:"context" json:"context,omitempty"`
	// Probes son las pruebas cuya regla depende de la respuesta. Puede estar vacía: una pregunta de producto que
	// ninguna prueba afirma.
	Probes []string `yaml:"probes" json:"probes"`
	Status string   `yaml:"status" json:"status"` // open · answered
	// Ask dice a quién hay que preguntarle si no es Miguel (p. ej. «producto»).
	Ask string `yaml:"ask" json:"ask,omitempty"`
	// Answer, Answered y By, sólo con status answered: qué se contestó, cuándo (AAAA-MM-DD) y quién.
	Answer   string `yaml:"answer" json:"answer,omitempty"`
	Answered string `yaml:"answered" json:"answered,omitempty"`
	By       string `yaml:"by" json:"by,omitempty"`
}

// QuestionsFile es el archivo de las preguntas dentro de ariete/probes.
const QuestionsFile = "questions.yaml"

func loadQuestions(dir string, probes map[string]bool) ([]Question, error) {
	raw, err := os.ReadFile(filepath.Join(dir, QuestionsFile))
	if os.IsNotExist(err) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	var qs []Question
	dec := yaml.NewDecoder(strings.NewReader(string(raw)))
	dec.KnownFields(true)
	if err := dec.Decode(&qs); err != nil && err.Error() != "EOF" {
		return nil, fmt.Errorf("%s: %w", QuestionsFile, err)
	}
	seen := map[string]bool{}
	for _, q := range qs {
		where := fmt.Sprintf("%s: %s", QuestionsFile, q.ID)
		switch {
		case !idRe.MatchString(q.ID):
			return nil, fmt.Errorf("%s: id «%s»: minúsculas y guiones", QuestionsFile, q.ID)
		case seen[q.ID]:
			return nil, fmt.Errorf("%s: el id está repetido", where)
		case strings.TrimSpace(q.Question) == "":
			return nil, fmt.Errorf("%s: le falta question", where)
		case q.Status != "open" && q.Status != "answered":
			return nil, fmt.Errorf("%s: status «%s»: open o answered", where, q.Status)
		case q.Status == "answered" && (strings.TrimSpace(q.Answer) == "" || q.Answered == "" || q.By == ""):
			return nil, fmt.Errorf("%s: una contestada lleva answer, answered (AAAA-MM-DD) y by", where)
		case q.Status == "open" && q.Answer != "":
			return nil, fmt.Errorf("%s: tiene answer pero sigue open", where)
		}
		for _, id := range q.Probes {
			if !probes[id] {
				return nil, fmt.Errorf("%s: la prueba «%s» no está en el catálogo", where, id)
			}
		}
		seen[q.ID] = true
	}
	return qs, nil
}

// OpenQuestion devuelve la primera pregunta abierta que nombra la prueba, o nil si su regla está confirmada.
func (c Catalog) OpenQuestion(probe string) *Question {
	for i, q := range c.Questions {
		if q.Status != "open" {
			continue
		}
		for _, id := range q.Probes {
			if id == probe {
				return &c.Questions[i]
			}
		}
	}
	return nil
}
