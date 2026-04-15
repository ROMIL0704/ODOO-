import { Component } from "@odoo/owl";
import { Dropdown } from "@web/core/dropdown/dropdown";
import { toolbarButtonProps } from "../toolbar/toolbar";
import { closestElement } from "@html_editor/utils/dom_traversal";
import { useDropdownAutoVisibility } from "@html_editor/dropdown_autovisibility_hook";
import { useDropdownCloser } from "@web/core/dropdown/dropdown_hooks";
import { useChildRef } from "@web/core/utils/hooks";

export class ListSelectorButton extends Component {
    static template = "html_editor.ListSelectorButton";
    static props = {
        activeMode: { type: [String, { value: null }] },
        button: Object,
    };

    setup() {
        this.dropdownControl = useDropdownCloser();
    }

    onClick(buttonRun) {
        this.dropdownControl.closeAll();
        buttonRun();
    }
}

export class ListSelector extends Component {
    static template = "html_editor.ListSelector";
    static props = {
        ...toolbarButtonProps,
        getButtons: Function,
        getListMode: Function,
        key: Object,
    };
    static components = { Dropdown, ListSelectorButton };

    setup() {
        this.menuRef = useChildRef();
        useDropdownAutoVisibility(this.env.overlayState, this.menuRef);
    }
    getActiveMode() {
        const { editableSelection: selection } = this.props.getSelection();
        const closestLI = closestElement(selection.anchorNode, "LI");
        return closestLI && this.props.getListMode(closestLI.parentNode);
    }
}
