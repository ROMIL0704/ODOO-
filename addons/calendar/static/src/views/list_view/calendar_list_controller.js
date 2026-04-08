/** @odoo-module **/

import { useService } from "@web/core/utils/hooks";
import { ListController } from "@web/views/list/list_controller";
import { useAskRecurrenceUpdatePolicy } from "@calendar/views/ask_recurrence_update_policy_hook";
import { user } from "@web/core/user";

export class CaledarListController extends ListController {
    setup() {
        super.setup();
        this.orm = useService("orm");
        this.askRecurrenceUpdatePolicy = useAskRecurrenceUpdatePolicy();
    }

    get modelOptions() {
        return {
            ...super.modelOptions,
            lazy: false,
        };
    }

    /**
     * Display modals to send cancellation emails or chose the deletion type for recurring events.
     */
    async onDeleteSelectedRecords() {
        const declinedAttendeeIds = [];
        const deletedEventIds = [];
        let isUnlinkActionNeeded = false;
        for (const record of this.model.root.selection) {
            if (user.isAdmin || user.userId === record.data.user_id.id) {
                const partnerIds = record.data.partner_ids.resIds
                if (record.data.recurrency || !(partnerIds.length === 1 && partnerIds[0] === user.partnerId)) {
                    isUnlinkActionNeeded = true;
                }
                deletedEventIds.push(record.resId);
            } else if (record.data.current_attendee) {
                declinedAttendeeIds.push(record.data.current_attendee.id);
                record.selected = false;
            }
        }
        if (declinedAttendeeIds.length > 0) {
            await this.orm.call("calendar.attendee", "do_decline", [declinedAttendeeIds]).then(() => {
                if (deletedEventIds.length === 0){
                    this.actionService.doAction({type: 'ir.actions.client', tag: 'soft_reload'});
                }
            });
        }
        if (isUnlinkActionNeeded) {
            await this.orm.call("calendar.event", "action_unlink", [deletedEventIds])
            .then((action) => {
                if (action && action.context) {
                    this.actionService.doAction(action);
                }
            });
        } else if (this.model.root.selection.length > 0) {
            super.onDeleteSelectedRecords(...arguments);
        }
    }
}
