import { addFieldDependencies } from "@web/model/relational_model/utils";
import { MultiSelectionButtons } from "@web/views/view_components/multi_selection_buttons";

export class ResourceMultiSelectionButtons extends MultiSelectionButtons {

    async loadMultiCreateView() {
        await super.loadMultiCreateView();
        addFieldDependencies(
            this.multiCreateRecordProps.activeFields,
            this.multiCreateRecordProps.fields,
            [
                { name: 'date', type: 'date', readonly: false },
                { name: 'duration_based', type: 'boolean', readonly: false }
            ]
        )
        this.multiCreateRecordProps.hooks = {
            onRootLoaded: (root) => {
                root.canSaveOnUpdate = false;
                // To force the recompute of the recurrency_until
                if (root.data.recurrency && root.data.recurrency_end_type !== 'date') {
                    root.update({ recurrency_end_type: root.data.recurrency_end_type });
                }
            },
        }
    }

    computeValues(record) {
        const values = super.computeValues(record);
        // date.max 9999-12-31 is an InvalidDateTime for luxon.
        // The recurrency_until will be recomputed.
        if (values.recurrency_end_type !== "date") {
            delete values.recurrency_until;
        }
        return values;
    }
}
