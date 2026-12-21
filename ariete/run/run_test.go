package run

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestCompare(t *testing.T) {
	cases := []struct {
		got, want string
		ok        bool
	}{
		{"56", "> 0", true}, {"0", "> 0", false}, {"0", "= 0", true}, {"11", "= 11", true}, {"3", "= 11", false},
		{"5", ">= 5", true}, {"1", "<= 1", true}, {"2", "<= 1", false}, {"2", "!= 0", true},
		{"Disbursed", "= Disbursed", true}, {"Pending", "!= Disbursed", true}, {"", "> 0", false},
	}
	for _, c := range cases {
		if got := compare(c.got, c.want); got != c.ok {
			t.Errorf("compare(%q, %q) = %v, quería %v", c.got, c.want, got, c.ok)
		}
	}
}

func TestStatusMatches(t *testing.T) {
	if !statusMatches(200, Statuses{"2xx"}) || statusMatches(401, Statuses{"2xx"}) || !statusMatches(404, Statuses{"401", "404"}) {
		t.Fatal("statusMatches no distingue")
	}
}

func TestSatisfiedNeedsEveryCondition(t *testing.T) {
	c := Criteria{Status: Statuses{"2xx"}, Delta: map[string]string{"purchases": "> 0"}}
	broken := Result{Attempts: []HTTPResult{{Status: 200}}, Delta: map[string]string{"purchases": "56"}}
	if ok, miss := satisfied(c, broken); !ok {
		t.Fatalf("tendría que cumplirse: %v", miss)
	}
	// 200 sin compras: no alcanza para «rota»
	if ok, _ := satisfied(c, Result{Attempts: []HTTPResult{{Status: 200}}, Delta: map[string]string{"purchases": "0"}}); ok {
		t.Fatal("200 sin compras no es rota")
	}
	// uno de seis pedidos con 500: no todos cumplen
	six := Result{Attempts: []HTTPResult{{Status: 200}, {Status: 500}}, Delta: map[string]string{"purchases": "5"}}
	if ok, _ := satisfied(c, six); ok {
		t.Fatal("un 500 entre los pedidos no cumple 2xx")
	}
	if ok, _ := satisfied(Criteria{Egress: map[string]string{"api.twilio.com": "> 0"}}, Result{}); ok {
		t.Fatal("sin conexiones atajadas no hay egress > 0")
	}
	if ok, _ := satisfied(Criteria{Result: map[string]string{"acierta_quanto": "= 1"}}, Result{Output: map[string]any{"acierta_quanto": float64(1)}}); !ok {
		t.Fatal("el resultado de la receta no se compara")
	}
}

func TestRenderRefusesUnsafeValues(t *testing.T) {
	sx := &scope{vars: map[string]string{"ur": "468963", "evil": "1; DROP TABLE x"}, before: map[string]string{}, after: map[string]string{}}
	if got := sx.render("WHERE id = {{vars.ur}}"); got != "WHERE id = 468963" {
		t.Fatalf("render: %q", got)
	}
	if got := sx.render("WHERE id = {{vars.evil}}"); !strings.Contains(got, "__ARIETE_UNSET__") {
		t.Fatalf("un valor con ; no se mete en el SQL: %q", got)
	}
	if got := sx.render("{{vars.missing}}"); got != "__ARIETE_UNSET__" {
		t.Fatalf("una variable que falta: %q", got)
	}
}

func TestCheckSQLKeepsToTheCopy(t *testing.T) {
	for _, q := range []string{"USE creditop", "DELETE FROM creditop.users", "DELETE FROM `creditop`.users", "GRANT ALL ON *.* TO x",
		"DROP DATABASE creditop_ariete", "CREATE USER y", "SELECT 1 INTO OUTFILE '/tmp/x'"} {
		if checkSQL(q) == nil {
			t.Errorf("tendría que frenar %q", q)
		}
	}
	for _, q := range []string{"SELECT user_id FROM users", "DELETE FROM logs WHERE id > 3", "SELECT id FROM lenders WHERE slug = 'credito365'"} {
		if err := checkSQL(q); err != nil {
			t.Errorf("frenó %q: %v", q, err)
		}
	}
}

