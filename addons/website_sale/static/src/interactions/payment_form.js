import { _t } from "@web/core/l10n/translation";
import { patch } from '@web/core/utils/patch';
import { url } from "@web/core/utils/urls";

import { PaymentForm } from '@payment/interactions/payment_form';

patch(PaymentForm.prototype, {

    /**
     * @override
     */
    setup() {
        super.setup();
        const submitButtons = document.querySelectorAll('button[name="o_payment_submit_button"]');
        const boundSubmitForm = this.submitForm.bind(this);
        // Create an event listener for the payment submit buttons located outside the payment form.
        submitButtons.forEach(submitButton => {
            //Buttons that are inside the payment form are ignored as they are already handled by
            // the payment form.
            if (!this.el.contains(submitButton)) { // The button is outside the payment form.
                submitButton.addEventListener('click', boundSubmitForm);
                this.registerCleanup(
                    () => submitButton.removeEventListener('click', boundSubmitForm)
                );
            }
        });
        // Display the payment error message if present in the URL.
        const params = new URLSearchParams(window.location.search);
        const errorMessage = params.get("payment_error_message");
        if (errorMessage) {
            // Clean the URL from the error message.
            params.delete("payment_error_message")
            history.replaceState(  // Avoid redirecting.
                null, "", url(window.location.pathname, Object.fromEntries(params))
            );
            if (errorMessage !== "canceled") {
                this._displayErrorDialog(
                    _t("Payment processing failed"), errorMessage
                );
            } else {
                this.services.notification.add(
                    _t("Payment was not successful, please try again."),
                    { type: "danger", sticky: true }
                );
            }
        }
    },
});
