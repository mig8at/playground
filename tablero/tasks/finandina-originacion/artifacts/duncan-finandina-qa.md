# Finandina en qa: contexto para probarla

## Qué es

Finandina (entidad **149**) es la primera entidad que se origina por el **riel 4** («originación delegada»): el
crédito se arma en Creditop con la política de la entidad, sin llamar a una API suya. La política de Finandina
(`finandina_v1`) decide en cuatro etapas: **listado**, **selección**, **extendida** (después del formulario 25) y
**autorización** (al firmar). Cada decisión queda en `user_request_policy_decisions` con el motivo.

- Sucursal de prueba en qa: **`c0fca632`** (comercio BUSINESS_FINANDINA, 368).
  `https://originaciones-qa.dev.creditop.com/self-service/c0fca632/solicitar?amount=3000000`
- Recorrido completo: monto → celular → OTP → datos personales (+ fecha de expedición y confirmar titularidad) →
  listado → confirmación → formulario 25 (PEP y demás) → fecha de primera cuota → plan de pagos → documentos →
  firma por OTP → aprobado (estado 11).

## Las centrales y lo que Finandina necesita de cada una

| central | para qué | en qa |
|---|---|---|
| Ágil Data | identidad, ingreso y ocupación | lambda de mocks |
| Mareigua | lo mismo, sólo si Ágil Data no trae información | lambda de mocks; real con la cuenta de Finandina (credencial 14) **falla con 400: falta la URL que debe entregar Finandina** |
| TusDatos | identidad si las dos anteriores no la resuelven; y listas (AML) | identidad: lambda; AML: el TusDatos de verdad |
| Experian Acierta | puntaje y reporte | lambda de mocks; real con la cuenta REST de Finandina (credencial 15) contra el UAT de Datacrédito |
| Experian Acierta+Quanto | ingreso estimado, si no hubo ingreso de Ágil Data ni Mareigua | con la cuenta de **Creditop** (Finandina no tiene cuenta para Quanto) |

Lo que ya medimos (2026-11-28):
- **El ingreso de Finandina tiene que venir de Ágil Data o Mareigua.** Con ingreso sólo de Quanto o declarado en la
  pantalla laboral, rechaza en todos sus perfiles: «Ingreso verificado en agildata o mareigua → sin dato».
- **Regla de ocupación: Empleado o Pensionado.** Independiente → rechazo en el listado; el cliente ve «Sin cupo
  disponible». Pensionado → aprobado (Riesgo Y · Pensionado).
- **Experian caído** → el flujo sigue y Finandina rechaza por «Reporte de Datacrédito → sin dato».
  **Experian real con una cédula que Datacrédito no conoce** → contesta sin puntaje y rechaza por «reporte incompleto».
- **Experian real con una persona del lote de Datacrédito** → puntaje real y cierre en 11 (505385: puntaje 857,
  Riesgo B · Empleado, cupo 15.000.000).
- **Si Experian falla en la pantalla de información laboral**, la solicitud se traba con `ONB030` (pasa sólo cuando ni
  Ágil Data ni Mareigua trajeron ingreso).
- **Apellidos compuestos**: los dos monolitos le mandan a Experian sólo la primera palabra del apellido; un apellido
  que empieza por «DE» sale rechazado en el UAT («El apellido enviado no coincide»).
- Con la cuenta de Finandina, **ninguna de las 50 personas del lote trae Quanto** (sólo el modelo de Acierta). Vale
  confirmarlo en tus corridas: si alguna trae ingreso de Quanto, avisanos.

## El lambda de mocks: dictarle a cada central

En qa las centrales las contesta un lambda de mocks (Mockoon). Se le dicta la respuesta **por cédula**:

```bash
LAMBDA=https://9b6r8ticg0.execute-api.us-east-2.amazonaws.com/development
curl -s -X POST "$LAMBDA/mockoon-admin/global-vars" \
  -H 'Content-Type: application/json' -H 'Authorization: Bearer mock-admin' \
  -d "{\"key\":\"agildata_<CEDULA>\",\"value\":$(jq -Rs . < agildata.json)}"
```

- La clave es `<central>_<cédula>`: `agildata_…`, `mareigua_…`, `experian_…`. El `value` es el JSON de la respuesta
  **como texto** (de ahí el `jq -Rs .`). `Bearer mock-admin` es un token fijo y público del Mockoon, no un secreto.
