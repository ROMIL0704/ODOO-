/** @odoo-module */

import { useLayoutEffect, useRef, useState } from "@web/owl2/utils";
import { _t } from "@web/core/l10n/translation";
import { Component } from "@odoo/owl";
import { registry } from "@web/core/registry";
import { computeM2OProps, extractData, Many2One } from "@web/views/fields/many2one/many2one";
import {
    extractM2OFieldProps,
    m2oSupportedOptions,
    Many2OneField,
} from "@web/views/fields/many2one/many2one_field";
import { Many2XAutocomplete } from "@web/views/fields/relational_utils";
import { getFieldDomain } from "@web/model/relational_model/utils";
import { useInputField } from "@web/views/fields/input_field_hook";
import { useAutoresize } from "@web/core/utils/autoresize";

/**
 * Autocomplete used in the combined input (NOT-required, no M2O selected).
 *
 * Customisations vs the base Many2XAutocomplete:
 *  - Forwards AutoComplete's `onBlur` so the parent can save free-typed text.
 *  - `searchOnInputClick: false` — dropdown only opens when the user types,
 *    never on bare click/focus (default is true).
 *  - No "Search More", "No records", or "Start typing…" suggestions — the
 *    field should feel like a plain text input that optionally offers M2O
 *    completions; distracting meta-options defeat that purpose.
 */
export class M2OAndTextAutocomplete extends Many2XAutocomplete {
    static props = {
        ...Many2XAutocomplete.props,
        onBlur: { type: Function, optional: true },
    };

    get autoCompleteProps() {
        return {
            ...super.autoCompleteProps,
            onBlur: this.props.onBlur,
            searchOnInputClick: false,
        };
    }

    addSearchMoreSuggestion() {
        return false;
    }

    addNoRecordsSuggestion() {
        return false;
    }

    addStartTypingSuggestion() {
        return false;
    }
}

/**
 * A Many2One that uses M2OAndTextAutocomplete as its inner autocomplete so
 * that "Search More / Create / Create and Edit" are also suppressed when the
 * user edits an already-selected M2O value inside this widget.
 */
class RestrictedMany2One extends Many2One {
    static components = {
        ...Many2One.components,
        Many2XAutocomplete: M2OAndTextAutocomplete,
    };
}

/**
 * Combined Many2One + text field widget for list views.
 *
 * NOT required edit, no M2O selected:
 *   - A single autocomplete input acts as both fields simultaneously.
 *   - Typing shows M2O suggestions (after the first character); selecting one
 *     sets the M2O field only — the text field is NOT auto-filled.
 *   - Blurring without a selection saves the typed text to the text field;
 *     the M2O stays empty.
 *   - Once an M2O is selected the widget switches to the stacked layout and
 *     the textarea is auto-focused.
 *
 * NOT required edit, M2O already selected:
 *   - RestrictedMany2One (no Search More / Create options) on top.
 *   - Textarea always visible below.
 *   - Changing or clearing the M2O clears the description.
 *
 * REQUIRED edit:
 *   - Standard stacked behavior: full Many2One autocomplete on top, textarea
 *     below hidden until an option is selected.
 *
 * READONLY (both):
 *   - M2O name / link on line 1, description below (only when it differs from
 *     the M2O display name).
 *
 * In display mode the M2O name is a plain span (canOpen: !readonly) so that
 * clicking the cell enters row-edit mode instead of opening the form view.
 * The arrow button reappears once the row is being edited.
 *
 * Usage:
 *   <field name="product_id"
 *          widget="m2o_and_text_field"
 *          options="{'text_field': 'description'}"/>
 */
export class M2OAndTextField extends Component {
    static template = "web.M2OAndTextField";
    static components = { M2OAndTextAutocomplete, Many2One, RestrictedMany2One };
    static props = {
        ...Many2OneField.props,
        textFieldName: { type: String },
    };

