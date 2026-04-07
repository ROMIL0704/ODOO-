# Part of Odoo. See LICENSE file for full copyright and licensing details.

from odoo import api, fields, models


class WebsiteSaleExtraField(models.Model):
    _name = "website.sale.extra.field"
    _description = "E-Commerce Extra Info Shown on product page"
    _order = "sequence"

    website_id = fields.Many2one(comodel_name="website", index="btree_not_null")
    sequence = fields.Integer(default=10)
    field_id = fields.Many2one(
        comodel_name="ir.model.fields",
        domain=lambda self: [
            ("model_id.model", "in", ["product.template", "product.product"]),
            ("name", "in", self.get_allowed_field_names()),
        ],
        required=True,
        ondelete="cascade",
    )
    label = fields.Char(related="field_id.field_description")
    name = fields.Char(related="field_id.name")
    field_model = fields.Char(related="field_id.model")
    category_id = fields.Many2one(comodel_name="product.attribute.category")

    @api.model
    def get_allowed_field_names(self):
        fields = self.env["ir.model.fields"].search([
            ("model_id.model", "in", ["product.template", "product.product"]),
            ("ttype", "in", ["char", "binary"]),
        ])
        return fields.mapped("name")
