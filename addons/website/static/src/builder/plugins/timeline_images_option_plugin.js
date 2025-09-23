import { Plugin } from "@html_editor/plugin";
import { _t } from "@web/core/l10n/translation";
import { registry } from "@web/core/registry";

function isTimelineImagesColumn(el) {
    return el.matches(".s_timeline_images_content .row > div");
}

export class TimelineImagesOptionPlugin extends Plugin {
    static id = "timelineImagesOption";
    /** @type {import("plugins").WebsiteResources} */
    resources = {
        remove_disabled_reason_providers: (el) => {
            if (this.isLastTimelineImageItem(el)) {
                return _t("You can't remove the last item.");
            }
        },
        on_will_remove_handlers: this.onWillRemove.bind(this),
        on_removed_handlers: this.onRemoved.bind(this),
        dropzone_selectors: {
            selector: ".s_timeline_images_row",
            dropNear: ".s_timeline_images_row",
        },
        is_movable_selectors: { selector: ".s_timeline_images_row", direction: "vertical" },
    };

    onWillRemove(toRemoveEl) {
        // If the removed element is last Column Element, store the parent row
        // element (Milestone) for `onRemoved`.
        if (isTimelineImagesColumn(toRemoveEl)) {
            const parentContentRowEl = toRemoveEl.closest(".s_timeline_images_content .row");
            if (parentContentRowEl && parentContentRowEl.childElementCount === 1) {
                this.removableRow = parentContentRowEl.closest(".s_timeline_images_row");
            }
        }
    }

    onRemoved() {
        // If the removed element is last Column Element, remove empty parent
        // row element (Milestone).
        this.removableRow?.remove();
        delete this.removableRow;
    }

    isLastTimelineImageItem(el) {
        const timelineEl = el.closest(".s_timeline_images");
        if (timelineEl) {
            // Check if it's the last row
            if (el.classList.contains("s_timeline_images_row")) {
                return timelineEl.querySelectorAll(".s_timeline_images_row").length === 1;
            }

            // Check if it's the last column
            if (el.matches(".s_timeline_images_content .row > div")) {
                return (
                    timelineEl.querySelectorAll(".s_timeline_images_content .row > div").length ===
                    1
                );
            }
        }
        return false;
    }
}

registry.category("website-plugins").add(TimelineImagesOptionPlugin.id, TimelineImagesOptionPlugin);
