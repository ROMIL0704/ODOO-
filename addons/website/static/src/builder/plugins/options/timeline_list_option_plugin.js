import { Plugin } from "@html_editor/plugin";
import { _t } from "@web/core/l10n/translation";
import { registry } from "@web/core/registry";

export class TimelineListOptionPlugin extends Plugin {
    static id = "timelineListOption";
    /** @type {import("plugins").WebsiteResources} */
    resources = {
        remove_disabled_reason_providers: (el) => {
            if (this.isLastTimelineListItem(el)) {
                return _t("You can't remove the last item.");
            }
        },
        dropzone_selectors: {
            selector: ".s_timeline_list_row",
            dropNear: ".s_timeline_list_row",
        },
        is_movable_selectors: { selector: ".s_timeline_list_row", direction: "vertical" },
    };

    isLastTimelineListItem(el) {
        const wrapperEl = el.closest(".s_timeline_list_wrapper > div");
        return wrapperEl && wrapperEl.childElementCount === 1;
    }
}

registry.category("website-plugins").add(TimelineListOptionPlugin.id, TimelineListOptionPlugin);
