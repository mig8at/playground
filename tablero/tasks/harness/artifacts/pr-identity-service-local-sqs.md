feat(account): en local, leer las colas de un emulador de SQS

## Qué cambia y por qué

Con `app.env=local`, los consumidores de seguridad de cuenta (`legacy_events` y `auth_events`) no podían leer sus colas contra un emulador de SQS como ministack. El cliente de colas sólo acepta la URL con forma de AWS (`https://sqs.<región>.amazonaws.com/<cuenta>/<cola>`), y el emulador contesta `http://localhost:4566/000000000000/<cola>`. Cada 30 s el servicio registraba `queue receive failed … invalid_response`, y los eventos que publica legacy-backend se quedaban en la cola.

El cliente de SQS llega al emulador por la variable estándar del SDK de AWS, `AWS_ENDPOINT_URL` (por ejemplo `http://localhost:4566`), con credenciales de mentira; eso es del entorno local y este cambio no lo toca. Lo que faltaba era que el servicio aceptara la URL de cola que el emulador contesta.

Ahora el cliente de colas tiene una opción, `AcceptLocalEmulator`, que además acepta la URL de un emulador: HTTP en el loopback (`localhost`, `127.0.0.1` o `host.docker.internal`, con puerto opcional), una cuenta de 12 dígitos y el nombre de la cola. Sólo la prende `app.env=local`, por el nuevo `Names.LocalQueues`. En develop y production no cambia nada: sigue exigiendo la URL de AWS, y la URL tiene que terminar en el nombre de la cola igual que antes.

## Qué se tocó

- `internal/infra/clients/sqsqueue/queue.go`: la opción y la validación de la URL local.
- `internal/infra/accountsecurity/names.go`: `LocalQueues`, en `true` sólo para local.
- `internal/infra/accountsecurity/module.go`: los dos consumidores pasan la opción cuando `LocalQueues` está prendido.
- Pruebas: `queue_test.go` (la URL del emulador se acepta sólo con la opción; otro host, `https` u otra cola se rechazan también con ella) y `settings_test.go` (los nombres de local, con `LocalQueues` en `true` y en `false` para develop y production).

## Cómo se comprobó

- `go test ./...` (28 paquetes en verde), `go vet` y `golangci-lint` sobre los paquetes tocados, sin problemas.
- En local, con el servicio contra ministack y legacy-backend local apuntado a él: un registro móvil de un número inventado publicó `customer.cognito.linked` en `identity-legacy-events-development`. Con el código de develop, el mensaje quedaba en la cola y el servicio repetía `invalid_response`. Con esta rama, el consumidor arrancó sin advertencias, la cola pasó de 1 mensaje a 0, `processed_events` registró `legacy | profile_written` y `auth_accounts-dev` quedó con el perfil del cliente (`CUST#<id>`, `PROFILE`) y su `cognito_sub`.
