import { useState } from "@web/owl2/utils";
import { Component, onWillStart } from "@odoo/owl";
import { useService } from "@web/core/utils/hooks";
import { Dropdown } from "@web/core/dropdown/dropdown";
import { DropdownItem } from "@web/core/dropdown/dropdown_item";
import { user } from "@web/core/user";

import { SaleTemplateButtons } from "./sale_template_buttons";

export class SaleTemplateDropdown extends Component {
    static template = "sale.SaleTemplateDropdown";
    static components = {
        Dropdown,
        DropdownItem,
        SaleTemplateButtons,
    };

    static props = {
        hotkey: {
            type: String,
            optional: true,
        },
        newButtonClasses: String,
        context: Object,
        record: {
            type: Object,
            optional: true,
        },
        saveRecord: {
            type: Function,
            optional: true,
        },
        isDisabled: {
            type: Boolean,
            optional: true,
        },
    };
    static defaultProps = {
        hotkey: "c",
        isDisabled: false,
    };

    setup() {
        this.action = useService("action");
        this.orm = useService("orm");
        this.state = useState({
            hasQuotationTemplateFeature: false,
            saleTemplates: [],
        });
        onWillStart(this.onWillStart);
    }

    async onWillStart() {
        this.state.hasQuotationTemplateFeature = await user.hasGroup("sale_management.group_sale_order_template");
        if (!this.state.hasQuotationTemplateFeature) {
            return;
        }
        try {
            this.state.saleTemplates = await this.orm.searchRead(
                                            "sale.order.template",
                                            [["template_type", "=", "quotation"]],
                                            ["id", "name"]
                                        );
        } catch {
            this.state.saleTemplates = [];
        }
    }

    async _saveIfNeeded() {
        if (!this.saveRecord) {
            return true;
        }
        return await this.saveRecord();
    }

    get saveRecord() {
        return this.props.saveRecord || this.props.record?.save?.bind(this.props.record);
    }

    get isFormView() {
        return this.env.config?.viewType === "form";
    }

    async createQuotationFromTemplate(template) {
        const saved = await this._saveIfNeeded();
        if (!saved) {
            return;
        }

        // Form View
        if (this.isFormView) {
            await this.props.record.model.load({
                resId: false,
                mode: "edit",
                context: {
                    ...this.props.context,
                    default_sale_order_template_id: template.id,
                },
            });
            return;
        }

        // List View
        await this.action.doAction({
            type: "ir.actions.act_window",
            res_model: "sale.order",
            views: [[false, "form"]],
            target: "current",
            context: {
                ...this.props.context,
                default_sale_order_template_id: template.id,
            },
        });
    }

    async createNewQuotation() {
        const saved = await this._saveIfNeeded();
        if (!saved) {
            return;
        }

        // Form View
        if (this.isFormView) {
            await this.props.record.model.load({
                resId: false,
                mode: "edit",
                context: {
                    ...this.props.context,
                    default_sale_order_template_id: false,
                },
            });
            return;
        }

        // List View
        await this.action.doAction({
            type: "ir.actions.act_window",
            res_model: "sale.order",
            views: [[false, "form"]],
            target: "current",
            context: {
                ...this.props.context,
                default_sale_order_template_id: false,
            },
        });
    }
}
