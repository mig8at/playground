package irreversible

import "testing"

// Los pasos de los flujos grabados (jarvis/flows), tal como están en sus JSON.
func TestStepFromRecordedFlows(t *testing.T) {
	cases := []struct {
		flow                  string
		action, target, value string
		want                  Level
	}{
		// creditop-myvtex-com/pasar-la-app-creditop-master-a-ambiente-produccion…: master pasa a producción y se guarda.
		{"vtex master → producción", "select", "Ambiente de Creditop", "production", Irreversible},
		{"vtex master → producción", "click", "SAVE", "", Commit},
		{"vtex master → producción", "reload", "recargar", "", None},
		// creditop-myvtex-com/apagar-el-auto-onboarding…: se desmarca y se guarda (el desmarcar solo no se reconoce:
		// por eso el flujo va marcado "production": true y ahí frena todo lo que cambia algo).
		{"vtex apagar auto-onboarding", "uncheck", "Auto-onboarding con Creditop", "", None},
		{"vtex apagar auto-onboarding", "click", "SAVE", "", Commit},
		// pruebas-creditop-myvtex-com: el workspace de pruebas a qa no es producción.
		{"vtex workspace pruebas → qa", "select", "Ambiente de Creditop", "develop", None},
		// Compras y pagos.
		{"vtex compra", "click", "Comprar ahora", "", Irreversible},
		{"vtex compra", "click", "Finalizar compra", "", None},
		{"vtex compra", "click", "Ir para el pago", "", None},
		{"vtex compra", "click", "AGREGAR AL CARRITO", "", None},
		{"vtex compra", "click", "Continuar", "", None},
		{"vtex compra", "select", "Departamento", "Bogotá, D.C.", None},
		{"shopify", "click", "Pagar ahora $ 800.000,00", "", Irreversible},
		{"shopify", "click", "Pay now $800,000.00", "", Irreversible},
		{"shopify", "click", "Reembolsar 800.000,00 $", "", Irreversible},
		{"shopify", "click", "Desinstalar", "", Irreversible},
		{"shopify", "click", "Eliminar app", "", Irreversible},
		{"shopify", "uncheck", "Enviar notificación una vez finalizado el reembolso", "", None},
		{"vtex test suite", "select", "Payment method", "Creditop", None},
		{"vtex test suite", "click", "Run Test", "", None},
		{"vtex test suite", "check", "Cancellation flow", "", None},
		// Las apps de práctica.
		{"tareas", "click", "Guardar", "", Commit},
		{"panel andino", "click", "Guardar cambios", "", Commit},
		{"inventario", "click", "Publicar Casco integral", "", Irreversible},
		{"tareas", "click", "Eliminar Revisar inventario", "", Irreversible},
		{"tareas", "click", "Nueva tarea", "", None},
		{"tareas", "select", "Prioridad", "alta", None},
		{"checkout", "check", "Acepto los términos y condiciones y la política de tratamiento de datos de Creditop.", "", None},
	}
	for _, c := range cases {
		if got := Step(c.action, c.target, c.value); got != c.want {
			t.Errorf("%s: %s %q %q = %s, quería %s", c.flow, c.action, c.target, c.value, got, c.want)
		}
	}
}

func TestNameSpanishAndEnglish(t *testing.T) {
	irreversible := []string{
		"Eliminar", "Eliminarlo", "borrar todo", "Delete", "Remove user", "Vaciar la papelera",
		"Desactivar", "Apagar el auto-onboarding", "Deshabilitar", "Disable", "Turn off", "Desconectar", "Uninstall",
		"Revocar acceso", "Dar de baja", "Cancelar la suscripción", "Cancel my account",
		"Pagar", "Comprar", "Buy now", "Purchase", "Refund", "Place order",
		"Enviar", "Send", "Submit", "Publicar", "Publish", "Despublicar", "Deploy", "Promote to production", "Go live",
	}
	for _, n := range irreversible {
		if got := Name(n); got != Irreversible {
			t.Errorf("Name(%q) = %s, quería irreversible", n, got)
		}
	}
	commit := []string{"Guardar", "SAVE", "Save changes", "Guardar cambios", "Aplicar", "Apply"}
	for _, n := range commit {
		if got := Name(n); got != Commit {
			t.Errorf("Name(%q) = %s, quería commit", n, got)
		}
	}
	// Palabras que empiezan igual y no son el verbo.
	none := []string{"Payment method", "Pagaré firmado", "Sendero", "Saved views", "Guardado", "Ver envíos", "Activar", "Confirmar", "Cancelar", "Editar", ""}
	for _, n := range none {
		if got := Name(n); got != None {
			t.Errorf("Name(%q) = %s, quería none", n, got)
		}
	}
}

func TestSelectAndToggle(t *testing.T) {
	cases := []struct {
		action, target, value string
		want                  Level
	}{
		{"select", "Workspace", "master", Irreversible},
		{"select", "Ambiente", "Producción", Irreversible},
		{"select", "Environment", "prod", Irreversible},
		{"select", "Environment", "Live", Irreversible},
		{"select", "Ambiente", "Ambiente de producción", Irreversible},
		{"select", "Estado", "Inactivo", Irreversible},
		{"select", "Status", "disabled", Irreversible},
		{"select", "Ambiente", "qa", None},
		{"select", "Ambiente", "staging", None},
		{"select", "Ambiente", "productos", None},
		{"uncheck", "Activo", "", Irreversible},
		{"uncheck", "Enabled", "", Irreversible},
		{"check", "Activo", "", None},
		{"check", "Eliminar también sus datos", "", Irreversible},
		{"fill", "Nombre", "Eliminar", None},
		{"press", "Buscar", "Enter", None},
		{"hover", "Eliminar", "", None},
	}
	for _, c := range cases {
		if got := Step(c.action, c.target, c.value); got != c.want {
			t.Errorf("Step(%s, %q, %q) = %s, quería %s", c.action, c.target, c.value, got, c.want)
		}
	}
}

func TestChangesAndSaves(t *testing.T) {
	for _, a := range []string{"click", "fill", "select", "check", "uncheck", "press"} {
		if !Changes(a) {
			t.Errorf("Changes(%s) = false", a)
		}
	}
	for _, a := range []string{"goto", "reload", "expect", "hover", "scroll-page", "dialog"} {
		if Changes(a) {
			t.Errorf("Changes(%s) = true", a)
		}
	}
	if !Saves("Guardar producto") || !Saves("Activar") || Saves("Cancelar") {
		t.Error("Saves no reconoce el botón que guarda")
	}
	if Why("select", "Ambiente de Creditop", "production") == "" || Why("click", "Continuar", "") != "" {
		t.Error("Why: falta o sobra el motivo")
	}
}
