// Mock del SERVICE DE CÓDIGOS — el servicio externo que emite, consulta y consume el código que el
// cliente ve en la app y presenta en el comercio.
//
// POR QUÉ EXISTE (2026-09-22):
//   El camino del «código de cliente» no se podía correr en local: `CODE_GENERATION_SERVICE_BASE_URL`
//   no está configurado, así que la consulta muere antes de empezar con «base URL is not configured».
//   Sin esto no hay forma de ejercitar `POST /api/onboarding/client-code/redeem` ni de ver la
//   solicitud quedando creada con la entidad del preaprobado.
//
// CONTRATO — leído de `legacy-backend/Modules/Onboarding/App/Repositories/GenerateServiceRepository.php`
// (origin/qa), no inventado:
//   · Las rutas son `/api/v1/generate/code`, `/code/consult` y `/code/consumConfirm`, todas POST.
//   · `postJson()` EXIGE `Content-Type: application/json` y que el cuerpo sea un arreglo; cualquier
//     otra cosa es `GenerateServiceException` 502. Por eso acá el header se escribe siempre.
//   · `generateCode()` en cambio exige `text/plain` y devuelve el cuerpo crudo.
//   · Cualquier respuesta >= 400 se traduce a error upstream con su estado, así que los códigos de
//     estado de abajo son lo que el backend va a propagar al front.
//   · El proxy (`GenerateServiceProxyService::buildConsultPlainCodeResponse`) lee `data.user_id` y
//     además comprueba contra la BD que ese usuario EXISTA y tenga celular y correo. O sea: el
//     user_id que se siembre acá tiene que ser un usuario real de la base local, o la consulta
//     responde 404/422 aunque el mock diga que todo bien.
//   · `ClientCodeRedemptionService` lee además `data.lender_id`: sin él rechaza con 422.
//
// LOS CÓDIGOS DE CAJA (2026-12-21): el grupo `/api/v1/transaction-codes` del mismo servicio, que usa
// `Modules/MerchantTransactionsV1` de legacy-backend (la caja de Cencosud: simular o emitir el código, consultarlo,
// consumirlo al confirmar). Leído de `self-manager-api` (origin/main: `internal/core/domain/transaction_code.go`,
// `usecases/transactioncode/*` y `handlers/transactioncodes/http_handler.go`), no inventado:
//   · POST   /api/v1/transaction-codes                 {user_id, merchant_id, lender_id, reference, code_type, ttl_seconds?}
//     → 201 con el código (16 caracteres Base32 para qr_code y code_128; EAN-13 con su dígito verificador), 400 si falta algo.
//   · GET    /api/v1/transaction-codes/{code_id}       → 200 · 404 «code not found» · 400 si el formato no es válido.
//   · POST   /api/v1/transaction-codes/{code_id}/consume → 200 la primera vez · 409 «code already used» · 410 vencido.
//     El real lo hace con una actualización condicional (MarkUsed): de varios consumos a la vez, gana UNO. Acá también,
//     porque node atiende de a un pedido y el cambio a USED no espera nada en el medio.
//   · GET    /api/v1/transaction-codes/{code_id}/image → un PNG de 1×1 (el real dibuja el código).
//   El estado ACTIVE → USED | EXPIRED, en memoria como lo demás. Ariete lo usa para atacar la caja.
//
// LO QUE **NO** MOCKEA:
//   · La emisión real. Hoy nadie la llama para este flujo: la app arma el código que muestra en el
//     propio teléfono. `/code` está sólo para que el contrato quede completo.
//   · El QR y el código de barras (`/qr`, `/barcode`), que devuelven PNG y no los usa este camino.
//
// APUNTÁ EL BACKEND (legacy-backend/.env) — corre en Docker, así que NO es `localhost`:
//   CODE_GENERATION_SERVICE_BASE_URL=http://host.docker.internal:8111
//
// USO:  node mock-codes/server.mjs
//   env: MOCK_CODES_PORT (8111)
// CONTROL en caliente (sin reiniciar):
//   GET  /                     → estado + códigos en memoria
//   POST /_control/sembrar     {code, user_id, lender_id, merchant_id}  → registra un código sin usar
//   POST /_control/reset       → limpia el registro

import http from 'node:http';

const PORT = Number(process.env.MOCK_CODES_PORT || 8111);

/** code → { code, user_id, lender_id, merchant_id, used, used_at } */
const codes = new Map();

const json = (res, status, body) => {
      const payload = JSON.stringify(body);
      res.writeHead(status, {
            'Content-Type': 'application/json',
            'Content-Length': Buffer.byteLength(payload),
      });
      res.end(payload);
};

