import { test, expect } from "@odoo/hoot";
import { definePosModels } from "../data/generate_model_definitions";
import { SnoozedProductTracker } from "@point_of_sale/app/models/utils/snooze_tracker";

const { DateTime } = luxon;
definePosModels();

test("snooze tracker marks product as unavailable then available", async () => {
    const now = DateTime.now();
    const product = { id: 42 };
    const tracker = new SnoozedProductTracker([
        {
            raw: { product_template_id: 42 },
            product_template_id: product,
            start_time: now.minus({ minutes: 5 }),
            end_time: now.plus({ minutes: 55 }),
        },
    ]);

    expect(tracker.isProductSnoozed(product)).toBe(true);

    tracker.setSnoozes([]);
    expect(tracker.isProductSnoozed(product)).toBe(false);
    expect(tracker.getActiveSnooze(product)).toBe(null);
});
