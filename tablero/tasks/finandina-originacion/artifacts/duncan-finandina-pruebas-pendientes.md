# Finandina en qa: pruebas que faltan

Para Duncan, después de su ronda del 2026-12-01 (505440 y 505445 en 11). Todo en la sucursal **`c0fca632`**
(BUSINESS_FINANDINA 368, Banco Finandina 149):
`originaciones-qa.dev.creditop.com/self-service/c0fca632/solicitar?amount=<monto>`.

**Cómo armar cada caso**
- Por defecto con datos simulados: cédula inventada y Ágil Data dictado al lambda **justo antes** del «Siguiente» de
  datos personales, con el mismo nombre que escribís. El cómo está en `duncan-finandina-qa.md`.
- Si un caso pide que una central **falle** o salga **real**, pasale a Pikachu la cédula y el modo, y te lo prende. El
  conmutador no se puede manejar desde afuera.
- Lo que hay que mirar en cada caso: `user_requests` (estado), `user_request_policy_decisions` (etapa, resultado,
  perfil, cupo y `rejection.checks`) y lo que ve el cliente en pantalla.
- Reportá cada caso con: solicitud, resultado (✅ como se esperaba · ❌ distinto) y, si es ❌, qué dijo la decisión y
  una captura.

## Las reglas duras de Finandina (en qa)

| regla | valor | cómo se prueba |
|---|---|---|
| Ocupación | Empleado o Pensionado | casos B1–B3 |
| Edad | entre 21 y 64 años | caso B4 |
| Tipo de documento | CC | caso B5 |
| Reporte de Datacrédito | completo (puntaje y resumen) | casos E2 y E3 |
| Puntaje de Datacrédito | ≥ 646 (o 0) | caso B6 |
| Crédito activo con Finandina | sin crédito con saldo ≥ 1.000 | caso C1 |
| Créditos con Finandina en el mes | menos de 2 | caso C2 |
| Cupo calculado | > 0 | ya probado (505442, 505444) |
| Ciudad de residencia (etapa extendida) | una de las 98 de `cities_by_lender` | casos D1–D3 |
| Ingreso | de Ágil Data o Mareigua | ya probado (505449 rechaza sin ingreso; 505727 aprueba con Mareigua real); caso E1 |

Los perfiles (Riesgo AA, A, B, C, S, Y × Empleado o Pensionado) dependen sobre todo del puntaje: 505445, con 870,
salió en Riesgo B; 505440, con 826, en Riesgo C.

## A · Montos y plazos

| # | caso | cómo | qué esperar |
|---|---|---|---|
| A1 | Monto mínimo | `amount=3000000` | Finandina sale (su línea va de 3.000.000 a 15.000.000) |
| A2 | Debajo del mínimo | `amount=2900000` | Finandina no se ofrece, o sale sin cupo: anotá qué muestra |
| A3 | Monto máximo | `amount=15000000`, puntaje alto (Riesgo B o mejor) e ingreso alto | aprobado hasta 15.000.000 |
| A4 | Arriba del máximo | `amount=16000000` | no debe ofrecer más de 15.000.000: anotá qué hace |
| A5 | Monto mayor que el cupo | ingreso de Ágil Data 2.500.000 (con ese ingreso Finandina presta hasta 3 veces: 7.500.000) y `amount=10000000` | vuelve al listado con «offer_changed», o le ofrece hasta el cupo: anotá cuál |
| A6 | Plazos en el celular | cualquier caso que llegue a plazos | llegan 31 (6 a 36); confirmá cuál queda preseleccionado y si el del listado se respeta (es la mejora de pantalla que ya encontraste) |
| A7 | Plazos 6, 12 y 36 | un cierre con cada uno | la cuota de la pantalla de plazos = la del plan de pagos = la de los documentos |

## B · El cliente

| # | caso | cómo | qué esperar |
|---|---|---|---|
| B1 | Independiente | Ágil Data con `nombreEmpleador` igual al nombre de la persona | rechazo en el listado: «Ocupación · Empleado o Pensionado → Independiente»; el cliente ve «Sin cupo disponible» |
| B2 | Pensionado por Ágil Data | Ágil Data con `"codRespuesta":"21"` | **Corregido el 2026-12-01:** con 21 el backend consulta además a Mareigua y el pensionado sale de ahí; sin dictar Mareigua queda Empleado (505464). Se prueba con la B3 |
| B3 | Pensionado por Mareigua | Ágil Data «sin información» y Mareigua con `tipo_cotizante_persona_natural: 3` | lo mismo que B2, con el ingreso de Mareigua |
| B4 | Edad | menor de 21 o mayor de 64 | rechazo por edad. Ojo: primero mirá de dónde toma la edad el backend; si no encontrás cómo variarla, saltalo y anotalo |
| B5 | Documento | cédula de extranjería (C.E.) | rechazo por tipo de documento, o no se ofrece |
| B6 | Puntaje bajo | dictar el reporte de Experian con puntaje 600 (ver abajo) | rechazo por «Puntaje de Datacrédito» |
| B7 | Puntaje en el borde | puntaje 646 y 645 | 646 pasa la regla dura; 645 rechaza |

