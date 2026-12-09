---
id: 150
title: "bo: el backoffice de Creditop por consola"
clase: proyecto
nivel: miguel
stage: work
created: "2026-12-09T16:40:00-05:00"
knowledge: [backoffice-merchants, merchant-onboarding]
jira: []
jira_title: ""
---

## Pendientes

- [x] Conectarse con la sesión de Chrome y guardarla en el Llavero: `bin/bo connect` deja `COOKIE_DEV` y las lecturas
  andan sin navegador.
- [x] Nivel 1, leer un comercio entero: `merchant list|show|health|flags`, `branch list`, `lender list|available`,
  `activation list`, `user list`, `test-advisor show`, `extras show` y `get`. Probados contra dev con CeluTest (372).
- [x] Nivel 2, escribir los comandos del alta, cada uno con `--dry`. Son `merchant create` y `branch create`, por
  merchant-api; la sede se siembra después, como la pantalla. Además `lender add`, con costos en cero salvo el IVA,
  `activation set`, `flag set` y `test-advisor create|password`. Una clave devuelta va al portapapeles, no a la
  pantalla. Los seis se probaron en seco contra dev; `activation set` y `test-advisor create` también de verdad,
  sobre CeluTest y sin cambiar nada.
- [x] Probar el nivel 2 en local: `bo --env local` creó el comercio 550 «CeluTest Local». Después, `branch create`,
  `lender add` (Creditop X), `activation set`, `test-advisor create` y `flag set` (de verdad, y repetido sin cambiar
  nada). La salud pasó de 5 fallas, 1 que impide operar, a 0 que impiden operar.
- [ ] Llevar a 11 un crédito del comercio local. Termina cuando `make harness-case CASES='CeluTest Local' CLOSE=1
  TARGET=local` cierre. Lo frenan dos cosas: el caso ve el listado v2 vacío, aunque `dev/listing.ts --v2` con datos
  sintéticos sí muestra Creditop X; y en local la generación de documentos da 500, también con Pullman.
- [ ] Un `make bo-local` que levante el backoffice, legacy y merchant-api de `main` como dice bo/CLAUDE.md §«Local».
  Termina cuando arranque todo con un comando y `bin/bo connect --env local` conteste.
- [ ] Nivel 3, configurar en detalle. Termina cuando cada uno tenga su lectura y su escritura. Los comandos:
  - `extras set`: tenant y bloqueo de equipos;
  - `rules show|set`: duras y de buró, por pdv;
  - `credential show|set`;
  - `ecommerce create|credential`;
  - `lender update|remove`, con la vista previa de la baja;
  - `user create`;
  - `branch update`;
  - `logo set`.
- [ ] Nivel 4, operar. Termina cuando el cambio de equipo se pueda seguir y confirmar por consola. Los comandos:
  - `device list|show`;
  - `device-swap list|show|confirm|retry`;
  - `superadmin list|create`.
- [ ] Recetas que juntan varios: `bo merchant setup --lender <id>`, un comercio de prueba listo para originar, con sus
  flags y su asesor. Termina cuando reproduzca CeluTest en un solo comando.

## Objetivo

Hacer por consola, rápido y repetible, lo que hoy se hace a mano en el backoffice: crear y configurar comercios, puntos
de venta, entidades, flags y usuarios. Sirve para Miguel en la terminal y para que un agente lo haga sin manejar la
pantalla.

## Dónde se toca

- `bo/` (`main.ts`, `client.ts`, `connect.ts`, `commands.ts`) y `bin/bo`.
- La sesión vive en el Llavero (`vault/`), en el llavero `backoffice`.

## Cómo se ataca

Con la API del BFF del backoffice y la cookie de la sesión de Miguel, tomada una vez de su Chrome por Jarvis. Los
comandos se suman por nivel, primero los de lectura y después los que escriben, cada uno con la ruta y el cuerpo
leídos en `main`.

## Lo que se evaluó y NO se eligió

- **Hacer cada pedido desde una pestaña de Chrome**, como las recetas de Jarvis (`jarvis/recipes/backoffice/api.ts`):
  anda, pero abre una pestaña por comando. Queda sólo para `connect`.
- **Pedir un token de staff a Cognito con usuario y clave:** obliga a manejar la contraseña de Miguel. La cookie de
  la sesión ya abierta no la toca.
- **Pegarle directo a legacy-backend o al gateway:** piden el token de staff, que sólo tiene el BFF.

## Lo que NO entra

- Escribir en producción desde Claude: `--yes-prod` lo pone Miguel a mano.
- Una interfaz: el backoffice ya es la interfaz.

## Cómo se comprueba

```sh
bin/bo connect
bin/bo merchant show 372
bin/bo activation list 372
```

Resultado (2026-12-09, dev): ficha de CeluTest con sus flags prendidos y la matriz de CREDIMOVIL × sus 2 puntos de
venta; cada comando, unos 2 s.
