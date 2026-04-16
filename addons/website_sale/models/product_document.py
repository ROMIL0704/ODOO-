# Part of Odoo. See LICENSE file for full copyright and licensing details.

from odoo import fields, models


class ProductDocument(models.Model):
    _inherit = "product.document"

    shown_on_product_page = fields.Boolean(string="Publish on website")
