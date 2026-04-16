import { patch } from "@web/core/utils/patch";
import { OvertimeDetails } from "@hr_attendance/fields/overtime_details";


patch(OvertimeDetails.prototype, {
    getOvertimeLineFields() {
        return [...super.getOvertimeLineFields(...arguments), "compensable_as_leave"];
    },
    formatOvertimeLine(record, ruleMap) {
        return {
            ...super.formatOvertimeLine(record, ruleMap),
            compensable_as_leave: record.compensable_as_leave,
        };
    },

    // Extend recordProps
    recordProps(line) {
        const result = super.recordProps(...arguments);

        result.fields.compensable_as_leave = {
            string: "Compensable as Time Off",
            type: "boolean",
        };

        result.values.compensable_as_leave =
            line.compensable_as_leave;

        result.activeFields.compensable_as_leave =
            result.fields.compensable_as_leave;

        return result;
    },

    // Extend lineChanged
    lineChanged(record, changes, line) {
        super.lineChanged(...arguments);

        if ("compensable_as_leave" in changes) {
            const index = this.state.formattedData.findIndex(
                (l) => l.id === line.id
            );
            if (index !== -1) {
                this.state.formattedData[index] = {
                    ...this.state.formattedData[index],
                    compensable_as_leave:
                        record.data.compensable_as_leave,
                };
            }
        }
    },

    serializeOvertimeLine(line) {
        return {
            ...super.serializeOvertimeLine(...arguments),
            compensable_as_leave: line.compensable_as_leave,
        };
     },
});
