import json
import sys
from pathlib import Path
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parent))
import flow_context


class FlowContextTest(unittest.TestCase):
    def test_catalog_is_valid(self):
        result = flow_context.validate_catalog()
        self.assertTrue(result['valid'], result['errors'])

    def test_every_cited_source_exists(self):
        # Cada fuente citada existe: un tema de knowledge/ (y su sección, si trae ancla) o un archivo de my-tools.
        # Nada de docs/, que es histórico.
        for topic, data in flow_context.TOPICS.items():
            for source in data['sources']:
                with self.subTest(topic=topic, source=source):
                    self.assertNotIn('docs/', source)
                    self.assertIsNone(flow_context.source_error(source))

    def test_source_check_catches_what_does_not_exist(self):
        self.assertIsNotNone(flow_context.source_error('knowledge:no-such-topic'))
        self.assertIsNotNone(flow_context.source_error('knowledge:lender-listing#no-such-section'))
        self.assertIsNotNone(flow_context.source_error('docs/MAP.md#1-el-flujo'))
        self.assertIsNotNone(flow_context.source_error('flow/docs/MAP.md'))
        self.assertIsNone(flow_context.source_error('knowledge:lender-listing'))

    def test_anchor_matches_the_library(self):
        # La misma regla que `Anchor` en knowledge/library.go.
        self.assertEqual(flow_context.knowledge_anchor('Tipo 4: política de la entidad, rieles de Creditop'),
                         'tipo-4-politica-de-la-entidad-rieles-de-creditop')
        self.assertEqual(flow_context.knowledge_anchor('Apagar una habilitación es `status = 0`, y casi todos'),
                         'apagar-una-habilitacion-es-status-0-y-casi-todos')

    def test_map_follows_the_app_table(self):
        steps = json.loads(flow_context.STEPS_FILE.read_text(encoding='utf-8'))
        stages = flow_context.map_contract()['flow']
        self.assertEqual([row['key'] for row in stages[:len(steps)]], [step['key'] for step in steps])
        self.assertEqual(stages[-1]['key'], 'portfolio')
        # La tabla de la app lee las mismas filas.
        table = (flow_context.FLOW / 'src' / 'TableView.vue').read_text(encoding='utf-8')
        self.assertIn("import STEPS from './steps.json'", table)
        app = (flow_context.FLOW / 'src' / 'App.vue').read_text(encoding='utf-8')
        self.assertIn("view: 'portfolio'", app)

    def test_boundary_is_current(self):
        boundary = flow_context.map_contract()['boundary']
        self.assertIn('bin/pg', boundary)
        self.assertNotIn('Trazador', boundary)
        for data in flow_context.TOPICS.values():
            self.assertNotIn('reevaluaci', ' '.join(data['rules']).lower())

    def test_route_prefers_listing(self):
        result = flow_context.route('¿Por qué una regla de score dejó la entidad abajo?')
        self.assertEqual(result['recommended'][0]['id'], 'listing')

    def test_route_finds_rail_4_and_portfolio(self):
        self.assertEqual(flow_context.route('¿qué hace la delegada del rt4?')['recommended'][0]['id'], 'rails')
        self.assertEqual(flow_context.route('¿cómo se cobra la mora en la cartera?')['recommended'][0]['id'], 'portfolio')

    def test_route_rejects_case_identifier(self):
        with self.assertRaises(ValueError):
            flow_context.route('revisa la cédula 1032456789')

    def test_brief_is_bounded(self):
        for topic in flow_context.TOPICS:
            with self.subTest(topic=topic):
                self.assertLessEqual(len(flow_context.brief(topic)['rules']), 3)


if __name__ == '__main__':
    unittest.main()
