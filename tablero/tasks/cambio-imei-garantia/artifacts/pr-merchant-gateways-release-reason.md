## Qué cambia y por qué

Liberar un equipo en `READY_FOR_USE` (enrolado pero nunca activado) de una tenant POSTPAID falla si la plataforma no recibe `reason=SOLD_FOR_CASH`: el release contesta 200 con `success: false`, `external_service_error` y el mensaje «Releasing a device in READY_FOR_USE state under POSTPAID requires reason='SOLD_FOR_CASH'…». El DTO hacia la plataforma (`ReleaseItem.Reason`) ya tenía el campo, pero nadie lo llenaba y la API no lo recibía.

Ahora `PUT /api/v1/device-locking/devices/release` acepta un `reason` opcional (texto, hasta 64 caracteres) y lo reenvía tal cual en cada equipo del pedido. Sin `reason`, el pedido a la plataforma sale igual que antes (el campo se omite).

**Quién lo manda.** Hoy nadie: los llamadores actuales no cambian de comportamiento. El primero va a ser el cambio de equipo por garantía del backoffice (legacy-backend, en un PR aparte), que al liberar el equipo viejo lo pide cuando la plataforma lo tiene en `READY_FOR_USE`. El motivo es por pedido: si un lote mezcla equipos en estados distintos, el mismo motivo va a todos; quien llama decide si los separa.

## Qué se tocó

- `openapi.yaml` e `internal/openapi/types.gen.go` (regenerado con oapi-codegen; sólo cambia el modelo del request): `reason` en `ReleaseDevicesRequest`.
- `internal/modules/lbonetest/infra/handlers/http_handler.go`, `core/usecases/release_device.go`, `core/ports/device_locking_client.go`, `infra/client/lbonetest_client.go`, `infra/client/acl/request_mapper.go`: el motivo viaja del handler al mapper.
- Tests: el handler pasa el motivo al cliente (y vacío si no viene), el caso de uso lo reenvía y el mapper lo pone en cada equipo y lo omite vacío.

## Cómo se comprobó

- `go build ./...`, `go test ./internal/...` y `golangci-lint` del módulo: todo verde, 0 problemas.
- Contra la plataforma real, con la tenant de laboratorio y un IMEI de prueba en `READY_FOR_USE`, desde esta rama: sin `reason` → `success: false` con el mensaje de arriba; con `"reason":"SOLD_FOR_CASH"` → `success: true`, y a los ~20 s el equipo queda en `stateInfo: Released`.
- Lo que se vio de paso (no cambia con este PR): un equipo liberado sigue saliendo con `enrollmentStatus: COMPLETED` en la consulta de estado, y volver a enrolarlo enseguida da `409 Device UID already exists`. Un equipo en transición (`Idle` con `Ready For Use` en cola) no se puede liberar con ni sin motivo (`DEVICE_INVALID_STATE`).

## Aparte: las dos vulnerabilidades que frenaban el gate

El escaneo de vulnerabilidades falla en cualquier PR contra `develop` por dos CRITICAL con arreglo que ya estaban: CVE-2025-68121 (librería estándar de Go, arreglada en 1.24.13) y CVE-2026-33186 (`google.golang.org/grpc`, arreglada en 1.79.3). Va en un commit aparte: la imagen de build pasa a `golang:1.24.13-alpine`, `go.mod` a `go 1.24.13` y grpc (indirecta) a v1.79.3. `go build` y los tests siguen verdes.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
