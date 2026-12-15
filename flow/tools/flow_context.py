#!/usr/bin/env python3
"""Contrato compacto de Flow para una sesión o un LLM.

No consulta producción, no abre la persistencia del navegador y no responde casos.
Reduce el modelo a mapa -> ficha: primero orienta; después expone sólo la regla
que hace falta leer. El resultado describe el simulador y distingue lo verificado
del código real de lo que Flow representa como diseño.
"""
import argparse
import json
from pathlib import Path
import re
import sys
import unicodedata


FLOW = Path(__file__).resolve().parents[1]
REPO = FLOW.parent
KNOWLEDGE = REPO / 'knowledge'
# Las filas de la tabla de la app (`src/TableView.vue` las importa de acá): las etapas no se duplican.
STEPS_FILE = FLOW / 'src' / 'steps.json'
VERSION = 'flow-context-v2'
BOUNDARY = 'el harness (correr), `bin/pg` (la base, Loki) y, en prod, el tracer del repo compartido'


def normalize(value):
    value = unicodedata.normalize('NFD', str(value or '').lower())
    return ''.join(char for char in value if unicodedata.category(char) != 'Mn')


# Cada ficha cabe en una lectura rápida. Las reglas resumen lo que Flow modela (flow/CLAUDE.md); las fuentes son temas
# de knowledge/ (`knowledge:tema#ancla`, se leen con `make knowledge-read ID=tema#ancla`) o archivos de my-tools (ruta
# desde la raíz del repo). Nada de `docs/`: es histórico. `test_flow_context.py` falla si una fuente no existe.
TOPICS = {
    'overview': {
        'name': 'Mapa de decisión',
        'when': 'Para entender el recorrido sin entrar aún en un paso.',
        'rules': [
            'la tabla pone el mismo cliente contra todas las entidades en seis pasos (listado → preaprobación → elegir → identidad → plan → firma y cierre); el grafo cuenta una entidad nodo por nodo; la Cartera, lo que pasa después del 11',
            'las centrales se consultan y se guardan con los datos personales, sin decidir nada; el listado saca o deja con probabilidad baja; la preaprobación, tarjeta por tarjeta, aprueba o rechaza',
            'el riel (response_type) decide quién aprueba y qué pasa al elegir; elegir no es aprobar ni desembolsar',
        ],
        'limits': ['Flow es un simulador para entender, no una fuente de estado vivo ni un motor de producción.'],
        'next': ['rails', 'listing', 'preapproval', 'portfolio'],
        'sources': [
            'knowledge:business-overview#el-recorrido-de-una-solicitud',
            'knowledge:origination-paths#quien-decide-en-el-tramo-comun-datos-listado-y-preaprobacion',
            'flow/CLAUDE.md',
        ],
    },
    'rails': {
        'name': 'Rieles: el response_type de la entidad',
        'when': 'Quién decide, qué significa rt 0/1/2/3/4, o qué hace la originación delegada (riel 4).',
        'rules': [
            'rt2 CreditopX: decide Creditop con categorías y tramos (el rt3 rotativo, en Flow, se dobla a 2); rt1 agregador: decide la API de la entidad y radica; rt0 redirect: la entidad, en su sitio',
            'rt4 originación delegada, aparte desde el 2026-11-25: la política es de la entidad (pre-approvals-service) pero se origina en casa: recheck → identidad → formulario de la entidad → plan con su ficha (delegated_origination_profiles) → firma → [radicación] → 11',
            'Flow modela UNA sola delegada: no distingue Finandina (motor de cupo, por alias) de Credifamilia (su API); la ficha dice de dónde salen los insumos, la fianza y la formalización',
        ],
        'limits': ['Un riel nuevo o una entidad con reglas propias puede no estar modelado: el riel 3 y las integraciones una por una no tienen camino propio en Flow.'],
        'next': ['preapproval', 'plan', 'closing'],
        'sources': [
            'knowledge:lender-response-types#tipo-4-politica-de-la-entidad-rieles-de-creditop',
            'knowledge:origination-paths#riel-que-hace-la-solicitud-despues-del-listado',
            'knowledge:origination-paths#el-riel-4-paso-a-paso-que-es-del-riel-y-que-es-de-credifamilia',
        ],
    },
    'listing': {
        'name': 'Listado: ¿aparece la tarjeta?',
        'when': 'Reglas duras de la sucursal (tipo de documento, centrales, grupos), score, negativos o por qué una entidad no sale o sale con probabilidad baja.',
        'rules': [
            'las reglas duras de la sucursal (lender_rules por grupo y las de centrales) miran lo que el cliente declaró y lo guardado de las centrales; sin dato, la condición falla',
            'sólo SACAN al tipo 2 y 3 (su política es de Creditop); a los demás los dejan con probabilidad baja, al final',
            'el perfilamiento (probabilidad por entidad) ordena, no excluye',
        ],
        'limits': ['La regla «reportado en centrales» de los grupos no está modelada; el estado de la habilitación en la sucursal tampoco decide en Flow.'],
        'next': ['preapproval', 'rails', 'fidelity'],
        'sources': [
            'knowledge:lender-listing#las-reglas-duras-solo-sacan-del-listado-a-algunas-entidades',
            'knowledge:origination-paths#quien-decide-en-el-tramo-comun-datos-listado-y-preaprobacion',
            'knowledge:client-profiling#la-probabilidad-de-cada-entidad-se-calcula-al-listar',
        ],
    },
    'preapproval': {
        'name': 'Preaprobación: ¿cuánto le prestan?',
        'when': 'Quién contesta por cada tarjeta, el servicio de preaprobación, el motor de cupo, la cuota o la fianza de la oferta.',
        'rules': [
            'pre-approvals-service pregunta tarjeta por tarjeta (no al rt0): a CreditopX (y a Finandina, por alias) le contesta el motor de cupo de legacy-backend; al resto, la API de la entidad. No guarda: cada consulta vuelve a evaluar',
            'aquí se aprueba o se rechaza; en Flow el motor se simula con las categorías de la entidad y lo que contesta una API se dicta en el nodo o la celda de preaprobación',
            'el cupo es el de la categoría que gana, topeado por el máximo del comercio; la cuota lleva el FGA (CreditopX) o la fianza de la ficha (delegada)',
        ],
        'limits': ['La cuota del riel 4 es aproximada: sin 4×1000 ni intereses de los días hasta la primera cuota.'],
        'next': ['profiling', 'selection', 'rails'],
        'sources': [
            'knowledge:pre-approvals-service#cada-consulta-vuelve-a-la-entidad-no-hay-cache-de-preaprobaciones',
            'knowledge:pre-approvals-service#lo-que-hace-el-asistente-con-cada-respuesta-el-estado-de-la-tarjeta',
            'knowledge:creditopx-offer-calculation#de-donde-salen-los-numeros-de-la-tarjeta',
        ],
    },
    'profiling': {
        'name': 'Categorías del motor de cupo',
        'when': 'Categoría, ingreso, score, ocupación, continuidad, capacidad de pago, política finandina_v1 o un cupo en 0.',
        'rules': [
            'gana la primera regla activa por priority que se cumple (política titular inicial); fija cupo, cuota inicial, FGA y techo de plazos',
            'finandina_v1 sólo aplica con ingreso de Ágil Data o Mareigua dentro de sus bandas; su cupo es el menor entre la capacidad, las veces el ingreso, el tope sin experiencia y los máximos',
            'si la política aplica aunque el monto dé 0, la categoría gana igual: no se prueba la siguiente y la tarjeta queda sin cupo',
        ],
        'limits': ['Flow no modela el tope del mes de la entidad ni sus créditos recientes; la etapa extendida (titular extendida, después de la identidad) se resume, no se evalúa regla por regla.'],
        'next': ['preapproval', 'listing', 'fidelity'],
        'sources': [
            'knowledge:lender-profile-rules#gana-la-primera-regla-que-se-cumple',
            'knowledge:lender-profile-rules#de-la-capacidad-mensual-al-cupo',
            'knowledge:finandina-policy#el-orden-en-que-decide',
        ],
    },
    'selection': {
        'name': 'Elegir la entidad: qué se guarda al tocar «Continuar»',
        'when': 'Qué revisa y guarda update-user-request, el monto con o sin FGA, la cuota inicial o por dónde sigue cada riel.',
        'rules': [
            'update-user-request NO vuelve a consultar el cupo: valida los montos (el monto distinto del pedido de la tienda, la cuota inicial que alcanza el monto, la originación apagada) y pasa la solicitud a 3',
            'guarda la foto de la oferta: el amount de CreditopX lleva el FGA; el de la delegada no (la fianza la calcula el plan)',
            'desde ahí cada riel sigue su camino: el 0 redirige, el 1 radica en la entidad, el 2 y el 4 siguen en casa',
        ],
        'limits': ['La «re-evaluación en POS» que dibujaba una consulta al elegir no existe y se quitó de Flow.'],
        'next': ['identity', 'rails'],
        'sources': [
            'knowledge:creditopx-offer-calculation#la-cuota-inicial-escrita-y-la-que-no-se-escribe',
            'knowledge:credifamilia-origination#autorizar-no-exige-que-la-identidad-haya-terminado',
            'knowledge:creditopx-policy-decision#cuando-se-escribe-cada-momento',
        ],
    },
    'identity': {
        'name': 'Validación de identidad: ¿es el dueño de la cédula?',
        'when': 'Proveedores de identidad (ADO, AWS, CrossCore, Evidente), su orden, el respaldo o lo que pasa después de validar.',
        'rules': [
            'sólo en los rieles que originan en casa (en Flow, el 2 y el 4): los proveedores de lender_identity_validation_types en orden; si el primario no valida, pasa al siguiente',
            'sin proveedor primario el backend contesta un error que el asistente no muestra; en Flow la fila frena en ámbar',
            'después de validar, el motor de cupo vuelve a preguntarse (available-quota/extended) para cualquier entidad en casa: codeudor, fecha de pago o cancelada',
        ],
        'limits': ['No confundir con la validación de datos del tramo común (el nombre contra la cédula en las centrales). Lo que contesta cada proveedor se dicta en la celda.'],
        'next': ['plan', 'selection'],
        'sources': [
            'knowledge:identity-validation#dos-etapas-que-no-hay-que-confundir',
            'knowledge:identity-validation#cada-entidad-elige-sus-proveedores-en-orden',
            'knowledge:finandina-policy#experiencia-crediticia-y-zonas',
        ],
    },
    'plan': {
        'name': 'Plan de pagos: ¿cuándo paga y cuánto?',
        'when': 'Primera fecha de pago, plazos, tramos por monto, payment_days de la ficha delegada o la fianza del riel 4.',
        'rules': [
            'CreditopX: primera fecha el 5, 16 o 28, entre 26 y 60 días después de mañana; los plazos de la línea, recortados por la categoría y el tramo (una categoría sin max_fee_number no recorta)',
            'delegada: un día por cada payment_days de su ficha, en el mes siguiente si faltan 30 días o más; el interés de los días de más, en la primera o la última cuota (extra_days_interest)',
            'la fianza de la delegada sale de la tabla del FNG (fng_table) o de la preaprobación (pre_approval: con el motor, el FGA de la categoría ganadora); el tipo, de forced_bond_type si la ficha lo fuerza',
        ],
        'limits': ['La cuota del riel 4 es aproximada (sin 4×1000 ni intereses de los días hasta la primera cuota).'],
        'next': ['closing', 'rails'],
        'sources': [
            'knowledge:creditopx-offer-calculation#plazos-que-ofrece-la-tarjeta',
            'knowledge:lender-response-types#el-plan-del-riel-4-una-ruta-por-pantalla-y-un-solo-calculo',
            'knowledge:credifamilia-financing#el-plan-de-pagos-tasas-fechas-y-cuotas',
        ],
    },
    'closing': {
        'name': 'Firma y cierre: ¿qué firma y cómo termina?',
        'when': 'Documentos de firma, pagaré y Deceval, el OTP de la firma, el estado 11, la radicación del riel 4 o quién cobra.',
        'rules': [
            'el juego de documentos es el primero que aplica: firma configurable (netco_lender_settings), juego fijo de Credifamilia, catálogo de la entidad (con o sin codeudor) o el estándar',
            'con el OTP de la firma la solicitud queda en 11, que es terminal; en el riel 4 se confirma el 11 y después se radica según la formalización de la ficha',
            'el pagaré va a Deceval según el tipo de pagaré de la entidad; después del 11 cobra Creditop (CreditopX) o la entidad',
        ],
        'limits': ['El 11 no es desembolso: para contar desembolsos se usa disbursed_at, no el estado.'],
        'next': ['portfolio', 'rails'],
        'sources': [
            'knowledge:origination-paths#la-firma-en-casa-que-documentos-se-muestran-y-se-firman',
            'knowledge:origination-paths#la-autorizacion-del-otp-de-la-firma-al-estado-11',
            'knowledge:user-request-lifecycle#con-originacion-delegada-11-se-confirma-antes-de-radicar',
            'knowledge:deceval-promissory-note#que-manda-un-pagare-a-deceval',
        ],
    },
    'portfolio': {
        'name': 'Cartera: la vida de un crédito CreditopX después del 11',
        'when': 'Causación, mora, cobranza, cómo se aplica un pago, sobrante, castigo, fallecimiento, estados del crédito o a quién va cada peso.',
        'rules': [
            'es otra vista (bin/flow view portfolio) con UN crédito de juguete y supuestos editables: no usa el escenario de la tabla',
            'cada día es una noche de causación: el corte factura la cuota, el interés del día sobre el capital por facturar, la mora sobre lo vencido y el gasto de cobranza por tramo',
            'el pago va en cascada: cobranza → mora → interés → seguro de vida → seguro de garantía → capital; el sobrante puede acortar el plazo',
        ],
        'limits': ['Simplifica a propósito: corte mensual, tasa diaria = mensual / 30, sin colillas, subsidio, pronto pago ni rotativo. Sólo CreditopX: en los rieles 0, 1 y 4 cobra la entidad.'],
        'next': ['closing', 'fidelity'],
        'sources': [
            'knowledge:creditopx-portfolio-servicing#la-causacion-por-dentro-corte-interes-del-dia-y-mora',
            'knowledge:creditopx-payment-application#el-pago-minimo-va-en-cascada',
            'knowledge:creditopx-credit-states#el-catalogo-y-sus-grupos',
            'knowledge:origination-paths#despues-del-11-quien-administra-el-credito',
        ],
    },
    'fidelity': {
        'name': 'Fidelidad y frontera del simulador',
        'when': 'Si una regla es real, qué no está modelado o si hace falta evidencia de un caso.',
        'rules': [
            'Flow se pone al día de vez en cuando y no sigue al código al pie de la letra: lo que muestra nunca es evidencia',
            'una afirmación técnica se verifica en el código de main, en los dos monolitos; el tema de knowledge que cita cada ficha dice dónde',
            f'un caso o un estado real se contesta con {BOUNDARY}; nunca desde este resumen',
        ],
        'limits': ['No conviertas un resultado de Flow en evidencia de producción.'],
        'next': ['overview', 'listing', 'rails'],
        'sources': ['flow/CLAUDE.md', 'knowledge:business-overview#que-sistema-hace-que'],
    },
}

