feat(authz): resolver las rutas comodín del gateway por método y path

## Qué cambia y por qué

El gateway del backoffice de desarrollo llegó al tope de 300 rutas por API (prod está en 282): cada endpoint de
legacy se publica como una ruta propia, y el deploy de las rutas nuevas falla con `Maximum number of Routes for this
API has been reached`. La salida es publicar todo el backoffice de legacy detrás de una ruta comodín,
`ANY /legacy-api/backoffice/{proxy+}`. Pero detrás de un comodín `$context.routeKey` es el mismo para todos los
endpoints, y el autorizador busca el permiso por routeKey.

Este cambio hace que el autorizador resuelva las rutas comodín:

- Si el routeKey termina en `{proxy+}`, busca el endpoint con el método (`requestContext.http.method`) y el path
  (`pathParameters.proxy`, sin depender del stage ni del mapping del dominio) contra los patrones de la tabla de rutas.
- La prioridad es la de API Gateway: segmento por segmento, el literal le gana al parámetro
  (`lenders/catalog/{lender}` antes que `lenders/{lender}/rules`; `merchants/filter-options` antes que
  `merchants/{merchant}`). El id del recurso sale del patrón que encajó.
- Lo que no encaja en ningún patrón se niega como hoy (`unknown_route`), sin llamar a Cerbos: una ruta de legacy que
  no tiene permiso en la tabla sigue sin ser alcanzable.
- Un path con `.`, `..`, un segmento vacío (`//` o la barra final), una `\` o un `.`, `/` o `\` codificados
  (`%2e`, `%2f`, `%5c`) se niega (`unsafe_path`): el backend podría normalizarlo a otro endpoint que el autorizado.
  El path no se decodifica: el id llega a Cerbos igual que por una ruta explícita, y la guarda vale tanto si el
  gateway entrega `pathParameters.proxy` codificado como decodificado.
- Las rutas publicadas una por una deciden igual que antes. El registro de la decisión suma `matched_route`.

**Condición para publicar el comodín:** la caché del autorizador en el gateway tiene que ir por token, método y path,
no por routeKey, en el MISMO cambio que publica la ruta `{proxy+}`. Con la caché por routeKey, un Allow de cualquier
endpoint (el `/me` abierto, por ejemplo) se reutilizaría 60 s para cualquier otro del prefijo, incluidos PUT y DELETE;
el autorizador no lo puede impedir porque la caché es del gateway. El PR de infrastructure hace las dos cosas juntas y
va desplegado después de éste.

## Archivos

- `src/authz/proxyRoute.js` (nuevo): reconocer la ruta comodín, compilar los patrones de la tabla con su prioridad y
  resolver el pedido.
- `src/authz/decide.js`, `src/authz/index.js`: la decisión resuelve el comodín antes de buscar el permiso.
- `index.js`: `matched_route` en el registro de la decisión; el comentario de la caché.
- `README.md`: la ruta comodín y la caché.
- `test/proxy-route.test.js` (nuevo).

## Cómo se comprobó

- `npm test`: 82 tests OK (70 de antes + 12 nuevos): permiso e id por el comodín, el método cuenta (un `DELETE` que no
  está en la tabla se niega), la prioridad del literal, endpoints que no están en la tabla, otro prefijo, paths
  inseguros, el `/me` abierto y una ruta explícita sin cambios.
- Cada una de las rutas de legacy de la tabla empaquetada, pedida por el comodín, resuelve a sí misma (test). Con las
  tablas de authz-policies: `main` (287 rutas, 194 de legacy) y `develop` (295, 202 de legacy), todas resuelven a sí
  mismas.
- Tres roturas a propósito, revertidas: invertir la prioridad (2 tests fallan), quitar la guarda de paths (1) e
  ignorar el método (3).
- La prioridad no depende del orden de la tabla (test con la tabla rotada): el orden compara sólo patrones del
  mismo largo, así que es transitivo.
- **No hubo una corrida de punta a punta por el comodín**, ni en local (el gateway local no lo simula) ni en dev:
  queda para cuando se despliegue en dev, mirando un evento real (`pathParameters.proxy` y `matched_route` en el
  registro de la decisión).