    setup() {
        this.rootRef = useRef("root");
        this.textAreaRef = useRef("textArea");
        this.state = useState({ textVisible: this._computeTextVisible(), showStacked: false });

        // Manages saving/dirty-tracking for the textarea (both required and
        // not-required modes). useInputField handles conditional rendering
        // (t-if) safely via its own useLayoutEffect-based ref watching.
        useInputField({
            ref: this.textAreaRef,
            fieldName: this.props.textFieldName,
            getValue: () => this.textValue,
        });
        useAutoresize(this.textAreaRef);

        // Keep textVisible in sync when the record changes externally
        // (server onchanges, navigating between rows, …).
        // Also reset showStacked when M2O is cleared externally so the
        // widget goes back to the combined-input mode.
        useLayoutEffect(
            () => {
                this.state.textVisible = this._computeTextVisible();
                if (!this.props.record.data[this.props.name]) {
                    this.state.showStacked = false;
                }
            },
            () => [this.props.record.data[this.props.name]]
        );

        // When in text-only stacked mode and the description is fully erased,
        // go back to combined-input mode and refocus the input (but only if
        // the widget still has focus — don't steal it when the user tabbed away).
        useLayoutEffect(
            () => {
                if (
                    this.state.showStacked &&
                    !this.props.record.data[this.props.name] &&
                    !this.props.record.data[this.props.textFieldName]
                ) {
                    this.state.showStacked = false;
                    requestAnimationFrame(() => {
                        if (this.rootRef.el?.contains(document.activeElement)) {
                            this.rootRef.el.querySelector("input")?.focus();
                        }
                    });
                }
            },
            () => [this.props.record.data[this.props.textFieldName]]
        );
    }

    _computeTextVisible() {
        return this.isM2ORequired ? !!this.props.record.data[this.props.name] : true;
    }

    get isM2ORequired() {
        return !!this.props.record.fields[this.props.name].required;
    }

    get textValue() {
        return this.props.record.data[this.props.textFieldName] || "";
    }

    get m2oDisplayName() {
        const m2oValue = this.props.record.data[this.props.name];
        return m2oValue ? m2oValue.display_name || "" : "";
    }

    /**
     * Props for the standard Many2One used in REQUIRED edit mode and in all
     * readonly modes. Full M2O behaviour is preserved (Search More, Create,
     * Create and Edit, autocomplete on click, …).
     *
     * canOpen: !readonly — in display mode the name is a plain span so that
     *   clicking the cell enters row-edit mode instead of navigating to the
     *   form view. The arrow button reappears once the row is being edited.
     */
    get m2oProps() {
        const { record, name, textFieldName, readonly } = this.props;
        const p = computeM2OProps(this.props);
        return {
            ...p,
            canOpen: !readonly,
            update: async (value, options) => {
                // Clear the description whenever the M2O selection changes.
                await record.update({ [name]: value, [textFieldName]: "" }, options);
                if (this.isM2ORequired && !readonly) {
                    this.state.textVisible = !!value;
                }
            },
        };
    }

    /**
     * Props for RestrictedMany2One used only in NOT-required edit mode once
     * an M2O is already selected. Create / Search-More options are suppressed.
     * canOpen is always true here because this getter is only reached in edit
     * mode. Changing or clearing the M2O clears the description.
     */
    get restrictedM2OProps() {
        const { record, name, textFieldName } = this.props;
        const p = computeM2OProps(this.props);
        return {
            ...p,
            canCreate: false,
            canCreateEdit: false,
            canOpen: true,
            canQuickCreate: false,
            update: async (value, options) => {
                // Only clear the description when a new M2O option is chosen,
                // not when the field is cleared (so a typed description is preserved).
                await record.update(
                    { [name]: value, ...(value ? { [textFieldName]: "" } : {}) },
                    options
                );
            },
        };
    }

