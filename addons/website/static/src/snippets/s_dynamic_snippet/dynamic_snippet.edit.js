import { Interaction } from "@web/public/interaction";
import { DynamicSnippet } from "./dynamic_snippet";
import { registry } from "@web/core/registry";
import { markup } from "@odoo/owl";
import { setElementContent } from "@web/core/utils/html";

const DynamicSnippetEdit = (I) =>
    class extends I {
        setup() {
            super.setup();
            this.withSample = true;
        }
        callToAction() {}
    };

registry.category("public.interactions.edit").add("website.dynamic_snippet", {
    Interaction: DynamicSnippet,
    mixin: DynamicSnippetEdit,
});

class DynamicFilterSnippet extends Interaction {
    static selector = "[data-oe-dynamic-filter-snippet]";

    async willStart() {
        this.content = markup(
            await this.services.http.get(
                `/website/snippet/filter_snippet?params=${encodeURIComponent(
                    this.el.getAttribute("data-oe-dynamic-filter-snippet")
                )}`,
                "text"
            )
        );
    }

    start() {
        setElementContent(this.el, this.content);
    }
}

registry.category("public.interactions.edit").add("website.dynamic_filter_snippet", {
    Interaction: DynamicFilterSnippet,
});
