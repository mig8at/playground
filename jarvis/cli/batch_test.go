package main

import "testing"

// El lote lee la marca de producción del archivo del flujo, aunque la API de fondo sea de antes de la marca.
func TestFlowFileIsProduction(t *testing.T) {
	t.Setenv("JARVIS_FLOWS", "")
	t.Setenv("JARVIS_FLUJOS", "")
	if !flowFileIsProduction("vtex", "pasar-la-app-creditop-master-a-ambiente-produccion-para-la-p") {
		t.Error("el flujo que pasa master a producción tenía que leerse marcado")
	}
	if !flowFileIsProduction("vtex", "apagar-el-auto-onboarding-de-la-app-creditop-master-para-la") {
		t.Error("el flujo que apaga el auto-onboarding en master tenía que leerse marcado")
	}
	if flowFileIsProduction("tasks", "crear-una-tarea") {
		t.Error("la demo de tareas no es de producción")
	}
	if flowFileIsProduction("..", "x") || flowFileIsProduction("a/b", "c") {
		t.Error("un nombre con barras no se lee")
	}
}
