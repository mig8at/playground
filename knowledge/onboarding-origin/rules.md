# Origen del onboarding: canal y backend del usuario

Cubre las columnas `users.onboarding_channel` y `users.onboarding_backend`: quién las escribe y
cuándo, en `legacy-backend`, `legacy-application`, el wizard de `frontend-monorepo` y
`onboarding-forms-service`. Describe el código de `main`; no dice qué proporción de usuarios tiene
el dato en un ambiente (las filas anteriores a la migración quedan en `null`) ni certifica que cada
despliegue tenga la migración aplicada.

## Las dos columnas y sus valores

La migración `2026_07_02_120000_add_onboarding_origin_to_users` de `legacy-backend` agrega las dos
columnas, ambas `nullable`. `legacy-application` no tiene migración propia: escribe sobre la misma base.

- `onboarding_channel`: `ecommerce`, `merchant`, `self_service` o `mobile`. Los tres primeros los
  declara el front (los dos monolitos validan `in:ecommerce,merchant,self_service`); `mobile` sólo lo
  escribe el backend de `legacy-backend` (`MobileOnboardingService`): `legacy-application` no tiene
  flujo mobile.
- `onboarding_backend`: `refactor` (lo escribe `legacy-backend`) o `application` (lo escribe
  `legacy-application`). Nunca viene del front. Los valores salen de `App\Support\OnboardingBackend`,
  una clase gemela en cada monolito con `REFACTOR = 'refactor'` y `APPLICATION = 'application'`; cada
  repo estampa su propio `OnboardingBackend::SELF`. No hay paquete compartido: si un valor cambia en un
  repo y no en el otro, los datos quedan partidos en dos vocabularios. El comentario de la migración
  dice `legacy | application`, pero `legacy` no lo escribe ningún código vigente: las filas con ese valor
  son históricas.

El backoffice las devuelve como `onboardingChannel` y `onboardingBackend` en el detalle del usuario
(`UsersService`). El único lector con lógica es `UserRequestService::warnIfCounterRequestHasNoAdvisor`
de legacy: al crear una solicitud sin asesor (`corporate_user_id` nulo) para un usuario con canal
`merchant`, deja un warning en el log. No bloquea, y el propio código advierte que el canal es una
aproximación (el del primer registro, no el de esta solicitud).

## Quién declara el canal

- **Wizard (`frontend-monorepo`)**: `resolveOnboardingChannel(flow, pathname)` devuelve `merchant` si
  la ruta empieza por `/merchant`, `ecommerce` si el flujo es `ecommerce`, y `self_service` en todo
  lo demás (autogestión, consumer-hub, Bancolombia). Sólo lo usa el envío del celular de
  `phone-number.tsx`, que lo agrega al cuerpo de `POST /api/onboarding/phone/register`.
- **Auto-onboarding del wizard** (`auto-onboarding/start.tsx`): manda el literal `ecommerce` al mismo
  `phone/register`. Si el pedido viene firmado por la tienda, antes entra por `merchant-verified`, y
  ahí es legacy quien pone `ecommerce` (abajo).
- **Otras pantallas del wizard que llaman a `phone/register`** sin canal: el registro de Bancolombia
  (`bancolombia/onboarding/register.tsx`) y el celular del codeudor en autogestión
  (`cosigner/self-service-phone.tsx`). Si crean el usuario, queda con canal `null`.
- **`onboarding-forms-service`** (flujo dinámico): `send_otp.go` toma `onboarding_channel` del
  payload y, si viene vacío, usa `merchant`; lo reenvía a `create-temporary-user` de legacy.
- **Front de `legacy-application`** (`RegisterCellPhone.vue`): `ecommerce` si es ecommerce, `self_service`
  si es autogestión y `merchant` en el resto.
- **Validación**: `SendOtpCodeRequest` y `BackDoorPhoneNumberRequest` de legacy, y
  `StoreRegisterCellPhoneRequest` de `legacy-application`, aceptan sólo `ecommerce`, `merchant` y
  `self_service`. Un `mobile` enviado a esos endpoints se rechaza. `ResendOtpCodeEmailRequest`
  (el OTP por correo, `OtpService::sendOtpCodeViaEmail`) no tiene regla para el campo: lo que llegue
  en `onboarding_channel` pasa sin validar a la creación del usuario.

## Dónde se escribe en legacy-backend

El canal entra al crear el usuario temporal y no después:

- `UserService::createTemporalUser` y `RegisterCellPhoneService::createTemporalUser` escriben el canal recibido y
  `onboarding_backend = OnboardingBackend::SELF` (`'refactor'`). `getOrCreateUser` sólo llama a la creación cuando no
  encuentra usuario por celular: un usuario existente conserva lo que tenía.
- Los que llaman pasan su canal: `OtpService::sendOtpCode` y `sendOtpCodeViaEmail` el del request,
  `RegisterCellPhoneService` el del request, `BackDoorUserService` (el `create-temporary-user` del flujo dinámico) el de
  `BackDoorPhoneNumberRequest`, `MobileOnboardingService` el literal `mobile` (sólo en el atajo del usuario mock: el
  envío real de OTP no lleva canal y lo completa `markMobileCreated`) y
  `OnboardingController::startMerchantVerifiedSession` (pedido firmado, sin OTP) el literal `ecommerce`. `BackDoorService`
  y `CreditStudyService` pasan `null`, y `DynamicFormsService::createUserForAdvisorDrivenIntake` no lo pasa (queda
  `null`).
- `MobileOnboardingService::markMobileCreated`, en el registro móvil (`registerUserOrchestrator`), escribe
  `mobile_created = true`, `onboarding_channel = 'mobile'` y `onboarding_backend = OnboardingBackend::SELF`
  (`'refactor'`), cada canal/backend sólo si estaba en `null`. Se llama apenas la app escribió la identidad de una
  fila temporal, antes de pedir la sesión, y otra vez al final si la sesión salió bien; no hace nada si el usuario ya
  tiene `mobile_created`.
- El registro móvil de la nueva arquitectura (`UsersV1 UserRepository::createTemporalMobileUser`) escribe `mobile` y
  `refactor` al crear la fila, no al final.

## El canal se escribe una sola vez; el backend no

`App\Models\User::booted()` registra un `updating` que, si `onboarding_channel` cambia y ya tenía
valor, le devuelve el original. Lo mismo está en el `User` de `legacy-application`. Es un candado de
modelo, no de base: no protege un `update` por Query Builder ni una escritura a través de
`UsersV1\UserEntitie`, que no declara ese evento (lo advierte el propio `createTemporalMobileUser`).

`onboarding_backend` no tiene candado. En `legacy-application`, `RegisterCellPhoneController` reenvía el
canal a `phone/register` de legacy, hidrata el usuario que devuelve y, si su backend no es
`OnboardingBackend::SELF` (el valor `application`, de `App\Support\OnboardingBackend` de
`legacy-application`; no `legacy-application`), lo pone en ese valor y guarda. Como `phone/register`
devuelve también usuarios que ya existían, un usuario creado por legacy que vuelve a registrarse por
`legacy-application` pasa a figurar con backend `application`: la columna dice el último backend de
`legacy-application` que lo tocó, no siempre el que lo creó. Si ese guardado falla, sólo deja un warning.

## Límites

- Un usuario creado antes de la migración, o por un camino que pasa `null`, queda sin canal hasta
  que algún camino lo escriba estando en `null`.
- El canal refleja el primer registro, no el canal de la solicitud actual: una persona que entró
  por un comercio y vuelve por autogestión sigue con su canal original.
