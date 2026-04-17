# Part of Odoo. See LICENSE file for full copyright and licensing details.

from markupsafe import Markup

from odoo import models


class PaymentTransaction(models.Model):
    _inherit = "payment.transaction"

    def _send_invoice(self):
        """Override of `sale` to archive guest contacts."""
        super()._send_invoice()
        self.sale_order_ids.filtered(
            lambda so: so.state == "sale" and so.website_id
        )._archive_partner_if_no_user()

    def _process(self, provider_code, payment_data):
        """Override of `payment` to allow retrying if the transaction is canceled or has an error,
        redirecting to the payment page."""
        tx = super()._process(provider_code, payment_data)
        if tx.sale_order_ids.website_id and tx.state in ["cancel", "error"]:
            tx.landing_route = (
                f"/shop/payment?payment_error_message={tx.state_message or 'canceled'}"
            )
        return tx

    def _get_status_message(self, order=None, **kwargs):
        """Override of `payment` to add a custom message when the cart amount is different after
        payment in `website_sale`.

        :param sale.order order: The current cart linked to the transaction.
        """
        status_message = super()._get_status_message(order=order, **kwargs)
        if (
            order
            and order.website_id
            and self.state == "done"
            and order.amount_total != self.amount
        ):
            return Markup(f"""<p>{
                self.env._(
                    "Unfortunately your order can not be confirmed as the amount of your payment"
                    " does not match the amount of your cart. Please contact the responsible of"
                    " the shop for more information."
                )
            }
            """)
        return status_message
