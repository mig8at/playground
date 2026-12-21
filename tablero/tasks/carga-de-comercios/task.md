---
id: 153
title: "Carga de comercios"
clase: proyecto
nivel: creditop
stage: work
created: "2026-12-14T08:32:11-05:00"
knowledge: [backoffice-merchants, merchant-onboarding, creditopx-offer-calculation]
jira: []
jira_title: ""
---

## Pendientes

- [x] Rogans (163) con Rogans X (64) en qa: prendida en el pdv del asesor de prueba (2266) y en 11 por API (505656), por
  las pantallas del asesor (505666), por autogestión (505667) y como corrida del harness `rogans` en qa (505668) y local (468550).
- [x] Tu Descuento (265) en qa con su CreditopX (220): en 11 por API (505671) y por pantallas de autogestión (505678).
- [x] Champions Motos en qa: comercio 374 con su rotativa Todo Tuyo co (223), copia del 366 y la 218 de producción; en 11
  por API (505675, cupo rotativo 383) y por pantallas (505680).
- [x] Tu Descuento y Champions Motos como corridas con nombre del harness (`tu-descuento`, `champions-motos`), y los dos
  en 11 en qa por el Chrome de Miguel con Jarvis (505718 y 505719, 2026-12-14).
- [x] Las tres corridas en qa con video (2026-12-14): Rogans 505722 junto a las otras; Tu Descuento 505723 y Champions
  Motos 505724 de a una.
- [x] Por qué juntas no cierran (505720, 505721): bajo carga la autorización de la firma tarda ~50 s, la acción pasa los
  60 s del balanceador (504) y el reintento manda `verify-otp`, que con la solicitud en 11 da 403
  `CREDIT_ALREADY_DISBURSED`. Bloque del 2026-12-14.
- [ ] Decidir qué hacer con la pantalla de la firma sin salida cuando el crédito ya quedó en 11 (el reintento da 403);
  termina con la decisión en la pila y, si es un defecto, su issue en Jira.
  Depende de: Miguel — si se lleva como defecto del producto.
- [x] Asesor de prueba para Tu Descuento en qa: `c374556b6-fake@creditop.com`, en 11 por el asesor (505732, 2026-12-14).
- [ ] Ver por qué por el asesor `initial_fee` queda en 0 en Tu Descuento (505732), cuando por autogestión queda en 100.000;
  termina con la causa en la pila.
- [ ] Ponerle el logo a Champions Motos (374) en qa; termina cuando `bin/bo merchant health 374` deja de marcarlo.
- [ ] Igualar las reglas de la tienda en línea de Champions Motos (2276) con las de 2274 y 2275, que filtran también por
  ocupación y reporte en centrales; termina cuando `bin/bo merchant health 374` da 26/26.
- [ ] Decidir si la cuota inicial del listado debe pedir el mínimo de la entidad elegida y no el más alto de todas
  (Rogans X pide 600.001 y el campo exige 1.000.000 por Rogans X 0% Interés); termina con la decisión escrita en la pila
  y, si es un defecto, su issue en Jira.
  Depende de: producto — si un solo campo para todas las tarjetas es a propósito.
- [ ] Cencosud (364) en qa sólo con Crédito 365 (212), Credifamilia (24) y Nequi (192), sin CreditopX: las tres prendidas en
  2229 y 2230; Crédito 365 y Nequi ya salen en el listado. Credifamilia no: su radicación contesta 400 «ID de oficina y
  usuario no está registrado con el comercio» con el usuario de Negozia y la oficina copiados de Mediarte (otra cuenta de
  la API) y de Sonría (la cuenta general, pero de julio). Termina cuando el listado del asesor muestra las tres.
  Depende de: Miguel o Credifamilia — un usuario de Negozia y una oficina registrados con la cuenta general de la API en qa
  (los de AP Pruebas están cifrados y el backoffice no los devuelve).
- [x] Cencosud (364) en qa con las cuatro entidades que pidió Oscar (Crédito 365, Rapicredit, Credifamilia y Brilla)
  y su código de caja con cada una: la historia, las pruebas y lo que queda vive en la tarea #164 «Cencosud» (2026-12-21).
- [ ] Crédito 365 (212) en qa: el servicio de preaprobación no la puede consultar porque el sandbox
  `col-1585.credito365-co.avgr.it` no existe en el DNS (falla para cualquier comercio). Termina cuando una solicitud de
  Cencosud muestra la tarjeta con su respuesta en vez de «No pudimos consultar esta entidad».
  Depende de: Crédito 365 o quien integró la entidad — la URL vigente del sandbox.
- [ ] Ver por qué el listado de Rogans en 2266 trajo Addi (6), Bancolombia (68, 100) y Banco de Bogotá (5), que
  `bin/bo activation list 163` da apagadas en ese pdv; termina con la causa en la pila.
- [ ] Confirmar si 505683 (cliente real de la prueba en caliente, corregido a mano) pasó la consulta de cupo de Rogans X;
  termina con su estado y el `QUOTA_CHECK` de Loki en la pila.
- [ ] Tu Descuento en qa tiene sólo la 220; en producción tiene cuatro entidades prendidas. Decidir si qa tiene que
  reflejar las cuatro; termina con la decisión en la pila.

## Objetivo

**Acá va cada comercio que se carga o se activa** (decisión de Miguel, 2026-12-14): uno nuevo, una entidad que se le
prende, una copia de producción para probarlo en qa. Cada uno entra con su fila en la tabla de «Dónde se toca», sus
pendientes y un bloque por lo que se hizo y se midió. Los primeros fueron Rogans, Tu Descuento y Champions Motos.