const readBody = (req) =>
      new Promise((resolve) => {
            let raw = '';
            req.on('data', (chunk) => {
                  raw += chunk;
            });
            req.on('end', () => {
                  try {
                        resolve(raw ? JSON.parse(raw) : {});
                  } catch {
                        resolve({});
                  }
            });
      });

/** code_id → el código de caja, con la forma de `TransactionCode` de self-manager-api. */
const transactionCodes = new Map();

const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const CODE_TYPES = ['qr_code', 'code_128', 'ean_13'];
const MIN_TTL = 60;
const MAX_TTL = 7 * 24 * 3600;
const DEFAULT_TTL = 24 * 3600;
// Un PNG transparente de 1×1: el real devuelve el dibujo del código; acá basta con que sea una imagen.
const PIXEL_PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

const ean13CheckDigit = (data) => {
      let sum = 0;
      for (let i = 0; i < 12; i++) sum += Number(data[i]) * (i % 2 === 0 ? 1 : 3);
      return (10 - (sum % 10)) % 10;
};

const newCodeId = (codeType) => {
      if (codeType === 'ean_13') {
            let data = '';
            for (let i = 0; i < 12; i++) data += Math.floor(Math.random() * 10);
            return data + ean13CheckDigit(data);
      }
      let id = '';
      for (let i = 0; i < 16; i++) id += BASE32[Math.floor(Math.random() * 32)];
      return id;
};

// Como `ParseTransactionCodeID`: mayúsculas, sin guiones ni espacios; EAN-13 válido o 16 de Base32.
const parseCodeId = (raw) => {
      const id = decodeURIComponent(raw).trim().toUpperCase().replace(/[-\s]/g, '');
      if (/^[0-9]{13}$/.test(id) && Number(id[12]) === ean13CheckDigit(id)) return id;
      if (/^[A-Z2-7]{16}$/.test(id)) return id;
      return null;
};

// El estado que se ve: un ACTIVE vencido es EXPIRED (`EffectiveStatus`).
const effectiveStatus = (code) => (code.status === 'ACTIVE' && Date.now() >= Date.parse(code.expires_at) ? 'EXPIRED' : code.status);

const codeView = (code, withImage = false) => ({
      code_id: code.code_id,
      code_type: code.code_type,
      status: effectiveStatus(code),
      reference: code.reference,
      user_id: code.user_id,
      merchant_id: code.merchant_id,
      lender_id: code.lender_id,
      created_at: code.created_at,
      expires_at: code.expires_at,
      used_at: code.used_at,
      ...(withImage ? { image_base64: PIXEL_PNG } : {}),
});

const handleTransactionCodes = (req, res, pathname, body) => {
      if (req.method === 'POST' && pathname === '/api/v1/transaction-codes') {
            const ttl = body.ttl_seconds == null ? DEFAULT_TTL : Number(body.ttl_seconds);
            const reference = String(body.reference ?? '').trim();
            const ints = ['user_id', 'merchant_id', 'lender_id'].every((k) => Number.isInteger(body[k]) && body[k] >= 1);
            if (!ints || !reference || reference.length > 64 || !CODE_TYPES.includes(body.code_type) || !(ttl >= MIN_TTL && ttl <= MAX_TTL)) {
                  return json(res, 400, { error: 'invalid transaction code input' });
            }
            let codeId = newCodeId(body.code_type);
            while (transactionCodes.has(codeId)) codeId = newCodeId(body.code_type);
            const now = new Date(Math.floor(Date.now() / 1000) * 1000);
            const code = {
                  code_id: codeId,
                  code_type: body.code_type,
                  status: 'ACTIVE',
                  reference,
                  user_id: body.user_id,
                  merchant_id: body.merchant_id,
                  lender_id: body.lender_id,
                  created_at: now.toISOString(),
                  expires_at: new Date(now.getTime() + ttl * 1000).toISOString(),
                  used_at: null,
            };
            transactionCodes.set(codeId, code);
            return json(res, 201, codeView(code, true));
      }

      const m = pathname.match(/^\/api\/v1\/transaction-codes\/([^/]+)(\/consume|\/image)?$/);
      if (!m) return false;
      const codeId = parseCodeId(m[1]);
      if (codeId === null) return json(res, 400, { error: 'invalid code_id' });
      const code = transactionCodes.get(codeId);
      if (!code) return json(res, 404, { error: 'code not found' });

      if (req.method === 'GET' && !m[2]) return json(res, 200, codeView(code));

      if (req.method === 'POST' && m[2] === '/consume') {
            // Leer y marcar sin esperar nada en el medio: es la actualización condicional del real.
            const status = effectiveStatus(code);
            if (status === 'USED') return json(res, 409, { error: 'code already used' });
            if (status === 'EXPIRED') {
                  code.status = 'EXPIRED';
                  return json(res, 410, { error: 'code expired' });
            }
            code.status = 'USED';
            code.used_at = new Date().toISOString();
            return json(res, 200, codeView(code));
      }

      if (req.method === 'GET' && m[2] === '/image') {
            const png = Buffer.from(PIXEL_PNG, 'base64');
            res.writeHead(200, { 'Content-Type': 'image/png', 'Content-Length': png.length });
            return res.end(png);
      }
      return false;
};