# Las etapas del mapa: las seis filas de la tabla (de `src/steps.json`) y, después, la pista «Cartera» (la vista
# `portfolio` de `MODES` en `src/App.vue`). Cada fila lleva a su ficha por su `key`; dos se abren en dos fichas.
STEP_TOPICS = {
    'listing': ['listing'],
    'preapproval': ['preapproval', 'profiling'],
    'selection': ['selection'],
    'identity': ['identity'],
    'plan': ['plan'],
    'closing': ['closing'],
}
PORTFOLIO_STAGE = {'key': 'portfolio', 'label': 'Cartera', 'ask': '¿Qué le pasa al crédito CreditopX después del 11?'}


def load_steps():
    return json.loads(STEPS_FILE.read_text(encoding='utf-8'))


ROUTE_WORDS = {
    'rails': ('riel', 'response type', 'response_type', 'rt0', 'rt1', 'rt2', 'rt3', 'rt4', 'agregador', 'redirect', 'delegada', 'quien decide'),
    'listing': ('listado', 'regla', 'group rules', 'group_rules', 'sucursal', 'datacredito', 'score', 'negativ', 'consulta', 'probabilidad', 'tipo de documento', 'no sale', 'no aparece'),
    'preapproval': ('preaprobacion', 'preaprueba', 'pre-approvals', 'motor de cupo', 'api de la entidad', 'cuota', 'fga', 'oferta'),
    'profiling': ('perfil', 'perfilamiento', 'categoria', 'ingreso', 'ocupacion', 'continuidad', 'capacidad de pago', 'cupo', 'finandina', 'experiencia'),
    'selection': ('elegir', 'eleccion', 'continuar', 'update-user-request', 'cuota inicial', 'seleccion'),
    'identity': ('identidad', 'ado', 'crosscore', 'evidente', 'selfie', 'proveedor', 'extended'),
    'plan': ('plan de pagos', 'fecha de pago', 'plazo', 'tramo', 'payment_days', 'fianza', 'ficha'),
    'closing': ('firma', 'pagare', 'deceval', 'otp', 'estado 11', 'autoriza', 'radicacion', 'radicar', 'formalizacion', 'documento de firma'),
    'portfolio': ('cartera', 'mora', 'deja de pagar', 'no paga', 'despues del 11', 'causacion', 'cobranza', 'pago', 'abono', 'sobrante', 'castig', 'fallec', 'desembolso', 'servicing'),
    'fidelity': ('produccion', 'real', 'fiel', 'fidelidad', 'cobertura', 'diferencia', 'simulador', 'caso', 'evidencia'),
}