Por cada comercio: queda cargado en qa como en producción en lo que importa para probarlo (entidades, sucursales,
asesor de prueba, reglas), con su salud completa en `bin/bo merchant health`, y llega a 11 por las pantallas con su
entidad. Lo que el equipo encuentre al probarlos con personas reales se separa en lo que es del producto y lo
que es un dato de qa.

## Dónde se toca

- **Sin código propio:** la carga se hace con `bin/bo` (backoffice por API) contra qa, con
  `I_KNOW_THIS_TOUCHES_SHARED_DEV=1` en cada comando que escribe. Producción sólo se lee, por SQL.
- **Archivos de carga de Champions Motos:** `tablero/tasks/bo/artifacts/champion-qa/` (`lender.json`, `merchant.json`, `logo.png`).
- **La cuota inicial del listado (frontend-monorepo):** `useInitialFee.ts` (`minRequiredInitialFee = Math.max(...fees)`),
  `InitialFeeForm.tsx` y `AvailableLenders.tsx` (`continueWithLender`, `INVALID_INITIAL_FEE`). Igual en `qa` y `main`.

| comercio | producción | qa | sucursal de prueba (hash) | CreditopX en qa |
|---|---|---|---|---|
| Rogans | 163 | 163 | 2266 (`86b07b16`, asesor `c86b07b16-fake`); local 697 (`e6062af9`) | Rogans X (64), riel 2 |
| Tu Descuento | 265 | 265 | `5d521ded`, `e54cbc9e`, `a236f0c8`; asesor 2277 (`374556b6`, `c374556b6-fake`) | 220, riel 2 |
| Champions Motos | 366 | 374 | 2274 Palmira (`30db01d4`), 2275 asesor (`96ffd288`, `c96ffd288-fake`), 2276 en línea (`e96ffd288`) | Todo Tuyo co (223), rotativa, riel 3 |
| Cencosud | — (ninguna entidad asignada en prod) | 364 | 2229 asesor (`10c7f0ec`, `c10c7f0ec-fake`), 2230 en línea (`e10c7f0ec`) | ninguna (a propósito) |

## Cómo se ataca

Para un comercio nuevo: leer producción (`bin/bo export <id> --env prod`, sólo lectura), armar el archivo, `bin/bo apply`
en qa con `--dry` primero, `bin/bo merchant health` hasta 26/26 y llevarlo a 11 con el harness por API y por pantallas.
Lo que queda abierto de los primeros tres:

1. Cerrar la salud de Champions Motos (logo y reglas de 2276) con `bin/bo`.
2. Llevar a producto la decisión de la cuota inicial mínima, con el caso medido de Rogans.
3. Explicar las entidades que salen en el listado de Rogans estando apagadas en el pdv.
4. Cerrar lo que quedó de la prueba en caliente (505683) y decidir el alcance de Tu Descuento en qa.

## Lo que se evaluó y NO se eligió

**Copiar Champions Motos de producción con `copy-creditopx.ts`.** Exige que los ids del comercio y de la entidad estén
libres en el destino, y en qa el 366 y la 218 ya son de otros (PRUEBA AUTO Mareigua y «Entidad 1»). Se armó como
comercio nuevo (374) y entidad nueva (223) con `bin/bo apply` y `bin/bo lender create`.

## Lo que NO entra

- Cambios a `bin/bo` o al harness: van en sus tareas (`bo`, `harness`).
- Producción: sólo se lee.

## Cómo se comprueba — y el MATERIAL para volver a hacerlo

Comprobado el 2026-12-14 en qa (Jarvis). Jarvis y `harness-run` no se corren a la vez contra qa: se pisan el bypass de OTP.

```bash
bin/bo merchant health 374
bin/bo rules show 163 2266
bin/bo rules check 64 --document <cédula> --all
```

```harness
make harness-run RUN=rogans TARGET=qa             # con video; tu-descuento y champions-motos, cada una en su propio comando
make jarvis-walk CASES='#5d521ded:220' FLOW=self-service TARGET=qa CLOSE=1 MANUAL=1 LAMBDA=1 AMOUNT=1000000 DOWN_PAYMENT=100000 TIMEOUT=700   # en el Chrome de Miguel
make jarvis-walk CASES='#30db01d4:223' FLOW=self-service TARGET=qa CLOSE=1 MANUAL=1 LAMBDA=1 AMOUNT=1000000 TIMEOUT=700
make harness-case TARGET=qa CASES='#30db01d4:223@amount=1000000' LAMBDA=1 CLOSE=1
```

- `LAMBDA=1` hace falta con Rogans X: el reporte por defecto del simulador de qa trae 60 consultas y la política acepta 10.
- En qa las centrales las contesta el simulador (F-139): un cliente real puede salir «Desempleado» con ingreso 0 y quedar
  fuera por regla dura sin que nadie le pregunte. `bin/bo rules check` lo dice antes de culpar al producto.
- Una cédula que ya es de un usuario del volcado anonimizado da ONB007; se libera con
  `make harness-client-reset TARGET=qa DOC=<cédula> APPLY=1`.

## Referencias

- La historia hasta el 2026-12-11 está en la pila de la tarea `bo` (#150): doce bloques, del «Rogans X apagada en qa» al
  «Prueba en caliente de Rogans en qa con clientes reales».
- Captura del desembolso de 505667: `tablero/tasks/bo/artifacts/qa-505667-rogans-x-desembolsado.png`.
