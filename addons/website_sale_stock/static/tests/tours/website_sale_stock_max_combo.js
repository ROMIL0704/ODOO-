import { registry } from "@web/core/registry";
import * as wsTourUtils from "@website_sale/js/tours/tour_utils";

registry.category("web_tour.tours").add("website_sale_stock_max_combo", {
    steps: () => [
        {
            content: "Select Combo product",
            trigger: ".oe_product_cart:first a:contains('Combo product')",
            run: "click",
            expectUnloadPage: true,
        },
        wsTourUtils.waitForInteractionToLoad(),
        {
            content: "Add one quantity",
            trigger: ".css_quantity a.js_add_cart_json i.oi-plus",
            run: "click",
        },
        {
            content: "One quantity should be added",
            trigger: "input[name=add_qty]:value('2')",
        },
        {
            content: "Try to add one quantity",
            trigger: ".css_quantity a.js_add_cart_json i.oi-plus",
            run: "click",
        },
        {
            content: "No quantity should be added",
            trigger: "input[name=add_qty]:value('2')",
        },
    ],
});
