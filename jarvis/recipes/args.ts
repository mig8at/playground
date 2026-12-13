// Los flags de las recetas de antes del 2026-11-07, en castellano, siguen andando: las tareas guardan el comando exacto
// con que se hizo algo. Se importa PRIMERO en cada receta (`import '../args.ts'`): traduce process.argv al entrar y la
// receta sólo conoce los nombres en inglés.
const OLD = {
    '--nombre': '--name', '--precio': '--price', '--categoria': '--category', '--marca': '--brand',
    '--descripcion': '--description', '--oculto': '--hidden', '--producto': '--product', '--dejar': '--keep',
    '--borrar': '--delete', '--terminos': '--terms', '--codigo': '--code', '--archivar': '--archive',
    '--solo-borrar': '--only-delete', '--solo-archivar': '--only-archive', '--ultimos': '--last',
    '--preparar': '--prepare', '--descuento': '--discount',
};
process.argv = process.argv.map((a) => OLD[a] ?? a);

// La evidencia de la escalera (server/levels.go): al terminar, cada receta deja si salió bien en
// jarvis/.data/evidence.jsonl. Así el nivel de una tarea sale de lo que corrió, no de lo que alguien marcó, y baja solo
// si la herramienta cambia y la receta empieza a fallar. Sólo las recetas (recipes/<app>/<id>.ts), no los generadores.
import { appendFileSync, mkdirSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const entry = process.argv[1] || '';
const app = basename(dirname(entry));
if (entry.endsWith('.ts') && app !== 'recipes') {
    process.on('exit', (code) => {
        try {
            const dir = process.env.JARVIS_DATA || join(dirname(fileURLToPath(import.meta.url)), '..', '.data');
            mkdirSync(dir, { recursive: true });
            const line = { kind: 'recipe', app, id: basename(entry, '.ts'), ok: code === 0, at: new Date().toISOString() };
            appendFileSync(join(dir, 'evidence.jsonl'), JSON.stringify(line) + '\n');
        } catch { /* la evidencia no frena una receta */ }
    });
}
