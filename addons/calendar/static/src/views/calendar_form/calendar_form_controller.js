import { FormController } from "@web/views/form/form_controller";
import { useAskRecurrenceUpdatePolicy } from "@calendar/views/ask_recurrence_update_policy_hook";
import { useService } from "@web/core/utils/hooks";

export class CalendarFormController extends FormController {
    setup() {
        super.setup();
        this.actionService = useService("action");
        this.askRecurrenceUpdatePolicy = useAskRecurrenceUpdatePolicy();
    }

    /**
     * @override
     */
    async beforeExecuteActionButton(clickParams) {
        const action = clickParams.name;
        if (action === "clear_videocall_location") {
            this.model.root.clearLocation();
            return false;
        } else if (action === "set_discuss_videocall_location") {
            this.model.root.setLocation();
            return false;
        }
        return super.beforeExecuteActionButton(...arguments);
    }

    /**
     * @override
     *
     * If the event is deleted by the organizer, the event is deleted, otherwise it is declined.
     */
    deleteRecord() {
        const record = this.model.root;
        if (user.isAdmin || user.user_id === record.data.user_id) {
            if (!record.data.recurrency && user.partnerId === record.attendeeId && record.data.attendees_count == 1) {
                super.deleteRecord(...arguments);
            } else {
                this.orm
                    .call("calendar.event", "action_unlink", [record.id, record.attendeeId])
                    .then((action) => {
                        this.actionService.doAction(action);
                    });
            }
        } else {
            // Decline event
            this.orm
                .call("calendar.attendee", "do_decline", [record.calendarAttendeeId])
                .then(this.model.load.bind(this.model));
        }
    }

    /**
     * Archives a calendar event record.
     *
     * @param {number} id - The ID of the record to archive.
     * @param {boolean} recurrenceUpdate - Indicates how the archive of a recurring event will be updated.
     */
    async _archiveRecord(id, recurrenceUpdate) {
        await this.orm.call(this.model.root.resModel, "action_mass_archive", [
            [id], recurrenceUpdate
        ]);
        this.env.config.historyBack();
    }
}
