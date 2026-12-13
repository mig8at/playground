# Recorridos: jugar como un usuario

Pruebas de punta a punta de mycity, hechas como las haría una persona: entra, camina, compra monedas, pinta y publica.

Viven en el harness, junto a las pruebas por niveles (`../pruebas`). En qué se diferencian de ellas:

- Usan **el ratón y el teclado de verdad**, por el protocolo de DevTools. El navegador los da por del usuario, como un clic real.
- Lo único que no se hace a mano es caminar hasta un lugar: `irA()` pone al jugador ahí, como si hubiera caminado.
- **No tocan tu ciudad.** El lanzador levanta un servidor de desarrollo propio con una base temporal y el pago simulado, y al terminar la borra.
  Lo que publican, compran o toman no queda en `:5181` ni deja paredes protegidas.
- Cada paso deja una foto. Al final queda un informe en HTML con todos los pasos.

## Correrlos

```bash
npm run recorridos
```

```bash
node harness/recorridos/correr.mjs --solo=pintar
```

| opción | para qué |
|---|---|
| `--solo=a,b` | sólo los recorridos cuyo nombre contenga eso |
| `--lento=ms` | una pausa después de cada clic o tecla, para seguirlo con calma |
| `--ancho=1400 --alto=860` | el tamaño de la ventana |
| `--contra=URL --borrable` | contra un servidor que ya corre, por ejemplo el de prueba antes de abrir. **Escribe en su base**: por eso pide `--borrable` |

El resultado queda en `harness/recorridos/.salida/<fecha>/` (fuera de git):

- `informe.html`, que se abre en el navegador;
- `informe.json`;
- una carpeta por recorrido con la foto de cada paso.

Sale con 1 si alguno falla.

## Los que hay

| recorrido | qué hace |
|---|---|
| `1-entrar` | Abre Bogotá con un nombre nuevo, recibe su apartamento y sus monedas, camina con W, despega y aterriza con V |
| `2-monedas` | Abre la tienda desde el saldo, ve las monedas del día, compra un Puñado (pago de prueba) y cierra con Esc |
| `3-pintar` | Señala un edificio con Mayús y clic y dice «Sí, pintar»; la obra pide elegir las baldosas: las elige con T arrastrando (se frena en su cupo), compra una más y la elige; pinta dos trazos (sólo quedan en lo elegido), cambia su color con el balde y publica |
| `4-sin-monedas` | Elige baldosas hasta su cupo; compra de a una hasta quedarse sin monedas; la obra dice cuánto falta para otra y «Comprar monedas» abre la tienda encima; compra un Cofre, cierra con Esc, compra una más, la elige, la rellena con el balde y publica. Si un edificio no se deja pintar (otro recorrido lo protegió), sigue con el siguiente |

Los jugadores se llaman `rec-<recorrido>-<hora>`. No empiezan con `prueba` porque a ésos el juego no les entrega el apartamento de entrada.

## Escribir uno nuevo

Un archivo `casos/<n>-<nombre>.mjs` que exporte `titulo`, `descripcion` y `recorrer(J)`. Cada acción va en un paso:

```js
export const titulo='Comprar monedas';
export const descripcion='Abre la tienda desde el saldo y compra un Puñado.';
export async function recorrer(J){
 await J.paso('Abre la ciudad',()=>J.entrar());
 await J.paso('Toca el saldo',async()=>{await J.clic('.monedas-btn');await J.esperar(`document.querySelector('.monedas')`);});
 await J.paso('Compra un Puñado',async()=>{await J.clic({texto:'Puñado'});return J.texto('.monedas-btn');});}
```

Lo que devuelve un paso aparece junto a él en el informe. Si un paso falla, el recorrido se corta ahí, con la foto.

Lo que tiene el jugador `J` (`jugador.mjs`):

| | |
|---|---|
| `entrar()` | abre la ciudad con su nombre y espera que cargue |
| `irA({x, z, mira})` | lo pone en un lugar, mirando hacia otro |
| `clic(selector \| {texto})`, `clicEn(x, y)` | un clic real, en un elemento o en un punto de la pantalla |
| `arrastrar([{x, y}…])` | apretar, moverse de a poco y soltar: un trazo |
| `rueda(x, y, delta)` | la rueda del ratón |
| `tecla('KeyG')`, `sostener('KeyW', ms)`, `mantener` / `soltar` | el teclado |
| `esperar(expresión, {ms, que})` | hasta que algo de la página sea verdad |
| `ver(expresión)`, `json(cuerpo)`, `texto(selector)` | leer la página. `window.__demo` son los ganchos del juego en desarrollo |
| `foto(nombre)` | una captura de más, además de la de cada paso |