**Dictar el puntaje de Experian** (B6, B7): se pide el reporte del lambda para esa cédula con
`POST $LAMBDA/experian/cs/credit-history/v1/hdcplus` y body
`{"identifyingUser":{"person":{"personId":{"personIdNumber":"<cédula>"}}}}`, se cambia
`ReportHDCplus.models[0].scoreValue` y se dicta el JSON entero con la clave `experian_<cédula>`, igual que Ágil Data
(varias veces y verificando).

## C · Créditos que ya tiene

| # | caso | cómo | qué esperar |
|---|---|---|---|
| C1 | Crédito activo | con la persona de 505440 o 505445 (ya tienen crédito en 11), pedir otro | rechazo por «Crédito activo con la entidad» |
| C2 | Dos créditos en el mes | si C1 deja pasar, un tercer intento | rechazo por «Créditos del cliente con la entidad en el mes» |

## D · Ciudad (formulario 25)

| # | caso | cómo | qué esperar |
|---|---|---|---|
| D1 | Ciudades financiables | Medellín, Cali, Soacha, Chía, Villavicencio | aprobado en la etapa extendida (`residence allowed=true`) |
| D2 | No financiables | Cartagena, Santa Marta, Cúcuta | rechazo en la etapa extendida por «Ciudad de residencia financiable» |
| D3 | Nombre con tilde o variante | Bogotá D.C., Ibagué, Fusagasugá | que el catálogo la reconozca (si dice «sin match en el catálogo», es hallazgo) |

## F · Formulario 25, fechas y documentos

| # | caso | qué esperar |
|---|---|---|
| F1 | PEP «no» | no aparece el subformulario de PEP |
| F2 | PEP «sí» | con la pregunta A no aparece subformulario (en qa quedó sin campos a propósito); con la B, sí |
| F3 | Fecha de la primera cuota | anotá la fecha que ofrece y el día en que corriste la prueba (se acordó con Finandina mes vencido) |
| F4 | Pantalla de confirmación | que muestre el detalle acordado (anotá qué secciones ves) |
| F5 | Documentos firmados | salen vinculación, términos y condiciones, y pagaré. El monto del crédito en los documentos es el **total financiado** (con la FGA), no el pedido: con 3.000.000 queda en 3.322.585 con cualquier plazo: la garantía es 9 % más IVA sobre el monto más el 4x1000 y no cambia con el plazo (corregido el 2026-12-14: decía 3.321.300 a 36 cuotas, que es el cálculo del motor de cupo, sin el 4x1000) |
| F6 | Plan de pagos vs. documentos | cuota, plazo y fechas iguales en la pantalla y en los PDF |

## E · Centrales caídas o reales (pedíselas a Pikachu)

| # | caso | modo | qué esperar |
|---|---|---|---|
| E1 | Ágil Data caída, Mareigua mock | `agildata=fail` | el ingreso sale de Mareigua y aprueba (ya visto en local; confirmalo en qa) |
| E2 | Experian caído | `experian=fail` | el flujo sigue y Finandina rechaza por «Reporte de Datacrédito → sin dato» |
| E3 | Experian real con cédula inventada | `experian=real` | Datacrédito contesta sin puntaje y rechaza por «reporte incompleto» |
| E4 | TusDatos caído, sin Ágil Data ni Mareigua | `agildata=fail`, `mareigua=fail`, `tusdatos=fail` | la identidad queda con los nombres tecleados y Finandina rechaza por ingreso no verificado |
| E5 | Mareigua real | `mareigua=real` (pedíselo a Pikachu) | **Actualizado el 2026-12-14:** con la cuenta nueva de Finandina, Mareigua real responde y Finandina aprueba con ingreso verificado (505727). Repetilo con una cédula tuya y Ágil Data «sin información»: tiene que aprobar |

## Lo que ya sabemos que pasa (no lo reportes como falla)

- `ONB030` en información laboral si Experian falla en ese paso (505447).
- Sin cupo por las obligaciones del UAT con ingresos normales (capacidad = 0,61 × ingreso − obligaciones).
- Lo dictado al lambda se pierde en minutos.
- Apellidos compuestos que empiezan por «DE» con Experian real: el UAT los rechaza («El apellido enviado no coincide»).
- La autorización se registra unos segundos después del estado 11.