- ⚠ **El lambda corre en varios contenedores** y cada uno guarda lo dictado en su memoria: mandá el mismo POST unas 6
  veces y comprobá leyendo varias veces que todas las lecturas devuelvan lo tuyo (mirá el `ibc` y el `nombreEmpleador`, no el nombre: la persona por defecto del lambda devuelve el nombre que se le pide, con pagos viejos y un empleador distinto en cada lectura; así salió la 505730 el 2026-12-14):
  `curl -s "$LAMBDA/agildata/agildata-services/rest/afiliado/historicoDetalladoEmpleo/CC/<CEDULA>"` ·
  Mareigua: `curl -s -X POST "$LAMBDA/mareigua/consultas" -H 'Content-Type: application/json' -d '{"NumeroEmpleado_id":"<CEDULA>"}'`.
- El nombre que dictes tiene que ser **el mismo que vas a escribir en el wizard**: la identidad los compara.
- Lo que no dictes contesta el default del lambda (una persona genérica).
- **Ágil Data sin información**: `{"usuario":null,"respuesta":null,"codRespuesta":"02","observaciones":"No se encontró información del afiliado."}`.
  **Pensionado**: la misma respuesta de abajo con `"codRespuesta":"21"`. **Independiente**: `nombreEmpleador` igual al
  nombre de la persona.
- **Mareigua sin información**: `respuesta_id: 2` y `aportantes: []`. Para que el backend deduzca la ocupación,
  cada aportante necesita `tipo_cotizante_persona_natural` (1 Empleado, 2 Independiente, 3 Pensionado),
  `tiene_novedad_retiro_actualmente: false` y en cada pago `ano_periodo_validado` y `mes_periodo_validado` (del mes
  anterior hacia atrás). Sin eso queda «Desempleado» y Finandina rechaza por ocupación.

Ágil Data con ingreso (cambiá cédula, nombre, `ibc` y los periodos):

```json
{
 "usuario": null,
 "codRespuesta": "01",
 "observaciones": "Consulta Exitosa.",
 "codConsulta": 14744568681490196,
 "respuesta": {
  "type": "aorg.asofondos.agildata.domain.AfiliadoDetalladoa",
  "fechaVinculacion": null,
  "datosBasicos": {
   "edad": 25,
   "type": "org.asofondos.agildata.domain.AfiliadoDatosBasicos",
   "genero": "M",
   "nombre": "NOMBRE1 NOMBRE2 APELLIDO1 APELLIDO2",
   "tipoId": "CC",
   "numeroId": "1234567890",
   "viabilidad": null
  },
  "detalladoEmpleos": [
   {
    "id": 1,
    "pagos": [
     {
      "id": 1,
      "ibc": 30000000,
      "periodo": 202611,
      "fechaPago": "2026-12-10 00:00:00",
      "diasCotizados": 30,
      "valorCotizacionObligatoria": 3450000
     },
     {
      "id": 2,
      "ibc": 30000000,
      "periodo": 202610,
      "fechaPago": "2026-11-10 00:00:00",
      "diasCotizados": 30,
      "valorCotizacionObligatoria": 3450000
     },
     {
      "id": 3,
      "ibc": 30000000,
      "periodo": 202609,
      "fechaPago": "2026-10-10 00:00:00",
      "diasCotizados": 30,
      "valorCotizacionObligatoria": 3450000
     },
     {
      "id": 4,
      "ibc": 30000000,
      "periodo": 202608,
      "fechaPago": "2026-09-10 00:00:00",
      "diasCotizados": 30,
      "valorCotizacionObligatoria": 3450000
     },
     {
      "id": 5,
      "ibc": 30000000,
      "periodo": 202607,
      "fechaPago": "2026-08-10 00:00:00",
      "diasCotizados": 30,
      "valorCotizacionObligatoria": 3450000
     },
     {
      "id": 6,
      "ibc": 30000000,
      "periodo": 202606,
      "fechaPago": "2026-07-10 00:00:00",
      "diasCotizados": 30,
      "valorCotizacionObligatoria": 3450000
     },
     {
      "id": 7,
      "ibc": 30000000,
      "periodo": 202605,
      "fechaPago": "2026-06-10 00:00:00",
      "diasCotizados": 30,
      "valorCotizacionObligatoria": 3450000
     },
     {
      "id": 8,
      "ibc": 30000000,
      "periodo": 202604,
      "fechaPago": "2026-05-10 00:00:00",
      "diasCotizados": 30,
      "valorCotizacionObligatoria": 3450000
     }
    ],
    "nombreEmpleador": "STANGERSON SAS",
    "telefonoEmpleador": null,
    "direccionEmpleador": null,
    "identifiacionEmpleador": "900101010",
    "tipoIdentifiacionEmpleador": "NI"
   }
  ]
 }
}
```