def unsafe_reason(query):
    plain = normalize(query)
    if re.search(r'\b[\w.+-]+@[\w-]+\.[\w.-]+\b', query):
        return 'correo detectado'
    if re.search(r'\b(select|insert|update|delete)\b[\s\S]{0,80}\b(from|into|set)\b', plain):
        return 'SQL detectado'
    if re.search(r'\b(cedula|documento|telefono|celular|ureq|solicitud)\b[^\n]{0,32}\b\d{5,}\b', plain):
        return 'identificador de caso detectado'
    return None


def compact_topic(topic):
    data = TOPICS[topic]
    return {'id': topic, 'name': data['name'], 'when': data['when']}


def map_contract():
    steps = load_steps()
    flow = [{'stage': str(step['n']), 'key': step['key'], 'label': step['label'], 'ask': step['ask'],
             'topics': STEP_TOPICS.get(step['key'], [])} for step in steps]
    flow.append({'stage': str(len(steps) + 1), 'key': PORTFOLIO_STAGE['key'], 'label': PORTFOLIO_STAGE['label'],
                 'ask': PORTFOLIO_STAGE['ask'], 'topics': ['portfolio'], 'view': 'portfolio'})
    return {
        'kind': 'map', 'version': VERSION,
        'purpose': 'Orientar una investigación del recorrido de una solicitud sin abrir documentación extensa.',
        'steps_source': str(STEPS_FILE.relative_to(REPO)),
        'flow': flow,
        'rails': {'topic': 'rails', 'label': 'rt2 CreditopX · rt4 originación delegada · rt1 agregador · rt0 redirect (rt3 se dobla a 2)'},
        'boundary': f'Flow explica un modelo local. Para un caso o un estado real: {BOUNDARY}.',
        'next': 'brief <topic>',
    }


