# Paso a paso: preparar un caso de centrales en qa sin depender de Pikachu

Para Duncan y sus agentes (2026-12-14). Lo que cada central contesta y los formatos completos están en
`duncan-mock-y-centrales.md`; acá van los pasos en orden y las consultas listas para copiar. Todo es **qa**: la base
compartida `inertia-development` (la misma de dev y staging) y el backend de qa.

## 0 · Las variables de trabajo

```bash
L=https://9b6r8ticg0.execute-api.us-east-2.amazonaws.com/development   # el mock de centrales (lambda)
DOC=1054000999                                                         # una cédula NUEVA por caso
NAME='JUAN CARLOS PEREZ GOMEZ'                                         # el mismo que vas a escribir en el formulario
```

## 1 · Comprobar que la cédula esté libre (base, sólo lectura)

```sql
SELECT u.id, u.document_number, u.created_at
FROM users u
WHERE u.document_number = '1054000999';
```

Sin filas: la cédula está libre. Con una fila, **usá otra**: el backend reusa el cliente y no vuelve a consultar las
centrales, así que nada de lo que dictes se va a ver.

## 2 · Dictarle al mock lo que cada central tiene que contestar

Por cada central que el caso necesite (Ágil Data, Mareigua, Experian):

```bash
for i in 1 2 3 4 5 6; do                        # 6 veces: el lambda tiene varios contenedores
  curl -s -X POST "$L/mockoon-admin/global-vars" \
    -H 'Content-Type: application/json' -H 'Authorization: Bearer mock-admin' \
    -d "{\"key\":\"agildata_$DOC\",\"value\":$(jq -Rs . < agildata.json)}" > /dev/null
done
```

Y verificar con 12 lecturas, mirando un campo que sólo tenga lo tuyo (nunca el nombre):

```bash
for i in $(seq 12); do
  curl -s "$L/agildata/agildata-services/rest/afiliado/historicoDetalladoEmpleo/CC/$DOC" \
    | jq -r '[.respuesta.detalladoEmpleos[0].nombreEmpleador, .respuesta.detalladoEmpleos[0].pagos[0].ibc] | @tsv'
done                                             # las 12 líneas tienen que ser iguales a lo dictado
```

| central | clave | lectura para verificar | campo a mirar |
|---|---|---|---|
| Ágil Data | `agildata_$DOC` | `GET $L/agildata/agildata-services/rest/afiliado/historicoDetalladoEmpleo/CC/$DOC` | `nombreEmpleador` y `ibc` |
| Mareigua | `mareigua_$DOC` | `POST $L/mareigua/consultas` con `{"NumeroEmpleado_id":"$DOC"}` | `aportantes[0].media_ingresos` |
| Experian | `experian_$DOC` | `POST $L/experian/cs/credit-history/v1/hdcplus` con `{"identifyingUser":{"person":{"personId":{"personIdNumber":"$DOC"}}}}` | `ReportHDCplus.models[0].scoreValue` y las cuotas |

Lo dictado **no se puede borrar** (el lambda no acepta DELETE): por eso una cédula nueva por caso.

## 3 · Prender una central en falla o en real (base, escribe)

El backend de qa mira la tabla `risk_central_overrides` antes de cada consulta. Una fila vigente para esa cédula y
central manda; sin fila, contesta el mock. Se necesita usuario con escritura en la base de qa.

⚠ **La hora**: la base está en UTC, pero `expires_at` se guarda y se compara en la hora de Bogotá (la de la app). Por
eso las consultas usan `CONVERT_TZ(NOW(), '+00:00', '-05:00')`. Con `NOW()` solo, la fila nace vencida.

```sql
-- prender: agildata en fail para la cédula, por 2 horas (central: agildata | mareigua | tusdatos | experian;
-- modo: fail | real). ⚠ real hace la consulta de verdad y se cobra: sólo con el visto bueno de Miguel.
INSERT INTO risk_central_overrides (scope, document_number, central, mode, requested_by, expires_at, created_at, updated_at)
VALUES ('qa', '1054000999', 'agildata', 'fail', 'duncan',
        CONVERT_TZ(NOW(), '+00:00', '-05:00') + INTERVAL 120 MINUTE,
        CONVERT_TZ(NOW(), '+00:00', '-05:00'), CONVERT_TZ(NOW(), '+00:00', '-05:00'))
ON DUPLICATE KEY UPDATE mode = VALUES(mode), requested_by = VALUES(requested_by),
        expires_at = VALUES(expires_at), updated_at = VALUES(updated_at);
```