// La clave incluye el comercio porque el servicio real recibe merchant_id en las dos llamadas: el
// mismo código en otro comercio no es el mismo código.
const key = (merchantId, code) => `${merchantId}:${code}`;

const server = http.createServer(async (req, res) => {
      const { pathname } = new URL(req.url, `http://localhost:${PORT}`);
      const body = req.method === 'POST' ? await readBody(req) : {};

      if (req.method === 'GET' && pathname === '/') {
            return json(res, 200, {
                  mock: 'code-generation-service',
                  port: PORT,
                  codes: [...codes.values()],
                  transaction_codes: [...transactionCodes.values()].map((c) => codeView(c)),
            });
      }

      if (req.method === 'POST' && pathname === '/_control/reset') {
            codes.clear();
            transactionCodes.clear();
            return json(res, 200, { ok: true });
      }

      if (req.method === 'POST' && pathname === '/_control/sembrar') {
            const entry = {
                  code: String(body.code ?? ''),
                  user_id: Number(body.user_id ?? 0),
                  lender_id: body.lender_id == null ? null : Number(body.lender_id),
                  merchant_id: Number(body.merchant_id ?? 0),
                  used: false,
                  used_at: null,
            };

            if (!entry.code || !entry.merchant_id) {
                  return json(res, 422, { success: false, message: 'Faltan code o merchant_id.' });
            }

            codes.set(key(entry.merchant_id, entry.code), entry);
            return json(res, 200, { ok: true, seeded: entry });
      }

      if (req.method === 'POST' && pathname === '/api/v1/generate/code/consult') {
            const entry = codes.get(key(Number(body.merchant_id), String(body.code)));

            if (!entry) {
                  return json(res, 404, { success: false, message: 'El código no existe para ese comercio.' });
            }

            if (entry.used) {
                  return json(res, 409, { success: false, message: 'El código ya fue usado.' });
            }

            return json(res, 200, {
                  success: true,
                  message: 'ok',
                  data: {
                        user_id: entry.user_id,
                        lender_id: entry.lender_id,
                        merchant_id: entry.merchant_id,
                        code: entry.code,
                        status: 'unused',
                  },
            });
      }

      if (req.method === 'POST' && pathname === '/api/v1/generate/code/consumConfirm') {
            const entry = codes.get(key(Number(body.merchant_id), String(body.code)));

            if (!entry) {
                  return json(res, 404, { success: false, message: 'El código no existe para ese comercio.' });
            }

            if (entry.used) {
                  return json(res, 409, { success: false, message: 'El código ya fue usado.' });
            }

            entry.used = true;
            entry.used_at = new Date().toISOString();

            return json(res, 200, {
                  success: true,
                  message: 'ok',
                  data: { code: entry.code, status: 'used', used_at: entry.used_at },
            });
      }

      // El emisor real devuelve texto plano, no JSON: `generateCode()` lo exige.
      if (req.method === 'POST' && pathname === '/api/v1/generate/code') {
            const code = String(Math.floor(1000 + Math.random() * 9000));
            const merchantId = Number(body.merchant_id ?? 0);

            if (merchantId) {
                  codes.set(key(merchantId, code), {
                        code,
                        user_id: Number(body.user_id ?? 0),
                        lender_id: body.lender_id == null ? null : Number(body.lender_id),
                        merchant_id: merchantId,
                        used: false,
                        used_at: null,
                  });
            }

            res.writeHead(200, { 'Content-Type': 'text/plain' });
            return res.end(code);
      }

      if (pathname.startsWith('/api/v1/transaction-codes')) {
            const handled = handleTransactionCodes(req, res, pathname, body);
            if (handled !== false) return handled;
      }

      return json(res, 404, { success: false, message: 'Ruta no mockeada.' });
});

server.listen(PORT, () => {
      console.log(`mock-codes escuchando en http://127.0.0.1:${PORT}`);
      console.log(`  sembrar: curl -s -XPOST localhost:${PORT}/_control/sembrar -d '{"code":"1234","user_id":1,"lender_id":24,"merchant_id":26}' -H 'Content-Type: application/json'`);
});
