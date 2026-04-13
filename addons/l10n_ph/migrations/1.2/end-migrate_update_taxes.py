# Part of Odoo. See LICENSE file for full copyright and licensing details.
from odoo import api, SUPERUSER_ID


def migrate(cr, version):
    env = api.Environment(cr, SUPERUSER_ID, {})
    for company in env['res.company'].search([('chart_template', '=', 'ph')], order="parent_path"):
        tax_purchase_vat_12_import = env.ref(f'account.{company.id}_l10n_ph_tax_purchase_vat_12_import', raise_if_not_found=False)
        tax_group_vat_12 = env.ref(f'account.{company.id}_l10n_ph_tax_group_vat_12', raise_if_not_found=False)
        if tax_group_vat_12 and tax_purchase_vat_12_import:
            tax_purchase_vat_12_import.tax_group_id = tax_group_vat_12
