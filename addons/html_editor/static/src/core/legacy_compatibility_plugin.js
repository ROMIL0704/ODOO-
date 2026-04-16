import { Plugin } from "@html_editor/plugin";
import { selectElements } from "@html_editor/utils/dom_traversal";
import { withSequence } from "@html_editor/utils/resource";

export class LegacyCompatibilityPlugin extends Plugin {
    static id = "legacyCompatibility";

    resources = {
        on_editor_started_handlers: withSequence(0, this.renameLastHistorySteps.bind(this)),
    };

    /**
     * Rename all `data-last-history-steps` attributes to
     * `data-last-history-commmits` to ensure compatibility with the old naming.
     */
    renameLastHistorySteps() {
        const OLD_NAME = "data-last-history-steps";
        const NEW_NAME = "data-last-history-commits";
        for (const element of selectElements(this.editable, `[${OLD_NAME}]`)) {
            element.setAttribute(NEW_NAME, element.getAttribute(OLD_NAME));
            element.removeAttribute(OLD_NAME);
        }
    }
}
