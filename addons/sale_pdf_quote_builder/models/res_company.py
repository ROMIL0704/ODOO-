# Part of Odoo. See LICENSE file for full copyright and licensing details.

from odoo import fields, models


class ResCompany(models.Model):
    _inherit = "res.company"

    show_sale_line_numbers = fields.Boolean(string="Show Line Numbers on Sales Orders")
