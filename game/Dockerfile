# EL JUEGO EN UN CONTENEDOR (2026-12-10, Miguel: «sí, prepáralo» —game/DESPLIEGUE.md—).
# 1) compilar: vite arma dist/ (las dependencias de desarrollo sólo viven acá);
# 2) correr: el servidor propio (servidor/produccion.mjs) con node, servidor/, el motor de src/ y las dependencias de producción
#    (el motor arma la ciudad con three: src/lib/objetos3d.js).
# Lo que se guarda (la pintura, las cuentas, las monedas, las baldosas) va en el volumen MYCITY_DATOS; la primera vez se le copia la
# ciudad publicada (datos/ciudades). public/models/pelos-ia no entra: el juego no lo usa (.dockerignore).
FROM node:26.12.0-slim AS compilar
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
# (GANCHOS=1: la imagen de PRUEBA, con los ganchos para los recorridos —src/lib/ganchos.js—; la de producción, sin ellos)
ARG GANCHOS=0
RUN VITE_GANCHOS=$GANCHOS npm run build && rm -f dist/cubo-visibles.html

FROM node:26.12.0-slim
WORKDIR /app
ENV NODE_ENV=production MYCITY_DATOS=/datos PORT=8080
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY servidor ./servidor
COPY src ./src
COPY --from=compilar /app/dist ./dist
COPY datos/ciudades ./datos-inicial/ciudades
VOLUME /datos
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=120s --retries=3 CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||8080)+'/api/salud').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["sh","-c","mkdir -p \"$MYCITY_DATOS\" && { [ -d \"$MYCITY_DATOS/ciudades\" ] || cp -r /app/datos-inicial/ciudades \"$MYCITY_DATOS/\"; } && exec node servidor/produccion.mjs --host=0.0.0.0"]
