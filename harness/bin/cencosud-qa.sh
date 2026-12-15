#!/usr/bin/env bash
# cencosud-qa.sh — una persona NUEVA para probar a mano Cencosud en qa desde el asesor, con los mocks listos para ella.
# Autocontenido: no llama a ningún otro archivo. Pide bash, curl, python3 y, para la base, el cliente `mysql` o Docker
# (usa la imagen mysql:8). La base de qa y el servicio de códigos son internos: hace falta la VPN de dev.
#
#   ./cencosud-qa.sh [--amount 1000000]   persona nueva: le dicta las centrales e imprime los datos para el wizard
#   ./cencosud-qa.sh otp [celular]        el código que le llegó al celular (por defecto, el de la última persona).
#                                         Se pide DESPUÉS de tocar «Continuar» en la pantalla del celular
#   ./cencosud-qa.sh last                 vuelve a imprimir la última persona
#
# Qué hace con cada persona:
#   · la CÉDULA empieza en 2997. Los mocks de preaprobación la aprueban por regla fija: Credifamilia (fianza anticipada
#     del 18 %; la primera consulta sale pendiente y la segunda aprobada) y Crédito 365 (todo menos 3650–3655).
#   · comprueba en la base que la cédula y el celular no tengan un cliente activo (si no hay base, avisa y sigue).
#   · le DICTA al mock de centrales de qa Ágil Data, Mareigua y Experian para esa cédula, con el nombre que se va a
#     escribir (la identidad lo compara letra por letra): empleado, 2.500.000, 13 meses, score 700. Lo dictado vive en la
#     memoria de las copias del mock: conviene correrlo justo antes de probar.
#
# Lo que NO puede revisar y tiene que estar hecho (ya lo está desde el 2026-12-14): el `mock_api_url` de Crédito 365 y
# Credifamilia en la credencial de Cencosud (va cifrada) y el desvío a mocks prendido en el servicio de preaprobación.
# No escribe nada en la base.
set -euo pipefail

# ── LLAVES: la base de qa (la compartida de dev, qa y staging). Se pueden dejar vacías y pasarlas por el entorno. ──
DB_HOST="${DB_HOST:-}"
DB_PORT="${DB_PORT:-3306}"
DB_NAME="${DB_NAME:-}"
DB_USER="${DB_USER:-}"
DB_PASSWORD="${DB_PASSWORD:-}"

# ── Lo fijo de la prueba ──
BRANCH_HASH="10c7f0ec"                      # la sucursal de Cencosud con el asesor de prueba
ALLIED_ID=364                               # Cencosud
FRONT="https://originaciones-qa.dev.creditop.com"
ADVISOR="c${BRANCH_HASH}-fake@creditop.com"
RISK_MOCK="https://mimic.creditop.com/qa"   # el mock de centrales de qa: mimic desde el 2026-12-15 (antes, el lambda 9b6r8ticg0)
OTP_SERVICE="http://otp-service.inertia-develop:8083"                               # el servicio de códigos (VPN)
BIRTH="1990-05-14"
ISSUE="2010-08-20"
INCOME=2500000
MONTHS=13
SCORE=700
STATE_DIR="${XDG_CACHE_HOME:-$HOME/.cache}/cencosud-qa"
LAST="$STATE_DIR/last.env"

say()  { printf '%s\n' "$*"; }
warn() { printf '  ⚠ %s\n' "$*"; }
die()  { printf 'cencosud-qa: %s\n' "$*" >&2; exit 2; }
command -v curl >/dev/null || die "falta curl"
command -v python3 >/dev/null || die "falta python3"

# ── La base: con el cliente mysql si está; si no, con la imagen mysql:8 de Docker. Devuelve 3 si no se puede. ──
# Se decide UNA vez, fuera de las subshells: «mysql», «docker» u «off» (sin llaves o sin cliente).
if [ -z "$DB_HOST" ] || [ -z "$DB_USER" ] || [ -z "$DB_NAME" ]; then DB_STATE=off; DB_WHY="faltan las llaves de la base"
elif command -v mysql >/dev/null; then DB_STATE=mysql
elif command -v docker >/dev/null && docker info >/dev/null 2>&1; then DB_STATE=docker
else DB_STATE=off; DB_WHY="no hay cliente mysql ni Docker"; fi
sql() {
  case "$DB_STATE" in
    mysql)  MYSQL_PWD="$DB_PASSWORD" mysql -h "$DB_HOST" -P "$DB_PORT" -u "$DB_USER" -D "$DB_NAME" -N -B -e "$1" 2>/dev/null ;;
    docker) docker run --rm -i -e MYSQL_PWD="$DB_PASSWORD" mysql:8 \
              mysql -h "$DB_HOST" -P "$DB_PORT" -u "$DB_USER" -D "$DB_NAME" -N -B -e "$1" 2>/dev/null ;;
    *) return 3 ;;
  esac
}

