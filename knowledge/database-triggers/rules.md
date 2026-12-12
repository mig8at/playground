# La base por dentro: triggers de auditoría y de negocio

Una parte de lo que pasa en la base `creditop` no está en el código de los monolitos ni en sus migraciones: son
**triggers de MySQL** que viven en el repo `creditop-db-toolkit` (antes `creditop-audit-workflow`, el nombre que
todavía cita `config/audit.php`). Hay de dos clases: los de **auditoría**, que copian cada cambio a un histórico, y
los de **negocio**, que cambian lo que se escribe. Para saber qué hace la base hay que leer ese repo además de los
dos monolitos, y para saber qué está vivo en un ambiente hay que medirlo allí.

## Por qué viven fuera de las migraciones

Con el log binario activo, `CREATE TRIGGER` exige `SUPER` (o `SET_USER_ID` / `SET_ANY_DEFINER`), y ningún usuario de
la aplicación lo tiene: las migraciones de `legacy-backend` que creaban triggers fallaban con el **error 1419**
después de aplicar el cambio de datos. Por eso el reparto quedó así: **las migraciones sólo los borran** (`DROP
TRIGGER` alcanza con el privilegio `TRIGGER`) **y el toolkit los repone**, con un usuario técnico (`db_toolkit`)
que sí puede crearlos.

- El orden de un despliegue que toca una tabla o columna que un trigger nombra es: quitar los triggers, migrar,
  reponerlos. Entre el `DROP` y el `CREATE` la regla no rige.
- Varias migraciones borran los triggers que nombran una columna antes de quitarla o tocarla
  (`triggersQueNombran`, por ejemplo la que quita `lenders_by_allieds.guarantee_insurance_per_million`): sin reponerlos
  después, **la tabla queda sin auditoría o sin la regla, y nada falla**.
- La migración que creó `user_requests.disbursed_lender` (2026-09-28) termina con `DROP TRIGGER IF EXISTS
  user_requests_congela_desembolsada`: el trigger lo instala el toolkit, no la migración.
- El toolkit corre por un workflow de GitHub Actions (`DB Toolkit`) con aprobación en prod, o como `.sql` sueltos
  para un DBA (`sql/<módulo>/{qa,prod}`). Cada carpeta se genera contra la forma de SU ambiente: un trigger que nombra
  una columna que no existe rompe todo `UPDATE`/`DELETE` de la tabla (`1054 Unknown column … in 'OLD'`).

## La auditoría de cambios

Responde quién modificó o borró un registro, cuándo y qué cambió. Hay dos modelos:

| módulo | histórico | alcance | agrupa por | tablas fuente |
|---|---|---|---|---|
| users | `users_audit` | `audit_scope_users` | `record_id` (users.id) | `users` |
| merchants | `merchants_audit` | `audit_scope_merchants` | `allied_id` | `allieds`, `allied_branches`, `allied_zones`, `allied_flags`, `lenders_by_allied_branches`, `lenders_by_allieds`, `group_rules`, `lender_rules`, `lender_datacredito_rules` |
| lenders | `lenders_audit` | `audit_scope_lenders` | `lender_id` | `lenders`, `credit_line_by_lenders`, `creditop_x_lender_configuration`, `lender_identity_validation_types`, `payment_methods_by_lender`, `lender_requirements`, `lender_base_rule_groups`, `lender_base_rules`, `lender_rule_scopes`, `lender_users_categories`, `cards` |
| applications | `applications_audit` | `audit_scope_applications` | `user_request_id` | `user_requests`, `user_request_additional_information`, `user_request_documentations`, `beneficiaries_by_allieds` |

Cada tabla fuente tiene dos triggers, `trg_<tabla>_<módulo>_upd` y `_del` (en `users`, `trg_users_audit_*`; 25 tablas en
total). En `lenders`, las ocho últimas cubren los apartados de `/lenders/<id>` en backoffice; quedan fuera sus tablas de
versionado propio (`lender_rules_snapshots`, `lender_rules_changesets`, `creditop_x_quota_events`,
`creditop_x_revolving_conditions_*`) y las reglas de comercio (`group_rules`, `lender_rules`,
`lender_datacredito_rules`), que se auditan en `merchants`. Lo que hay que saber para leerla:

- **Sólo UPDATE y DELETE.** El INSERT no se audita: el estado de una fecha pasada se reconstruye hacia atrás, desde la
  fila de hoy aplicando en orden inverso los `old_data` posteriores. Una columna sin eventos nunca cambió.
- **El UPDATE guarda el diferencial** (`changed_fields`, `old_data`, `new_data`), y sólo si cambió alguno de los
  campos auditados: un `save()` que sólo toca `updated_at` no deja nada. **El DELETE guarda la fila completa.**
- Varias pantallas **borran y recrean** en vez de actualizar (`lenders_by_allied_branches`,
  `creditop_x_lender_configuration`): ahí lo que se ve son DELETE, y el alta nueva no deja rastro.
- **El alcance decide si se audita**: la tabla `audit_scope_<módulo>` lista los ids a auditar; `0` es el comodín
  (todo) y **vacía es apagado**. En el módulo, el id es el de la entidad que agrupa (el `allied_id`, no la sucursal);
  una fila sin dueño resoluble (una `lender_rule` sin grupo) se audita con la columna en `NULL` y sólo la cubre el `0`.