    /**
     * Props for M2OAndTextAutocomplete used in NOT-required edit mode when no
     * M2O is selected. The `value` is the text field's current value so the
     * input always reflects what the user typed.
     */
    get m2oAndTextAutocompleteProps() {
        const { record, name: m2oFieldName, textFieldName } = this.props;
        return {
            activeActions: {
                create: false,
                createEdit: false,
                write: !!this.props.canWrite,
            },
            context: this.props.context || {},
            fieldString: this.props.string || record.fields[m2oFieldName].string || "",
            getDomain: () => getFieldDomain(record, m2oFieldName, this.props.domain),
            id: this.props.id,
            nameCreateField: this.props.nameCreateField,
            // Use the text field's label as placeholder so the hint is
            // relevant for free-text entry, not just for M2O lookup.
            placeholder: this.props.placeholder || record.fields[textFieldName]?.string || "",
            quickCreate: null,
            resModel: record.fields[m2oFieldName].relation,
            searchLimit: this.props.searchLimit,
            // Show dropdown after the first character (not on mere focus).
            searchThreshold: this.props.searchThreshold ?? 1,
            update: (records, options) => this.updateM2OAndText(records, options),
            value: this.textValue,
            onBlur: ({ inputValue }) => this.onCombinedInputBlur(inputValue),
        };
    }

    /**
     * Called when the user selects an M2O suggestion in the combined input.
     * Updates only the M2O field; the text field is left untouched so the
     * user's typed description is never overwritten by the M2O display name.
     * After the record update OWL re-renders and the textarea mounts; a
     * requestAnimationFrame callback focuses it once the paint is done.
     */
    async updateM2OAndText(records, options = {}) {
        const data = Array.isArray(records) ? records?.[0] : records;
        const idNamePair = data ? extractData(data) : false;
        await this.props.record.update(
            {
                [this.props.name]: idNamePair,
                // Clear the description when an option is selected so a stale
                // free-typed value is not kept alongside the new M2O pick.
                ...(idNamePair ? { [this.props.textFieldName]: "" } : {}),
            },
            options
        );
        if (idNamePair) {
            requestAnimationFrame(() => this.textAreaRef.el?.focus());
        }
    }

    /**
     * Called when the combined input loses focus without an M2O selection.
     * AutoComplete guarantees this is NOT called when an option was clicked
     * (ignoreBlur is true in that case), so there is no race with
     * updateM2OAndText.
     */
    async onCombinedInputBlur(inputValue) {
        if (inputValue !== this.textValue) {
            await this.props.record.update({ [this.props.textFieldName]: inputValue });
        }
    }

    /**
     * Catches Enter keypresses that bubble up from the AutoComplete input.
     * AutoComplete only calls stopPropagation() on Enter when an option is
     * actively selected; when no option is active it returns early and lets
     * the event propagate. That bubbled Enter is how we detect "user pressed
     * Enter in the combined input without picking an M2O suggestion".
     */
    onKeydown(ev) {
        if (ev.key !== "Enter") {
            return;
        }
        // Only act when we are currently in combined-input mode.
        if (
            this.props.readonly ||
            this.isM2ORequired ||
            this.props.record.data[this.props.name] ||
            this.state.showStacked
        ) {
            return;
        }
        ev.preventDefault();
        ev.stopPropagation();
        this.onCombinedInputEnter(ev.target.value || "");
    }

    /**
     * Handles Enter in the combined input when no M2O option is active.
     * Saves the typed text as the first line of the description (appending
     * a newline so the cursor lands on a fresh line in the textarea), then
     * switches to text-only stacked mode and focuses the textarea.
     */
    async onCombinedInputEnter(inputValue) {
        // Append "\n" so the Enter keystroke translates into a line break in
        // the description; an empty input just opens a blank textarea.
        const newValue = inputValue ? inputValue + "\n" : "";
        if (newValue !== this.textValue) {
            await this.props.record.update({ [this.props.textFieldName]: newValue });
        }
        this.state.showStacked = true;
        requestAnimationFrame(() => {
            const el = this.textAreaRef.el;
            if (el) {
                el.focus();
                el.setSelectionRange(el.value.length, el.value.length);
            }
        });
    }
}

registry.category("fields").add("m2o_and_text_field", {
    component: M2OAndTextField,
    displayName: _t("Many2one with Text"),
    supportedTypes: ["many2one"],
    extractProps: (staticInfo, dynamicInfo) => ({
        ...extractM2OFieldProps(staticInfo, dynamicInfo),
        textFieldName: staticInfo.options.text_field || "",
    }),
    supportedOptions: [
        ...m2oSupportedOptions,
        {
            label: _t("Text field"),
            name: "text_field",
            type: "field",
            availableTypes: ["char", "text"],
        },
    ],
});
