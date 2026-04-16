import { patch } from "@web/core/utils/patch";
import { useService } from "@web/core/utils/hooks";
import { ActionDialog } from "@web/webclient/actions/action_dialog";


patch(ActionDialog.prototype, {
    setup() {
        super.setup();
        this.orm = useService("orm");

        const originalClose = this.data.close;
        this.data.close = async () => {
            await this.handleDialogClose();
            return originalClose?.call(this.data);
        };
    },

    async handleDialogClose() {
        const { resModel, resId } = this.props.actionProps || {};
        if (resModel === 'nemhandel.registration' && resId) {
            const registration = await this.orm.searchCount(
                resModel,
                [
                    ['id', '=', resId],
                    ['l10n_dk_nemhandel_proxy_state', '!=', 'in_verification']
                ]
            );
            if (registration > 0) {
                await this.cancelPartialRegistration(resModel, resId);
            }
        }
    },

    async cancelPartialRegistration(model, recordId) {
        try {
            await this.orm.call(
                model,
                "button_deregister_nemhandel_participant",
                [[recordId]]
            );
        } catch (error) {
            console.warn("Deregister unsuccessful, reason: ", error);
        }
    }
});
