# Part of Odoo. See LICENSE file for full copyright and licensing details.

from odoo import fields, models


class ResConfigSettings(models.TransientModel):
    _inherit = "res.config.settings"

    show_sale_line_numbers = fields.Boolean(
        string="Show Line Numbers on Sales Orders",
        related="company_id.show_sale_line_numbers",
        readonly=False,
    )
