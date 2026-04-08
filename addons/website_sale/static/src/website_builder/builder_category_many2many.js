import { Component, useState } from "@odoo/owl";
import {
    basicContainerBuilderComponentProps,
    getAllActionsAndOperations,
    useBuilderComponent,
    useDomState,
} from "@html_builder/core/utils";
import { BuilderComponent } from "@html_builder/core/building_blocks/builder_component";
import { SelectMenu } from "@web/core/select_menu/select_menu";

export class BuilderCategoryMany2Many extends Component {
    static template = "website_sale.BuilderCategoryMany2Many";
    static props = {
        ...basicContainerBuilderComponentProps,
        categories: { type: Array },
    };
    static defaultProps = BuilderComponent.defaultProps;
    static components = { BuilderComponent, SelectMenu };

    setup() {
        useBuilderComponent();
        const { getAllActions, callOperation } = getAllActionsAndOperations(this);
        this.callOperation = callOperation;
        this.applyOperation =
            this.env.editor.shared.history.makePreviewableAsyncOperation(
                this.callApply.bind(this)
            );
        this.domState = useDomState((el) => {
            const getAction = this.env.editor.shared.builderActions.getAction;
            const actionWithGetValue = getAllActions().find(
                ({ actionId }) => getAction(actionId).getValue
            );
            const { actionId, actionParam } = actionWithGetValue;
            const actionValue = getAction(actionId).getValue({
                editingElement: el,
                params: actionParam,
            });
            return {
                selection: JSON.parse(actionValue || "[]"),
            };
        });
        this.state = useState({ searchValue: "" });
    }
    get filteredCategories() {
        const selectedIds = new Set(this.domState.selection.map((e) => e.id));
        const search = this.state.searchValue.toLowerCase();
        return this.props.categories
            .filter((c) => !selectedIds.has(c.id))
            .filter((c) => !search || c.name.toLowerCase().includes(search));
    }
    get choices() {
        return this.filteredCategories.map((c) => ({ value: c, label: c.name }));
    }
    onInput(searchValue) {
        this.state.searchValue = searchValue;
    }
    select(category) {
        this.state.searchValue = "";
        this.setSelection([...this.domState.selection, category]);
    }
    unselect(id) {
        this.setSelection(this.domState.selection.filter((item) => item.id !== id));
    }
    setSelection(newSelection) {
        this.callOperation(this.applyOperation.commit, {
            userInputValue: JSON.stringify(newSelection),
        });
    }
    callApply(applySpecs) {
        const proms = [];
        for (const applySpec of applySpecs) {
            proms.push(
                applySpec.action.apply({
                    editingElement: applySpec.editingElement,
                    params: applySpec.actionParam,
                    value: applySpec.actionValue,
                    loadResult: applySpec.loadResult,
                    dependencyManager: this.env.dependencyManager,
                })
            );
        }
        return proms;
    }
}