def brief(topic):
    data = TOPICS[topic]
    return {
        'kind': 'brief', 'version': VERSION, 'topic': topic, 'name': data['name'], 'when': data['when'],
        'rules': data['rules'], 'limits': data['limits'], 'next': data['next'], 'sources': data['sources'],
    }


def matches(word, plain):
    # Al principio de una palabra («negativ» toma «negativos»); las cortas, la palabra entera («ado» no es «aprobado»).
    tail = r'\b' if len(word) <= 4 else ''
    return re.search(r'(?<![\w-])' + re.escape(word) + tail, plain) is not None


def route(query):
    reason = unsafe_reason(query)
    if reason:
        raise ValueError(f'{reason}: Flow sólo orienta mecanismos generales. Un caso se contesta con {BOUNDARY}.')
    plain = normalize(query)
    scores = {}
    for topic, words in ROUTE_WORDS.items():
        score = sum(2 if ' ' in word else 1 for word in words if matches(word, plain))
        if score:
            scores[topic] = score
    ranked = sorted(scores, key=lambda topic: (-scores[topic], topic))[:3]
    if not ranked:
        ranked = ['overview', 'fidelity']
    elif 'fidelity' not in ranked:
        ranked.append('fidelity')
    return {
        'kind': 'route', 'version': VERSION, 'mode': 'local',
        'recommended': [compact_topic(topic) for topic in ranked[:3]],
        'instruction': 'Lea una ficha primero. Si no alcanza, abra sólo la fuente declarada de esa ficha (make knowledge-read ID=tema#ancla).',
        'case_data': False,
    }


