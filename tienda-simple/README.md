# creditop.tienda-simple

Tema mínimo para la tienda de pruebas `creditop.myvtex.com`: elegir una bicicleta, carrito y pago. Existe para
probar el checkout de Creditop; el checkout no es parte del tema (VTEX lo sirve aparte) y este tema no lo toca.

- `store/blocks/home.jsonc`: título y grilla de la categoría 2 (Bicicletas).
- `store/blocks/search.jsonc`: categorías y búsqueda, la misma grilla.
- `store/blocks/product.jsonc`: tarjeta de la grilla y página del producto.
- `store/blocks/header.jsonc`, `footer.jsonc`: logo + carrito; una línea de pie.
- `styles/css/`: los pocos estilos propios.
- `checkout-ui-custom/checkout6-custom.css`: el logo de Creditop en el encabezado del checkout (la configuración
  del checkout en el admin está bloqueada por facturas; este builder la evita y viaja con el tema).
- `checkout-ui-custom/checkout6-custom.js`: los campos del auto-onboarding de Creditop en el checkout.
- `store/blocks/orderplaced.jsonc`: la página de pedido realizado.

## Probarlo sin tocar la tienda

    vtex login creditop           # lo hace Miguel: es interactivo
    vtex use <nombre>             # un workspace de DESARROLLO (sólo minúsculas y números), nunca master
    vtex link                     # se ve en https://<nombre>--creditop.myvtex.com (pide login del admin)

`pruebatema`, el workspace que nombraba este README, se borró el 2026-11-06; el de desarrollo que queda es `pruebas`,
donde también se linkea el conector ([`VTEX.md`](VTEX.md), arriba). Con dos temas instalados en un workspace, el anterior
gana la página de inicio: desinstalalo ahí.

⚠ `master` es PRODUCCIÓN: su condición de pago cobra en prod. Para comprar contra qa, `make harness-vtex TARGET=qa`
([`VTEX.md`](VTEX.md)).

## Lo que costó

- El inicio usa `header.full`, no `header`: con sólo `header`, VTEX pone su encabezado por defecto (buscador, login).
- La galería va dentro de `search-content`; directa en el layout, la consulta trae los productos y no se pinta ninguno.
- Con Intelligent Search, la categoría de `customQuery` va por su slug (`bicicletas`), no por su id.

## Ponerlo en la tienda (cuando se apruebe)

⚠ Esto publica e instala en `master`, la producción de la cuenta: lo hace Miguel, no un agente.

    vtex release patch stable && vtex publish
    vtex use master && vtex install creditop.tienda-simple@0.x
    # y desinstalar el tema anterior si sigue instalado