# ── Lo que no se hace bien en bash: armar las respuestas de las centrales, dictarlas y pedir el código ──
read -r -d '' PY <<'PYEOF' || true
import json, re, sys, time, datetime, urllib.request, urllib.error, concurrent.futures as cf

def http(method, url, body=None, headers=None, timeout=25):
    data = None if body is None else json.dumps(body).encode()
    h = {"Content-Type": "application/json", **(headers or {})}
    try:
        with urllib.request.urlopen(urllib.request.Request(url, data=data, headers=h, method=method), timeout=timeout) as r:
            return r.status, r.read().decode("utf-8", "replace")
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode("utf-8", "replace")
    except Exception:
        return None, None

def months_back(k):
    t = datetime.date.today(); m = t.year * 12 + t.month - 1 - k
    return m // 12, m % 12 + 1

def agildata(doc, ibc, months, name):
    pagos = []
    for k in range(months):
        y, m = months_back(k)
        pagos.append({"id": k + 1, "ibc": ibc, "periodo": int(f"{y}{m:02d}"), "fechaPago": f"{y}-{m:02d}-15 00:00:00",
                      "diasCotizados": 30, "valorCotizacionObligatoria": round(ibc * 0.115)})
    # empleador distinto de la persona = Empleado (el backend lo deduce comparando los dos nombres)
    return {"usuario": None, "codRespuesta": "01", "observaciones": "Consulta Exitosa.", "codConsulta": 14744568681490196,
            "respuesta": {"type": "aorg.asofondos.agildata.domain.AfiliadoDetalladoa", "fechaVinculacion": None,
                          "datosBasicos": {"edad": 25, "type": "org.asofondos.agildata.domain.AfiliadoDatosBasicos", "genero": "M",
                                           "nombre": name, "tipoId": "CC", "numeroId": doc, "viabilidad": None},
                          "detalladoEmpleos": [{"id": 1, "pagos": pagos, "nombreEmpleador": "STANGERSON SAS", "telefonoEmpleador": None,
                                                "direccionEmpleador": None, "identifiacionEmpleador": "900101010",
                                                "tipoIdentifiacionEmpleador": "NI"}]}}

def mareigua(doc, ibc, months, name):
    w = name.split(); n1, n2, a1, a2 = (w + ["", "", "", ""])[:4] if len(w) >= 4 else (w[0], "", w[1], w[2] if len(w) > 2 else "")
    pagos = []
    for i in range(months):
        y, m = months_back(i + 1)
        pagos.append({"ingresos": ibc, "total_ingreso": ibc, "ingreso_neto": ibc, "realizo_pago": True, "retefuente": 0,
                      "indemnizacion": 0, "bonificaciones": 0, "deducciones_ley": round(ibc * 0.115), "otras_deducciones": 0,
                      "ano_periodo_validado": y, "mes_periodo_validado": m})
    return {"fecha": datetime.datetime.now().strftime("%Y-%m-%dT%H:%M:%S"), "respuesta_id": 4, "consulta_id": 1916660000, "genero": "M",
            "primer_nombre_persona_natural": n1, "segundo_nombre_persona_natural": n2,
            "primer_apellido_persona_natural": a1, "segundo_apellido_persona_natural": a2,
            "numero_identificacion_persona_natural": doc, "tipo_identificacion_persona_natural_id": 1,
            "AFP": "COLPENSIONES", "EPS": "COMPENSAR", "servidor_publico": False,
            "aportantes": [{"nivel_riesgo": "Bajo", "media_ingresos": ibc, "minimo": ibc, "maximo": ibc, "promedio_ingresos": ibc,
                            "CIIU_aportante": "8412", "regimen": "", "tipo_contrato": "", "fecha_ingreso": "",
                            "tipo_cotizante_persona_natural": 1, "tiene_novedad_retiro_actualmente": False,
                            "tiene_novedad_ingreso_actualmente": False, "resultado_pagos": pagos}]}

def dictate(base, doc, central, value):
    s, _ = http("POST", f"{base}/mockoon-admin/global-vars", {"key": f"{central}_{doc}", "value": json.dumps(value)},
                {"Authorization": "Bearer mock-admin"})  # token fijo y público del admin del mock
    return s == 200 or s == 201 or s == 204

