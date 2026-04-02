# Part of Odoo. See LICENSE file for full copyright and licensing details.

from odoo.fields import Command
from odoo.tests import HttpCase, tagged

from odoo.addons.website_sale_stock.tests.common import WebsiteSaleStockCommon


@tagged('post_install', '-at_install')
class TestWebsiteSaleMaxCombo(HttpCase, WebsiteSaleStockCommon):

    def test_website_sale_stock_max_combo(self):
        product1 = self._create_product(name="Test product1")
        self.env['stock.quant'].create({
            'product_id': product1.id,
            'location_id': self.warehouse.lot_stock_id.id,
            'quantity': 2,
        })
        product2 = self._create_product(name="Test product2")
        self.env['stock.quant'].create({
            'product_id': product2.id,
            'location_id': self.warehouse.lot_stock_id.id,
            'quantity': 2,
        })
        combo = self.env['product.combo'].create({
            'name': "Test combo",
            'combo_item_ids': [
                Command.create({'product_id': product1.id}),
                Command.create({'product_id': product2.id}),
            ],
        })
        self._create_product(
            name="Combo product",
            type='combo',
            combo_ids=[Command.link(combo.id)],
        )
        self.start_tour("/shop?search=Combo+product", 'website_sale_stock_max_combo')
