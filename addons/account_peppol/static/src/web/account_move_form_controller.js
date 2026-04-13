import { patch } from "@web/core/utils/patch";
import { _t } from "@web/core/l10n/translation";
import { useService } from "@web/core/utils/hooks";
import { ConfirmationDialog } from "@web/core/confirmation_dialog/confirmation_dialog";
import { AccountMoveFormController } from "@account/components/account_move_form/account_move_form";

patch(AccountMoveFormController.prototype, {
    setup() {
        super.setup();
        this.notification = useService("notification");
    },
    async deleteRecord() {
        const model = this.model.root.resModel;

        if (model === 'account.move') {
            const record = this.model.root.data;

            if (record.peppol_message_uuid) {
                this.dialogService.add(ConfirmationDialog, {
                    title: _t("Peppol Documents: Cannot Delete Invoice"),
                    body: _t(
                        "Documents send/received via Peppol cannot be deleted.\n\n" +
                        "Would you like to cancel this document instead?"
                    ),
                    confirm: async () => {
                        await this.model.orm.call(
                            'account.move',
                            'button_cancel',
                            [[record.id]]
                        );
                        this.notification.add(
                            _t("Document cancelled successfully"),
                            { type: 'success' }
                        );
                        await this.model.root.load();
                        this.model.notify();
                    },
                    cancel: () => { },
                    confirmLabel: _t("Yes, Cancel It"),
                    cancelLabel: _t("No, Keep It!"),
                });

                return;
            }
        }
        return super.deleteRecord(...arguments);
    }
});