def spread(write, read, writes=12, reads=12, rounds=6):
    # El mock corre en varias copias y cada una guarda lo dictado en su memoria: se dicta muchas veces a la vez y no se
    # da por hecho hasta que ninguna lectura contesta otra cosa (y al menos la mitad contestó).
    hits = answered = 0
    with cf.ThreadPoolExecutor(max_workers=max(writes, reads)) as ex:
        for _ in range(rounds):
            list(ex.map(lambda _: write(), range(writes)))
            got = list(ex.map(lambda _: read(), range(reads)))
            answered = sum(g is not None for g in got); hits = sum(g is True for g in got)
            if hits == answered and answered * 2 >= reads:
                return True, hits, answered
    return False, hits, answered

def hdcplus(base, doc):
    s, t = http("POST", f"{base}/experian/cs/credit-history/v1/hdcplus",
                {"identifyingUser": {"person": {"personId": {"personIdNumber": doc}}}})
    try: return json.loads(t) if s == 200 else None
    except Exception: return None

def cmd_dictate(base, doc, name, income, months, score):
    ok_all = True
    agil = agildata(doc, income, months, name)
    def agil_read():
        s, t = http("GET", f"{base}/agildata/agildata-services/rest/afiliado/historicoDetalladoEmpleo/CC/{doc}", timeout=15)
        return None if s != 200 else (name in t and str(income) in t)
    ok, h, n = spread(lambda: dictate(base, doc, "agildata", agil), agil_read)
    print(f"  Ágil Data {'✓' if ok else '✗'} {name} · Empleado · {income} · {months} meses · {h}/{n} lecturas"); ok_all &= ok

    mar = mareigua(doc, income, months, name)
    def mar_read():
        s, t = http("POST", f"{base}/mareigua/consultas", {"NumeroEmpleado_id": doc}, timeout=15)
        if s != 200: return None
        try: r = json.loads(t)
        except Exception: return None
        return int(r.get("respuesta_id", 0)) == 4 and int((r.get("aportantes") or [{}])[0].get("media_ingresos", 0)) == income
    ok, h, n = spread(lambda: dictate(base, doc, "mareigua", mar), mar_read)
    print(f"  Mareigua {'✓' if ok else '✗'} {income} · {months} meses · {h}/{n} lecturas"); ok_all &= ok

    # Experian: se le pide su reporte para esa cédula (~250 KB), se le cambia lo que miran las categorías y se le dicta.
    report = None
    for _ in range(4):
        got = hdcplus(base, doc); r = (got or {}).get("ReportHDCplus") or {}
        if not r.get("models") or not ((r.get("agregatedInfo") or {}).get("overview") or {}).get("principals"): continue
        r["models"][0]["scoreValue"] = score
        r["agregatedInfo"]["overview"]["principals"].update({"consultedLast6Months": 1, "currentNegativeCredits": 0,
            "negativeHistoricalLast12Months": 0, "maturationSince": "2015-03-26"})
        r["creditCard"] = [{"idNumber": "CC-SYNTH-1", "status": {"account": {"businessAccountStatus": "01"}, "payment": {"businessBureauEvent": "01"}},
                            "creditCardAccount": {"businessBehaviourVectorProduct": "NNNNNNNNNNNN"},
                            "values": [{"availableBalance": 1000, "debtBalance": 0, "valueMonthlyPayment": 0}]}]
        quanto = [p for p in ((r.get("productValueList") or [[]])[0] or []) if int(p.get("productCode", 0)) == 62]
        avg = round(income / 1000)
        for k, v in enumerate([avg, round(avg * 0.7), round(avg * 1.3)]):
            if k < len(quanto): quanto[k]["value"] = v
        report = got; break
    if report is None:
        print("  Experian ✗ no pude leer su reporte para dictarlo"); ok_all = False
    else:
        def exp_read():
            back = hdcplus(base, doc)
            if not back: return None
            r = back.get("ReportHDCplus") or {}
            return (r.get("models") or [{}])[0].get("scoreValue") == score and \
                   ((r.get("agregatedInfo") or {}).get("overview") or {}).get("principals", {}).get("consultedLast6Months") == 1
        ok, h, n = spread(lambda: dictate(base, doc, "experian", report), exp_read, writes=4, reads=4)
        print(f"  Experian {'✓' if ok else '✗'} score {score} · 1 consulta · 1 tarjeta · sin mora · {h}/{n} lecturas"); ok_all &= ok
    sys.exit(0 if ok_all else 1)