Mareigua con ingreso (con 6 pagos va mejor; acá van 2 por espacio):

```json
{
 "fecha": "2026-12-01T14:25:49",
 "respuesta_id": 4,
 "consulta_id": 1916660000,
 "genero": "M",
 "primer_nombre_persona_natural": "NOMBRE1",
 "segundo_nombre_persona_natural": "NOMBRE2",
 "primer_apellido_persona_natural": "APELLIDO1",
 "segundo_apellido_persona_natural": "APELLIDO2",
 "numero_identificacion_persona_natural": "1234567890",
 "tipo_identificacion_persona_natural_id": 1,
 "AFP": "COLPENSIONES",
 "EPS": "COMPENSAR",
 "servidor_publico": false,
 "aportantes": [
  {
   "nivel_riesgo": "Bajo",
   "media_ingresos": 3000000,
   "minimo": 3000000,
   "maximo": 3000000,
   "promedio_ingresos": 3000000,
   "CIIU_aportante": "8412",
   "regimen": "",
   "tipo_contrato": "",
   "fecha_ingreso": "",
   "tipo_cotizante_persona_natural": 1,
   "tiene_novedad_retiro_actualmente": false,
   "tiene_novedad_ingreso_actualmente": false,
   "resultado_pagos": [
    {
     "ingresos": 3000000,
     "total_ingreso": 3000000,
     "ingreso_neto": 3000000,
     "realizo_pago": true,
     "retefuente": 0,
     "indemnizacion": 0,
     "bonificaciones": 0,
     "deducciones_ley": 345000,
     "otras_deducciones": 0,
     "ano_periodo_validado": 2026,
     "mes_periodo_validado": 11
    },
    {
     "ingresos": 3000000,
     "total_ingreso": 3000000,
     "ingreso_neto": 3000000,
     "realizo_pago": true,
     "retefuente": 0,
     "indemnizacion": 0,
     "bonificaciones": 0,
     "deducciones_ley": 345000,
     "otras_deducciones": 0,
     "ano_periodo_validado": 2026,
     "mes_periodo_validado": 10
    }
   ]
  }
 ]
}
```

## Experian y Mareigua reales: el conmutador

Para que una cédula salga a Experian o Mareigua **de verdad** hay un conmutador en el backend de qa (por cédula y
central, con vencimiento). Se maneja por consola del backend, así que **te lo prendemos nosotros**: las 4 personas del
lote que te pasamos por el llavero ya tienen Experian y Mareigua en real **hasta mañana 2026-12-02 a las 9:25**. Si
necesitás otra cédula en real, o que una central falle a propósito, pedíselo a Pikachu.

- **Ingreso**: los cupos de tarjeta del UAT de Datacrédito son enormes y dejan sin cupo a un ingreso normal (la
  capacidad sale negativa). Para llegar a 11, dictale a Ágil Data un ingreso alto (30.000.000) a esa cédula.
- Para ver a Mareigua real fallar: dictá Ágil Data «sin información» a esa cédula; Mareigua se consulta, da 400 y la
  solicitud sigue por TusDatos y Quanto (y Finandina rechaza por ingreso no verificado).

## Qué mirar en cada corrida

- `user_requests.user_request_status_id` (11 = autorizada) y `user_request_policy_decisions` (etapa, resultado,
  perfil, cupo y el motivo del rechazo).
- `risk_central_user_data` del usuario: qué central contestó, con qué `credential_id` (Experian: 15 = Finandina) y el
  puntaje.
- En Loki, por la solicitud: `Experian: using the account of a lender of the branch`, `Llamada saliente` (host y
  estado), `Risk central override applied`.
