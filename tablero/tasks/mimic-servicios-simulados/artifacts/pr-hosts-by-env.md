refactor(lenders): mock o entidad real se elige sólo por el host de cada lender, como en legacy-backend

## Qué cambia y por qué

Quita el desvío por comercio que agregó #121: la llave `mock_api_url` en la credencial de un comercio, la configuración `lending_products.mock_routing`, el campo `served_by` y su documentación. Una entidad va a un mock o a su API real sólo por la variable de su host (`LENDING_PRODUCTS_<LENDER>_API_URL`, `_HOST`, `_AUTH_URL`), igual que en legacy-backend, donde cambiar de destino es cambiar la variable del ambiente y redesplegar. Un solo mecanismo es más fácil de razonar: el destino de una consulta lo dice el ambiente, no la credencial de un comercio.

Se conserva de #121 el vencimiento de la caché de credenciales (5 minutos) y su recarga compartida, que sirve aun cuando legacy-backend se cae.

Brilla no cambia: su URL sigue llegando en la credencial de cada distribuidora, limitada por `lending_products.brilla.allowed_hosts`.

## Qué se tocó

- `internal/infra/mockroute/` (se borra), `internal/infra/lending_products/workflow.go`, `internal/infra/lending_products/factory/factory.go` y sus pruebas
- `internal/core/domain/preapproval.go`, `internal/core/usecases/preapproval/check_preapproval.go`, `internal/infra/storage/dynamodb/preapproval_repository.go`
- `internal/infra/lending_products/brilla/client.go`, `internal/infra/services/credentials_service.go`, `internal/observability/`
- `config/config.example.yaml`, `docs/MOCK_ROUTING.md` (se borra), `CLAUDE.md`

## Cómo se comprobó

- `go build ./...`, `go vet ./...` y `go test ./...` pasan. No queda ninguna referencia a `mock_api_url` ni a `mock_routing`.
- En local, con el host de Crédito 365 dado por variable (`LENDING_PRODUCTS_CREDITO365_API_URL`) a un camino distinto del de la configuración, la consulta salió a la URL de la variable: la variable pisa la configuración.
- En local, con las URLs de las entidades apuntadas al servicio de mocks, se recorrió el flujo de punta a punta con un cliente de prueba para Credifamilia, CrediPullman, Finandina y Crédito 365.

## Para el revisor

Con #121 también se va el descarte de la sesión previa de un cliente cuando la había emitido otro destino (mock o real). Sin el desvío por comercio, eso pasa al cambiar el host de un ambiente, y también en este despliegue: una consulta de Cencosud que contestó un mock por la credencial puede llevarle su sesión al host nuevo si ese host no es el mismo mock. Antes de #121 tampoco existía. El paso 1 lo evita.

## Antes de desplegar (o junto con el despliegue)

El servicio desplegado en desarrollo lo comparten develop, qa y staging, y hoy tiene el desvío por comercio prendido. Sin estos pasos, las consultas de los comercios que lo usan salen al host del ambiente y dejan de ver la preaprobación que pedían.

1. Antes del despliegue o junto con él, en los secretos del servicio de desarrollo, apuntar `LENDING_PRODUCTS_CREDITO365_API_URL` y `LENDING_PRODUCTS_CREDIFAMILIA_API_URL` / `_AUTH_URL` **exactamente a los mismos hosts de mock que hoy tienen las credenciales de Cencosud** (el mock de lambdas de Crédito 365 y credifamilia-mockery). Así, una consulta a medio camino lleva su sesión a quien la emitió. Mover esas entidades a otro mock es un cambio aparte, después.
2. Avisar al equipo antes de desplegar: el paso 1 cambia el destino para **todos** los comercios de develop, qa y staging, no sólo para Cencosud. Quien hoy pruebe Credifamilia o Crédito 365 contra su sandbox real ahí deja de hacerlo.
3. Quitar `LENDING_PRODUCTS_MOCK_ROUTING_ENABLED` y `LENDING_PRODUCTS_MOCK_ROUTING_ALLOWED_HOSTS`, que quedan sin efecto.
4. Sacar la llave `mock_api_url` de las credenciales que la tengan en la base compartida (hoy, las de Cencosud para Crédito 365 y Credifamilia), para que no quede un dato que ya nadie lee.
5. Después del despliegue, consultar una preaprobación de Crédito 365 en qa y comprobar en el log del servicio que salió al host del mock.

En producción no hay nada que hacer: el desvío nunca se respetó ahí y ninguna credencial tiene la llave.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
