import { BuilderAction } from "@html_builder/core/builder_action";
import { Plugin } from "@html_editor/plugin";
import { rpc } from "@web/core/network/rpc";
import { registry } from "@web/core/registry";
import { WebsiteConfigAction } from "@website/builder/plugins/customize_website_plugin";
import { BuilderCategoryMany2Many } from "./builder_category_many2many";

export class CheckoutPageOptionPlugin extends Plugin {
    static id = "checkoutPageOption";
    static shared = ["fetchCategories", "loadSelectedCategoryIds"];
    resources = {
        builder_actions: {
            SetExtraStepAction,
            SetExtraStepCategoriesAction,
        },
        builder_components: {
            BuilderCategoryMany2Many,
        },
    };
    setup() {
        this.categories = undefined;
    }
    async fetchCategories() {
        if (!this.categories) {
            this.categories = await this._fetchCategories();
        }
        return this.categories;
    }
    async _fetchCategories() {
        const websiteDomain = [
            "|",
            ["website_id", "=", false],
            ["website_id", "=", this.services.website.currentWebsite.id],
        ];
        return this.services.orm.searchRead(
            "product.public.category",
            websiteDomain,
            ["id", "name"],
            { order: "name asc" },
        );
    }
    async loadSelectedCategoryIds() {
        const websiteId = this.services.website.currentWebsite.id;
        const [website] = await this.services.orm.read(
            "website",
            [websiteId],
            ["extra_step_category_ids"],
        );
        return website.extra_step_category_ids;
    }
}

export class SetExtraStepAction extends WebsiteConfigAction {
    static id = "setExtraStep";
    async apply(context) {
        await Promise.all([
            super.apply(context),
            rpc("/shop/config/website", { extra_step: "true" }),
        ]);
    }
    async clean(context) {
        await Promise.all([
            super.clean(context),
            rpc("/shop/config/website", { extra_step: "false" }),
        ]);
    }
}

export class SetExtraStepCategoriesAction extends BuilderAction {
    static id = "setExtraStepCategories";

    getValue({ editingElement }) {
        return editingElement.dataset.extraStepCategoryIds || "[]";
    }

    isApplied({ editingElement }) {
        const val = editingElement.dataset.extraStepCategoryIds;
        return val ? JSON.parse(val).length > 0 : false;
    }

    async apply({ editingElement, value }) {
        const selection = JSON.parse(value || "[]");
        const categoryIds = selection.map((c) => c.id);
        editingElement.dataset.extraStepCategoryIds = value;
        await rpc("/shop/config/website", {
            extra_step_category_ids: categoryIds,
        });
    }
}

registry
    .category("website-plugins")
    .add(CheckoutPageOptionPlugin.id, CheckoutPageOptionPlugin);
