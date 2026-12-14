#!/usr/bin/env bash
# cencosud-qa.sh — una persona NUEVA para probar a mano Cencosud en qa, con los mocks listos para ella.
#
#   harness/bin/cencosud-qa.sh [--amount 1000000]   persona nueva: revisa la configuración, le dicta las centrales e
#                                                   imprime los datos para el wizard del asesor
#   harness/bin/cencosud-qa.sh otp [celular]        espera y muestra el código que le llegó a ese celular (por defecto,
#                                                   el de la última persona). Se pide DESPUÉS de tocar «Continuar» en
#                                                   la pantalla del celular
#   harness/bin/cencosud-qa.sh last                 vuelve a imprimir los datos de la última persona
#
# Lo que carga para cada persona:
#   · la CÉDULA empieza en 2997. Los dos mocks de preaprobación la aprueban por regla fija, sin dictado: Credifamilia
#     (aprobada con fianza anticipada del 18 %; la primera consulta sale pendiente y la segunda aprobada) y Crédito 365
#     (aprueba todo menos lo que empieza en 3650–3655). Una regla fija no se pierde entre contenedores del lambda; un
#     dictado sí (ver «dictar va en serie» en dev/case.ts).
#   · las CENTRALES de riesgo de esa cédula, dictadas al lambda de qa (bin/bureaus-profile.ts): el nombre que se va a
#     escribir (la identidad lo compara letra por letra), empleado con 2.500.000 y 13 meses, score 700. Lo dictado vive
#     en la memoria de UN contenedor del lambda: conviene correr esto justo antes de probar.
#   · el celular y la cédula no tienen cliente activo en la base compartida.
#
# Lo que NO cambia: la configuración de Cencosud ni de los servicios. Sólo la revisa y, si algo falta, dice qué.
# Escribe en el lambda de centrales de qa (memoria, por cédula) y nada en la base.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
HARNESS="$ROOT/harness"
STATE_DIR="$HARNESS/.runs/cencosud-qa"
LAST="$STATE_DIR/last.env"
PG="$ROOT/bin/pg"
BO="$ROOT/bin/bo"

BRANCH_HASH="10c7f0ec"
ALLIED_ID=364
FRONT="https://originaciones-qa.dev.creditop.com"
ADVISOR="c${BRANCH_HASH}-fake@creditop.com"
BIRTH="1990-05-14"     # la de las personas sintéticas del harness (pkg/date-trio.ts)
ISSUE="2010-08-20"     # la expedición, posterior a la mayoría de edad
INCOME=2500000
MONTHS=13
SCORE=700

say()  { printf '%s\n' "$*"; }
warn() { printf '  ⚠ %s\n' "$*"; }
die()  { printf 'cencosud-qa: %s\n' "$*" >&2; exit 2; }

# Una consulta de sólo lectura a la base de qa; devuelve el primer valor de la primera fila.
sql1() {
  "$PG" sql --target qa --json --query "$1" 2>/dev/null \
    | python3 -c 'import json,sys
d=json.load(sys.stdin); r=d.get("rows") or []
print("" if not r else (list(r[0].values())[0] if isinstance(r[0],dict) else r[0][0]))'
}

money() { python3 -c "print(f'{int($1):,}'.replace(',', '.'))"; }
human_date() {  # 1990-05-14 → 14 de mayo de 1990
  python3 -c "
m=['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre']
y,mo,d='$1'.split('-'); print(f'{int(d)} de {m[int(mo)-1]} de {y}')"
}

print_person() {
  # shellcheck disable=SC1090
  source "$LAST"
  say ""
  say "  PERSONA PARA CENCOSUD · qa · $(date -r "$LAST" '+%Y-%m-%d %H:%M')"
  say ""
  say "  entrar        $FRONT/merchant/$BRANCH_HASH/solicitar?amount=$AMOUNT"
  say "  asesor        $ADVISOR  (la clave es la compartida de los asesores de prueba de qa)"
  say "  monto         \$ $(money "$AMOUNT")"
  say ""
  say "  celular       $PHONE"
  say "  código        harness/bin/cencosud-qa.sh otp   (después de tocar «Continuar» con el celular)"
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
  say "  · Crédito 365    «Pre aprobado», cupo según el mock. Al activarla: «Tu crédito está listo», que abre la retoma del mock"
  say "  · Credifamilia   primero consultando (pendiente) y después «Pre aprobado», cupo \$ 10.695.175. Al activarla:"
  say "                   «Se ha enviado un mensaje de WhatsApp…» (el cliente sigue por el enlace)"
  say "  · Nequi          «Probabilidad media», sin preaprobado. Su banner no carga en qa y el backend le pregunta al"
  say "                   sandbox REAL de Nequi, que no conoce este celular: no se puede terminar"
  say ""
}

