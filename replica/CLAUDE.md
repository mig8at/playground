# replica — prod y la compartida, simuladas en local

**Para qué existe:** probar en la Mac «como está producción» o «como está la compartida» sin tocarlas. Una réplica
es una base aparte del MySQL local con la CONFIGURACIÓN de ese ambiente (comercios, sucursales, entidades, reglas,
catálogos, interruptores) y el resto de las tablas vacías: ni personas, ni solicitudes, ni logs, ni secretos (Miguel,
2026-12-20: «copiar algunas cosas, no todo… las tablas vacías con algunas tablas que valga la pena tenerlas
completas»). El harness y Ariete corren contra la que esté activa. Es la tarea `replica` (#162, nivel miguel).

La maneja Claude por consola; Miguel la ve en el pie de Ariete (el cilindro, con «prod» o «compartida» al lado si hay
una réplica activa; el globo dice de cuándo es).

| comando | qué hace |
|---|---|
| `bin/replica status [--json]` | cuál está activa, qué hay construido y qué base nombra cada lugar; sale 1 si no coinciden |
| `bin/replica build shared\|prod` | la arma desde cero (~40 s la compartida, ~1 min prod) |
| `bin/replica use local\|shared\|prod` | la deja activa en todos los lugares (abajo), con copia de cada archivo en `replica/.backups/`, y limpia la configuración y la caché del backend |
| `bin/replica drop shared\|prod` · `tables [--json]` | la borra · el manifiesto |

⚠ **Al terminar, `bin/replica use local`.** La réplica activa es la base de TODO lo local: otra sesión que corra el
harness en ese momento corre contra ella. `status` lo dice, y el pie de Ariete también.

## Cómo se arma

1. **La estructura es la de la base local `creditop`** (la del código que corre en la Mac): todas las tablas, sin
   vistas (alguna referencia tablas que no existen), con las rutinas y los triggers sin DEFINER, como la arena. Los
   triggers se ponen al final, para que la carga no dispare los de auditoría. `migrations` se copia de la local, para
   que el backend no crea que le faltan migraciones. Al usuario del backend (`DB_USERNAME`) se le da la base: sin eso
   cada pedido daba «Access denied».
2. **Lo lleno sale del manifiesto, `replica/tables.json`**: `full` (enteras, 140 hoy), `filtered` (con su `where`: de
   `users`, sólo los asesores de prueba `c<hash>-fake@creditop.com`, 72 en prod), `mask` (columnas de una tabla llena
   que quedan en NULL: correos, teléfonos, el tenant del bloqueo) y `settings` (abajo). Lo que no está, vacío.
3. **El origen se lee sólo por el conector**: `bin/pg sql --target prod|dev --json` (prod por Redash, la compartida
   por su MySQL), de a cuatro tablas. Se inserta por las columnas que existen en las dos bases; las generadas se
   saltan (las calcula MySQL) y las que el origen tiene y la local no, se avisan.
4. **`settings` se filtra EN la consulta al origen**: un valor viaja sólo si su clave está en `allow_keys` o es un
   interruptor (`true`, `false`, un número de hasta 6 cifras), y nunca si la clave calza con `deny_keys` (secret,
   password, client_id, usuario, token, credential, phone, mail, url…) o el valor con `deny_values` (`@`, secret,
   password, token…). Lo que no viaja toma el valor local de esa clave, o vacío. ⚠ Prod guarda credenciales en claro
   en `settings` (crosscore, evidente, jumio): nunca se piden sus valores, ni para mirarlos. `replica_test.go` prueba
   que las que se midieron por nombre no salen.

## Qué cambia `use`

| lugar | clave |
|---|---|
| el backend local | `DB_DATABASE` del `.env` de legacy-backend (+ `config:clear` y `cache:clear`) |
| el conector local (`bin/pg --target local`) | `E2E_DB_NAME` de `connectors/.env.local` |
| el harness | `E2E_DB_NAME` de `harness/.env.local` |
| ecommerce | `LOCAL_DB_NAME` de `ecommerce/.env` (toma el cambio al reiniciarse) |
| Ariete | nada: lee la base del backend en cada prueba, y su candado exige que sea una del laboratorio |

Una prueba de Ariete puede decir contra cuál vale (`database: prod`); con otra activa no corre y sale «sin decidir»
con el porqué.

## Cómo se comprobó (2026-12-20)

- Fidelidad: `lender_rules` dio el mismo conteo y la misma suma de control en el origen y en la réplica (prod 102.020
  filas, la compartida 92.788), y en prod también `lenders_by_allied_branches` (16.013), `lenders_by_allieds` (1.774)
  y `allied_branches` (2.683).
- Sin secretos: en la réplica de prod, 0 filas en las tablas de credenciales, tokens y OAuth; 0 valores de `settings`
  con `@`, secret o password que no sean los locales; los únicos 72 usuarios son asesores de prueba; 0 solicitudes,
  0 datos de centrales, 0 logs. Los valores de `settings` que vinieron de prod son 9 interruptores y 23 claves de la
  lista.
- Funciona: `make harness-case CASES='pullman' TARGET=local LAMBDA=1 CLOSE=1` cerró en 11 contra las dos, sin una
  conexión fuera de la Mac, y la solicitud quedó en la réplica y no en `creditop`. **Y mostró para qué sirve**: el
  mismo caso le dio a Pullman una entidad (77) con la configuración de la compartida y siete (6, 32, 77, 100, 39, 12,
  68) con la de prod, y CrediPullman simula plazos 1, 3, 6, 12 en una y 6, 10, 12 en la otra.
- Vuelve: `use local` dejó los cuatro lugares en `creditop` (`status` coherente).

## Lo que no hace

- Escribir en prod o en la compartida: sólo se leen, por el conector.
- Ponerse al día sola: se reconstruye cuando se pide; el estado dice de cuándo es.
- Reproducir una solicitud real: la réplica trae la configuración y el caso se arma con un cliente sintético.

## Cómo está construido

| pieza | dónde |
|---|---|
| la construcción, el cambio de base y el estado | `replica.go` (pruebas en `replica_test.go`) |
| la consola | `cli/main.go`, lanzada por `bin/replica` (compila a `~/.cache/my-tools/replica`) |
| el manifiesto | `tables.json` |
| el estado y las copias de los `.env` | `.state.json` · `.backups/` (fuera de git) |
