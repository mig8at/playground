#!/bin/sh
# Sirve la rama CORE-654 de legacy-backend en :8020 (vendor y .env del checkout principal), con el atajo de staff local.
exec docker run --rm --name legacy-core654 --network legacy-backend_sail --add-host host.docker.internal:host-gateway -p 8020:8000 \
  -v "/Users/miguelochoa/Desktop/CREDITOP/github/legacy-backend-CORE-654-imei:/var/www/html" \
  -v "/Users/miguelochoa/Desktop/CREDITOP/github/legacy-backend/vendor:/var/www/html/vendor:ro" \
  -v "/Users/miguelochoa/Desktop/CREDITOP/github/legacy-backend/.env:/var/www/html/.env:ro" \
  -w /var/www/html/public -u 501:20 -e HOME=/tmp -e PHP_CLI_SERVER_WORKERS=6 \
  -e BACKOFFICE_ACCEPT_LOCAL_STAFF=1 -e BACKOFFICE_LOCAL_PRINCIPAL_ID=2 \
  --entrypoint '' sail-8.4/app php -S 0.0.0.0:8000 ../vendor/laravel/framework/src/Illuminate/Foundation/resources/server.php
