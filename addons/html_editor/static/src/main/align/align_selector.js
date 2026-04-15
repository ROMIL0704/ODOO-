import { useState } from "@web/owl2/utils";
import { Component } from "@odoo/owl";
import { Dropdown } from "@web/core/dropdown/dropdown";
import { DropdownItem } from "@web/core/dropdown/dropdown_item";
import { toolbarButtonProps } from "@html_editor/main/toolbar/toolbar";
import { useDropdownAutoVisibility } from "@html_editor/dropdown_autovisibility_hook";
import { useDropdownCloser } from "@web/core/dropdown/dropdown_hooks";
import { useChildRef } from "@web/core/utils/hooks";

export class AlignSelectorButton extends Component {
    static template = "html_editor.AlignSelectorButton";
    static props = {
        item: Object,
        selected: String,
        onSelected: Function,
    };

    setup() {
        this.dropdownControl = useDropdownCloser();
    }

    onSelected(item) {
        this.dropdownControl.closeAll();
        this.props.onSelected(item);
    }
}

export class AlignSelector extends Component {
    static template = "html_editor.AlignSelector";
    static props = {
        getItems: Function,
        getDisplay: Function,
        onSelected: Function,
        ...toolbarButtonProps,
    };
    static components = { Dropdown, DropdownItem, AlignSelectorButton };

    setup() {
        this.items = this.props.getItems();
        this.state = useState(this.props.getDisplay());
        this.menuRef = useChildRef();
        useDropdownAutoVisibility(this.env.overlayState, this.menuRef);
    }

    onSelected(item) {
        this.props.onSelected(item);
    }
}
