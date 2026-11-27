// La pestaña «Categorías» de Probeta: el perfil de las centrales → el cliente de la réplica, y la evaluación contra una
// sucursal armada a mano (sin base). Fija lo que haría que la predicción hable de otro cliente que el dictado.
import { test, expect } from '@playwright/test';
import { subjectOf, continuityOf, evaluateBranch, type BranchPhoto } from './branch-categories.ts';
// @ts-ignore: módulo JS de Flow, sin tipos.
import { categoryFromRow } from '../../flow/src/categories.js';

const row = (o: Record<string, unknown>) => ({ occupation: 'Empleado|Pensionado', min_age: 18, max_age: 80, gender: 'M|F', ...o });
const photo = (cats: Record<string, unknown>[]): BranchPhoto => ({
    branch: { id: 1, hash: 'abcd1234', name: 'Principal', allied: 'Prueba' },
    lenders: [
        { id: 7, name: 'CreditopX', rt: 2, product: 'credit', engine: 'motor de cupo', lender: { entidad: {}, terms: {} }, categories: cats.map((c, i) => categoryFromRow(c, i)) },
        { id: 6, name: 'Addi', rt: 0, product: 'credit', engine: 'la entidad, en su sitio', lender: {}, categories: [] },
    ],
});

test.describe('subjectOf', () => {
    test('los meses de aportes van a la continuidad en los escalones del mock', () => {
        expect([0, 2, 3, 5, 6, 11, 12, 24].map(continuityOf)).toEqual([0, 0, 3, 3, 6, 6, 12, 12]);
    });
    test('«Sin empleo» es «desempleado» y sin Experian no hay buró', () => {
        const { subject } = subjectOf({ occupation: 'Sin empleo', income: 0, months: 0, score: 650, experian: 'empty' });
        expect(subject.employment).toBe('desempleado');
        expect(subject.score).toBeNull();
        expect(subject.incomeSource).toBeNull();
    });
});

test.describe('evaluateBranch', () => {
    test('gana la primera que cumple, y lo que registró el motor se compara', () => {
        const cats = [row({ id: 1, name: 'Premium', priority: 1, min_score: 800 }), row({ id: 2, name: 'Básica', priority: 2, min_score: 600 })];
        const r = evaluateBranch(photo(cats), { score: 700 }, [{ lenderId: 7, category: 'Básica' }]);
        const cx = r.lenders.find((l: any) => l.id === 7) as any;
        expect(cx.predicted).toBe('Básica');
        expect(cx.match).toBe(true);
        expect(cx.rows[0].requirements.find((q: any) => q.key === 'score').ok).toBe(false);
        // La edad la pone el mock: si la regla la restringe, va marcada.
        expect(cx.rows[1].requirements.find((q: any) => q.key === 'age').assumed).toBe(true);
        expect((r.lenders.find((l: any) => l.id === 6) as any).rows).toEqual([]);
    });
    test('«ninguna» registrada contra una predicción es un desacuerdo', () => {
        const r = evaluateBranch(photo([row({ id: 1, name: 'Básica', priority: 1 })]), {}, [{ lenderId: 7, category: null }]);
        expect((r.lenders[0] as any).match).toBe(false);
    });
});
