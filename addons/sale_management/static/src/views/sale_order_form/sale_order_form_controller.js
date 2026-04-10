import { FormController } from "@web/views/form/form_controller";

import { SaleTemplateDropdown } from "../sale_template_common/sale_template_dropdown";

export class SaleOrderFormController extends FormController {
    static components = {
        ...FormController.components,
        SaleTemplateDropdown,
    };
}
