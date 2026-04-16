import { test, expect } from "@odoo/hoot";
import { localization as l10n } from "@web/core/l10n/localization";
import { setupPosEnv, expectFormattedPrice } from "../utils";
import { definePosModels } from "../data/generate_model_definitions";

definePosModels();

test("multi product options shows all values", async () => {
    const store = await setupPosEnv();
    const attribute = store.models["product.attribute"].create({
        name: "Multi",
        display_type: "multi",
        create_variant: "no_variant",
        template_value_ids: [],
        attribute_line_ids: [],
    });
    const value1 = store.models["product.template.attribute.value"].create({
        name: "Value 1",
        attribute_id: attribute,
        is_custom: false,
        price_extra: 0,
        excluded_value_ids: [],
    });
    const value2 = store.models["product.template.attribute.value"].create({
        name: "Value 2",
        attribute_id: attribute,
        is_custom: false,
        price_extra: 0,
        excluded_value_ids: [],
    });
    const line = store.models["product.template.attribute.line"].create({
        attribute_id: attribute,
        product_template_value_ids: [value1, value2],
    });

    const product = store.models["product.template"].create({
        name: "Product A",
        available_in_pos: true,
        active: true,
        type: "consu",
        uom_id: store.models["uom.uom"].get(1),
        tracking: "none",
        taxes_id: [],
        product_variant_ids: [store.models["product.product"].get(5)],
        attribute_line_ids: [line],
        combo_ids: [],
        pos_categ_ids: [store.models["pos.category"].get(1)],
    });

    expect(Object.keys(product.isConfigurable()).length > 0).toBe(true);
    expect(product.needToConfigure()).toBe(true);
    expect(product.attribute_line_ids[0].product_template_value_ids.map((v) => v.name)).toEqual([
        "Value 1",
        "Value 2",
    ]);
});

test("decimal comma orderline price format", async () => {
    const store = await setupPosEnv();
    const originalDecimalPoint = l10n.decimalPoint;
    const originalThousandsSep = l10n.thousandsSep;
    l10n.decimalPoint = ",";
    l10n.thousandsSep = ".";

    try {
        store.addNewOrder();
        const line = await store.addLineToCurrentOrder(
            {
                product_tmpl_id: store.models["product.template"].get(5),
                qty: 5,
                price_unit: 1453.53,
                tax_ids: [],
            },
            {},
            false
        );
        expect(line.displayPrice).toBe(7267.65);
        expectFormattedPrice(line.currencyDisplayPrice, "$\u00a07.267,65");
    } finally {
        l10n.decimalPoint = originalDecimalPoint;
        l10n.thousandsSep = originalThousandsSep;
    }
});

test("pos categories keep sequence and hierarchy", async () => {
    const store = await setupPosEnv();
    const aaa = store.models["pos.category"].create({
        name: "AAA",
        sequence: 1,
        parent_id: false,
        child_ids: [],
        hour_after: 0,
        hour_until: 24,
    });
    const aab = store.models["pos.category"].create({
        name: "AAB",
        sequence: 2,
        parent_id: false,
        child_ids: [],
        hour_after: 0,
        hour_until: 24,
    });
    const aac = store.models["pos.category"].create({
        name: "AAC",
        sequence: 3,
        parent_id: false,
        child_ids: [],
        hour_after: 0,
        hour_until: 24,
    });
    const aax = store.models["pos.category"].create({
        name: "AAX",
        sequence: 1,
        parent_id: aab,
        child_ids: [],
        hour_after: 0,
        hour_until: 24,
    });
    const aay = store.models["pos.category"].create({
        name: "AAY",
        sequence: 1,
        parent_id: aax,
        child_ids: [],
        hour_after: 0,
        hour_until: 24,
    });

    aab.child_ids = [aax];
    aax.child_ids = [aay];

    const rootCategories = store.models["pos.category"]
        .filter((c) => !c.parent_id)
        .sort((a, b) => a.sequence - b.sequence)
        .map((c) => c.name);

    expect(rootCategories).toEqual(["Category 1", "AAA", "Category 2", "AAB", "AAC", "Food"]);
    expect(aab.child_ids[0].name).toBe("AAX");
    expect(aab.child_ids[0].child_ids[0].name).toBe("AAY");
    expect(aaa.sequence < aac.sequence).toBe(true);
});