func TestTheRealCatalogLoads(t *testing.T) {
	cat, err := LoadCatalog("../probes")
	if err != nil {
		t.Fatal(err)
	}
	if len(cat.Probes) < 6 {
		t.Fatalf("el catálogo tiene %d pruebas", len(cat.Probes))
	}
	for _, p := range cat.Probes {
		if p.Target == "app" && p.Attempt.HTTP == nil {
			t.Errorf("%s: contra la arena va por http", p.ID)
		}
	}
}

func TestEvidenceSaysWhatWasMeasured(t *testing.T) {
	p := Probe{Measure: map[string]string{"purchases": "x", "request_status": "y"}, BrokenWhen: Criteria{After: map[string]string{"request_status": "= 11"}}}
	got := evidence(p, Result{Attempts: []HTTPResult{{Status: 200}, {Status: 200}}, Delta: map[string]string{"purchases": "280", "request_status": "8"},
		After: map[string]string{"purchases": "900", "request_status": "11"}, Egress: map[string]int{"api.twilio.com": 100}})
	for _, want := range []string{"respondió 2×200", "purchases +280", "request_status=11", "atajó 100 conexión(es) a api.twilio.com"} {
		if !strings.Contains(got, want) {
			t.Errorf("falta «%s» en %q", want, got)
		}
	}
}

func TestPlainTextDropsScripts(t *testing.T) {
	got := oneLine(plainText(`<script> Sfdump = x </script><pre class=sf-dump>&quot;Credentials are required&quot;</pre>`))
	if got != `"Credentials are required"` {
		t.Fatalf("plainText: %q", got)
	}
}

func TestHasAndLacksLookForWholeElements(t *testing.T) {
	list := ",77,149,"
	if !compare(list, "has 77") || compare(list, "has 7") || !compare(list, "lacks 14") || compare(list, "lacks 149") {
		t.Fatal("has/lacks tienen que buscar el elemento entero")
	}
}

func TestFlattenTheCaseReport(t *testing.T) {
	out := map[string]any{}
	flatten("", map[string]any{"ok": true, "casos": []any{map[string]any{"enListado": false, "listado": []any{float64(77), float64(149)},
		"cierre": map[string]any{"estado": float64(11)}}}}, out)
	if out["casos.0.listado"] != ",77,149," || scalar(out["casos.0.cierre.estado"]) != "11" || scalar(out["casos.0.enListado"]) != "0" || scalar(out["ok"]) != "1" {
		t.Fatalf("flatten: %v", out)
	}
}

func TestStepValidation(t *testing.T) {
	ok := Step{Mimic: &MimicStep{Provider: "meddipay", Document: "{{vars.doc}}", Route: "create-order", Scenario: "rejected"}}
	if err := ok.validate(true); err != nil {
		t.Fatal(err)
	}
	if ok.validate(false) == nil {
		t.Error("un dictado no va en cleanup")
	}
	if (Step{Mimic: &MimicStep{Provider: "x", Document: "1", Route: "r"}}).validate(true) == nil {
		t.Error("sin escenario ni respuesta no es un dictado")
	}
	if (Step{SQL: "SELECT 1", Mimic: ok.Mimic}).validate(true) == nil {
		t.Error("un paso es sql o mimic")
	}
}

func TestMaskKeepsTheLastFour(t *testing.T) {
	if mask("1234567890") != "••••••7890" {
		t.Fatal(mask("1234567890"))
	}
}

func TestChangeBetweenRuns(t *testing.T) {
	cases := map[[2]string]string{
		{Broken, Holds}: "fixed", {Holds, Broken}: "broke", {Inconclusive, Broken}: "broke",
		{Holds, Inconclusive}: "changed", {Broken, Broken}: "same",
	}
	for k, want := range cases {
		if got := changeOf(k[0], k[1]); got != want {
			t.Errorf("%s → %s: %s, quería %s", k[0], k[1], got, want)
		}
	}
}

