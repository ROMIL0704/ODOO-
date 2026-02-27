from odoo import models

from .template_be import BE_TEMPLATE_CODES


class ResCompany(models.Model):
    _inherit = 'res.company'

    def _chart_template_selection(self):
        if self.root_id and self.root_id._existing_accounting() and self.chart_template in BE_TEMPLATE_CODES:
            module = self.env.ref('base.module_l10n_be')
            if module.state != 'installable':
                selection = []
                prefix = 'be_asso' if self.chart_template.startswith('be_asso') else 'be_comp'
                for template_code, template in module.account_templates.items():
                    if template_code.startswith(prefix) and template['visible']:
                        selection.append((template_code, template['name']))
                return selection
        return super()._chart_template_selection()
