/** @odoo-module */

import { Orderline, Order } from "@point_of_sale/app/store/models";

QUnit.module("unit tests for models", () => {
    QUnit.test("locked Orderline.get_price_with_tax/get_price_without_tax use stored subtotals", function (assert) {
            const line = Object.create(Orderline.prototype);
            line.price_subtotal = 30.0;
            line.price_subtotal_incl = 34.5;
            line.order = { locked: true };

            assert.strictEqual(line.get_price_with_tax(), 34.5);
            assert.strictEqual(line.get_price_without_tax(), 30.0);
        }
    );

    QUnit.test("locked Order.get_total_with_tax/get_total_tax use stored amounts", function (assert) {
            const order = Object.create(Order.prototype);
            order.locked = true;
            order.amount_total = 34.5;
            order.amount_tax = 4.5;

            assert.strictEqual(order.get_total_with_tax(), 34.5);
            assert.strictEqual(order.get_total_tax(), 4.5);
        }
    );

    QUnit.test("get_all_prices scales stored subtotals by qty ratio", function (assert) {
            const line = Object.create(Orderline.prototype);
            line.quantity = 2;
            line.price_subtotal = 60.0;
            line.price_subtotal_incl = 69.0;

            const full = line.get_all_prices(2);
            assert.strictEqual(full.priceWithTax, 69.0);
            assert.strictEqual(full.priceWithoutTax, 60.0);
            assert.strictEqual(full.tax, 9.0);

            const unit = line.get_all_prices(1);
            assert.strictEqual(unit.priceWithTax, 34.5);
            assert.strictEqual(unit.priceWithoutTax, 30.0);
            const refund = Object.create(Orderline.prototype);
            refund.quantity = -1;
            refund.price_subtotal = -30.0;
            refund.price_subtotal_incl = -34.5;

            const refundFull = refund.get_all_prices(-1);
            assert.strictEqual(refundFull.priceWithTax, -34.5);
            assert.strictEqual(refundFull.priceWithoutTax, -30.0);
        }
    );
});
