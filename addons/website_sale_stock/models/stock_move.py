# Part of Odoo. See LICENSE file for full copyright and licensing details.

import logging

from odoo import models

_logger = logging.getLogger(__name__)


class StockMove(models.Model):
    _inherit = "stock.move"

    def _action_done(self, cancel_backorder=False):
        """Trigger OOS publish sync after stock moves are confirmed.

        Template IDs are captured before super() because _action_done returns
        backorder moves, not the moves that were actually done.
        """
        templates = self.product_id.product_tmpl_id
        res = super()._action_done(cancel_backorder=cancel_backorder)
        if templates:
            try:
                templates._sync_website_published_state()
            except Exception:
                _logger.exception(
                    "Error syncing website publish state after stock move confirmation"
                )
        return res
