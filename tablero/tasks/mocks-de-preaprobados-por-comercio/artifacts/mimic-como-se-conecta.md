# mimic-service: cómo lo usan los backends

**Qué es:** un solo servicio de mocks para todos los ambientes de prueba (qa, dev, lab, staging). Contesta como las centrales (Experian, Ágil Data, Mareigua, TusDatos), la identidad (ADO, Jumio/CrossCore, Evidente, OTP) y las entidades de preaprobados (Credifamilia, Welli, Meddipay, Prami, Bancolombia…). No va a producción.

**Dónde:** `https://mimic.creditop.com`, en `internal-tools`. Sólo responde a la VPN y a la salida de development. Sin login.

**Cómo se separa cada ambiente:** por el primer segmento de la ruta, no por instancia:

```
https://mimic.creditop.com/qa/experian/...
https://mimic.creditop.com/dev/agildata/...
```

**Cómo se apunta un backend a mimic:** cambiando sus variables de entorno, nada más. Las de cada ambiente salen armadas de:

```
GET https://mimic.creditop.com/api/spaces/qa
```

- **legacy-backend:** 18 variables (`EXPERIAN_HOST`, `AGILDATA_HOST`, `ADO_HOST`, `OTP_SERVICE_HOST`, `MEDDIPAY_HOST`…).
- **pre-approvals-service:** la URL de cada entidad (`lending_products.<entidad>.api_url`, `auth_url`…). Los prefijos de Bancolombia se quedan como en sandbox.

**Volver al proveedor real (o al lambda):** restaurar la variable. No hay otro switch.

**Casos distintos al feliz:** se dictan por cédula desde la UI de `https://mimic.creditop.com` (vencen en 24 horas). Sin dictado, contesta el caso feliz.
