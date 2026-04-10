import { registry } from "@web/core/registry";
import { formView } from "@web/views/form/form_view";

import { SaleOrderFormController } from "./sale_order_form_controller";

export const saleOrderFormView = {
    ...formView,
    Controller: SaleOrderFormController,
    buttonTemplate: "sale.SaleOrderFormView.Buttons",
};

registry.category("views").add("sale_order_form", saleOrderFormView);