def cmd_otp(service, phone):
    def latest():
        s, t = http("POST", f"{service}/api/otp/latest", {"identifier": phone}, timeout=8)
        if s == 404: return None
        if s != 200: raise SystemExit(f"  ✗ el servicio de códigos no contesta ({s}): ¿estás en la VPN de dev?")
        return json.loads(t)
    def reveal(created):
        s, t = http("POST", f"{service}/api/otp/decrypt", {"identifier": phone, "created_at": created}, timeout=8)
        return json.loads(t).get("code") if s == 200 else None
    def age(rec):
        # «2026-12-14T20:58:53.075406471Z»: python 3.9 no lee más de 6 decimales ni la Z
        c = re.sub(r"(\.\d{6})\d+", r"\1", rec["created_at"]).replace("Z", "+00:00")
        try: return time.time() - datetime.datetime.fromisoformat(c).timestamp()
        except Exception: return 0
    rec = latest(); start = time.time()
    while not rec or age(rec) > 300:
        if time.time() - start > 120: break
        time.sleep(1.5); rec = latest()
    if not rec: raise SystemExit("  ✗ este celular no tiene ningún código: ¿se tocó «Continuar» con él?")
    code = reveal(rec["created_at"])
    if not code: raise SystemExit("  ✗ el servicio no reveló el código")
    old = age(rec) > 300
    print(f"  código {code}  (generado {rec['created_at']}{'; ⚠ es VIEJO: no llegó uno nuevo en 2 min' if old else ''})")

if sys.argv[1] == "dictate": cmd_dictate(sys.argv[2], sys.argv[3], sys.argv[4], int(sys.argv[5]), int(sys.argv[6]), int(sys.argv[7]))
elif sys.argv[1] == "otp": cmd_otp(sys.argv[2], sys.argv[3])
PYEOF

money() { python3 -c "print(f'{int($1):,}'.replace(',', '.'))"; }
human_date() {
  python3 -c "
m=['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre']
y,mo,d='$1'.split('-'); print(f'{int(d)} de {m[int(mo)-1]} de {y}')"
}

print_person() {
  # shellcheck disable=SC1090
  source "$LAST"
  say ""
  say "  PERSONA PARA CENCOSUD · qa · $CREATED"
  say ""
  say "  entrar        $FRONT/merchant/$BRANCH_HASH/solicitar?amount=$AMOUNT"
  say "  asesor        $ADVISOR  (la clave es la compartida de los asesores de prueba de qa)"
  say "  monto         \$ $(money "$AMOUNT")"
  say ""
  say "  celular       $PHONE"
  say "  código        $0 otp   (después de tocar «Continuar» con el celular)"
  say "  tipo          C.C."
  say "  cédula        $DOC"
  say "  nombres       $FIRST"
  say "  apellidos     $LAST_NAMES"
  say "  correo        $EMAIL"
  say "  nacimiento    $(human_date "$BIRTH")"
  say "  expedición    $(human_date "$ISSUE")"
  say "  centrales     Empleado · \$ $(money "$INCOME") · $MONTHS meses · score $SCORE"
  say ""
  say "  LO QUE DEBERÍA PASAR"
  say "  · Crédito 365    «Pre aprobado», cupo \$ 1.000.000. Al activarla: «Tu crédito está listo», que abre la retoma del mock"
  say "  · Credifamilia   primero consultando (pendiente) y después «Pre aprobado», cupo \$ 10.695.175, cuota ~\$ 65.231 a 24."
  say "                   Al activarla: «Se ha enviado un mensaje de WhatsApp…» (el cliente sigue por el enlace)"
  say "  · Nequi          «Probabilidad media», sin preaprobado. Su banner no carga en qa y el backend le pregunta al"
  say "                   sandbox REAL de Nequi, que no conoce este celular: no se puede terminar"
  say ""
}

