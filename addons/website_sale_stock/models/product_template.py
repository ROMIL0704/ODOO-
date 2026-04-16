# Part of Odoo. See LICENSE file for full copyright and licensing details.

from odoo import api, fields, models
from odoo.http import request
from odoo.tools import float_round
from odoo.tools.translate import html_translate

from odoo.addons.website.models import ir_http


class ProductTemplate(models.Model):
    _inherit = "product.template"

    allow_out_of_stock_order = fields.Boolean(string="Sell when Out-of-Stock", default=True)

    website_sale_auto_unpublished = fields.Boolean(
        string="Auto-Unpublished Due to Stock",
        copy=False,
        default=False,
        help=(
            "Set when the system automatically unpublished this product because all variants "
            "ran out of stock. Cleared when stock is restored and the product is republished."
        ),
    )
    website_sale_manual_published = fields.Boolean(
        string="Manually Published Override",
        copy=False,
        default=False,
        help=(
            "True when a user manually published this product while it was out of stock. "
            "Prevents automatic unpublishing."
        ),
    )

    available_threshold = fields.Float(string="Show Threshold", default=5.0)
    show_availability = fields.Boolean(string="Show availability Qty", default=False)
    out_of_stock_message = fields.Html(string="Out-of-Stock Message", translate=html_translate)

    # === CRUD METHODS ===#

    def write(self, vals):
        ctx = self.env.context
        # Skip flag tracking during automated sync, module install, or product creation:
        # none of those represent a deliberate merchant publish/unpublish decision.
        if (
            ctx.get("website_sale_syncing_published")
            or ctx.get("install_mode")
            or ctx.get("website_sale_creating_product")
        ):
            return super().write(vals)

        # Any write to is_published outside the automated sync is a merchant decision.
        # Merge the flag updates into vals so all fields are written in one call.
        if "is_published" in vals:
            vals = dict(vals)
            if vals["is_published"]:
                vals["website_sale_manual_published"] = True
                vals["website_sale_auto_unpublished"] = False
            else:
                vals["website_sale_manual_published"] = False

        res = super().write(vals)

        # Sync immediately when inventory tracking is turned on, or when "Continue
        # Selling" is disabled — both cases can expose a product with 0 stock that
        # should now be unpublished.
        if vals.get("is_storable") or vals.get("allow_out_of_stock_order") is False:
            self.filtered("is_published")._sync_website_published_state()

        return res

    # === BUSINESS METHODS ===#

    def _sync_website_published_state(self):
        """Auto-unpublish/republish products based on stock availability.

        For each website with the OOS setting enabled:
        - Unpublish when ALL active variants are out of stock and the merchant
          has not manually published the product.
        - Republish when stock is restored and the system was the one that unpublished it.

        The check respects allow_out_of_stock_order: a product whose variants can always
        be ordered is never auto-unpublished regardless of its stock level.
        """
        if not self:
            return

        # sudo() is required: stock triggers run without website_sale access rights.
        websites = (
            self.env["website"].sudo().search([("website_sale_unpublish_out_of_stock", "=", True)])
        )
        if not websites:
            return

        # Flush only stock.quant to avoid triggering unrelated stored computed fields
        # (e.g. qty_delivered on sale lines) that may be pending in the same transaction.
        self.env["stock.quant"].flush_model()
        self.env["product.product"].invalidate_model(["free_qty", "qty_available"])

        for website in websites:
            warehouse = website.warehouse_id
            relevant_tmpls = self.filtered(
                lambda t, w=website: not t.website_id or t.website_id == w
            )
            if not relevant_tmpls:
                continue

            for tmpl in relevant_tmpls:
                if not tmpl.is_storable:
                    continue
                variants = tmpl.product_variant_ids.filtered("active")
                if not variants:
                    continue

                all_oos = all(v._is_out_of_stock_for_website(website, warehouse) for v in variants)

                if all_oos:
                    if tmpl.is_published and not tmpl.website_sale_manual_published:
                        tmpl.sudo().with_context(website_sale_syncing_published=True).write({
                            "is_published": False,
                            "website_sale_auto_unpublished": True,
                        })
                elif not tmpl.is_published and tmpl.website_sale_auto_unpublished:
                    tmpl.sudo().with_context(website_sale_syncing_published=True).write({
                        "is_published": True,
                        "website_sale_auto_unpublished": False,
                        "website_sale_manual_published": False,
                    })

    def _is_sold_out(self):
        """Return whether the product is sold out (no available quantity).

        If a product inventory is not tracked, or if it's allowed to be sold regardless
        of availabilities, the product is never considered sold out.

        Note: only checks the availability of the first variant of the template.

        :return: whether the product can still be sold
        :rtype: bool
        """
        if not self.is_storable or self.allow_out_of_stock_order:
            return False
        return not self.product_variant_id or self.product_variant_id._is_sold_out()

    def _website_show_quick_add(self):
        return super()._website_show_quick_add() and not self._is_sold_out()

    def _get_additionnal_combination_info(self, product_or_template, quantity, uom, date, website):
        res = super()._get_additionnal_combination_info(
            product_or_template, quantity, uom, date, website
        )

        if not self.env.context.get("website_sale_product_page"):
            return res

        if product_or_template.type == "combo":
            # The max quantity of a combo product is the max quantity of its combo with the lowest
            # max quantity. If none of the combos has a max quantity, then the combo product also
            # has no max quantity.
            max_quantities = [
                max_quantity
                for combo in product_or_template.sudo().combo_ids
                if (max_quantity := combo._get_max_quantity(website, request.cart)) is not None
            ]
            if max_quantities:
                # No uom conversion: combo are not supposed to be sold with other uoms.
                res["max_combo_quantity"] = min(max_quantities)

        if not product_or_template.is_storable:
            return res

        res.update({
            "is_storable": True,
            "allow_out_of_stock_order": product_or_template.allow_out_of_stock_order,
            "available_threshold": product_or_template.available_threshold,
        })
        if product_or_template.is_product_variant:
            product_sudo = product_or_template.sudo()
            computed_qty = product_sudo.uom_id._compute_quantity(
                website._get_product_available_qty(product_sudo), to_unit=uom, round=False
            )
            free_qty = float_round(computed_qty, precision_digits=0, rounding_method="DOWN")
            has_stock_notification = product_sudo._has_stock_notification(
                self.env.user.partner_id
            ) or (
                request
                and product_sudo.id
                in request.session.get("product_with_stock_notification_enabled", set())
            )
            stock_notification_email = request and request.session.get(
                "stock_notification_email", ""
            )
            cart_quantity = 0.0
            if not product_sudo.allow_out_of_stock_order:
                cart_quantity = product_sudo.uom_id._compute_quantity(
                    request.cart._get_cart_qty(product_sudo.id), to_unit=uom
                )
            digits = self.env["decimal.precision"].precision_get("Product Unit")
            rounding = 10**-digits
            res.update({
                "free_qty": free_qty,
                "cart_qty": cart_quantity,
                "uom_name": uom.name,
                "uom_rounding": rounding,
                "show_availability": product_sudo.show_availability,
                "out_of_stock_message": product_sudo.out_of_stock_message,
                "has_stock_notification": has_stock_notification,
                "stock_notification_email": stock_notification_email,
            })
        else:
            res.update({"free_qty": 0, "cart_qty": 0})

        if product_or_template.is_product_variant:
            product_sudo = product_or_template.sudo()
            res["is_in_wishlist"] = product_sudo._is_in_wishlist()

        return res

    @api.model
    def _get_additional_configurator_data(
        self, product_or_template, date, currency, pricelist, *, uom=None, **kwargs
    ):
        """Override of `website_sale` to append stock data.

        :param product.product|product.template product_or_template: The product for which to get
            additional data.
        :param datetime date: The date to use to compute prices.
        :param res.currency currency: The currency to use to compute prices.
        :param product.pricelist pricelist: The pricelist to use to compute prices.
        :param uom.uom uom: The uom to use to compute prices.
        :param dict kwargs: Locally unused data passed to overrides.
        :rtype: dict
        :return: A dict containing additional data about the specified product.
        """
        data = super()._get_additional_configurator_data(
            product_or_template, date, currency, pricelist, **kwargs
        )

        if (website := ir_http.get_request_website()) and product_or_template.is_product_variant:
            max_quantity = product_or_template._get_max_quantity(website, request.cart, **kwargs)
            if max_quantity is not None:
                if uom:
                    max_quantity = product_or_template.uom_id._compute_quantity(
                        max_quantity, to_unit=uom
                    )
                data["free_qty"] = max_quantity
        return data