def knowledge_anchor(title):
    # La misma regla que `Anchor` en knowledge/library.go: minúsculas, sin tildes, palabras unidas por guiones.
    folded = title.lower()
    for accented, plain in (('á', 'a'), ('é', 'e'), ('í', 'i'), ('ó', 'o'), ('ú', 'u'), ('ü', 'u'), ('ñ', 'n')):
        folded = folded.replace(accented, plain)
    return '-'.join(word for word in re.split(r'[^\w]|_', folded) if word)


def knowledge_sections(topic):
    rules = KNOWLEDGE / topic / 'rules.md'
    if not rules.is_file():
        return None
    return {knowledge_anchor(line[3:].strip()) for line in rules.read_text(encoding='utf-8').splitlines() if line.startswith('## ')}


def source_error(source):
    """Por qué una fuente citada no sirve, o None si existe."""
    if source.startswith('knowledge:'):
        topic, _, anchor = source[len('knowledge:'):].partition('#')
        sections = knowledge_sections(topic)
        if sections is None:
            return f'no existe el tema de knowledge {topic}'
        if anchor and anchor not in sections:
            return f'no existe la sección {topic}#{anchor}'
        return None
    path = source.split('#', 1)[0]
    if path.startswith('docs/') or '/docs/' in path:
        return f'{path} es de docs/, que es histórico'
    if not (REPO / path).is_file():
        return f'no existe el archivo {path}'
    return None


