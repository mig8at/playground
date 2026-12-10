# Cambio de IMEI por garantía, a mano (producción)

Mientras el cambio de equipo del backoffice no esté en producción. `imei-swap.php` hace lo mismo que hará el backoffice,
con lo que ya está en `main` y sin la tabla `device_swaps`:

1. valida el caso en la base: crédito en 11, con ese IMEI, comercio con plataforma de bloqueo, IMEI válidos, el nuevo
   sin otro crédito;
2. consulta la plataforma: el actual enrolado y activo, el nuevo libre;
3. enrola el nuevo y lee su modelo;
4. si el actual está bloqueado (o con un bloqueo en cola): bloquea el nuevo ANTES de desbloquear el actual;
5. guarda: el mismo `user_request_products` pasa al IMEI y al modelo nuevos (conserva su id, que citan los
   `device_locks`) y, si hubo bloqueo, deja la fila del bloqueo del nuevo;
6. libera el actual, al final (no tiene vuelta atrás).

Si algo falla antes de guardar, deshace lo hecho en la plataforma. Si liberar falla, el crédito ya quedó en el nuevo y
el anterior se libera después con `--retry-release`.

## Cómo se corre (dentro del contenedor de la app de producción, desde la raíz de legacy-backend)

    php imei-swap.php casos-prod.csv                     # 1) SÓLO MIRA: no cambia nada. Pasar la salida a Miguel
    php imei-swap.php casos-prod.csv --apply             # 2) aplica los que dieron «listo para aplicar»
    php imei-swap.php --retry-release <solicitud> <imei_anterior> --apply   # 3) si quedó «falta liberar»

Un caso repetido corre una sola vez. Todo queda en `storage/logs/imei-swap-AAAAMMDD.jsonl`.

## El caso que probablemente aparece: el equipo viejo con un bloqueo en cola

Varios de estos créditos están en mora y el bloqueo automático lleva días fallando con `DEVICE_INVALID_STATE`: el
teléfono viejo (el dañado) no se conecta, así que la orden queda en cola y la plataforma no deja desbloquearlo ni
liberarlo. El modo sólo-mirar lo dice («tiene una orden … en cola») y el caso no se aplica. Si se confirma que ese
teléfono no se va a conectar:

    php imei-swap.php casos-prod.csv --apply --leave-old

El crédito pasa al nuevo (bloqueado, si el viejo lo estaba) y el viejo queda enrolado con su orden en cola. Se libera
cuando la plataforma lo deje, con `--retry-release`.

## Probado en local (2026-12-09), contra el gateway real y la plataforma simulada

- normal: completado (enrolar 201, liberar 200);
- liberar falla: «cambiado, FALTA LIBERAR», y `--retry-release` lo completó;
- en mora: bloquea el nuevo, desbloquea el actual, guarda; liberar choca con el desbloqueo en cola hasta que el teléfono
  se conecta, y después el reintento lo completa;
- bloqueo en cola sin `--leave-old`: no se hizo nada; con `--leave-old`: el crédito pasa al nuevo, bloqueado, y el viejo
  queda enrolado;
- IMEI mal escrito: no pasa la validación, no se llama a la plataforma.
