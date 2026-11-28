fix(backend-driven-form): key and id fields by their unique key, not their name

## Qué cambia y por qué

El formulario adicional de Banco Finandina tiene dos preguntas PEP. Cada una tiene sus campos «Nombre de la entidad», «Fecha de vinculación» y «Fecha de retiro», que se muestran con «Sí».

`DynamicSection` usaba `key={field.name}`. Con dos campos del mismo nombre, React recibe claves repetidas, avisa «Encountered two children with the same key» y, al mostrar y ocultar, duplica u omite campos. Medido así:
- Al alternar Sí/No entre las dos preguntas, una de las combinaciones dejaba visible un grupo de campos con las dos preguntas en «No».
- Lo que en la revisión se describió como «el formulario cargando varias veces» son esos grupos de campos
  duplicados que aparecían y quedaban al cambiar las respuestas. No hubo pedidos de red repetidos: el formulario no
  se vuelve a pedir al cambiar una respuesta.

Además, el `id` de cada input se armaba con el nombre (`field-${field.name}`), así que también se repetían en el DOM.

Ahora la clave y el `id` usan `field.formKey` (`field_<id>`), que es único.

## Qué se tocó

- `modules/loan-request-wizard/backend-driven-form/src/ui/components/DynamicSection.tsx`: `key={field.formKey}`.
- `DynamicField.tsx` y `fields/DynamicTextField.tsx`, `DynamicNumberField.tsx`, `DynamicSelectField.tsx`, `DynamicPercentField.tsx`, `DynamicCurrencyField.tsx`: el `id` del input con `field.formKey`.

Ningún selector del repo usa esos `id`.

## Cómo se comprobó (local)

Wizard local con el formulario 25 (el de Finandina) del servicio de formularios de desarrollo, tal como estaba ese día:
- dos preguntas Sí/No (322 y 323);
- cada una con tres campos hijos que se muestran con «si» (346-348 y 349-351), con los mismos nombres.

Se alternó Sí/No en las dos preguntas varias veces.
- **Con el código anterior:** la combinación «No / No» repetida dejó un grupo de campos visible, y la consola mostró tres avisos de claves repetidas.
- **Con el cambio:** las seis combinaciones muestran cada grupo sólo debajo de su pregunta con «Sí», sin avisos nuevos y sin `id` repetidos.
- `pnpm turbo run build --filter=loan-request-wizard` pasa.

Después de la prueba, el mismo día, el formulario 25 de desarrollo cambió a pedido de Finandina: los campos quedaron
sólo en la segunda pregunta. Con un solo grupo, el aviso ya no se dispara en ese formulario aunque este cambio no esté.
El arreglo sigue haciendo falta para cualquier formulario que repita nombres dentro de una sección.

El `id` de los inputs cambia en todos los formularios dinámicos (de `field-<nombre>` a `field-field_<id>`). Ningún
selector ni prueba del repo usa esos `id`.