new_person() {
  local amount=1000000
  while [ $# -gt 0 ]; do
    case "$1" in
      --amount) amount="${2//[^0-9]/}"; shift 2 ;;
      *) die "opción desconocida: $1" ;;
    esac
  done
  [ -n "$amount" ] || die "--amount va en pesos"

  local male=(ANDRES CARLOS JUAN SANTIAGO SEBASTIAN DANIEL ALEJANDRO DIEGO FELIPE JORGE LUIS CAMILO NICOLAS DAVID JULIAN MATEO OSCAR RICARDO)
  local female=(MARIA LAURA ANDREA CAROLINA NATALIA PAOLA DANIELA VALENTINA CAMILA JULIANA ALEJANDRA CATALINA DIANA SANDRA LILIANA MONICA ADRIANA PAULA)
  local last=(RODRIGUEZ GOMEZ GONZALEZ MARTINEZ GARCIA LOPEZ HERNANDEZ SANCHEZ RAMIREZ PEREZ DIAZ TORRES ROJAS VARGAS MORENO GUTIERREZ JIMENEZ CASTRO RUIZ ALVAREZ ROMERO SUAREZ MEJIA RESTREPO OSORIO CARDENAS OSPINA ARIAS SALAZAR HERRERA)
  # dos distintos de la lista que llega como argumentos (bash 3.2, el de la Mac)
  pick2() { local n=$# a b; a=$((RANDOM % n + 1)); b=$((RANDOM % (n - 1) + 1)); [ $b -ge $a ] && b=$((b + 1)); echo "${!a} ${!b}"; }

  local doc="" phone="" i d p taken
  for i in 1 2 3 4 5 6 7 8; do
    d="2997$(printf '%06d' $(( (RANDOM * 32768 + RANDOM) % 1000000 )))"
    p="31$(printf '%08d' $(( (RANDOM * 32768 + RANDOM) % 100000000 )))"
    if [ "$DB_STATE" != off ]; then
      taken=$(sql "SELECT COUNT(*) FROM users WHERE status=1 AND (document_number='$d' OR cell_phone='$p')") \
        || die "no pude consultar la base de qa: ¿VPN de dev? ¿llaves bien puestas?"
      [ "$taken" = "0" ] || continue
    fi
    doc=$d; phone=$p; break
  done
  [ -n "$doc" ] || die "no encontré una cédula libre en 8 intentos"

  local first last_names
  if [ $((RANDOM % 2)) = 0 ]; then first=$(pick2 "${male[@]}"); else first=$(pick2 "${female[@]}"); fi
  last_names=$(pick2 "${last[@]}")

  say ""
  say "  persona nueva: $first $last_names · cédula $doc · celular $phone"
  if [ "$DB_STATE" = off ]; then
    warn "sin base ($DB_WHY): no comprobé que la cédula y el celular estén libres"
  else
    say "  ✓ la cédula y el celular no tienen cliente activo en qa"
    local sm
    sm=$(sql "SELECT user_self_management FROM lenders_by_allieds WHERE allied_id=$ALLIED_ID AND lender_id=24" || true)
    if [ "$sm" = "1" ]; then say "  ✓ Credifamilia en Cencosud: «La gestiona el usuario» prendida"
    else warn "Credifamilia en Cencosud tiene «La gestiona el usuario» apagada: al activarla, el asesor ve «No pudimos procesar tu solicitud»"; fi
  fi
  say "  dictando las centrales de la cédula $doc al mock de qa (~10 s)…"
  python3 -c "$PY" dictate "$RISK_MOCK" "$doc" "$first $last_names" "$INCOME" "$MONTHS" "$SCORE" \
    || warn "el dictado no se confirmó entero: las centrales pueden contestar la persona por defecto y la identidad fallar"

  mkdir -p "$STATE_DIR"
  cat > "$LAST" <<EOF
DOC=$doc
PHONE=$phone
FIRST="$first"
LAST_NAMES="$last_names"
EMAIL=ext.prueba+$doc@creditop.com
AMOUNT=$amount
CREATED="$(date '+%Y-%m-%d %H:%M')"
EOF
  print_person
}

wait_otp() {
  local phone="${1:-}"
  if [ -z "$phone" ]; then
    [ -f "$LAST" ] || die "no hay una persona guardada: corré primero $0"
    # shellcheck disable=SC1090
    source "$LAST"; phone=$PHONE
  fi
  phone="${phone//[^0-9]/}"
  [ ${#phone} -eq 10 ] || die "el celular va con 10 dígitos"
  say "  esperando el código de $phone (hasta 2 min)…"
  python3 -c "$PY" otp "$OTP_SERVICE" "$phone"
}

case "${1:-new}" in
  otp)  shift; wait_otp "${1:-}" ;;
  last) [ -f "$LAST" ] || die "no hay una persona guardada todavía"; print_person ;;
  new)  shift || true; new_person "$@" ;;
  --*)  new_person "$@" ;;
  -h|--help|help) sed -n 2,23p "$0" | sed 's/^# \{0,1\}//' ;;
  *) die "uso: $0 [--amount N] | otp [celular] | last" ;;
esac
