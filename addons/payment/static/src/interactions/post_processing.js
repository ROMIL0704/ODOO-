import { rpc } from "@web/core/network/rpc";
import { registry } from "@web/core/registry";
import { Interaction } from "@web/public/interaction";

export class PaymentPostProcessing extends Interaction {
    static selector = "div[name='o_payment_status']";

    start() {
        // Create a bus listener to trigger post processing
        this.notificationType = "payment.notify_transaction_processed";
        this.notificationChannel = this.el.dataset.notificationChannel;
        this.busService = this.services.bus_service;
        this.busService.addChannel(this.notificationChannel);
        this.triggerPostProcessingBind = this.triggerPostProcessing.bind(this);
        this.busService.subscribe(this.notificationType, this.triggerPostProcessingBind);

        // TODO ANV: temp location for this initial processing call
        rpc("/payment/process");

        // Call the postprocessing rpc in case the notification was received before creating the
        // channel.
        rpc("/payment/post_process", { csrf_token: odoo.csrf_token })
            .then((postProcessingData) => {
                const { state, landing_route } = postProcessingData;
                const finalStates = new Set(['authorized', 'done', 'cancel', 'error']);
                if (finalStates.has(state))
                    window.location = landing_route;
            }).catch((error) => {
                // If error is a ValidationError, it is most likely a concurrency error because
                // we call the same rpc that trigger post processing twice in a row, the
                // ValidationError is ignored and we throw the other errors otherwise.
                if (error.exceptionName !== "odoo.exceptions.ValidationError") {
                    throw error;
                }
            });

        // Redirect automatically after 5 seconds
        // this.redirectTimeout = this.waitForTimeout(() => {
        //     const landingRoute = this.el.dataset.landingRoute;
        //     if (landingRoute) {
        //         window.location = landingRoute;
        //     }
        // }, 5000);  // TODO ANV uncomment

        // Make sure bus listener is disposed properly when interaction is destroyed
        this.registerCleanup(() => {
            this.busService.unsubscribe(this.notificationType, this.triggerPostProcessingBind);
            this.busService.deleteChannel(this.notificationChannel);
        });
    }

    triggerPostProcessing() {
        clearTimeout(this.redirectTimeout);
        rpc("/payment/post_process", { csrf_token: odoo.csrf_token })
            .then((postProcessingData) => {
                window.location = postProcessingData.landing_route;
            }).catch((error) => {
                // If error is a ValidationError, it is most likely a concurrency error because
                // we call the same rpc that trigger post processing twice in a row, the
                // ValidationError is ignored and we throw the other errors otherwise.
                if (error.exceptionName !== "odoo.exceptions.ValidationError") {
                    throw error;
                }
            });
    }
}

registry
    .category("public.interactions")
    .add("payment.payment_post_processing", PaymentPostProcessing);