func TestResponseCounts(t *testing.T) {
	out := responseCounts([]HTTPResult{{Status: 200}, {Status: 200}, {Status: 429}})
	if scalar(out["responses.200"]) != "2" || scalar(out["responses.429"]) != "1" || scalar(out["responses.4xx"]) != "1" || scalar(out["responses.total"]) != "3" {
		t.Fatalf("responseCounts: %v", out)
	}
}

func TestMergeHeadersLetsTheVariantWin(t *testing.T) {
	got := mergeHeaders(map[string]string{"x-user-id": "7", "x-a": "1"}, map[string]string{"x-user-id": "7,7"})
	if got["x-user-id"] != "7,7" || got["x-a"] != "1" || len(got) != 2 {
		t.Fatalf("mergeHeaders = %v", got)
	}
	base := map[string]string{"x-a": "1"}
	if out := mergeHeaders(base, nil); len(out) != 1 || out["x-a"] != "1" {
		t.Fatalf("sin variante = %v", out)
	}
}

// Un Host en las cabeceras de la prueba reemplaza al de siempre y no se manda dos veces.
func TestCurlArgsHostOverride(t *testing.T) {
	sx := &scope{vars: map[string]string{}, before: map[string]string{}, after: map[string]string{}, target: "app"}
	args, err := curlArgs(HTTPAttempt{Method: "GET", Headers: map[string]string{"Host": "aliados.localhost"}}, "/checkout/x", nil, sx)
	if err != nil {
		t.Fatal(err)
	}
	hosts := 0
	for i, a := range args {
		if i > 0 && args[i-1] == "-H" && strings.HasPrefix(a, "Host: ") {
			hosts++
			if a != "Host: aliados.localhost" {
				t.Errorf("host: %s", a)
			}
		}
	}
	if hosts != 1 {
		t.Errorf("se mandaron %d cabeceras Host", hosts)
	}
}

// Las preguntas: una abierta deja la regla sin confirmar; una mal escrita frena el catálogo.
func TestQuestionsMarkTheRuleUnclear(t *testing.T) {
	cat, err := LoadCatalog("../probes")
	if err != nil {
		t.Fatal(err)
	}
	if q := cat.OpenQuestion("welli-pending-disbursement-is-not-authorized"); q == nil {
		t.Error("la de Welli tiene una pregunta abierta y salió confirmada")
	}
	if q := cat.OpenQuestion("authorized-request-cannot-be-cancelled"); q != nil {
		t.Errorf("la de cancelar ya se contestó y salió sin confirmar: %s", q.ID)
	}

	probes := map[string]bool{"a-probe": true}
	bad := map[string]string{
		"prueba que no existe":     "- {id: q-one, question: 'x', probes: [nope], status: open}",
		"contestada sin respuesta": "- {id: q-one, question: 'x', status: answered}",
		"abierta con respuesta":    "- {id: q-one, question: 'x', status: open, answer: sí}",
		"estado desconocido":       "- {id: q-one, question: 'x', status: maybe}",
		"clave desconocida":        "- {id: q-one, question: 'x', status: open, owner: x}",
	}
	for name, body := range bad {
		dir := t.TempDir()
		if err := os.WriteFile(filepath.Join(dir, QuestionsFile), []byte(body), 0o644); err != nil {
			t.Fatal(err)
		}
		if _, err := loadQuestions(dir, probes); err == nil {
			t.Errorf("%s: cargó sin error", name)
		}
	}
	dir := t.TempDir()
	ok := "- {id: q-one, question: 'x', probes: [a-probe], status: answered, answer: sí, answered: 2026-12-21, by: Miguel}"
	if err := os.WriteFile(filepath.Join(dir, QuestionsFile), []byte(ok), 0o644); err != nil {
		t.Fatal(err)
	}
	if qs, err := loadQuestions(dir, probes); err != nil || len(qs) != 1 {
		t.Errorf("una bien escrita no cargó: %v", err)
	}
}
