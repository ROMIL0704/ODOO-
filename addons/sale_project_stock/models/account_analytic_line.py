# Part of Odoo. See LICENSE file for full copyright and licensing details.

from odoo import fields, models


class AccountAnalyticLine(models.Model):
    _inherit = 'account.analytic.line'

    billable_type = fields.Selection(selection_add=[('15_picking_entry_positive', 'Inventory Transfers (revenues)'),
                                                    ('16_picking_entry_negative', 'Inventory Transfers (costs)')])

    def _set_billable_cost(self):
        aals_delivery = self.filtered(lambda aal: aal.category == 'picking_entry')
        aals_delivery.billable_type = '16_picking_entry_negative'
        super(AccountAnalyticLine, self - aals_delivery)._set_billable_cost()

    def _get_manual_invoice_type(self):
        if self.category == 'picking_entry':
            return '15_picking_entry_positive'
        return super()._get_manual_invoice_type()
