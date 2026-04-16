import { Plugin } from "@html_editor/plugin";
import { _t } from "@web/core/l10n/translation";
import { localization } from "@web/core/l10n/localization";
import { registry } from "@web/core/registry";
import { withSequence } from "@html_editor/utils/resource";
import { BuilderAction } from "@html_builder/core/builder_action";
import { renderToElement } from "@web/core/utils/render";

function isTimelineCard(el) {
    return el.matches(".s_timeline_card");
}
function isTimelineRow(el) {
    return el.matches(".s_timeline_row");
}

export class AddMilestoneAction extends BuilderAction {
    static id = "addMilestone";
    static dependencies = ["selection", "builderOptions"];
    apply({ editingElement, value: position }) {
        const rowContainerEl = editingElement.querySelector(".s_timeline_row_container");
        // Clone dot Element to preserve same styling of the last element.
        const dotElements = rowContainerEl.querySelectorAll(".o_dot");
        const newDotEL = dotElements[dotElements.length - 1]?.cloneNode();
        // Clone line ELement to preserve same styling.
        const newDotLineEl = rowContainerEl.querySelector(".o_dot_line")?.cloneNode();
        const newRowEl = renderToElement("website.s_timeline_row_additional", {
            position,
        });

        newRowEl.prepend(newDotEL);
        newRowEl.prepend(newDotLineEl);
        rowContainerEl.append(newRowEl);
        this.dependencies.builderOptions.setNextTarget(newRowEl);
    }
}

export class TimelineOptionPlugin extends Plugin {
    static id = "timelineOption";
    /** @type {import("plugins").WebsiteResources} */
    resources = {
        remove_disabled_reason_providers: (el) => {
            if (this.isLastTimelineItem(el)) {
                return _t("You can't remove the last item.");
            }
        },
        on_will_remove_handlers: this.onWillRemove.bind(this),
        on_removed_handlers: this.onRemoved.bind(this),
        builder_actions: {
            AddMilestoneAction,
        },
        dropzone_selectors: {
            selector: ".s_timeline_row",
            dropNear: ".s_timeline_row",
        },
        has_overlay_options: { hasOption: (el) => isTimelineCard(el) },
        get_overlay_buttons: withSequence(0, {
            getButtons: this.getActiveOverlayButtons.bind(this),
        }),
        is_movable_selectors: { selector: ".s_timeline_row", direction: "vertical" },
        auto_unfold_container_providers: { selector: ".s_timeline_row", target: ".s_timeline" },
    };

    setup() {
        this.isEditableRTL = this.config.isEditableRTL;
        this.isBackendRTL = localization.direction === "rtl";
        this.upgradeSnippet();
    }

    // TODO: Remove this method when data-vxml is reintroduced.
    upgradeSnippet() {
        // This is for pages which already existed before the plugin was
        // created.
        const timelineEls = this.document.querySelectorAll(".s_timeline");
        timelineEls.forEach((timelineEl) => {
            timelineEl
                .querySelector(".o_container_small div")
                ?.classList.add("s_timeline_row_container");
        });
    }

    onWillRemove(toRemoveEl) {
        // If the removed element is last Milestone Event Element, store the
        // parent row element (Milestone) for `onRemoved`.
        if (isTimelineCard(toRemoveEl)) {
            const parentRowEl = toRemoveEl.closest(".s_timeline_row");
            if (parentRowEl && parentRowEl.querySelectorAll(".s_timeline_card").length === 1) {
                this.removableRow = parentRowEl;
            }
        }
    }

    onRemoved() {
        // If the removed element is last Milestone Event Element, remove empty
        // parent row element (Milestone).
        this.removableRow?.remove();
        delete this.removableRow;
    }

    getActiveOverlayButtons(target) {
        if (!isTimelineCard(target)) {
            this.overlayTarget = null;
            return [];
        }

        this.overlayTarget = target;
        const timelineRowEl = this.overlayTarget.closest(".s_timeline_row");
        const firstContentEl = timelineRowEl.querySelector(".s_timeline_content");
        const hasPreviousCard = !firstContentEl.contains(this.overlayTarget);
        const reverseButtons = this.isEditableRTL !== this.isBackendRTL;
        const direction = hasPreviousCard !== reverseButtons ? "left" : "right";
        return [
            {
                class: `fa fa-fw fa-angle-${direction}`,
                title: hasPreviousCard !== this.isEditableRTL ? _t("Move left") : _t("Move right"),
                handler: this.moveTimelineCard.bind(this),
            },
        ];
    }

    moveTimelineCard() {
        const timelineRowEl = this.overlayTarget.closest(".s_timeline_row");
        const timelineCardEls = timelineRowEl.querySelectorAll(".s_timeline_card");
        const firstContentEl = timelineRowEl.querySelector(".s_timeline_content");
        timelineRowEl.append(firstContentEl);
        timelineCardEls.forEach((card) => card.classList.toggle("text-md-end"));
    }

    isLastTimelineItem(el) {
        const timelineEl = el.closest(".s_timeline");
        if (timelineEl) {
            // Check if it's the last row
            if (isTimelineRow(el)) {
                return timelineEl.querySelectorAll(".s_timeline_row").length === 1;
            }
            // Check if it's the last card
            if (isTimelineCard(el)) {
                return timelineEl.querySelectorAll(".s_timeline_card").length === 1;
            }
        }
        return false;
    }
}

registry.category("website-plugins").add(TimelineOptionPlugin.id, TimelineOptionPlugin);
