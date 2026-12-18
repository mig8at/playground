# Probar la cascada de centrales con Mimic (guía para QA)

Fuera de producción, las centrales de riesgo (Ágil Data, Mareigua, TusDatos, Experian), el OTP, la biometría y las
APIs de las entidades no se consultan de verdad: las contesta **Mimic**.

- Consola: **https://mimic.creditop.com** (pide la VPN).
- Hoy está conectado en **local y qa**. dev y staging siguen en la lambda vieja: lo que le dictes a Mimic no les llega.
- Todo lo de abajo está verificado en el código de `main` de legacy-backend y mimic-service (18-12-2026).

---

## 1. Lo mínimo para no perder tiempo

1. **Usá una cédula nueva en cada prueba.** El backend guarda al cliente por cédula, y si esa cédula ya consultó una
   central en el último mes, **no vuelve a preguntar**: usa lo guardado. Un dictado hecho después de la primera
   consulta no llega.
2. **Dictá antes de empezar la solicitud**, no a mitad.
3. **Escribí el nombre JUAN CARLOS PEREZ GOMEZ** en el formulario. Es la persona que contesta Mimic por defecto (ver §2).
4. **Lo dictado es común a todos los ambientes** y vence a las 24 h (máximo 7 días). Una cédula dictada para qa vale en
   local también.
5. ⚠ **No borres todo lo dictado** (`DELETE /api/dictations` sin cédula): se lleva lo de todos.

---

## 2. La persona por defecto

Sin dictar nada, todas las centrales contestan a la misma persona, **con la cédula que pediste**:

| dato | valor |
|---|---|
| nombre | JUAN CARLOS PEREZ GOMEZ |
| documento | CC, la cédula que pediste |
| género · edad | M · 35 |
| expedición | 2009-06-16, Bogotá |
| Experian | score 826, 5 consultas en 6 meses, sin moras ni negativos |
| Ágil Data | empleado, con aportes hasta el mes pasado |
| TusDatos | «coincide» con cualquiera |

---

## 3. Cómo se dicta

**Opción A · el perfil (lo más fácil).** Cambia lo que contestan Ágil Data y Experian con unos pocos datos. Se abre una
URL en el navegador:

```
https://mimic.creditop.com/qa/profile?document=<cédula>&name=JUAN%20CARLOS%20PEREZ%20GOMEZ&income=2500000&months=13&occupation=Empleado&score=700&inquiries=1&cards=1&arrears=0&negatives=0
```

Para borrarlo: `https://mimic.creditop.com/qa/profile?document=<cédula>&clear=1`

Lo que no mandes queda como en la persona por defecto. ⚠ **Sin `income`, Ágil Data ignora el perfil** y contesta lo de
siempre.

**Opción B · la respuesta entera de una central**, para un caso que el perfil no cubre:

```bash
curl -X PUT https://mimic.creditop.com/api/dictations/<central>/<cédula> -d '{"status":200,"body":{…}}'
curl https://mimic.creditop.com/api/dictations?document=<cédula>            # qué hay dictado
curl -X DELETE https://mimic.creditop.com/api/dictations/<central>/<cédula>  # borrar el de esa central
```

`<central>`: `agildata`, `mareigua`, `tusdatos`, `experian`. La consola web hace lo mismo con botones, y la
documentación completa de la API está en `https://mimic.creditop.com/api/openapi.json`.

**Opción C · el rechazo de una entidad** (preaprobación): `{"route":"<ruta>","scenario":"rejected"}`. La lista de
escenarios de cada entidad está en la consola.

---

## 4. Qué mueve cada perilla del perfil

| perilla | qué cambia | qué decisión mueve |
|---|---|---|
| `income` | el ingreso de cada aporte en Ágil Data y el ingreso estimado de Experian (Quanto) | el ingreso mínimo de los perfiles, el cupo y la respuesta «ingreso» del formulario |
| `months` | cuántos meses de aportes | la continuidad laboral. Va **por escalones: 12, 6, 3 o 0**. Una regla que pide 8 meses en la práctica pide 12 |
| `occupation=Independiente` | el empleador es la propia persona | la ocupación (Independiente) y la respuesta «situación laboral» |
| `score` | el score de Experian | el score mínimo de los perfiles y el umbral de score de CreditopX |
| `inquiries` | consultas en los últimos 6 meses | el máximo de consultas (en CreditopX no cuentan las que hizo Creditop) |
| `arrears` | créditos en mora hoy | el máximo de moras vigentes |
| `negatives` | reportes negativos en los últimos 12 meses | el máximo de negativos |
| `cards` | cuántas tarjetas activas trae el reporte | el mínimo de tarjetas |
| `name` | el nombre de Ágil Data | si el nombre coincide o no (ver §5) |

No hay perilla de edad ni de género: para cambiarlos hay que dictar la respuesta entera de Ágil Data (`edad`, `genero`).

