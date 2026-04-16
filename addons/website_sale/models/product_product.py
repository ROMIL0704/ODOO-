# Part of Odoo. See LICENSE file for full copyright and licensing details.

import logging
from collections import OrderedDict

from odoo import api, fields, models
from odoo.http import request

_logger = logging.getLogger(__name__)


class ProductProduct(models.Model):
    _inherit = "product.product"
    _mail_post_access = "read"

    # === DEFAULT METHODS ===#

    @api.model
    def _default_website_sequence(self):
        self.env.cr.execute("SELECT MAX(website_sequence) FROM %s" % self._table)
        max_sequence = self.env.cr.fetchone()[0]
        if max_sequence is None:
            return 10000
        return max_sequence + 5

    # === FIELDS ===#

    variant_ribbon_id = fields.Many2one(string="Variant Ribbon", comodel_name="product.ribbon")
    website_id = fields.Many2one(related="product_tmpl_id.website_id", readonly=False)

    product_variant_image_ids = fields.One2many(
        string="Extra Variant Images",
        comodel_name="product.image",
        inverse_name="product_variant_id",
    )

    website_url = fields.Char(
        string="Website URL",
        help="The full URL to access the document through the website.",
        compute="_compute_product_website_url",
    )

    website_sequence = fields.Integer(
        string="Website Sequence",
        help="Determine the display order of variants in the Website eCommerce",
        default=_default_website_sequence,
        copy=False,
        index=True,
    )
    website_size_x = fields.Integer(string="Size X", default=1)
    website_size_y = fields.Integer(string="Size Y", default=1)

    # === COMPUTE METHODS ===#

    @api.depends_context("lang")
    @api.depends("product_tmpl_id.website_url", "product_template_attribute_value_ids")
    def _compute_product_website_url(self):
        for product in self:
            url = product.product_tmpl_id.website_url
            if pavs := product.product_template_attribute_value_ids.product_attribute_value_id:
                pav_ids = [str(pav.id) for pav in pavs]
                url = f"{url}?attribute_values={','.join(pav_ids)}"
            product.website_url = url

    # === SEQUENCE METHODS ===#

    def _init_column(self, column_name):
        # to avoid generating a single default website_sequence when installing the module,
        # we need to set the default row by row for this column
        if column_name == "website_sequence":
            order_clause = "pt.id ASC, pp.id ASC"
            self.env.cr.execute(f"""
                SELECT pp.id
                FROM product_product pp
                JOIN product_template pt ON pt.id = pp.product_tmpl_id
                WHERE pp.website_sequence IS NULL
                ORDER BY {order_clause}
            """)
            prod_ids = self.env.cr.dictfetchall()
            max_seq = self._default_website_sequence()
            query = f"""
                UPDATE {self._table}
                SET website_sequence = p.web_seq
                FROM (VALUES %s) AS p(p_id, web_seq)
                WHERE id = p.p_id
            """
            values_args = [(prod["id"], max_seq + i * 5) for i, prod in enumerate(prod_ids)]
            self.env.cr.execute_values(query, values_args)
        else:
            super()._init_column(column_name)

    def set_sequence_top(self):
        first = self.sudo().search(
            [("id", "!=", self.id)], order="website_sequence ASC, id ASC", limit=1
        )
        self.website_sequence = (first.website_sequence - 5) if first else self.website_sequence

    def set_sequence_bottom(self):
        last = self.sudo().search(
            [("id", "!=", self.id)], order="website_sequence DESC, id DESC", limit=1
        )
        self.website_sequence = (last.website_sequence + 5) if last else self.website_sequence

    def set_sequence_up(self):
        previous = self.sudo().search(
            [
                "|",
                ("website_sequence", "<", self.website_sequence),
                "&",
                ("website_sequence", "=", self.website_sequence),
                ("id", "<", self.id),
            ],
            order="website_sequence DESC, id DESC",
            limit=1,
        )
        if previous:
            if previous.website_sequence == self.website_sequence:
                self.website_sequence = previous.website_sequence - 1
            else:
                previous.website_sequence, self.website_sequence = (
                    self.website_sequence,
                    previous.website_sequence,
                )

    def set_sequence_down(self):
        next_variant = self.sudo().search(
            [
                "|",
                ("website_sequence", ">", self.website_sequence),
                "&",
                ("website_sequence", "=", self.website_sequence),
                ("id", ">", self.id),
            ],
            order="website_sequence ASC, id ASC",
            limit=1,
        )
        if next_variant:
            if next_variant.website_sequence == self.website_sequence:
                self.website_sequence = next_variant.website_sequence + 1
            else:
                next_variant.website_sequence, self.website_sequence = (
                    self.website_sequence,
                    next_variant.website_sequence,
                )

    # === BUSINESS METHODS ===#

    def website_publish_button(self):
        self.ensure_one()
        return self.product_tmpl_id.website_publish_button()

    def open_website_url(self):
        self.ensure_one()
        res = self.product_tmpl_id.open_website_url()
        res["url"] = self.website_url
        return res

    def action_unschedule(self):
        """Keep variants aligned with their template scheduling."""
        return self.product_tmpl_id.action_unschedule()

    def _get_images(self):
        """Return a list of records implementing `image.mixin` to
        display on the carousel on the website for this variant.

        This returns a list and not a recordset because the records might be
        from different models (template, variant and image).

        It contains in this order: the main image of the variant (which will fall back on the main
        image of the template, if unset), the Variant Extra Images, and the Template Extra Images.
        """
        self.ensure_one()
        variant_images = list(self.product_variant_image_ids)
        template_images = list(self.product_tmpl_id.product_template_image_ids)
        return [self] + variant_images + template_images

    def _get_combination_info_variant(self, **kwargs):
        """Return the variant info based on its combination.
        See `_get_combination_info` for more information.
        """
        self.ensure_one()
        return self.product_tmpl_id._get_combination_info(
            combination=self.product_template_attribute_value_ids, product_id=self.id, **kwargs
        )

    def _get_sales_prices(self, website, pricelist, fiscal_position):
        """Variant-level equivalent of product.template._get_sales_prices."""
        if not self:
            return {}

        currency = website.currency_id
        date = fields.Date.context_today(self)

        pricelist_prices = pricelist._compute_price_rule(self, 1.0)
        comparison_prices_enabled = self.env["res.groups"]._is_feature_enabled(
            "website_sale.group_product_price_comparison"
        )

        res = {}
        for variant in self:
            pricelist_price, pricelist_rule_id = pricelist_prices[variant.id]

            product_taxes = variant.sudo().taxes_id._filter_taxes_by_company(self.env.company)
            taxes = fiscal_position.map_tax(product_taxes)

            base_price = None
            variant_price_vals = {
                "price_reduce": variant.product_tmpl_id._apply_taxes_to_price(
                    pricelist_price, currency, product_taxes, taxes, variant, website=website
                )
            }
            pricelist_item = variant.env["product.pricelist.item"].browse(pricelist_rule_id)
            if pricelist_item._show_discount_on_shop():
                pricelist_base_price = pricelist_item._compute_price_before_discount(
                    product=variant, quantity=1.0, date=date, uom=variant.uom_id, currency=currency
                )
                if currency.compare_amounts(pricelist_base_price, pricelist_price) == 1:
                    base_price = pricelist_base_price
                    variant_price_vals["base_price"] = (
                        variant.product_tmpl_id._apply_taxes_to_price(
                            base_price, currency, product_taxes, taxes, variant, website=website
                        )
                    )

            if not base_price and comparison_prices_enabled and variant.compare_list_price:
                variant_price_vals["base_price"] = variant.currency_id._convert(
                    variant.compare_list_price, currency, self.env.company, date, round=False
                )

            res[variant.id] = variant_price_vals

        return res

    def _website_show_quick_add(self):
        self.ensure_one()
        if not self.filtered_domain(self.env["website"]._product_domain()):
            return False
        website = self.env["website"].get_current_website()
        return not (
            website.prevent_sale
            and website._prevent_product_sale(self, not self._get_contextual_price())
        )

    def _is_add_to_cart_allowed(self):
        self.ensure_one()
        if self.env.user.has_group("base.group_system"):
            return True
        if not self.active or not self.website_published:
            return False
        if not self.filtered_domain(self.env["website"]._product_domain()):
            return False
        website = self.env["website"].get_current_website()
        if website.prevent_sale and website._prevent_product_sale(
            self, not self._get_contextual_price()
        ):
            return False
        return website.has_ecommerce_access()

    @api.onchange("public_categ_ids")
    def _onchange_public_categ_ids(self):
        if self.public_categ_ids:
            self.website_published = True
        else:
            self.website_published = False

    def _to_markup_data(self, website):
        """Generate JSON-LD markup data for the current product.

        :param website website: The current website.
        :return: The JSON-LD markup data.
        :rtype: dict
        """
        self.ensure_one()

        product_price = request.pricelist._get_product_price(
            self, quantity=1, currency=website.currency_id
        )
        # Use sudo to access cross-company taxes.
        product_taxes_sudo = self.sudo().taxes_id._filter_taxes_by_company(self.env.company)
        taxes = request.fiscal_position.map_tax(product_taxes_sudo)
        price = self.product_tmpl_id._apply_taxes_to_price(
            product_price, website.currency_id, product_taxes_sudo, taxes, self, website=website
        )

        base_url = website.get_base_url()
        markup_data = {
            "@context": "https://schema.org",
            "@type": "Product",
            "name": self.with_context(display_default_code=False).display_name,
            "url": f"{base_url}{self.website_url}",
            "image": f"{base_url}{website.image_url(self, 'image_1920')}",
            "offers": {"@type": "Offer", "price": price, "priceCurrency": website.currency_id.name},
        }
        if self.website_meta_description or self.description_sale:
            markup_data["description"] = self.website_meta_description or self.description_sale
        if self.barcode:
            markup_data["gtin"] = self.barcode
        return markup_data

    def _get_image_1920_url(self):
        """Return the local url of the product main image.

        Note: self.ensure_one()

        :rtype: str
        """
        self.ensure_one()
        return self.env["website"].image_url(self, "image_1920")

    def _get_extra_image_1920_urls(self):
        """Return the local url of the product additional images, no videos. This includes the
        variant specific images first and then the template images.

        Note: self.ensure_one()

        :rtype: list[str]
        """
        self.ensure_one()
        return [
            self.env["website"].image_url(extra_image, "image_1920")
            for extra_image in self.product_variant_image_ids + self.product_template_image_ids
            if extra_image.image_128  # only images, no video urls
        ]

    def write(self, vals):
        if "active" in vals and not vals["active"]:
            # unlink draft lines containing the archived product
            self.env["sale.order.line"].sudo().search([
                ("state", "=", "draft"),
                ("product_id", "in", self.ids),
                ("order_id", "any", [("website_id", "!=", False)]),
            ]).unlink()
        return super().write(vals)

    def _is_in_wishlist(self):
        if not self:
            return False
        self.ensure_one()
        return self in self.env["product.wishlist"].current().mapped("product_id")

    def _prepare_categories_for_display(self):
        """On the comparison page group on the same line the values of each
        product that concern the same attributes, and then group those
        attributes per category.

        The returned categories are ordered following their default order.

        :return: OrderedDict [{
            product.attribute.category: OrderedDict [{
                product.attribute: OrderedDict [{
                    product: [product.template.attribute.value]
                }]
            }]
        }]
        """
        attributes = (
            self.product_tmpl_id.valid_product_template_attribute_line_ids.attribute_id.sorted()
        )
        categories = OrderedDict([(cat, OrderedDict()) for cat in attributes.category_id.sorted()])
        if any(not pa.category_id for pa in attributes):
            # category_id is not required and the mapped does not return empty
            categories[self.env["product.attribute.category"]] = OrderedDict()
        for pa in attributes:
            categories[pa.category_id][pa] = OrderedDict([
                (
                    product,
                    product.product_template_attribute_value_ids.filtered(
                        lambda ptav: ptav.attribute_id == pa
                    )  # If no_variant, show all possible values
                    or product.attribute_line_ids.filtered(
                        lambda ptal: ptal.attribute_id == pa
                    ).value_ids,
                )
                for product in self
            ])
        return categories

    def _get_image_1024_url(self):
        """Return the local url of the product main image.

        Note: self.ensure_one()
        :rtype: str
        """
        self.ensure_one()
        return self.env["website"].image_url(self, "image_1024")
