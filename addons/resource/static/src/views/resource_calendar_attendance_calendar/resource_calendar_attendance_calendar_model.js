import { CalendarModel } from "@web/views/calendar/calendar_model";
import { deserializeDate, serializeDate } from "@web/core/l10n/dates";
import { _t } from "@web/core/l10n/translation";
import { addFieldDependencies } from "@web/model/relational_model/utils";

export class ResourceCalendarAttendanceCalendarModel extends CalendarModel {
    setup(params, { notification }) {
        super.setup(...arguments);
        const { fields, activeFields } = this.meta;
        addFieldDependencies(activeFields, fields, [{ name: "recurrency", type: "boolean" }]);
    }

    _combineDate(date, floatTime) {
        const hours = Math.floor(floatTime);
        const minutes = Math.round((floatTime - hours) * 60);
        return date.set({
            hour: hours,
            minute: minutes,
        });
    }

    /**
     * @override
     */
    fetchRecords(data) {
        const { context, fieldNames, domain } = this.meta;
        return this.orm.call(
            "resource.calendar",
            "get_attendances",
            [
                [this.meta.context.default_calendar_id],
                serializeDate(data.range.start),
                serializeDate(data.range.end),
                [...new Set([...fieldNames, ...Object.keys(this.meta.activeFields)])],
                domain,
            ],
            { context }
        );
    }

    get hasMultiCreate() {
        return (
            !!this.meta.multiCreateView &&
            !this.env.isSmall &&
            ["week", "month"].includes(this.meta.scale)
        );
    }

    async updateRecord(record, options = {}) {
        try {
            await super.updateRecord(...arguments);
        } catch (error) {
            this.notification.add(_t(error.data?.message ?? error), { type: "danger" });
            await this.load();
        }
    }

    /**
     * @override
     */
    normalizeRecord(rawRecord) {
        const res = super.normalizeRecord(rawRecord);
        const { fieldMapping } = this.meta;

        const isAllDay = (fieldMapping.all_day && rawRecord[fieldMapping.all_day]) || false;

        const start = this._combineDate(
            deserializeDate(rawRecord[fieldMapping.date_start]),
            rawRecord.hour_from
        );
        let end = deserializeDate(rawRecord[fieldMapping.date_start]);
        if (rawRecord.hour_to === 0) {
            end = this._combineDate(end, rawRecord.duration_hours);
        } else {
            end = this._combineDate(end, rawRecord.hour_to);
        }
        const duration = end.diff(start, "hours").hours;

        return {
            ...res,
            isAllDay,
            start,
            startType: "datetime",
            end,
            endType: "datetime",
            duration,
            showTime: true,
        };
    }

    buildRawRecord(partialRecord, options = {}) {
        const data = super.buildRawRecord(...arguments);
        const start = partialRecord.start;
        const end = partialRecord.end;
        data[this.meta.fieldMapping.date_start] = serializeDate(start);
        if ((!partialRecord.isAllDay || !this.hasAllDaySlot) && end) {
            data["duration_based"] = false;
            data["hour_from"] = start.hour + start.minute / 60;
            data["hour_to"] = end.hour + end.minute / 60;
        } else {
            data["duration_based"] = true;
            data["duration_hours"] = (end-start)/36e5;
            data["hour_from"] = 0;
            data["hour_to"] = 0;
        }
        delete data.name;
        return data;
    }

    /**
     * @override
     */
    async multiCreateRecords(multiCreateData, dates) {
        const records = [];
        const [section] = this.filterSections;
        for (const date of dates) {
            await multiCreateData.record.update({ [this.meta.fieldMapping.date_start]: date }, { save: false })
            const values = await multiCreateData.record.getChanges();
            if (!section) {
                records.push(values);
                continue;
            }
            for (const filter of section.filters) {
                if (filter.active && filter.type === "record") {
                    records.push({
                        ...values,
                        [section.fieldName]: filter.value,
                    });
                }
            }
        }
        if (records.length) {
            const createdRecords = await this.orm.create(this.meta.resModel, records, {
                context: this.meta.context,
            });
            await this.load();
            return createdRecords;
        }
        return [];
    }
}
