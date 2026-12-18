// Un mock que nadie llama se apaga solo (Miguel, 2026-12-17: «que el harness apague lo suyo»).
//
// Se carga ANTES del mock (`node --import pkg/idle-exit.mjs mock-x/server.mjs`), sólo desde su launcher
// `bin/mock-<x> start`: esos mocks quedan sueltos a propósito (`nohup … &`, sobreviven a quien los lanzó) y nadie los
// bajaba; se encontraron tres corriendo hacía 8 y 17 días. Los que levanta el panel (`panel/mocks.ts`) no lo cargan:
// el panel ya los cuida y los apaga.
//
// Cuenta como uso cualquier conexión o pedido a cualquier servidor del proceso (http y https). Tras
// MOCK_IDLE_EXIT_MIN minutos sin ninguno (180 por defecto; 0 = nunca) sale con 0. Quien lo necesite lo vuelve a
// levantar con su `start`, como ya hace `bin/advisor` en cada corrida. Lo que el mock tenía en memoria (las órdenes
// de Corbeta, un estado dictado) se pierde: después de horas sin uso, es lo que se quiere.
import net from 'node:net';
import { basename, dirname } from 'node:path';

const minutes = Number(process.env.MOCK_IDLE_EXIT_MIN ?? 180);
if (Number.isFinite(minutes) && minutes > 0) {
  let last = Date.now();
  const emit = net.Server.prototype.emit;
  net.Server.prototype.emit = function (event, ...args) {
    if (event === 'connection' || event === 'request' || event === 'upgrade' || event === 'secureConnection') last = Date.now();
    return emit.call(this, event, ...args);
  };
  const name = basename(dirname(process.argv[1] || '')) || 'mock';
  setInterval(() => {
    if (Date.now() - last >= minutes * 60_000) {
      console.error(`[${name}] ${minutes} min sin pedidos: me apago solo (lo vuelve a levantar bin/${name} start)`);
      process.exit(0);
    }
  }, Math.min(60_000, minutes * 60_000)).unref();
}
