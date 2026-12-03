// El catálogo con el que arranca un servicio que todavía no tiene ninguno (un local recién levantado).
import type { CatalogField } from './types'

export const DEFAULT_CATALOG_FIELDS: CatalogField[] = [
    // Datos personales
    { id: 'first_name', type: 'text', label: 'Primer nombre', defaultValue: 'JUAN' },
    { id: 'middle_name', type: 'text', label: 'Segundo nombre', defaultValue: 'CARLOS' },
    { id: 'last_name', type: 'text', label: 'Primer apellido', defaultValue: 'PEREZ' },
    { id: 'second_last_name', type: 'text', label: 'Segundo apellido', defaultValue: 'GOMEZ' },
    { id: 'full_name', type: 'text', label: 'Nombre completo', defaultValue: 'JUAN CARLOS PEREZ GOMEZ' },
    { id: 'gender', type: 'checkbox', label: 'Género (casillas F/M)', options: ['female', 'male', 'other'], defaultValue: 'male' },
    { id: 'gender_text', type: 'text', label: 'Género (línea de texto)', defaultValue: 'M' },
    { id: 'gender_other', type: 'text', label: 'Género (otro ¿Cuál?)', defaultValue: '' },
    { id: 'nationality', type: 'text', label: 'Nacionalidad', defaultValue: 'COLOMBIANA' },

    // Contacto
    { id: 'email', type: 'text', label: 'Correo electrónico', defaultValue: 'juan.perez@example.com' },
    { id: 'phone', type: 'text', label: 'Teléfono fijo', defaultValue: '601-555-1234' },
    { id: 'cell_phone', type: 'text', label: 'Celular', defaultValue: '300-123-4567' },
    { id: 'address', type: 'text', label: 'Dirección', defaultValue: 'CRA 45 # 123 - 45 APTO 601' },
    { id: 'city', type: 'text', label: 'Ciudad', defaultValue: 'BOGOTÁ' },
    { id: 'department', type: 'text', label: 'Departamento', defaultValue: 'BOGOTÁ D.C.' },

    // Documento de identidad
    { id: 'document_type', type: 'text', label: 'Tipo de documento (línea de texto)', defaultValue: 'CC' },
    { id: 'document_type_check', type: 'checkbox', label: 'Tipo de documento (casillas)', options: ['cc', 'ti', 'ce', 'pp'], defaultValue: 'cc' },
    { id: 'document_type_other', type: 'text', label: 'Tipo de documento (otro)', defaultValue: '' },
    { id: 'document_number', type: 'text', label: 'Número de documento', defaultValue: '1.020.333.444' },
    { id: 'document_issue_date', type: 'text', label: 'Fecha de expedición', defaultValue: '20/05/2010' },
    { id: 'document_issue_day', type: 'text', label: 'Día de expedición', defaultValue: '20' },
    { id: 'document_issue_month', type: 'text', label: 'Mes de expedición', defaultValue: '05' },
    { id: 'document_issue_year', type: 'text', label: 'Año de expedición', defaultValue: '2010' },
    { id: 'document_issue_place', type: 'text', label: 'Lugar de expedición', defaultValue: 'BOGOTÁ' },

    // Nacimiento
    { id: 'birth_date', type: 'text', label: 'Fecha de nacimiento', defaultValue: '25/11/1985' },
    { id: 'birth_day', type: 'text', label: 'Día de nacimiento', defaultValue: '25' },
    { id: 'birth_month', type: 'text', label: 'Mes de nacimiento', defaultValue: '11' },
    { id: 'birth_year', type: 'text', label: 'Año de nacimiento', defaultValue: '1985' },
    { id: 'birth_place', type: 'text', label: 'Lugar de nacimiento', defaultValue: 'MEDELLÍN' },
    { id: 'birth_department', type: 'text', label: 'Departamento de nacimiento', defaultValue: 'ANTIOQUIA' },

    // Diligenciamiento / solicitud
    { id: 'filing_city', type: 'text', label: 'Ciudad de diligenciamiento', defaultValue: 'BOGOTÁ' },
    { id: 'filing_date', type: 'text', label: 'Fecha de diligenciamiento (línea)', defaultValue: '15/08/2023' },
    { id: 'filing_day', type: 'text', label: 'Día de diligenciamiento', defaultValue: '15' },
    { id: 'filing_month', type: 'text', label: 'Mes de diligenciamiento', defaultValue: '08' },
    { id: 'filing_year', type: 'text', label: 'Año de diligenciamiento', defaultValue: '2023' },
    { id: 'client_code', type: 'text', label: 'Código del cliente', defaultValue: 'CF-987654' },
    { id: 'request_type', type: 'checkbox', label: 'Tipo de solicitud', options: ['credit_line', 'cd', 'savings_account', 'supplier_relationship', 'partner_relationship'], defaultValue: 'credit_line' },
    { id: 'relationship_type', type: 'checkbox', label: 'Tipo de vinculación', options: ['client', 'codebtor', 'beneficiary', 'representative', 'proxy', 'supplier', 'partner', 'endorsement', 'other'], defaultValue: 'client' },
    { id: 'relationship_type_other', type: 'text', label: 'Tipo de vinculación (otro)', defaultValue: 'N/A' },

    // Apoderado
    { id: 'has_proxy', type: 'checkbox', label: '¿Tiene apoderado?', options: ['yes', 'no'], defaultValue: 'no' },
    { id: 'proxy_first_names', type: 'text', label: 'Nombres del apoderado', defaultValue: 'DANIEL ANTONIO' },
    { id: 'proxy_last_names', type: 'text', label: 'Apellidos del apoderado', defaultValue: 'GONZALES PEREZ' },
    { id: 'proxy_document_type', type: 'text', label: 'Tipo de documento del apoderado', defaultValue: 'CC' },
    { id: 'proxy_document_number', type: 'text', label: 'Número de documento del apoderado', defaultValue: '1.031.784.521' },

    // Trabajo
    { id: 'company_name', type: 'text', label: 'Nombre de la empresa', defaultValue: 'TECH SOLUTIONS S.A.S.' },
    { id: 'job_position', type: 'text', label: 'Cargo actual', defaultValue: 'INGENIERO DE SISTEMAS' },
    { id: 'occupation', type: 'checkbox', label: 'Ocupación', options: ['employee', 'independent', 'retired', 'capital_rentier', 'homemaker', 'student', 'other'], defaultValue: 'employee' },
    { id: 'occupation_other', type: 'text', label: 'Ocupación (otra ¿Cuál?)', defaultValue: '' },
    { id: 'contract_type', type: 'checkbox', label: 'Tipo de contrato', options: ['temporary', 'service', 'indefinite', 'fixed_term', 'other'], defaultValue: 'indefinite' },
    { id: 'contract_type_other', type: 'text', label: 'Tipo de contrato (otro ¿Cuál?)', defaultValue: '' },
    { id: 'ciiu_code', type: 'text', label: 'Código CIIU', defaultValue: '6201' },
    { id: 'work_address', type: 'text', label: 'Dirección de trabajo', defaultValue: 'CALLE 100 # 7 - 33 OF 401' },
    { id: 'work_phone', type: 'text', label: 'Teléfono de trabajo', defaultValue: '601-999-0000' },
    { id: 'work_city', type: 'text', label: 'Ciudad de trabajo', defaultValue: 'BOGOTÁ' },
    { id: 'work_department', type: 'text', label: 'Departamento de trabajo', defaultValue: 'BOGOTÁ D.C.' },

    // Finanzas
    { id: 'monthly_income', type: 'text', label: 'Ingresos mensuales', defaultValue: '8.500.000' },
    { id: 'monthly_expenses', type: 'text', label: 'Egresos mensuales', defaultValue: '3.200.000' },
    { id: 'other_income', type: 'text', label: 'Otros ingresos', defaultValue: '1.000.000' },
    { id: 'total_income', type: 'text', label: 'Total ingresos', defaultValue: '9.500.000' },
    { id: 'total_assets', type: 'text', label: 'Total activos', defaultValue: '150.000.000' },
    { id: 'total_liabilities', type: 'text', label: 'Total pasivos', defaultValue: '45.000.000' },
    { id: 'taxpayer_class', type: 'checkbox', label: 'Clase de contribuyente', options: ['simplified', 'common', 'none'], defaultValue: 'common' },
    { id: 'declares_income_tax', type: 'checkbox', label: 'Declara renta', options: ['yes', 'no'], defaultValue: 'yes' },

    // Origen de fondos
    { id: 'funds_source', type: 'checkbox', label: 'Fuente de los recursos', options: ['salary', 'fees', 'sales', 'interest', 'investments', 'inheritance', 'donations', 'sale_purchase'], defaultValue: 'salary' },
    { id: 'funds_source_other', type: 'text', label: 'Fuente de recursos (otro)', defaultValue: 'OTRA' },
    { id: 'funds_in_colombia', type: 'checkbox', label: '¿Recursos en Colombia?', options: ['colombia'], defaultValue: 'colombia' },
    { id: 'funds_city', type: 'text', label: 'Ciudad de los recursos', defaultValue: 'BOGOTÁ' },
    { id: 'funds_country_other', type: 'text', label: 'País de los recursos (otro)', defaultValue: 'OTRA' },

    // FATCA
    { id: 'fatca_foreign_residence', type: 'checkbox', label: 'FATCA: residencia en el exterior', options: ['yes', 'no'], defaultValue: 'no' },
    { id: 'fatca_country', type: 'text', label: 'FATCA: país', defaultValue: 'N/A' },
    { id: 'fatca_address', type: 'text', label: 'FATCA: dirección', defaultValue: 'N/A' },
    { id: 'fatca_tin', type: 'text', label: 'FATCA: TIN', defaultValue: 'N/A' },

    // PEP (Personas Expuestas Políticamente)
    { id: 'pep_public_power', type: 'checkbox', label: 'PEP: ejerce cargo políticamente expuesto', options: ['yes', 'no'], defaultValue: 'no' },
    { id: 'pep_political_position_detail', type: 'text', label: 'PEP: detalle de la actividad', defaultValue: '' },
    { id: 'pep_public_recognition', type: 'checkbox', label: 'PEP: reconocimiento público', options: ['yes', 'no'], defaultValue: 'no' },
    { id: 'pep_public_funds', type: 'checkbox', label: 'PEP: maneja recursos públicos', options: ['yes', 'no'], defaultValue: 'no' },
    { id: 'pep_classification', type: 'checkbox', label: 'PEP: clasificación', options: ['political_position', 'international_representative'], defaultValue: '' },
    { id: 'pep_family_link', type: 'checkbox', label: 'PEP: vínculo familiar con PEP', options: ['yes', 'no'], defaultValue: 'no' },
    { id: 'pep_family_link_detail', type: 'text', label: 'PEP: nombre y documento del familiar', defaultValue: '' },

    // Asesor / entrevista
    { id: 'advisor_name', type: 'text', label: 'Nombre del asesor', defaultValue: 'MARIA CAMILA LOPEZ' },
    { id: 'advisor_document_number', type: 'text', label: 'Cédula del asesor', defaultValue: '1.010.202.303' },
    { id: 'interview_date', type: 'text', label: 'Fecha de entrevista', defaultValue: '15/08/2023' },
    { id: 'interview_time', type: 'text', label: 'Hora de entrevista', defaultValue: '10:30 AM' },
    { id: 'observations', type: 'text', label: 'Observaciones', defaultValue: 'CLIENTE VIABLE CON BUEN PERFIL CREDITICIO' },
    { id: 'attachments', type: 'checkbox', label: 'Anexos persona natural', options: ['document_copy', 'income_tax_return', 'income_certificate', 'income_record'], defaultValue: 'document_copy' },
    { id: 'attachments_legal_entity', type: 'checkbox', label: 'Anexos persona jurídica', options: ['legal_representation_certificate', 'financial_statements', 'tax_registry', 'legal_rep_document_copy', 'income_tax_return'], defaultValue: '' },

    // Consentimientos
    { id: 'marketing_consent', type: 'checkbox', label: 'Consentimiento de publicidad', options: ['yes', 'no'], defaultValue: 'yes' },
    { id: 'data_processing_consent', type: 'checkbox', label: 'Autorización tratamiento de datos personales (incl. perfilamiento crediticio)', options: ['accepted'], defaultValue: 'accepted' },

    // Firma / crédito
    { id: 'signature', type: 'text', label: 'Llave de firma', defaultValue: 'a1b2c3d4e5f6' },
    { id: 'signature_date', type: 'text', label: 'Fecha de firma', defaultValue: '15/08/2023' },
    { id: 'promissory_note_number', type: 'text', label: 'Número de pagaré', defaultValue: 'PN-2023-001' },
    { id: 'credit_amount', type: 'text', label: 'Valor del crédito', defaultValue: '5.000.000' },
    { id: 'interest_rate', type: 'text', label: 'Tasa de interés', defaultValue: '1.8' },
    { id: 'fee_number', type: 'text', label: 'Número de cuotas', defaultValue: '12' },
    { id: 'fee_value', type: 'text', label: 'Valor de cuota', defaultValue: '450.000' },

    // Datos del Codeudor
    { id: 'codebtor_name', type: 'text', label: 'Nombre del codeudor', defaultValue: 'MARIA FERNANDA LOPEZ' },
    { id: 'codebtor_document_number', type: 'text', label: 'Cédula del codeudor', defaultValue: '1.098.765.432' },
    { id: 'codebtor_address', type: 'text', label: 'Dirección del codeudor', defaultValue: 'CRA 10 # 20 - 30' },

    // Detalles del Crédito (Específicos Plan de Pagos / Pagaré)
    { id: 'loan_number', type: 'text', label: 'Número de préstamo', defaultValue: '891346124606610004' },
    { id: 'due_date', type: 'text', label: 'Fecha de vencimiento', defaultValue: '15/08/2028' },
    { id: 'payment_day', type: 'text', label: 'Día fijo de pago', defaultValue: '16' },
    { id: 'fianza_amount', type: 'text', label: 'Valor fianza anticipada', defaultValue: '$799.466' },
    { id: 'monthly_fianza', type: 'text', label: 'Valor fianza mensual', defaultValue: '$0' },
    { id: 'four_per_thousand_amount', type: 'text', label: 'Valor 4 x mil', defaultValue: '$3.198' },
    { id: 'total_financed_amount', type: 'text', label: 'Total a financiar', defaultValue: '$11.999.664' },

    // Desglose de la Cuota (Plan de Pagos)
    { id: 'first_quota_amount', type: 'text', label: 'Total primera cuota', defaultValue: '$516.666' },
    { id: 'capital_interest_quota', type: 'text', label: 'Abono capital más intereses', defaultValue: '$499.986' },
    { id: 'insurance_quota', type: 'text', label: 'Valor seguro de vida', defaultValue: '$16.680' },

    // Tabla del Plan de Pagos (una fila — pdf-mapper-service no itera)
    { id: 'payment_plan_term', type: 'text', label: 'Plan de pagos: plazo (fila)', defaultValue: '1' },
    { id: 'payment_plan_initial_balance', type: 'text', label: 'Plan de pagos: saldo inicial', defaultValue: '$11.999.664' },
    { id: 'payment_plan_capital', type: 'text', label: 'Plan de pagos: capital', defaultValue: '$499.986' },
    { id: 'payment_plan_interest', type: 'text', label: 'Plan de pagos: intereses', defaultValue: '$0' },
    { id: 'payment_plan_insurance', type: 'text', label: 'Plan de pagos: seguro', defaultValue: '$16.680' },
    { id: 'payment_plan_fianza', type: 'text', label: 'Plan de pagos: fianza', defaultValue: '$0' },
    { id: 'payment_plan_installment', type: 'text', label: 'Plan de pagos: cuota', defaultValue: '$516.666' },
    { id: 'payment_plan_final_balance', type: 'text', label: 'Plan de pagos: saldo final', defaultValue: '$11.499.678' },

    // Variables de Suscripción / Firma (Pagaré y Carta de instrucciones)
    { id: 'signature_city', type: 'text', label: 'Lugar de firma/suscripción', defaultValue: 'BOGOTÁ D.C.' },
    { id: 'signature_day', type: 'text', label: 'Día de firma', defaultValue: '15' },
    { id: 'signature_month', type: 'text', label: 'Mes de firma', defaultValue: '08' },
    { id: 'signature_year', type: 'text', label: 'Año de firma', defaultValue: '2023' },

    // Detalles personales extra
    { id: 'birth_country', type: 'text', label: 'País de nacimiento', defaultValue: 'Colombia' },

    // Firma
    { id: 'acceptance_hash', type: 'text', label: 'Hash acceptance', defaultValue: '80d63d13e8c74ebcb5766d4a3f97ae2e' },

    // Campos del Voucher (Comprobante de crédito)
    { id: 'nominal_monthly_rate', type: 'text', label: 'Tasa nominal mensual', defaultValue: '1.5' },
    { id: 'approval_date', type: 'text', label: 'Fecha de aprobación', defaultValue: '15/08/2023' },
    { id: 'confirmation_number', type: 'text', label: 'Número de confirmación', defaultValue: 'CF-VC-2023-001' },

    // Plan de pagos como tabla (cada celda es un campo en una posición).
    // defaultValue es una muestra de 2 filas × 8 columnas que cubre las 8
    // columnas del formato Credifamilia (Plazo, Saldo inicial, Capital,
    // Intereses, Seguro, Fianza, Cuota, Saldo final). El editor permite
    // agregar más celdas posicionándolas sobre el PDF.
    {
        id: 'payment_plan',
        type: 'table',
        label: 'Plan de pagos (tabla)',
        defaultValue: [
            // Fila 1
            { row: 1, col: 1, value: '1',           x: 0.035, y: 0.578, w: 0.06 }, // Plazo
            { row: 1, col: 2, value: '$11.999.664', x: 0.100, y: 0.578, w: 0.14 }, // Saldo inicial
            { row: 1, col: 3, value: '$499.986',    x: 0.245, y: 0.578, w: 0.10 }, // Capital
            { row: 1, col: 4, value: '$0',          x: 0.350, y: 0.578, w: 0.09 }, // Intereses
            { row: 1, col: 5, value: '$16.680',     x: 0.445, y: 0.578, w: 0.08 }, // Seguro
            { row: 1, col: 6, value: '$0',          x: 0.530, y: 0.578, w: 0.08 }, // Fianza
            { row: 1, col: 7, value: '$516.666',    x: 0.615, y: 0.578, w: 0.09 }, // Cuota
            { row: 1, col: 8, value: '$11.499.678', x: 0.710, y: 0.578, w: 0.14 }, // Saldo final
            // Fila 2
            { row: 2, col: 1, value: '2',           x: 0.035, y: 0.589, w: 0.06 },
            { row: 2, col: 2, value: '$11.499.678', x: 0.100, y: 0.589, w: 0.14 },
            { row: 2, col: 3, value: '$503.323',    x: 0.245, y: 0.589, w: 0.10 },
            { row: 2, col: 4, value: '$0',          x: 0.350, y: 0.589, w: 0.09 },
            { row: 2, col: 5, value: '$16.680',     x: 0.445, y: 0.589, w: 0.08 },
            { row: 2, col: 6, value: '$0',          x: 0.530, y: 0.589, w: 0.08 },
            { row: 2, col: 7, value: '$520.003',    x: 0.615, y: 0.589, w: 0.09 },
            { row: 2, col: 8, value: '$10.996.355', x: 0.710, y: 0.589, w: 0.14 }
        ]
    },
]
