// Receptor local para la prueba: anota QUÉ llega, nunca la contraseña.
// De la cabecera Authorization sólo guarda el esquema y el usuario.
import http from 'node:http';
import fs from 'node:fs';
const port = Number(process.argv[2] || 5299);
const log = process.argv[3] || '/private/tmp/claude-501/s/866218894635/scratchpad/probe-tamper/received.jsonl';
http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', () => {
    const auth = req.headers.authorization || '';
    let authInfo = 'ninguna';
    if (auth.startsWith('Basic ')) {
      const user = Buffer.from(auth.slice(6), 'base64').toString().split(':')[0];
      authInfo = `Basic, usuario=${user}, contraseña presente (no se guarda)`;
    } else if (auth) authInfo = auth.split(' ')[0] + ' (no se guarda)';
    let keys = [];
    let parsed = {};
    try { parsed = JSON.parse(body); keys = Object.keys(parsed); } catch {}
    const entry = { at: new Date().toISOString(), method: req.method, path: req.url, auth: authInfo, keys,
      orderId: parsed.orderId, approvedAmount: parsed.approvedAmount, status: parsed.status };
    fs.appendFileSync(log, JSON.stringify(entry) + '\n');
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end('{"ok":true}');
  });
}).listen(port, '0.0.0.0', () => console.log('receptor en', port));