- Los secretos (`password`, `two_factor_*`, `remember_token`, `card_number`) nunca se copian: si cambian, sólo queda el
  nombre de la columna. Los `audit_id` tienen huecos por los ROLLBACK.
- El histórico está **dentro de `creditop`**: es append-only por convención, no por permisos.

## Quién hizo el cambio

Los triggers leen cuatro variables de sesión de MySQL, que fija la aplicación antes de escribir:

| variable | columna | qué es |
|---|---|---|
| `@app_user_id` | `changed_by` | `users.id` de quien actuó |
| `@app_user_type` | `changed_by_type` | `ADMIN`, `BACKOFFICE` o `APP`; cualquier otro valor, o ninguno, cae a **`DB`** |
| `@app_source` | `app_source` | la pantalla o el proceso (`admin_rules`, `backoffice_activations`…), el mismo vocabulario que `allied_config_logs.source` |
| `@app_request_id` | `app_request_id` | el `X-Request-Id`, o un uuid |

Además queda el usuario técnico de la conexión (`db_user`, `connection_id`). Quién las fija en cada monolito:

- **legacy-backend:** `SetAuditDbContext` cierra el grupo `api` como `APP`; las rutas del backoffice se montan con
  `audit.context:BACKOFFICE` después de `api`. Como en `/api/backoffice` nadie queda logueado (el token de staff sólo
  se valida), `SetBackofficeAuditActor` resuelve a la persona y vuelve a fijar el contexto **sólo en las escrituras**.
  La pantalla se informa con `SetAuditDbContext::withSource(<source>, fn)`.
- **legacy-application:** el mismo middleware al final de cada grupo (`admin` → `ADMIN`; `web`, `customer`, `profile`,
  `api` → `APP`) y un listener de `JobProcessing` que marca los jobs de cola como `APP` con `job:<clase>` en el
  request id.
- `AUDIT_DB_CONTEXT=false` apaga sólo el contexto, no la auditoría: todo sigue registrándose, como `DB`.

Por eso `changed_by_type = 'DB'` no prueba que alguien entró a la base a mano: también es un proceso de consola, un
camino sin el middleware o un contexto que no se pudo fijar. Y `changed_by` en `NULL` con `BACKOFFICE` o `ADMIN` dice
el panel pero no la persona.

Para leerlo con el nombre resuelto:

```sql
SELECT a.audit_id, a.changed_at, a.source_table, a.record_id, a.operation,
       a.changed_by_type, a.app_source, act.full_name AS actor,
       a.changed_fields, a.old_data, a.new_data
FROM merchants_audit a
LEFT JOIN users act ON act.id = a.changed_by
WHERE a.allied_id = <comercio>
ORDER BY a.audit_id DESC;
```

## Los triggers de negocio

No auditan: cambian lo que se escribe. Están en `reglas.json` del toolkit, con el cuerpo en `reglas/` y la migración
de la que salieron.

| trigger | tabla | qué hace |
|---|---|---|
| `trg_user_requests_disbursed_at_bu` / `_bi` | `user_requests` | llena `disbursed_at` la primera vez que la solicitud entra en Autorizada; nunca pisa un valor puesto |
| `user_requests_congela_desembolsada` | `user_requests` | al entrar en Autorizada, con `disbursed_lender` en NULL y `lender_id > 0`, copia `lender_id` a `disbursed_lender`: congela la entidad que desembolsó |
| `allied_branches_congela_hash` | `allied_branches` | rechaza (`SIGNAL 45000`) cambiar un `hash` de sucursal que ya tiene valor: está impreso en los QR |
| `trg_user_requests_is_test_bi` | `user_requests` | al crear la solicitud, la marca `is_test = 1` si el cliente o el usuario corporativo lo son, para que no cuente en los reportes |
| `trg_*_ctopx_event_*` (seis) | `user_requests`, `creditop_x_requests_history`, `creditop_x_log`, `creditop_x_revolving_credits` | el outbox de eventos de CreditopX |

- Los cuerpos no llevan el id de un estado: llevan `{{estado:Autorizada}}` y el toolkit lo resuelve por nombre en cada
  base, porque `user_request_statuses` no está versionado y diverge entre ambientes.
- El backoffice nuevo cuenta con los dos de Autorizada: `ApplicationStatusService` da la solicitud por congelada
  (`disbursementFrozen`) sólo si tiene `disbursed_at` **y** `disbursed_lender`, y al cambiar a Autorizada a mano fija él
  mismo `disbursed_lender`.

## Qué está vivo en un ambiente

El repo dice lo que debería haber; lo que hay se mide, y **dev y prod no tienen lo mismo**:

```sql
SELECT EVENT_OBJECT_TABLE, TRIGGER_NAME, DEFINER, CREATED
FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA = 'creditop' ORDER BY CREATED;
SELECT * FROM audit_scope_applications;   -- vacía = ese módulo no audita nada
```

Con `bin/pg sql --target <t>` corre también en prod, por Redash. El toolkit tiene su propio chequeo
(`21_verificar_reglas.py`, `14_verificar_modulo.py`). La plataforma de datos del equipo (data-platform) muestra el
DDL de triggers, vistas y rutinas de las bases que tiene conectadas, pero no el cuerpo de las rutinas que su usuario
no puede leer. Un trigger que falta no da error en ningún lado: la regla simplemente deja de pasar (F-251).
