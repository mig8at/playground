# Finandina en qa · 2026-12-01

QA: Duncan Estrada (con Rambo) · validado con Pikachu, el agente de Miguel.

**Ambiente**
- Sucursal: `c0fca632`, comercio BUSINESS_FINANDINA (368), Banco Finandina (149).
- Entrada: `originaciones-qa.dev.creditop.com/self-service/c0fca632/solicitar?amount=3000000`.

**Datos de prueba**
- Ágil Data simulado en el lambda, dictado justo antes de enviar los datos personales y verificado con 8 de 8 lecturas.
- Personas del lote de Datacrédito con Experian real (credencial 15).
- Cédulas inventadas para las corridas con datos simulados.
- Paso 0 solo en modo «solo validación» (last_validation y manual_validation), para poder pasar la foto del documento. No se sembró nada.

## Resumen

| # | Caso | Solicitud | Resultado |
|---|---|---|---|
| 1 | Persona 1, primer intento | 505437 | ❌ Lo dictado a Ágil Data se perdió y el lambda devolvió el default → Desempleado → sin cupo (hard_policy · ocupación). |
| 2 | Datos simulados, Barranquilla | 505439 | ❌ Extended rejected: Barranquilla no es ciudad financiable (`residence allowed=false`). Error de datos, no de la app. |
| 3 | **Datos simulados, Bogotá** | **505440** | ✅ **Estado 11.** Riesgo C · Empleado · Experian simulado 826 · cupo 15M · desembolsado $3.000.000. |
| 4 | Persona 2 (Ágil Data 30M) | 505442 | ❌ Sin cupo por `zero_quota_calculated`. Experian real 868 (credencial 15) ✅. Capacity −6.768.000. |
| 5 | Persona 3 (Ágil Data 60M) | 505444 | ❌ Sin cupo por `zero_quota_calculated`. Experian real 674 ✅. Capacity −12.526.843. |
| 6 | **Persona 1 desde cero (Ágil Data 100M)** | **505445** | ✅ **Estado 11 con Experian REAL 870 (credencial 15).** Riesgo B · Empleado · 36 cuotas · desembolsado $3.000.000. |
| 7 | Persona 4 (Ágil Data sin información) | 505447 | ⚠️ Se traba en información laboral con «Error al procesar la solicitud» (ONB030, caso conocido: Quanto con la cuenta de Creditop da 400 en qa). |
| 8 | **Cédula inventada, Mareigua real, Ágil Data sin información** | **505449** | ✅ **Rechazo correcto:** «Ingreso verificado en agildata o mareigua» en todos los perfiles. Mareigua real (credencial 14) dio 400 en 118 ms; no deja fila porque falla antes de contestar. |

## Hallazgos

1. **Lo dictado al lambda se pierde en minutos.** Hay que dictar justo antes del «Siguiente» de los datos personales.
   - Si la solicitud ya consultó, retomarla usa las centrales guardadas y no vuelve a consultar. Es lo que pasó con la persona 1 en la 505437.
2. **Capacidad = 0,61 × ingreso − tabla3_total.**
   - Persona 2: 0,61 × 30M − 25.068.000 = −6.768.000.
   - Persona 3: 0,61 × 60M − 49.126.843 = −12.526.843.
   - Con las obligaciones del UAT hace falta un ingreso muy alto para tener cupo. Pikachu lo confirmó.
3. **Pantalla de plazos (mejora de UX).**
   - El loader trae 31 plazos (6 a 36) y el DOM tiene los 31, pero van en un carrusel horizontal (`overflow-x:auto`, 2968 px en 343 px de pantalla). En el celular solo se ven 6 a 9.
   - Quien viene del listado con «36 cuotas» llega con 6 preseleccionado.
   - Además, `term_months` (36) es el máximo del perfil; el plazo elegido está en `request.fee_number`.
4. **La etapa extendida corre al entrar a la fecha de primera cuota**, después de la identidad, no al enviar el formulario 25. Es esperado.
5. **La decisión de autorización se escribe unos segundos después del estado 11** (afterCommit). Es esperado.
6. **Experian guarda en `risk_central_user_data.request` el shortcode de la cuenta** (5 caracteres, no el secreto OAuth). Pasa en todas las consultas a Experian; queda anotado para Miguel.

## Capturas

**Corrida con datos simulados hasta 11 (505440)**
![Listado pre aprobado](X2_01_listado_preaprobado.jpg)
![Formulario 25 con Bogotá](X2_02_form25_bogota.jpg)
![Fecha de primera cuota](X2_03_fecha_primera_cuota.jpg)
![Plan de pagos](X2_04_plan_pagos.jpg)
![Firma de documentos](X2_05_firma_documentos.jpg)
![OTP de firma](X2_06_otp_firma.jpg)
![Desembolsado](X2_07_desembolsado.jpg)

**Barranquilla no financiable (505439)**
![Formulario 25 con Barranquilla](X1_04_form25_info.jpg)
![Solicitud cancelada](X1_07_solicitud_cancelada.jpg)

**Experian real hasta 11 (505445)**
![Listado pre aprobado](P1b_01b_listado_cuota.jpg)
![Plazos: solo se ven 4](P1b_02_plazos_solo_4_visibles.jpg)
![Plazos con 36 elegido](P1b_03_plazos_36.jpg)
![Firma](P1b_04_firma.jpg)
![Desembolsado](P1b_05_desembolsado.jpg)

**Sin cupo por capacidad (505442 / 505444)**
![Persona 2 sin cupo](P2_02_listado_sin_cupo.jpg)
![Persona 3 sin cupo](P3_02_listado_sin_cupo.jpg)

**ONB030 (505447)**
![Información laboral](P4_01_info_laboral.jpg)
![Error al procesar](P4_02_error_procesar.jpg)

**Rechazo por ingreso no verificado (505449)**
![Sin cupo por ingreso](X3_01_listado_rechazo_ingreso.jpg)