def validate_catalog():
    errors = []
    for topic, data in TOPICS.items():
        for key in ('name', 'when', 'rules', 'limits', 'next', 'sources'):
            if not data.get(key):
                errors.append(f'{topic}: falta {key}')
        errors.extend(f'{topic}: próximo tema inexistente {item}' for item in data.get('next', []) if item not in TOPICS)
        errors.extend(f'{topic}: {problem}' for problem in map(source_error, data.get('sources', [])) if problem)
    keys = [step['key'] for step in load_steps()]
    errors.extend(f'la fila {key} de steps.json no tiene ficha' for key in keys if not STEP_TOPICS.get(key))
    errors.extend(f'STEP_TOPICS nombra la fila {key}, que no está en steps.json' for key in STEP_TOPICS if key not in keys)
    errors.extend(f'STEP_TOPICS: ficha inexistente {topic}' for topics in STEP_TOPICS.values() for topic in topics if topic not in TOPICS)
    return {'kind': 'validate', 'version': VERSION, 'valid': not errors, 'topics': len(TOPICS), 'errors': errors}


def text(value):
    if value['kind'] == 'map':
        lines = ['flow · mapa compacto (las filas de la tabla y la Cartera)']
        lines.extend(f"{row['stage']}. {row['label']} — {row['ask']}  [{' · '.join(row['topics'])}]" for row in value['flow'])
        lines.append(f"rieles: {value['rails']['label']}  [{value['rails']['topic']}]")
        return '\n'.join(lines + [f"límite: {value['boundary']}", 'siguiente: brief <topic>'])
    if value['kind'] == 'brief':
        lines = [f"{value['topic']} · {value['name']}", f"cuándo: {value['when']}", 'reglas:']
        lines.extend(f'  · {rule}' for rule in value['rules'])
        lines.append('límite: ' + ' '.join(value['limits']))
        lines.append('fuentes: ' + ' · '.join(value['sources']))
        lines.append('siguiente: ' + ' · '.join(f'brief {topic}' for topic in value['next']))
        return '\n'.join(lines)
    if value['kind'] == 'route':
        lines = ['ruta local:']
        lines.extend(f"  {index}. {item['id']} · {item['name']}" for index, item in enumerate(value['recommended'], 1))
        return '\n'.join(lines + [value['instruction']])
    if value['kind'] == 'validate':
        return f"{'ok' if value['valid'] else 'error'} · {value['topics']} fichas" + (f" · {'; '.join(value['errors'])}" if value['errors'] else '')
    return json.dumps(value, ensure_ascii=False)


def emit(value, as_text):
    print(text(value) if as_text else json.dumps(value, ensure_ascii=False, indent=2))


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest='command', required=True)
    map_cmd = sub.add_parser('map', help='Mapa general: las filas de la tabla de la app y la Cartera')
    route_cmd = sub.add_parser('route', help='Elige una a tres fichas desde una pregunta general')
    route_cmd.add_argument('question')
    brief_cmd = sub.add_parser('brief', help='Una ficha acotada de reglas y frontera')
    brief_cmd.add_argument('topic', choices=sorted(TOPICS))
    check_cmd = sub.add_parser('validate', help='Comprueba que las fichas y sus fuentes existan')
    for command in (map_cmd, route_cmd, brief_cmd, check_cmd):
        command.add_argument('--text', action='store_true', help='Salida breve para leer o pegar en una sesión')
    args = parser.parse_args(argv)
    try:
        if args.command == 'map': result = map_contract()
        elif args.command == 'route': result = route(args.question)
        elif args.command == 'brief': result = brief(args.topic)
        else:
            result = validate_catalog()
            if not result['valid']:
                emit(result, args.text)
                return 1
        emit(result, args.text)
        return 0
    except ValueError as error:
        print(f'flow-context: {error}', file=sys.stderr)
        return 2


if __name__ == '__main__':
    raise SystemExit(main())
