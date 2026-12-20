# Laboratorio sin internet (2026-12-20)

Cómo se armó el encierro donde se atacaron, en local, las rutas y el webhook de la tarea. Nada sale a internet:
la red de Docker es `--internal` y todo nombre DNS lo contesta el sumidero, que anota a qué host se quiso entrar.

## Piezas

| contenedor | IP | qué es |
|---|---|---|
| `lab-sink` | 172.30.160.53 | [`sink.py`](sink.py): DNS que contesta todo con su IP y anota el nombre; 80/443/8080/8443 anotan Host o SNI y cortan. No guarda cuerpos ni cabeceras |
| `lab-mimic` | 172.30.160.14 | mimic-service de `main`, compilado para linux (`go build ./cmd/http-server`), `-public-url http://172.30.160.14:8114` |
| `legacy-backend-mysql-1` | 172.30.160.33 | el MySQL local, conectado también a la red; la app usa `creditop_lab`, una copia de `creditop` |
| `lab-app` | 172.30.160.80 | legacy-application de `main` (`git archive origin/main` + el `vendor` del clon, mismo `composer.lock`), `php -S` |
| `lab-backend` | 172.30.160.81 | legacy-backend de `main`, para [`p4.php`](p4.php) |

Todos montan un `resolv.conf` con `nameserver 172.30.160.53`, así que no usan el DNS de Docker.

## Pasos

```sh
# copia de la base (la original no se toca)
docker exec legacy-backend-mysql-1 sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD" -e "CREATE DATABASE creditop_lab" && mysqldump -uroot -p"$MYSQL_ROOT_PASSWORD" --single-transaction --routines --triggers --set-gtid-purged=OFF creditop | mysql -uroot -p"$MYSQL_ROOT_PASSWORD" creditop_lab'
docker exec legacy-backend-mysql-1 sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD" -e "GRANT ALL ON creditop_lab.* TO \"creditop\"@\"%\""'

# la red sin salida, el sumidero y Mimic
docker network create --internal --subnet 172.30.160.0/24 lab160
docker run -d --name lab-sink --network lab160 --ip 172.30.160.53 -v $LAB:/lab --entrypoint python3 sail-8.4/app:latest /lab/sink.py 172.30.160.53
docker run -d --name lab-mimic --network lab160 --ip 172.30.160.14 -v $LAB/mimic-linux:/mimic:ro --entrypoint /mimic sail-8.4/app:latest -addr :8114 -public-url http://172.30.160.14:8114
docker network connect --ip 172.30.160.33 lab160 legacy-backend-mysql-1

# la app: el .env del clon con DB_HOST=172.30.160.33, DB_DATABASE=creditop_lab, CACHE/SESSION=array, QUEUE=sync,
# MAIL=log y, en legacy-backend, las variables que publica Mimic en /api/spaces/local
docker run -d --name lab-app --network lab160 --ip 172.30.160.80 -e PHP_CLI_SERVER_WORKERS=8 \
  -v $LAB/resolv.conf:/etc/resolv.conf:ro -v $LAB/legacy-application:/app -w /app --entrypoint php sail-8.4/app:latest -S 0.0.0.0:8000 -t public
# modo producción: -e APP_ENV=production -e EXPERIAN_HOST=https://experian-de-produccion.lab (un host de mentira)
#                  -e TWILIO_SID=AC…lab -e TWILIO_AUTH_TOKEN=… (llaves de mentira)

# un ataque, desde adentro de la red
docker run --rm --network lab160 --entrypoint sh sail-8.4/app:latest -c 'curl -s -H "Host: api.localhost" http://172.30.160.80:8000/experian-batch'
```

## Desarmar

```sh
docker rm -f lab-app lab-backend lab-sink lab-mimic
docker network disconnect lab160 legacy-backend-mysql-1 && docker network rm lab160
docker exec legacy-backend-mysql-1 sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD" -e "REVOKE ALL ON creditop_lab.* FROM \"creditop\"@\"%\"; DROP DATABASE creditop_lab"'
```
