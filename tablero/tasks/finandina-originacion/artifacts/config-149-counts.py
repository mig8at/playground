"""Cuenta las filas de la entidad 149 en las tablas de configuración y de comercio, en qa y en prod."""
import re
import subprocess
import sys

TABLES = """cards cities_by_lender credit_line_by_lenders creditop_x_lender_configuration creditop_x_request_categories
creditop_x_conditions_by_amount_by_lender creditop_x_lender_scoring creditop_x_occupation_multiplier_by_lender
creditop_x_social_strata_multiplier_by_lender creditop_x_adjustments_by_lender_scoring creditop_x_quota_restrictions
delegated_origination_profiles form_types lender_activation_requirements lender_allied_credentials
lender_base_datacredito_rules lender_base_rule_groups lender_base_rules lender_credential_keys lender_datacredito_rules
lender_documentations lender_guarantee_criteria lender_identity_validation_types lender_integration_flows
lender_payment_capacity_scoring_policy lender_requirements lender_rule_scopes lender_rules lender_signing_documents
lender_simulators lender_user_category_scoring_policy_rules lender_user_fields_scoring_policy lender_users_categories
lender_users_category_rules lenders_by_allied_branches lenders_by_allieds netco_lender_settings payment_methods_by_lender
products promotions_by_lenders user_requests""".split()

TABLES = [t for t in TABLES if t != "user_requests"]  # tabla grande: va aparte
target = sys.argv[1]
rows = {}
for i in range(0, len(TABLES), 8):
    chunk = TABLES[i : i + 8]
    query = " UNION ALL ".join(f"SELECT '{t}' AS t, COUNT(*) AS n FROM `{t}` WHERE lender_id=149" for t in chunk)
    out = subprocess.run(
        ["bin/pg", "sql", "--target", target, "--query", query], capture_output=True, text=True, timeout=300
    )
    got = dict(re.findall(r"t=(\S+) · n=(\d+)", out.stdout + out.stderr))
    if not got:
        print("# fallo en", chunk, (out.stdout + out.stderr)[-300:], file=sys.stderr)
    rows.update(got)
for t in TABLES:
    print(t, rows.get(t, "?"))
