---
id: 144
title: "Conmutador de centrales: mock, real o falla por cédula"
stage: evaluation
created: "2026-11-27T11:28:57-05:00"
knowledge: [lender-credential-sources, kyc-pipeline, kyc-path-and-experian-trigger]
jira: []
jira_title: ""
ramas: legacy-backend:conmutador-centrales
---

## Pendientes

- [ ] Armar la vista del estado de las centrales por ambiente (Parte 1); termina cuando el panel del harness muestra, para
  local, dev, qa y staging y para Ágil Data, Mareigua, TusDatos y Experian: quién contesta hoy (lambda, real o
  fixture), las caídas al fixture de las últimas 24 h, la última consulta y la cuenta con la que consulta cada entidad,
  y Probeta avisa en «Cascada» si el ambiente viene cayendo al fixture.
- [ ] Confirmar quién decide encender el conmutador en qa y quién configura los hosts reales; termina con el nombre y
  la respuesta anotados en la pila.
  Depende de: Miguel — a quién se le pregunta (infraestructura y quien lleva las centrales).
- [ ] Confirmar con Finandina si tiene credenciales del Experian REST (Acierta, OAuth): las que entregó son del HC2
  (SOAP), que el backend no habla; termina con la respuesta en la pila.
  Depende de: Finandina — credenciales de Experian REST de prueba.
- [x] Decidir el diseño que falta antes de codificar — decidido y escrito en «Cómo se ataca» (2026-11-27).
- [x] Implementar el override por cédula y central en legacy-backend (Parte 2), en una rama y sin publicar — rama
  `conmutador-centrales` (desde `qa`), commit local 5be16f9c6; en local, por Action: `fail` corta sin HTTP ni
  fixture en las cuatro, `real` va al host real sólo con la cédula en la lista y sin pedido va al mock (bloque del
  2026-11-27).
- [x] Recorrer en local el onboarding entero con Ágil Data «sin información» y Mareigua en `fail` — solicitud 468464:
  Mareigua no guardó fila, el onboarding pasó a TusDatos y llegó al listado (estado 9); bloque del 2026-11-27.
- [x] Pasar la rama por Goldfish (`make goldfish-check`) antes de armar el PR — 4 para atender: el `fail`-safe sin la
  tabla (arreglado, a4e61045d) y tres de la descripción (corregida en `artifacts/pr-legacy-conmutador-centrales.md`).
