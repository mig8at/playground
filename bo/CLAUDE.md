# bo — el backoffice de Creditop por consola

`bin/bo` hace por consola las operaciones del día del backoffice nuevo (comercios, puntos de venta, entidades, flags,
usuarios) contra la misma API que usa la pantalla, con la sesión de Miguel. La tarea con el plan de comandos:
[`tablero/tasks/bo/task.md`](../tablero/tasks/bo/task.md).

## Cómo se conecta

El backoffice no deja pegarle a los servicios desde afuera: su servidor (el BFF) adjunta el token de staff de la sesión y
reenvía `/api/backoffice/*` a legacy-backend y `/backoffice/merchant-api-service/*` a merchant-api (knowledge:
[backoffice-merchants](../knowledge/backoffice-merchants/rules.md)). `bo` le habla a ese BFF por HTTP con la cookie de
la sesión:

1. `bin/bo connect [--env dev|prod]` abre una pestaña del backoffice en el Chrome de Miguel (por Jarvis), lee las
   cookies httpOnly de la sesión (`bo_session`, `_session`, `merchant_context`…) y las guarda en el Llavero:
   llavero `backoffice`, clave `COOKIE_DEV` o `COOKIE_PROD`. No ve ni escribe contraseñas: si Chrome no tiene sesión, lo
   dice y Miguel entra a mano.
2. Cada comando corre dentro de `pg vault run --ring backoffice`, que pone la cookie como variable de entorno sin
   mostrarla. Un pedido tarda unos 2 s, sin navegador.
3. Si la sesión venció (401 o redirección al login), el comando sale con 3 y dice que hay que volver a conectarse.
   Medido el 2026-12-09: `bo_session` dura un mes.

## Ambientes

- `dev` (por defecto): `backoffice.dev.creditop.com`. La base es la compartida de dev, qa y staging, y legacy-backend es
  el despliegue de `lab`. **Escribir acá es escribir en la base del equipo**: se hace con el sí de Miguel.
- `prod`: `backoffice.creditop.com`. Leer, sí. Un comando que escribe se niega sin `--yes-prod`, y ese flag lo pone
  Miguel a mano: Claude no escribe en producción.

## Reglas al sumar un comando

- Un comando es `sustantivo verbo` (`merchant show`, `branch create`) y vive en `bo/commands.ts` con su grupo, su uso,
  su resumen y `writes: true` si escribe.
- Todo comando acepta `--json` (la respuesta tal cual, para un agente) y el comercio por id o por nombre.
- La ruta sale del código de `main` (`Modules/Backoffice/routes/backoffice.php` en legacy-backend, y el proveedor de
  datos de `apps/backoffice` para lo que va a merchant-api), no de adivinar: el cuerpo que pide cada `POST`/`PUT` está
  en su `FormRequest`.
- La ayuda (`help`, `-h`, `--help`, sin argumentos) no toca la red; un comando desconocido sale con 2
  ([`tools/CLAUDE.md`](../tools/CLAUDE.md) §«La ayuda de un CLI no arranca nada»).
- `bo get <ruta>` es para explorar una ruta antes de volverla comando.
