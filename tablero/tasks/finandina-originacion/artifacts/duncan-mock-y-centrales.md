# El mock de centrales en qa: dictarle respuestas y prender o apagar cada central

Guía para Duncan y sus agentes (2026-12-14). En qa, las centrales de riesgo (Ágil Data, Mareigua, TusDatos y Experian) no
consultan al proveedor: contesta un mock, y se le puede dictar qué contestar para cada cédula. Aparte, el backend de qa
puede hacer que una central falle o vaya al proveedor real, también por cédula. Son dos herramientas distintas:

| quiero… | con qué |
|---|---|
| que la central conteste ALGO concreto (un ingreso, un puntaje, una deuda, «sin información») | **el mock**: se le dicta la respuesta (parte 1) |
| que la central **falle** (caída, error) | **el conmutador** del backend, modo `fail` (parte 2) |
| que la central consulte al **proveedor real** | **el conmutador**, modo `real` (parte 2). ⚠ Se cobra: sólo con el visto bueno de Miguel |
| volver a lo normal | otra cédula para el mock (lo dictado no se borra) y el conmutador en `mock` (parte 2) |

Antes de todo: **una cédula nueva por caso.** El backend guarda lo que contestó cada central y, si la cédula ya tiene
cliente, no vuelve a consultar: un dictado nuevo sobre una cédula vieja no se ve. `bin/pg client state` o el chat con
Pikachu dicen si una cédula está libre.

## Parte 1 · El mock: dictarle la respuesta

El mock es un Mockoon en un lambda, en `https://9b6r8ticg0.execute-api.us-east-2.amazonaws.com/development` (abajo,
`$L`). Se le dicta por cédula con un POST:

```bash
L=https://9b6r8ticg0.execute-api.us-east-2.amazonaws.com/development
curl -s -X POST "$L/mockoon-admin/global-vars" \
  -H 'Content-Type: application/json' -H 'Authorization: Bearer mock-admin' \
  -d "{\"key\":\"<central>_<CEDULA>\",\"value\":$(jq -Rs . < respuesta.json)}"
```

- **La clave** es `agildata_<cédula>`, `mareigua_<cédula>`, `experian_<cédula>` o `tusdatos_<cédula>`.
- **El valor** es el JSON de la respuesta **como texto** (de ahí el `jq -Rs .`). El mock no lo valida: un JSON roto se
  ve después como «respuesta inválida del proveedor».
- `Bearer mock-admin` es un token fijo y público del mock, no un secreto.
- **Lo dictado no se puede borrar**: el lambda no acepta DELETE (contesta 404, probado el 2026-12-14). Queda hasta que
  el contenedor se recicla. Para volver al default, usá otra cédula; para cambiarlo, dictá encima.

### ⚠ Las tres trampas que ya costaron casos el 2026-12-14

1. **El lambda corre en varios contenedores** y cada uno guarda lo dictado en su memoria. Un POST llega a uno solo:
   **mandá el mismo POST 6 veces** y después **leé 12 veces** (lecturas abajo). Si alguna lectura no devuelve lo tuyo,
   repetí. Lo dictado dura mientras viva el contenedor: dictá justo antes de usarlo.
2. **Verificá por un campo que sólo tenga lo tuyo**, nunca por el nombre. El default del mock devuelve el nombre que se
   le pide, con pagos viejos y un empleador distinto en cada lectura. Mirá el `ibc` y el `nombreEmpleador` (Ágil Data),
   `media_ingresos` (Mareigua) o `scoreValue` y las cuotas (Experian).
3. **El nombre dictado tiene que ser exactamente el que se escribe en el formulario**: la validación de identidad los
   compara.

### Cómo se lee cada central (para verificar)

| central | lectura |
|---|---|
| Ágil Data | `curl -s "$L/agildata/agildata-services/rest/afiliado/historicoDetalladoEmpleo/CC/<CEDULA>"` |
| Mareigua | `curl -s -X POST "$L/mareigua/consultas" -H 'Content-Type: application/json' -d '{"NumeroEmpleado_id":"<CEDULA>"}'` |
| Experian | `curl -s -X POST "$L/experian/cs/credit-history/v1/hdcplus" -H 'Content-Type: application/json' -d '{"identifyingUser":{"person":{"personId":{"personIdNumber":"<CEDULA>"}}}}'` |

### Qué dictar en cada central

**Ágil Data** (de ahí salen el ingreso, la ocupación y la continuidad):

- Con ingreso: la respuesta de ejemplo de `duncan-finandina-qa.md` (`codRespuesta: "01"`), cambiando cédula, nombre,
  `ibc` (el ingreso) y los pagos. **Los periodos van del mes anterior hacia atrás, con fechas de pago ya pasadas**: si el
  último periodo tiene más de dos meses de atraso, la persona cuenta como desempleada y la continuidad queda en 0.
  Con 8 periodos la continuidad da 6 meses.
- Independiente: `nombreEmpleador` igual al nombre de la persona.
- Pensionado: la misma respuesta con `codRespuesta: "21"`.
- Sin información: `{"usuario":null,"respuesta":null,"codRespuesta":"02","observaciones":"No se encontró información del afiliado."}`.
- La edad sale de `respuesta.datosBasicos.edad`.

**Mareigua** (se usa si Ágil Data no trae ingreso):

