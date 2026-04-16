import { onWillStart, useState } from "@odoo/owl";
import { BaseOptionComponent } from "@html_builder/core/base_option_component";
import { registry } from "@web/core/registry";

export class CheckoutPageOption extends BaseOptionComponent {
    static id = "checkout_page_option";
    static template = "website_sale.checkoutPageOption";
    static dependencies = ["checkoutPageOption"];

    setup() {
        super.setup();
        const { fetchCategories, loadSelectedCategoryIds } =
            this.dependencies.checkoutPageOption;
        this.state = useState({
            categories: [],
        });
        onWillStart(async () => {
            const [categories, selectedIds] = await Promise.all([
                fetchCategories(),
                loadSelectedCategoryIds(),
            ]);
            this.state.categories.push(...categories);
            if (selectedIds.length) {
                const categoryMap = new Map(categories.map((c) => [c.id, c]));
                const selection = selectedIds
                    .map((id) => categoryMap.get(id))
                    .filter(Boolean)
                    .map(({ id, name }) => ({ id, name }));
                const editingElement = this.env.getEditingElement();
                editingElement.dataset.extraStepCategoryIds =
                    JSON.stringify(selection);
            }
        });
    }
}

registry.category("website-options").add(CheckoutPageOption.id, CheckoutPageOption);
