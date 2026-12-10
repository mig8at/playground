feat(backoffice): pagos en caja por punto de venta, guardado y expuesto al backoffice

## Qué y por qué

Operaciones necesita prender o apagar, **por punto de venta**, la opción de que el comercio registre en caja los pagos de cuotas de Creditop X («Registrar pago» del portal del comercio). Lo pide cada comercio y lo cambia el KAM.

Hoy hay dos formas de apagarlo, y ninguna es por punto de venta: «Habilitar recaudo» (`lenders_by_allieds.enable_collection`) va por comercio × entidad y apaga todas las sedes; y la lista de comercios cuyos asesores comerciales no registran pagos sólo la cambia un comando que corre Tecnología. Las dos siguen como están: esa lista quita el permiso a un perfil de usuario, y este interruptor apaga el punto de venta para todos.

Este PR guarda el dato nuevo y lo expone al backoffice. La pantalla va en el PR de frontend-monorepo. Que el portal lo respete va en el PR de legacy-application: hasta que ese se despliegue, apagarlo queda guardado pero el portal no cambia. **Cómo se combinan, una vez desplegado ese:** «Registrar pago» se muestra sólo si están prendidos los dos, el de la entidad en el comercio y el del punto de venta del crédito.

## Qué cambia

- Migración `2026_12_10_120000_add_enable_payment_registration_to_allied_branches_table`: `allied_branches.enable_payment_registration`, booleana, **1 por defecto** (nada cambia al migrar). En MySQL va con `ALGORITHM=INSTANT` y `lock_wait_timeout = 5`, como `add_installment_freeze`: si una consulta larga tiene la tabla, falla a los 5 s en vez de encolar las consultas a sucursales, y se vuelve a correr. Correrla dos veces no hace nada.
- `Modules/Backoffice/App/Services/MerchantSectionsService.php`: la sección de puntos de venta devuelve `enablePaymentRegistration`.
- `Modules/Backoffice/App/Services/MerchantSectionsWriterService.php` y `Http/Requests/Sections/UpdateBranchRequest.php`: `PUT /merchants/{merchant}/branches/{branch}` acepta `enablePaymentRegistration` (booleano) y lo guarda por el mismo camino que el resto de la sede.
- `Modules/Backoffice/App/Services/MerchantEcommerceService.php`: el listado de tiendas en línea también lo devuelve (una tienda es un punto de venta).
- `app/Models/AlliedBranch.php`: cast booleano y fillable.
- Hasta que corra la migración, la sección lee la sede como que recibe pagos (como `embedded_origination`) y `UpdateBranchRequest` rechaza un guardado que traiga el interruptor con «Todavía no se puede cambiar «Pagos en caja»: falta correr su migración en esta base.». Ese guardado no escribe nada de la sede; uno que no lo traiga se guarda como siempre (el backoffice sólo lo manda si se tocó).

## Cómo se comprobó

- `Modules/Backoffice/tests/Unit/BranchPaymentRegistrationTest.php` (7 pruebas): nace prendido, apagar se lee de vuelta, se vuelve a prender, apagar una sede no toca la otra, guardar otro campo no lo toca, sólo acepta booleanos, y sin la columna la sección no se rompe y el cambio se rechaza. Pasan; `BranchPublicContactTest` tiene una que falla igual sin este cambio («the screen reads back what it saved»).
- La migración, en MySQL 8.0.35 sobre una copia de `allied_branches`: bajar, bajar otra vez, subir (las 50 filas quedaron en 1) y subir otra vez, sin errores; `lock_wait_timeout` vuelve a su valor.
- En local, con el backoffice contra la base local (comercio 94, sede 563): apagar y guardar dejó `enable_payment_registration = 0` en esa sede y la 901 siguió en 1; la ficha lo leyó de vuelta; prenderlo la dejó en 1.

## Orden de despliegue

1. Este PR y su migración (`php artisan migrate --path=database/migrations/2026_12_10_120000_add_enable_payment_registration_to_allied_branches_table.php`, sólo esa).
2. Después, el de frontend-monorepo. Antes de este PR el campo se descarta al validar (`$request->validated()`): el interruptor diría que guardó sin escribir nada.
3. El de legacy-application puede ir en cualquier momento: sin la columna, lee todas las sedes como que reciben pagos.