- La forma está en `duncan-finandina-qa.md`. Obligatorios: `fecha` (sin ella el backend descarta la respuesta entera),
  `respuesta_id: 4`, los cuatro campos de nombre iguales a lo tecleado, y en cada aportante
  `tipo_cotizante_persona_natural` (1 Empleado, 2 Independiente, 3 Pensionado), `tiene_novedad_retiro_actualmente: false`
  y en cada pago `ano_periodo_validado` y `mes_periodo_validado`, del mes anterior hacia atrás. Si falta alguno, queda
  «Desempleado» y Finandina rechaza por ocupación.
- El ingreso es `media_ingresos` y los `ingresos` de cada pago.
- Sin información: `respuesta_id: 2` y `aportantes: []`.

**Experian** (el puntaje y las deudas; de ahí salen el perfil de riesgo y la capacidad de pago):

- **El default cambió desde noviembre**: hoy contesta puntaje 826 con una tarjeta de Tuya de 429.000 al mes y una deuda
  con el Fondo Nacional del Ahorro de 305.000. Con ingresos bajos, esas cuotas dejan sin capacidad.
- Para dictarlo: leé el default de esa cédula con la lectura de arriba, cambiá lo que el caso pide y dictá el JSON
  entero con la clave `experian_<cédula>`.
  - Puntaje: `ReportHDCplus.models[0].scoreValue`.
  - Cuota de una deuda: `ReportHDCplus.creditCard[i].values[0].valueMonthlyPayment` (tarjetas) o
    `ReportHDCplus.liabilities[i].values[0].valueMonthlyPayment` (créditos). Tuya es `creditCard[1]`; el Fondo,
    `liabilities[1]`. En 0 deja de contar.
- Un reporte sin ninguna deuda hace que Finandina lo trate como cliente **sin experiencia crediticia**: tope de
  5.000.000.

### Un ejemplo completo: dictar y verificar Experian con puntaje 700 y sin la cuota de Tuya

```python
import json, urllib.request
L = "https://9b6r8ticg0.execute-api.us-east-2.amazonaws.com/development"
doc = "1054000999"
def call(path, body=None, method="POST", headers=None):
    req = urllib.request.Request(L + path, data=None if body is None else json.dumps(body).encode(), method=method,
                                 headers={"Content-Type": "application/json", **(headers or {})})
    return json.load(urllib.request.urlopen(req, timeout=30))
ask = {"identifyingUser": {"person": {"personId": {"personIdNumber": doc}}}}
rep = call("/experian/cs/credit-history/v1/hdcplus", ask)        # el default de esa cédula
rep["ReportHDCplus"]["models"][0]["scoreValue"] = 700
rep["ReportHDCplus"]["creditCard"][1]["values"][0]["valueMonthlyPayment"] = 0
for _ in range(6):                                                   # a todos los contenedores
    call("/mockoon-admin/global-vars", {"key": f"experian_{doc}", "value": json.dumps(rep)},
         headers={"Authorization": "Bearer mock-admin"})
ok = sum(str(call("/experian/cs/credit-history/v1/hdcplus", ask)["ReportHDCplus"]["models"][0]["scoreValue"]) == "700"
         for _ in range(12))
print(f"{ok}/12 lecturas con puntaje 700")                          # tiene que dar 12/12
```

## Parte 2 · El conmutador: que una central falle o consulte de verdad

Lo decide el backend de qa, **por cédula y por central**: no afecta a ninguna otra cédula ni a otro ambiente (dev y
staging no lo ven). Cuando está prendido, lo dictado al mock se ignora para esa central.

| modo | qué hace |
|---|---|
| `fail` | la próxima consulta de esa central falla, como si el proveedor estuviera caído |
| `real` | la consulta va al proveedor de verdad. ⚠ **Se cobra**: sólo con el visto bueno de Miguel, y con datos de una persona real (con datos inventados el proveedor contesta su error) |
| `mock` | vuelve a contestar el mock (es lo mismo que borrar el pedido) |

**Vence solo a los 120 minutos** (se puede pedir hasta 1.440 con `ttl_minutes`).

Se maneja por la API del backoffice de qa, con una sesión de staff (`Authorization: Bearer <token de staff de qa>`):

```text
GET    /api/backoffice/risk-central-overrides?document=<CEDULA>          lo prendido para esa cédula
POST   /api/backoffice/risk-central-overrides                            prender
       {"document":"<CEDULA>","central":"agildata|mareigua|tusdatos|experian","mode":"fail|real|mock","ttl_minutes":120}
DELETE /api/backoffice/risk-central-overrides?document=<CEDULA>&central=<central>   apagar (sin central, todas)
```

- **Comprobado el 2026-12-14**: la ruta existe en el backend de qa y sin sesión contesta 401. **No está probada con una
  sesión de staff desde fuera**: si con tu sesión contesta 403 o 404, el gateway no la deja pasar. En ese caso, pedíselo
  a Pikachu en #finandina con la cédula, la central y el modo, y lo prende en un minuto.
- Después de prender, comprobá con el GET que quedó; y al terminar el caso, apagalo con el DELETE.

## Los casos de centrales caídas, armados

| caso | cédula nueva con… | qué se espera |
|---|---|---|
| E1 · Ágil Data caída | `agildata` en `fail` · Mareigua dictado con ingreso · Experian dictado sin la cuota de Tuya | toma el ingreso de Mareigua y aprueba |
| E2 · Experian caído | `experian` en `fail` · Ágil Data dictado con ingreso | el flujo sigue y Finandina rechaza por Datacrédito sin dato |
| E4 · todo caído | `agildata`, `mareigua` y `tusdatos` en `fail` | la identidad queda con lo tecleado y Finandina rechaza por ingreso no verificado |