- `scope` va siempre en `'qa'`: así lo ve sólo el backend de qa (dev y staging comparten la base pero no lo leen).
- `document_number`: sólo dígitos (y letras si es PEP o PPT), sin puntos ni espacios.
- Una fila por central: para apagar tres centrales, tres `INSERT`.
- Como mucho 24 horas.

Probado el 2026-12-14 en qa con la cédula 1054000999: el `INSERT` dejó la fila vigente, el backend de qa la leyó como
`agildata` en `fail`, y el `DELETE` la borró.

Ver lo prendido (sólo lectura):

```sql
SELECT document_number, central, mode, expires_at,
       expires_at > CONVERT_TZ(NOW(), '+00:00', '-05:00') AS vigente
FROM risk_central_overrides
WHERE scope = 'qa' AND document_number = '1054000999';
```

Apagar al terminar (vuelve al mock):

```sql
DELETE FROM risk_central_overrides WHERE scope = 'qa' AND document_number = '1054000999';                         -- todas
DELETE FROM risk_central_overrides WHERE scope = 'qa' AND document_number = '1054000999' AND central = 'agildata';  -- una
```

Si no tenés escritura en la base, la otra puerta es la API del backoffice (`duncan-mock-y-centrales.md`, parte 2) o
pedírselo a Pikachu en #finandina con la cédula, la central y el modo.

## 4 · Correr el caso

`https://originaciones-qa.dev.creditop.com/self-service/c0fca632/solicitar?amount=<monto>`, con la cédula y el nombre
de arriba y un celular cualquiera que empiece por 3. El código de verificación sale en Slack, en #qa-messages. **Sin
paso 0**, salvo la identidad: sembrar buró o ingreso pisa lo dictado y cambia el caso.

## 5 · Comprobar qué vio el backend (base, sólo lectura)

Probadas el 2026-12-14 con la cédula 1054000230 (A5: aprobada en Riesgo Y, con tope por ingreso).

```sql
-- lo que guardó de cada central para el cliente
SELECT rc.name, d.score, d.created_at
FROM risk_central_user_data d
JOIN risk_centrals rc ON rc.id = d.risk_central_id
JOIN users u ON u.id = d.user_id
WHERE u.document_number = '1054000999'
ORDER BY d.id;

-- lo que dedujo: ocupación, continuidad e ingreso (de Ágil Data o de Mareigua)
SELECT s.agildata, s.mareigua
FROM user_summaries s JOIN users u ON u.id = s.user_id
WHERE u.document_number = '1054000999';

-- la decisión de Finandina: desenlace, perfil, ingreso, topes, deudas y por qué rechazó
SELECT d.user_request_id,
       JSON_EXTRACT(d.decision, '$.outcome')        AS desenlace,
       JSON_EXTRACT(d.decision, '$.profile.name')   AS perfil,
       JSON_EXTRACT(d.decision, '$.income')         AS ingreso,
       JSON_EXTRACT(d.decision, '$.score')          AS puntaje,
       JSON_EXTRACT(d.decision, '$.caps')           AS topes,
       JSON_EXTRACT(d.decision, '$.binding_cap')    AS tope_que_manda,
       JSON_EXTRACT(d.decision, '$.obligations')    AS deudas,
       JSON_EXTRACT(d.decision, '$.rejection')      AS rechazo
FROM user_request_policy_decisions d
JOIN user_requests ur ON ur.id = d.user_request_id
JOIN users u ON u.id = ur.user_id
WHERE u.document_number = '1054000999'
ORDER BY d.id DESC
LIMIT 1;
```

Cómo leer lo que sale:

- **Experian con un `score` distinto al que dictaste** (por ejemplo 826): el dictado no llegó. Volvé al paso 2.
- **`user_summaries.agildata` con `employed: false` y la continuidad en `false`**: el último periodo de Ágil Data tiene
  más de dos meses de atraso. Corré los periodos al mes anterior.
- **`tope_que_manda = "without_experience"`** (5.000.000): el Experian no trae deudas; Finandina lo trata como cliente
  sin experiencia crediticia.
- **`desenlace = "rejected"`**: `rechazo` dice qué regla, con lo que exige y lo que encontró.

## 6 · Al terminar

1. El `DELETE` del paso 3 para cada cédula que prendiste (o dejá que venza: 2 horas).
2. Lo dictado al mock no se borra: no reuses esas cédulas para otro caso.
