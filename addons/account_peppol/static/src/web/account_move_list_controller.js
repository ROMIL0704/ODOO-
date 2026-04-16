import { patch } from "@web/core/utils/patch";
import { _t } from "@web/core/l10n/translation";
import { useService } from "@web/core/utils/hooks";
import { ConfirmationDialog } from "@web/core/confirmation_dialog/confirmation_dialog";
import { AccountMoveListController } from "@account/views/account_move_list/account_move_list_controller";

patch(AccountMoveListController.prototype, {
    setup() {
        super.setup();
        this.notification = useService("notification");
    },
    async onDeleteSelectedRecords() {
        const model = this.model.root.resModel;

        if (model === 'account.move') {
            const selectedRecords = this.model.root.selection;
            const selectedIds = selectedRecords.map(rec => rec.resId);

            // we don't have peppol_message_uuid on the view... we need to request it
            const recordsData = await this.model.orm.read(
                'account.move',
                selectedIds,
                ['peppol_message_uuid', 'name', 'display_name', 'state']
            );

            const peppolRecords = recordsData.filter(rec => rec.peppol_message_uuid);

            if (peppolRecords.length > 0) {
                const peppolIds = peppolRecords.map(rec => rec.id);
                const peppolNames = peppolRecords.map(rec => rec.name || rec.display_name).join('\n• ');
                const regularIds = selectedIds.filter(id => !peppolIds.includes(id));

                let message = _t(
                    "The following %s document(s) were sent/received via Peppol and will be CANCELLED instead of deleted:\n\n• %s",
                    peppolRecords.length,
                    peppolNames
                );

                if (regularIds.length > 0) {
                    message += _t(
                        "\n\nThe remaining %s document(s) will be deleted normally.",
                        regularIds.length
                    );
                }

                message += _t("\n\nDo you want to proceed?");

                this.dialogService.add(ConfirmationDialog, {
                    title: _t("Peppol Documents Will Be Cancelled"),
                    body: message,
                    confirm: async () => {

                        const postedPeppolIds = peppolRecords
                            .filter(rec => rec.state === 'posted')
                            .map(rec => rec.id);

                        if (regularIds.length > 0) {
                            await this.model.orm.unlink(
                                'account.move',
                                regularIds
                            );
                        }

                        if (postedPeppolIds.length > 0) {
                            await this.model.orm.call(
                                'account.move',
                                'button_draft',
                                [postedPeppolIds]
                            );
                        }

                        if (peppolIds.length > 0) {
                            await this.model.orm.call(
                                'account.move',
                                'button_cancel',
                                [peppolIds]
                            );
                        }

                        this.notification.add(
                            _t(
                                "%(peppol_count)s Peppol document(s) cancelled, %(deleted_count)s document(s) deleted",
                                {
                                    peppol_count: peppolRecords.length,
                                    deleted_count: regularIds.length,
                                }
                            ),
                            { type: 'success' }
                        );

                        await this.model.root.load();
                        this.model.notify();

                    },
                    cancel: () => { },
                    confirmLabel: _t("Yes, Proceed"),
                    cancelLabel: _t("Cancel"),
                });
                return;
            }
        }
        return super.onDeleteSelectedRecords(...arguments);
    }
});