---

## 5. La cascada: qué dictar para recorrer cada rama

Aplica a los comercios que van por el **flujo viejo** de KYC (la mayoría; ver §8). Las centrales se consultan al
guardar los datos personales, en este orden:

| quiero ver… | qué hago | qué pasa |
|---|---|---|
| el camino feliz | nada | Ágil Data confirma la identidad. **Mareigua y TusDatos no se consultan** |
| que entre Mareigua | dictar «sin información» a Ágil Data (abajo) | pasa a Mareigua, que confirma |
| que entre TusDatos | dictar «sin información» a Ágil Data **y** a Mareigua | pasa a TusDatos, que confirma |
| el salto directo a TusDatos | escribir un nombre distinto de JUAN CARLOS PEREZ GOMEZ | el nombre no coincide: salta Mareigua y va a TusDatos |
| una central caída | el conmutador de centrales (§6) | pasa a la siguiente |

Después viene Experian, que lo decide la **sucursal**: se compra siempre si tiene una entidad CreditopX o está en la
lista de bypass, y si no, según la frecuencia del comercio y las reglas de disparo de la sucursal.

**Los dictados de «sin información»:**

```bash
# Ágil Data
curl -X PUT https://mimic.creditop.com/api/dictations/agildata/<cédula> \
  -d '{"status":200,"body":{"usuario":null,"respuesta":null,"codConsulta":"14744568681490196","codRespuesta":"02","observaciones":"No se encontró información del afiliado."}}'

# Mareigua
curl -X PUT https://mimic.creditop.com/api/dictations/mareigua/<cédula> \
  -d '{"status":200,"body":"{\"fecha\":\"2026-12-14T10:00:00.000-05:00\",\"genero\":\"\",\"aportantes\":[],\"consulta_id\":1916660000,\"respuesta_id\":2,\"primer_nombre_persona_natural\":\"\",\"segundo_nombre_persona_natural\":\"\",\"primer_apellido_persona_natural\":\"\",\"segundo_apellido_persona_natural\":\"\",\"numero_identificacion_persona_natural\":\"{{.Document}}\",\"tipo_identificacion_persona_natural_id\":1}"}'
```

---

## 6. ⚠ Un error dictado NO es una central caída

Si le dictás a una central un error (un 500, por ejemplo), el backend **no se cae**: usa en silencio unos datos de
prueba fijos (de otra persona) y sigue. El flujo «termina bien» con datos que nadie pidió, y parece que tu dictado no
cambió nada.

Para probar una central caída, se usa el **conmutador de centrales** del backend, por cédula y central:

```
POST /api/backoffice/risk-central-overrides
{"document":"<cédula>","central":"agildata","mode":"fail","ttl_minutes":120}
```

- `mode`: `fail` (caída), `real` (el proveedor de verdad, **se paga**), `mock` (lo de siempre).
- Vence a las 2 h por defecto (máximo 24 h). Nunca funciona en producción.
- Pide sesión de staff del backoffice (es la API del backoffice de ese ambiente).
- Si contesta 404, el conmutador no está encendido en ese ambiente.

---

## 7. Lo que las centrales mueven más allá del perfilamiento

Cuando Ágil Data (o Mareigua) confirma, el backend **reescribe tres respuestas del formulario** de esa solicitud con lo
que trajo la central:

- **situación laboral** (Empleado, Independiente o Desempleado),
- **ingreso** (el promedio de los últimos tres meses de aportes),
- **reportes negativos** («no»).

Esas tres respuestas son las que leen las **reglas duras del listado** y las **reglas de disparo de Experian**. O sea:
con `income` y `occupation` también movés qué entidades salen del listado y si se compra Experian. Y lo que la persona
haya escrito en esos campos queda pisado.

Otras dos cosas que confunden:

- **Sin reporte de Experian, los perfiles de CreditopX se niegan.** Si la sucursal no compró Experian, la prueba nunca
  llega a score, consultas ni moras.
- **Las reglas duras sólo sacan del listado a las entidades CreditopX** (y a las de cupo rotativo). A las demás las dejan
  con «probabilidad muy baja», porque decide la entidad.

Lo que Mimic **no** decide: el orden y la probabilidad del listado, y el cupo de CreditopX, que lo calcula el motor del
backend con lo que guardaron las centrales.

---

## 8. Límites que hay que tener presentes

- **Comercios en el pipeline nuevo de KYC.** En qa hoy son los comercios **91, 196 y 237**. Ahí las centrales las compra
  otro servicio (risk-service), que no está verificado que hable con Mimic. Lo de §5 y §6 no aplica sin medirlo antes.
- **dev y staging** todavía no usan Mimic.
- Mimic **no** imita el cupo de CreditopX, BCP, Wompi, Payvalida ni la API de Corbeta.

Cualquier duda, me escribís.
