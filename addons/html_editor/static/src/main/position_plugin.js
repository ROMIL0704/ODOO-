import { ancestors } from "@html_editor/utils/dom_traversal";
import { Plugin } from "../plugin";
import { debounce, throttleForAnimation } from "@web/core/utils/timing";
import { couldBeScrollableX, couldBeScrollableY } from "@web/core/utils/scrolling";

/**
 * @typedef {(() => void)[]} on_layout_geometry_change_handlers
 */
/**
 * This plugin broadcasts layout/geometry changes to other plugins when
 * scrolling, resizing, or history changes occur.
 */
export class PositionPlugin extends Plugin {
    static id = "position";
    /** @type {import("plugins").EditorResources} */
    resources = {
        // todo: it is strange that the position plugin is aware of on_external_history_commit_added_handlers and on_history_reset_from_commits_handlers.
        on_external_history_commit_added_handlers: this.layoutGeometryChange.bind(this),
        on_history_reset_from_commits_handlers: this.layoutGeometryChange.bind(this),
        on_history_committed_handlers: this.layoutGeometryChange.bind(this),
        on_will_filter_mutation_record_handlers:
            this.handlePotentialLayoutGeometryChange.bind(this),
    };

    setup() {
        this.layoutGeometryChange = throttleForAnimation(this.layoutGeometryChange.bind(this));
        this.debouncedLayoutGeometryChange = debounce(
            this.layoutGeometryChange.bind(this),
            "animationFrame"
        );
        this.resizeObserver = new ResizeObserver(this.layoutGeometryChange);
        this.resizeObserver.observe(this.document.body);
        this.resizeObserver.observe(this.editable);
        this.addDomListener(window, "resize", this.layoutGeometryChange);
        if (this.window !== window) {
            this.addDomListener(this.window, "resize", this.layoutGeometryChange);
        }
        const scrollableElements = [
            this.editable,
            ...ancestors(this.editable).filter(
                (node) => couldBeScrollableX(node) || couldBeScrollableY(node)
            ),
        ];
        for (const scrollableElement of scrollableElements) {
            this.addDomListener(scrollableElement, "scroll", () => {
                this.layoutGeometryChange();
            });
            this.resizeObserver.observe(scrollableElement);
        }
    }

    /**
     * @param {import("@html_editor/core/dom_mutation_plugin").NativeMutation[]} records
     */
    handlePotentialLayoutGeometryChange(records) {
        for (const record of records) {
            if (record.type === "attributes") {
                let hasChange = false;
                if (record.attributeName === "class") {
                    // Check if there's a significant class change.
                    // TODO AGE: should this be done via a shared function?
                    const systemClasses = this.getResource("system_classes");
                    const removeSystemClasses = (cls) =>
                        new Set(cls && [...cls].filter((cl) => !systemClasses.includes(cl)));
                    const classesBefore = removeSystemClasses(record.oldValue?.split(" "));
                    const classesAfter = removeSystemClasses(record.target.classList);
                    const classChange = new Set([
                        ...classesAfter.difference(classesBefore),
                        ...classesBefore.difference(classesAfter),
                    ]);
                    if (classChange.size) {
                        hasChange = true;
                    }
                } else if (record.attributeName === "style") {
                    hasChange = true;
                }
                if (hasChange) {
                    this.debouncedLayoutGeometryChange();
                    return;
                }
            }
        }
    }
    destroy() {
        this.resizeObserver.disconnect();
        super.destroy();
    }
    layoutGeometryChange() {
        this.trigger("on_layout_geometry_change_handlers");
    }
}