check_setup() {
  say "  revisando que Cencosud siga apuntando a los mocks…"
  local ok=1
  for lender in 212 24; do
    local filled
    filled=$("$BO" credential show cencosud "$lender" --json 2>/dev/null | python3 -c '
import json,sys
try: d=json.load(sys.stdin)
except Exception: print("?"); raise SystemExit
print(next((("si" if f.get("filled") else "no") for f in d.get("fields",[]) if f.get("key")=="mock_api_url"), "no"))' || echo "?")
    case "$filled" in
      si) say "  ✓ la credencial de la entidad $lender tiene mock_api_url" ;;
      no) ok=0; warn "la credencial de la entidad $lender NO tiene mock_api_url: el servicio le preguntará a la entidad real" ;;
      *)  warn "no pude leer la credencial de la entidad $lender (¿bin/bo connect?)" ;;
    esac
  done
  local sm
  sm=$(sql1 "SELECT user_self_management FROM lenders_by_allieds WHERE allied_id=$ALLIED_ID AND lender_id=24")
  if [ "$sm" = "1" ]; then say "  ✓ Credifamilia en Cencosud: «La gestiona el usuario» prendida"
  else ok=0; warn "Credifamilia en Cencosud tiene «La gestiona el usuario» apagada: al activarla, el asesor ve «No pudimos procesar tu solicitud»"; fi
  local routing
  routing=$(aws --profile dev secretsmanager get-secret-value --secret-id dev/pre-approvals-service \
      --query SecretString --output text 2>/dev/null \
    | python3 -c 'import json,sys; print(json.load(sys.stdin).get("LENDING_PRODUCTS_MOCK_ROUTING_ENABLED",""))' 2>/dev/null || true)
  case "$routing" in
    true) say "  ✓ el servicio de preaprobación tiene prendido el desvío a los mocks" ;;
    "")   warn "no pude mirar el desvío a mocks del servicio de preaprobación (¿sesión de AWS vencida? aws sso login --profile dev)" ;;
    *)    ok=0; warn "el servicio de preaprobación tiene el desvío a mocks APAGADO ($routing)" ;;
  esac
  [ "$ok" = 1 ] || warn "con lo de arriba, el resultado no va a ser el de la lista"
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
  # dos distintos de la lista que llega como argumentos (bash 3.2, el de la Mac: sin referencias a arreglos)
  pick2() { local n=$# a b; a=$((RANDOM % n + 1)); b=$((RANDOM % (n - 1) + 1)); [ $b -ge $a ] && b=$((b + 1)); echo "${!a} ${!b}"; }

  local doc="" phone="" i
  for i in 1 2 3 4 5 6 7 8; do
    local d p taken
    d="2997$(printf '%06d' $(( (RANDOM * 32768 + RANDOM) % 1000000 )))"
    p="31$(printf '%08d' $(( (RANDOM * 32768 + RANDOM) % 100000000 )))"
    taken=$(sql1 "SELECT COUNT(*) FROM users WHERE status=1 AND (document_number='$d' OR cell_phone='$p')")
    [ -n "$taken" ] || die "no pude leer la base de qa (¿VPN?)"
    if [ "$taken" = "0" ]; then doc=$d; phone=$p; break; fi
  done
  [ -n "$doc" ] || die "no encontré una cédula libre en 8 intentos"

  local first last_names
  if [ $((RANDOM % 2)) = 0 ]; then first=$(pick2 "${male[@]}"); else first=$(pick2 "${female[@]}"); fi
  last_names=$(pick2 "${last[@]}")

  say ""
  say "  persona nueva: $first $last_names · cédula $doc · celular $phone"
  check_setup
  say "  dictando las centrales de la cédula $doc al lambda de qa…"
  if ! (cd "$HARNESS" && E2E_TARGET=qa node bin/bureaus-profile.ts qa "$doc" --name "$first $last_names" \
        --income "$INCOME" --occupation Empleado --months "$MONTHS" --score "$SCORE"); then
    warn "el dictado no se confirmó: las centrales pueden contestar la persona por defecto del mock y la identidad fallar"
  fi

  mkdir -p "$STATE_DIR"
  cat > "$LAST" <<EOF
DOC=$doc
PHONE=$phone
FIRST="$first"
LAST_NAMES="$last_names"
EMAIL=ext.prueba+$doc@creditop.com
AMOUNT=$amount
EOF
  print_person
}

wait_otp() {
  local phone="${1:-}"
  if [ -z "$phone" ]; then
    [ -f "$LAST" ] || die "no hay una persona guardada: corré primero harness/bin/cencosud-qa.sh"
    # shellcheck disable=SC1090
    source "$LAST"; phone=$PHONE
  fi
  phone="${phone//[^0-9]/}"
  [ ${#phone} -eq 10 ] || die "el celular va con 10 dígitos"
  say "  esperando el código de $phone (hasta 2 min; el servicio de OTP pide la VPN de dev)…"
  (cd "$HARNESS" && PHONE="$phone" node --input-type=module -e '
    const { latestOtp, revealOtp, waitForOtp } = await import("./pkg/otp-service.ts");
    const phone = process.env.PHONE;
    // El último si es de hace menos de 5 minutos; si no, espera uno nuevo.
    const rec = await latestOtp(phone).catch((e) => { console.error("  ✗ " + e.message); process.exit(1); });
    if (rec && Date.now() - rec.createdMs < 5 * 60_000) {
      console.log(`  código ${await revealOtp(phone, rec.createdAt)}  (generado ${rec.createdAt})`); process.exit(0);
    }
    const got = await waitForOtp(phone, Date.now() - 5_000, 120_000);
    if (!got) { console.error("  ✗ no llegó ningún código: ¿se tocó «Continuar» con este celular?"); process.exit(1); }
    console.log(`  código ${got.code}  (generado ${got.record.createdAt})`);
  ')
}

cmd="${1:-new}"
case "$cmd" in
  otp)  shift; wait_otp "${1:-}" ;;
  last) [ -f "$LAST" ] || die "no hay una persona guardada todavía"; print_person ;;
  new)  shift || true; new_person "$@" ;;
  --*)  new_person "$@" ;;
  -h|--help|help) sed -n 2,22p "$0" | sed 's/^# \{0,1\}//' ;;
  *) die "uso: cencosud-qa.sh [--amount N] | otp [celular] | last" ;;
esac
