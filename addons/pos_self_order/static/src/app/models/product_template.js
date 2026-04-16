import { ProductTemplate } from "@point_of_sale/app/models/product_template";
import { patch } from "@web/core/utils/patch";

patch(ProductTemplate.prototype, {
    isConfigurable(mode = "") {
        return mode === "kiosk"
            ? this.attribute_line_ids.flatMap((a) => a.product_template_value_ids).length > 1
            : super.isConfigurable();
    },
});