- [x] Publicar el PR a `qa` con esa descripción: [#2142](https://github.com/Creditop-SAS/legacy-backend/pull/2142), abierto el 2026-11-27.
- [ ] Agregar las tres rutas al gateway de la API (`open-api.yaml`, repo infrastructure): sin eso, desde fuera del
  backend no se llega a ellas en qa.
  Depende de: infraestructura — el cambio en el gateway.
- [x] Llevar la rama a qa y migrar: mergeada y desplegada el 2026-11-27, migración corrida en qa con `--path`; la cascada sigue igual (solicitud 505349 llega al listado con Finandina).
- [x] Encender `RISK_CENTRAL_OVERRIDES_SCOPE=qa` en el servicio de qa: clave agregada al secreto del servicio y redesplegado (tarea `:259`) el 2026-11-27; Loki de qa mostró «Risk central override applied» con la solicitud 505350.
- [x] Publicar el PR a `qa` de `conmutador-centrales-real-host` (`<CENTRAL>_REAL_HOST`): [#2144](https://github.com/Creditop-SAS/legacy-backend/pull/2144), abierto el 2026-11-27 tras Goldfish (5 para atender, corregidos).
- [ ] Poner en el secreto de qa `AGILDATA_REAL_HOST` y `MAREIGUA_REAL_HOST` con el host de cada proveedor y redesplegar; termina con un `real` de Ágil Data y de Mareigua en qa que la Cascada muestre contestado por el proveedor.
  Depende de: Miguel — el host real de Ágil Data (no está en ningún .env local) y confirmar que su usuario, clave y certificado en qa son los del proveedor.
- [ ] Experian real en qa: además de `EXPERIAN_REAL_HOST`, una cuenta REST (OAuth) de prueba; la de Finandina es del HC2 SOAP.
  Depende de: Finandina / Experian — credenciales REST de prueba.
- [ ] Al taguear a producción: migración a mano (Oscar o Laura) y `bin/sentinel deploy legacy-backend` sobre ese despliegue.
- [x] Llevar el conmutador a Probeta: en local la bolita pasa por responde, sin información, falla y real (real sólo con cédula permitida); probado con la solicitud 468466. En qa se suma solo cuando el servicio tenga la variable y haya token de staff.
- [x] Publicar el PR a `qa` de la rama `conmutador-centrales-real` (`real` para cualquier cédula, sin `RISK_CENTRAL_OVERRIDES_REAL_DOCUMENTS`), con la descripción de `artifacts/pr-legacy-conmutador-real.md`: [#2143](https://github.com/Creditop-SAS/legacy-backend/pull/2143), abierto el 2026-11-27 tras Goldfish (3 para atender, corregidos).

## Objetivo

Que una prueba fuera de producción pueda elegir, por cédula y por central, si contesta el mock (con lo que se le dicte),
el proveedor real o una falla de verdad, sin cambiar las variables de entorno del ambiente ni afectar a quien prueba al
lado; y que se pueda ver, por ambiente, quién está contestando cada central y si está sana.

Hoy no se puede: mock o real lo decide el ambiente entero, y una falla dictada al mock no falla (el backend sigue con un
fixture sin avisar). Para Finandina, eso deja sin probar sus cuentas propias de Mareigua y Experian contra el real.

## Dónde se toca

**legacy-backend** (`main` 76c8e4660, 2026-11-26):

- La decisión mock o real, una por central: `$useLambdaMock = ! $bypassMocks && ! $useMock && filled($mockHost) &&
  ! app()->isProduction()` en `app/Actions/RiskCentrals/Agildata.php:80`, `Mareigua.php:106`, `Tusdatos.php:155` y
  `Experian.php:516`. Con el lambda configurado y fuera de producción, consulta el lambda; si no, el proveedor real.
- La caída silenciosa: si el lambda contesta un error, cada Action lo atrapa y sigue con el fixture local
  (`risk_central.source = fixture_fallback` en el log). Por eso un 500 dictado no falla.
- `$bypassMocks` ya existe y hace «real aunque no sea producción», pero sólo lo pasa en `true`
  `Modules/Identity/App/Services/IdentityCentralRebuildService.php` (≈L416), una herramienta de reconstrucción
  marcada como temporal. El onboarding nunca lo activa.
- `mock_rules` (setting `MOBA1002`): con `status: error` hace fallar a las cuatro centrales para TODOS; con `enable` y
  un celular, fixture para ese celular. Es global: no sirve en la base compartida.
- La cascada del ingreso: `Modules/Onboarding/App/Services/OnboardingService.php` (≈L79 y ≈L476): Mareigua sólo se
  consulta si Ágil Data no es concluyente, y si contesta, su nombre reemplaza al de la persona; con errores de Ágil
  Data se va a TusDatos.
- La cuenta por entidad: `RiskCentralCredential::forBranchLenders` (`app/Models/RiskCentralCredential.php:144`), usada
  por Mareigua (`getCredentials`) y Experian (en la consulta del onboarding, sin entidad pedida). En qa, la 149 tiene
  Mareigua (credencial 14) y Experian Acierta (credencial 15); en prod, ninguna (medido el 2026-11-27).

**Qué caminos pasan por esas Actions** (medido el 2026-11-27):

- La cascada vieja del onboarding (`OnboardingService`), sí. Los comercios del pipeline de KYC (`kyc_pipeline_allieds`,
  en qa `{"allieds":[91, 196, 237]}`) consultan por customer-profiling-service y risk-service, no por estas Actions:
  el conmutador no los alcanza. El comercio de Finandina (368) no está en el pipeline, y la 505346 dejó en Loki
  «Agildata: calling lambda mock host» desde legacy-backend: va por la cascada vieja.
- El refresco de identidad del OTP (`Modules/RiskV2/App/Services/RefreshIdentityBurosService.php`) consulta Ágil Data,
  Mareigua y TusDatos con sus propios clientes de RiskV2 (`AgildataClientInterface`…), no con las Actions: si hace
  falta conmutarlo, es otro punto.

**legacy-application** tiene sus propias Actions de centrales (`app/Actions/RiskCentrals/Agildata.php`,
`Mareigua.php`) sin el host del lambda: no entra (ver «Lo que NO entra»).

**El lambda de mocks** (`risk-services-mockery-lambda`, `main` 71a0504): todas sus rutas contestan 200; lo dictado
reemplaza el cuerpo por cédula (`agildata_<cédula>`, `mareigua_<cédula>`…). No hace falta tocarlo si la falla la
decide el backend.

**my-tools**: el panel del harness (`harness/panel/server.ts`, `/api/ext/*`), `harness/pkg/cascade.ts` (ya lee quién
contestó por Loki para una solicitud) y la extensión Probeta (`harness/extension/`).

## Cómo se ataca

**Parte 1 · El estado (sólo lectura, en my-tools).** Una vista en el panel del harness, por ambiente y central:

- quién contesta: la última marca `risk_central.source` en Loki (`lambda`, `real`, `fixture`, `fixture_fallback`);
- si está sana: el conteo de esas marcas en 24 h, con las caídas al fixture aparte;
- la última consulta: `risk_central_user_data` (hora y solicitud);
- con qué cuenta consulta cada entidad: `risk_central_credentials` por entidad;
- si el lambda contesta: una sonda a su `/health`.

**Parte 2 · El conmutador (legacy-backend).** Lo decidido (2026-11-27), en la rama `conmutador-centrales`:

- **Dónde vive:** la tabla `risk_central_overrides` (cédula, central, modo, quién lo pidió, vencimiento) con un
  `scope` que es el ambiente que lo pidió (`RISK_CENTRAL_OVERRIDES_SCOPE`). Dev, qa y staging comparten la base: el
  `scope` hace que un pedido de qa no alcance a los otros. Sin la variable, apagado; en producción, siempre apagado.
- **Vencimiento:** 2 horas por defecto, 24 como mucho.
- **`real` para cualquier cédula** (decisión de Miguel, 2026-11-27): se prueba con datos propios, o con datos inventados
  para ver qué hace el flujo cuando el proveedor no devuelve nada útil. La lista `RISK_CENTRAL_OVERRIDES_REAL_DOCUMENTS`
  del primer PR sale en el segundo. El riesgo aceptado: quien pueda pedir el conmutador fuera de producción puede mandar
  cualquier cédula al proveedor real, que se paga; cada pedido queda en el log con quién lo pidió.
- **Qué hace `fail`:** Ágil Data, Mareigua y TusDatos devuelven su respuesta de proveedor caído (`status: error`,
  503; TusDatos CC, `code 0` «No se pudo conectar»), sin las alertas por correo de una caída real; Experian lanza
  `ConnectionException`, como su HTTP caído, que `creditScore` propaga. Por dónde sigue la cascada es lo del onboarding
  ante ese error (pendiente de recorrerlo entero).
- **Precedencia:** el pedido se mira después de reusar lo guardado del último mes (como pasaría con un proveedor caído
  de verdad: un reporte vigente se reusa) y antes de `mock_rules` y del host del lambda: un pedido gana sobre los dos.
- **La API:** `GET`, `POST` y `DELETE` `/api/backoffice/risk-central-overrides`, con `cognito.token:staff` y
  `ResolveBackofficeActor` (quién lo pidió es el correo del actor). Con el conmutador apagado contesta 404. En local,
  sin token, el comando `risk-centrals:override`.
- **El log:** cada pedido aplicado deja «Risk central override applied» con `risk_central.override`,
  `risk_central.name` y `risk_central.override_requested_by`.

El plan original:

1. Un override por cédula y central con vencimiento: `mock` (lo de hoy), `real` (va al proveedor) o `fail` (la central
   falla de verdad: la Action devuelve el error que devolvería el proveedor caído, sin caer al fixture).
2. Un solo punto de decisión que las cuatro Actions consultan antes de `$useLambdaMock`. `real` reutiliza el camino de
   `$bypassMocks`; `fail` corta antes de llamar.
3. Una API de backoffice con token de staff: `POST`, `GET` y `DELETE` sobre `/api/backoffice/risk-centrals/overrides`.
4. Las guardas:
   - nunca en producción (`app()->isProduction()`), y además apagado salvo una variable de entorno explícita;
   - `real` para cualquier cédula (se usa con datos propios; la lista de cédulas del primer PR salió);
   - cada consulta con override deja una línea en el log con la central, el modo y quién lo pidió;
   - el override vence solo (horas, no días).
5. Pruebas de la Action con cada modo, con ruta explícita (nunca la suite entera).

**Parte 3 · Probeta.** El clic de la bolita de «Cascada» suma `falla` y `real` (este último sólo si la cédula está
permitida y el ambiente tiene el conmutador encendido), y llama a la API por el panel.

## Lo que se evaluó y NO se eligió

**Cambiar las variables de entorno de qa a «real».** Mock o real hoy es del ambiente entero: pasar qa a real afecta a
todos los que prueban en qa (y la base es la de dev y staging), gasta consultas pagas y consulta cédulas inventadas
que pueden ser de personas reales. Sigue siendo una decisión de infraestructura, no de una prueba.

**Dictarle la falla al lambda (un 500).** El backend la atrapa y sigue con el fixture sin avisar: la prueba ve una
central que «contestó». Por eso la falla la tiene que decidir el backend.

**`mock_rules` (MOBA1002).** Hace fallar a las cuatro centrales a la vez y para todos: sirve en una base local propia,
no en la compartida, y no elige una central.

**Que el lambda reenvíe al proveedor real.** El backend no le manda al lambda las credenciales de todas las centrales
(Ágil Data va sin autenticación al lambda; la real usa usuario y clave), y el lambda pasaría a manejar datos reales de
personas.

**Usar las llaves de prueba de Experian que entregó Finandina.** Son del servicio HC2 (SOAP); el backend habla el
REST con OAuth (Acierta). Sin credenciales REST, Experian real para Finandina no se puede probar con el backend.

## Lo que NO entra

- Cambiar un ambiente entero de mock a real por API.
- Producción, en ningún modo.
- Los comercios del pipeline de KYC y el refresco de identidad del OTP (otros caminos de consulta; ver «Dónde se toca»).
- legacy-application: sus Actions de centrales no tienen el camino del lambda; si un día hace falta, es otro trabajo.
- Un cliente HC2 de Experian.
- TusDatos `real` mientras no haya una persona de prueba suya.

## Cómo se comprueba — y el MATERIAL para volver a hacerlo

Quién contestó cada central de una solicitud (comprobado el 2026-11-27 con la 505346 de qa: Ágil Data y Experian del
lambda, Mareigua sin consultar):

    curl -s "localhost:5195/api/ext/cascade?target=qa&ureq=<solicitud>"

Con qué cuenta consultó cada central:

    bin/pg request verdict --target qa --ureq <solicitud>

Las marcas de origen en Loki, por ventana:

    bin/pg logs --target qa --query '{service_name=~".+"} |~ "risk_central.source|falling back to the local fixture"' --since 1h

Las cuentas propias de una entidad:

    bin/pg sql --target qa --query "SELECT c.id, rc.name, c.credentialable_id FROM risk_central_credentials c JOIN risk_centrals rc ON rc.id = c.risk_central_id WHERE c.credentialable_id = 149"

Recorrer el onboarding con una central caída, en local (comprobado el 2026-11-27, solicitud 468464): dictar Ágil Data
«sin información» para una cédula nueva (Probeta «Cascada», o `/api/ext/dictate` con `modes.agildata=empty`), pedir
la falla y caminar sin `--lambda`:

    ./vendor/bin/sail artisan risk-centrals:override <cédula> mareigua fail --ttl=60     # en legacy-backend
    E2E_TARGET=local node dev/walk-wizard.ts --cases '#e9409aff:77' --doc <cédula> --manual   # en harness
    ./vendor/bin/sail artisan risk-centrals:override <cédula> --clear

## Referencias

- La tarea de Finandina (#107): sus cuentas propias de Mareigua y Experian son el primer caso de uso.
- La pestaña «Cascada» de Probeta: `harness/extension/README.md`.

## Tarea (publicable)

## En una línea

Fuera de producción, elegir por cliente de prueba si cada central de riesgo contesta simulada, de verdad o con una
falla, y ver en qué estado está cada central en cada ambiente.

## Por qué

Hoy, en los ambientes de prueba, todas las centrales contestan simuladas para todo el ambiente, y una falla simulada
no llega a verse: el sistema sigue con una respuesta de respaldo sin avisar. Eso deja sin probar las cuentas propias de
una entidad contra el proveedor real (el caso de Finandina) y cómo se comporta el flujo cuando una central se cae.

## Qué cambia

- Para un cliente de prueba y una central, se puede pedir: simulada, real o falla, por un tiempo limitado.
- Una vista muestra por ambiente y por central quién está contestando, si viene fallando y con qué cuenta consulta
  cada entidad.
- Sin pedido, todo sigue igual que hoy.

## Alcance

No cambia producción. No cambia un ambiente entero de simulado a real. La consulta real sólo se permite para personas
de prueba de cada proveedor.

## Dónde probar

qa, con la sucursal de prueba de Banco Finandina y un cliente de prueba.

## Cómo validar

1. Pedir «falla» para Mareigua en un cliente de prueba cuya primera central no traiga información, y recorrer el
   flujo: la consulta a Mareigua tiene que fallar y el flujo tiene que reaccionar como ante un proveedor caído.
2. Pedir «real» para Mareigua con una persona de prueba del proveedor: la consulta tiene que ir al proveedor, con la
   cuenta de la entidad.
3. Un cliente sin pedido tiene que comportarse igual que hoy.
4. La vista de estado tiene que reflejar cada una de esas consultas.

## Cambios en datos

Una variable de entorno que enciende el conmutador en el ambiente.

## Criterios de aceptación

- En producción el conmutador no existe, aunque se lo pida.
- Una falla pedida no cae a la respuesta de respaldo.
- La consulta real sale para la cédula que se pida, y sólo fuera de producción.
- Cada consulta con pedido queda registrada con la central, el modo y quién lo pidió.

## Dependencias / contraparte

Infraestructura (encender el conmutador y los accesos reales en qa) y Finandina (credenciales de prueba de su Experian
).
