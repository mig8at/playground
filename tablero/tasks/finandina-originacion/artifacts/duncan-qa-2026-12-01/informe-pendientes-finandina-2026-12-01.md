# Finandina en qa · lista de pendientes · informe consolidado (2026-12-01)

Sucursal `c0fca632` (BUSINESS_FINANDINA 368, Banco Finandina 149). Casi todo se corrió con cédulas inventadas y centrales dictadas al lambda. E3 usó la persona 1 del llavero con Experian real (UAT), y los casos E se corrieron con los modos que prendió Pikachu. Solo para el equipo.

## Resumen

| Grupo | Casos | ✅ | Hallazgos / observaciones |
|---|---|---|---|
| A · Montos y plazos | A2, A3, A4, A5, A6, A7 | 6 | A2/A4 los frena solo el front. A6 preselecciona 6 (mejora conocida). |
| B · Cliente | B1–B7 | 7 | B2 estaba mal en la lista (el pensionado sale de Mareigua = B3). Observación de texto en la tarjeta de C.E. |
| C · Créditos que ya tiene | C1, C2 | 0 | **C1 ❌**: la regla de crédito activo no ve el crédito en 11 (confirmado como hallazgo). |
| D · Ciudad | D1, D2 | 2 | **Hallazgo**: entrando por URL se salta la etapa extendida, y la autorización no vuelve a mirar la ciudad (505453/505466). |
| E · Centrales caídas / reales | E1, E2, E3, E4 | 4 | — |
| F · Formulario 25 y documentos | F1–F6 | 6 | F5: la capa de texto del PDF trae los marcadores de la plantilla sin reemplazar. |

## Detalle por caso

| Caso | Solicitud | Resultado | Qué pasó |
|---|---|---|---|
| A2 · 2.900.000 | 505452 | ✅ + obs. | Aviso de mínimo y botón deshabilitado. La decisión listing queda *approved* con 2,9M: lo frena el front. |
| A3 · 15.000.000 | 505452 | ✅ | Estado 11, Riesgo C. |
| A4 · 16.000.000 | 505452 | ✅ + obs. | Aviso de máximo (15M) y botón deshabilitado. Lo frena el front. |
| A5 · Riesgo Y | 505484 | ✅ | Ingreso 2,5M, puntaje 700, una sola cuenta financiera de 2022 sin cuota, pide 10M. Riesgo Y · Empleado con cupo **7.500.000** (binding_cap = income_multiple), y la pantalla pide «máximo hasta $7.500.000». Antes: con todo el buró del mock la capacidad (2,47M) lo dejaba bajo el mínimo (505473); con el buró vacío mandaba without_experience = 5M (505481). Pikachu confirma las dos como esperadas. |
| A6 · Plazo preseleccionado | 505452 | ✅ (mejora conocida) | Se eligió 12 en el listado y en plazos llega 6. |
| A7 · Cuota | 505452 | ✅ | 1.582.134 igual en el listado, los plazos y los documentos. |
| B1 · Independiente | 505461 | ✅ | Rechazado por «Ocupación → Independiente». |
| B2 · Pensionado (código 21) | 505464 | n/a | La lista estaba mal: con el 21 el pensionado sale de Mareigua. Ver B3. |
| B3 · Pensionado por Mareigua | 505472 | ✅ | «Riesgo C · Pensionado», ingreso de Mareigua 5M. |
| B4 · Edad | 505467 / 505468 | ✅ | 20 años → «Edad mínima ≥ 21». 65 años → «Edad máxima ≤ 64». La edad sale de `datosBasicos.edad` de Ágil Data. |
| B5 · C.E. | 505465 | ✅ + obs. | Rechazado por tipo de documento (CE). La tarjeta dice «Número de cédula» y nacionalidad «Colombiana». |
| B6 · Puntaje 600 | — | ✅ | Rechazado por puntaje (lote 2). |
| B7 · 645 / 646 | — | ✅ | 645 rechaza y 646 pasa (lote 2). |
| **C1 · Crédito activo** | **505453** | ❌ | Mismo cliente con 505452 en 11 por 15M: preaprobado de nuevo. Hallazgo confirmado. |
| C2 · Dos en el mes | — | ✅ | Lote 2. |
| D1 · Medellín | 505452 | ✅ | Extended approved, allowed=true. |
| D2 · Cartagena | 505466 | ✅ + **hallazgo** | Por el camino normal: extended rejected, estado 8, «Solicitud cancelada». Entrando por URL a la fecha de pago llegó a la firma con «Solicitud aprobada» sin etapa extendida. Pikachu confirma que la autorización no vuelve a mirar la ciudad (505453, residence.evaluated false). |
| E1 · Ágil Data cae | 505474 | ✅ | Ingreso de Mareigua y aprobado. |
| E2 · Experian cae | 505476 | ✅ | Rechazado por «Reporte de Datacrédito → sin dato». |
| E3 · Experian real | 505482 | ✅ | Persona 1: Riesgo B, 15M, puntaje 870. Reusó las centrales consultadas a las 10:11 (cliente que vuelve; Pikachu confirma que es lo esperado). |
| E4 · Caen las tres centrales | 505478 | ✅ | Todos los perfiles rechazan por «ingreso verificado». |
| F1 · PEP no | 505452 | ✅ | Sin subformulario. |
| F2 · PEP sí (pregunta B) | 505472 | ✅ | Sale el subformulario (entidad y fechas) y la decisión no cambia. En la pregunta A no hay campos, a propósito. |
| F3 · Primera cuota | 505452 | ✅ | Ofrece 5, 10, 15 y 20 de enero de 2027. |
| F4 · Confirmación | 505452 | ✅ | Entidad y monto. |
| F5 · Documentos | 505452 | ✅ + obs. | Monto total financiado con FGA (a 6 cuotas, 3.322.585; correcto según Pikachu). La capa de texto del PDF trae `[Primernombre]`, `[Montocredito]`, etc. |
| F6 · Plan vs. documentos | 505452 | ✅ | Coinciden. |

## Hallazgos para Jira (propuesta, sin crear)
1. **C1**: la regla «Crédito activo con la entidad» no ve el crédito de Finandina en estado 11 (505452 → 505453).
2. **Etapa extendida y autorización**: si el cliente llega a la fecha de pago sin pasar por la validación de identidad del front, no corre la etapa extendida. Además, la autorización de la firma no vuelve a evaluar la ciudad (505466 primera pasada; 505453).
3. **A2/A4**: los límites de monto (3M–15M) los aplica solo el front. La decisión de la política queda *approved* con 2,9M.
4. **F5**: la capa de texto de los PDF firmados trae los marcadores de la plantilla sin reemplazar.
5. (Menor) **B5**: textos de la tarjeta de C.E. en la fecha de expedición.
6. (Mejora conocida) **A6**: el plazo elegido en el listado no se respeta en la pantalla de plazos.
