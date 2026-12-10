# Experian en qa: cómo dictarle al mock lo que querés que conteste

Para pruebas que dependen de lo que trae el buró (puntaje, deudas, tarjetas, Quanto) usá el mock, no Experian real.
El mock es el mismo lambda de Ágil Data y Mareigua, con la clave `experian_<cédula>`.

## 1. Pedile al mock el reporte de esa cédula

El reporte pesa ~250 KB: no se arma a mano, se pide el que el mock ya devuelve y se modifica.

```bash
LAMBDA=https://9b6r8ticg0.execute-api.us-east-2.amazonaws.com/development
DOC=<cédula>
curl -s -X POST "$LAMBDA/experian/cs/credit-history/v1/hdcplus" \
  -H 'Content-Type: application/json' \
  -d "{\"identifyingUser\":{\"person\":{\"personId\":{\"personIdNumber\":\"$DOC\"}}}}" > reporte.json
```

Lo que importa está dentro de `ReportHDCplus`.

## 2. Cambiá lo que necesita la prueba

| para probar… | qué cambiar en `ReportHDCplus` |
|---|---|
| **el puntaje** (regla ≥ 646, el perfil) | `models[0].scoreValue`. Si el reporte trae el modelo Advance 1.1 (`Z0`), Finandina elige el perfil con ése: cambialo también |
| **sin deudas** (capacidad limpia: A5) | `liabilities = []`, `creditCard = []` y `savings = []`. De esas tres listas salen las cuotas de la Tabla 3 que se restan del ingreso |
| **una deuda puntual** | dejá un solo elemento en `liabilities` o `creditCard` y ajustá su cuota y su saldo |
| **consultas, moras y negativos** | `agregatedInfo.overview.principals`: `consultedLast6Months`, `currentNegativeCredits`, `negativeHistoricalLast12Months` |
| **antigüedad en el sector** | `agregatedInfo.overview.principals.maturationSince` (una fecha) |
| **Quanto** (el ingreso que estima Experian) | en `productValueList[0]`, los elementos con `productCode` 62: el valor va en miles de pesos. Sólo cuenta si Ágil Data y Mareigua no traen ingreso, y para Finandina no vale como ingreso verificado |

Ejemplo para la A5 (sin deudas):

```bash
jq '.ReportHDCplus.liabilities = [] | .ReportHDCplus.creditCard = [] | .ReportHDCplus.savings = []' reporte.json > reporte-sin-deudas.json
```

## 3. Dictalo y comprobá

```bash
for i in 1 2 3 4 5 6; do
  curl -s -X POST "$LAMBDA/mockoon-admin/global-vars" \
    -H 'Content-Type: application/json' -H 'Authorization: Bearer mock-admin' \
    -d "{\"key\":\"experian_$DOC\",\"value\":$(jq -c . reporte-sin-deudas.json | jq -Rs .)}" > /dev/null
done
# Que todas las lecturas devuelvan lo tuyo (acá, sin tarjetas):
for i in 1 2 3 4; do
  curl -s -X POST "$LAMBDA/experian/cs/credit-history/v1/hdcplus" -H 'Content-Type: application/json' \
    -d "{\"identifyingUser\":{\"person\":{\"personId\":{\"personIdNumber\":\"$DOC\"}}}}" | jq '.ReportHDCplus.creditCard | length'
done
```

Igual que con Ágil Data:
- **Dictalo justo antes del «Siguiente» de datos personales.** El lambda corre en varios contenedores y olvida lo
  dictado en minutos.
- **El mismo reporte lo sirven Acierta y Acierta+Quanto.**
- **Comprobá que salió del mock:** en la decisión de Finandina (`user_request_policy_decisions`), `obligations` y
  `capacity` muestran lo que leyó. Si ves las deudas de antes, el dictado no llegó a tiempo.
