// Reproduce la pestaña vieja: la pestaña A abre el wizard con el asesor A; después la sesión del navegador pasa
// al asesor B (como si entrara en otra pestaña); la pestaña A sigue con el monto y el celular.
// Uso: node stale-tab.cjs <minutos que pasan antes de volver a la pestaña A> <salida-prefijo>
const { chromium } = require(process.env.HARNESS + '/node_modules/playwright');
const fs = require('fs'), path = require('path');
const dir = path.join(process.env.HARNESS, '..', 'connectors/.auth/sessions');
const sess = who => fs.readdirSync(dir).filter(f => f.startsWith('advisor-') && f.includes('localhost_5174'))
  .map(f => path.join(dir, f)).sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)
  .map(f => JSON.parse(fs.readFileSync(f))).find(x => JSON.stringify(x.who || x.user || '').includes(who));
const cookies = s => s.cookies.map(c => ({ name: c.name, value: c.value, domain: c.domain || 'localhost', path: c.path || '/', httpOnly: !!c.httpOnly, secure: false, sameSite: 'Lax' }));
const A = { who: 'c56fd30ab', hash: '56fd30ab' }; // On Vacation
const B = { who: 'c86b07b16', hash: 'e6062af9' }; // Rogans
const minutes = Number(process.argv[2] || 0), out = process.argv[3] || '/tmp/stale';
const phone = '31310' + String(Date.now()).slice(-5);
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 420, height: 860 } });
  await ctx.addCookies(cookies(sess(A.who)));
  const pa = await ctx.newPage();
  await pa.clock.install();
  const log = async (p, step) => console.log(`${step}: ${p.url().replace('http://localhost:5174', '')}`);
  await pa.goto(`http://localhost:5174/merchant/${A.hash}/solicitar`, { waitUntil: 'networkidle' });
  await log(pa, '1 pestaña A, sesión A');

  // la sesión del navegador pasa al asesor B, en otra pestaña
  await ctx.clearCookies();
  await ctx.addCookies(cookies(sess(B.who)));
  const pb = await ctx.newPage();
  await pb.goto(`http://localhost:5174/merchant/${B.hash}/solicitar`, { waitUntil: 'networkidle' });
  await log(pb, '2 pestaña B, sesión B');
  await pb.close();

  if (minutes) await pa.clock.fastForward(minutes * 60 * 1000);
  await pa.bringToFront();
  await pa.getByPlaceholder('Monto a solicitar').fill('1500000');
  await pa.getByTestId('amount-submit').click();
  await pa.waitForTimeout(2500);
  await log(pa, `3 pestaña A tras ${minutes} min, monto enviado`);
  const tel = pa.locator('input[type="tel"], input[name*="phone" i], input[placeholder*="celular" i]').first();
  await tel.fill(phone);
  for (const cb of await pa.locator('input[type="checkbox"]').all()) { if (!(await cb.isChecked())) await cb.check({ force: true }).catch(() => {}); }
  await pa.getByRole('button', { name: /continuar/i }).first().click();
  await pa.waitForTimeout(4000);
  await log(pa, '4 celular enviado');
  await pa.screenshot({ path: out + '-4.png' });
  if (/\/otp/.test(pa.url())) {
    const otp = phone.slice(-4);
    const boxes = pa.locator('input[inputmode="numeric"], input[autocomplete="one-time-code"]');
    const n = await boxes.count();
    if (n >= 4) { for (let i = 0; i < 4; i++) await boxes.nth(i).fill(otp[i]); } else await boxes.first().fill(otp);
    await pa.getByRole('button', { name: /confirmar/i }).first().click().catch(() => {});
    await pa.waitForURL(/lenders|personal-info|solicitar|error/, { timeout: 30000 }).catch(() => {});
    await pa.waitForTimeout(2000);
    await log(pa, '5 OTP confirmado');
    await pa.screenshot({ path: out + '-5.png' });
  }
  console.log('celular ' + phone);
  await b.close();
})().catch(e => { console.error('✗', e.message.split('\n')[0]); process.exit(1); });
