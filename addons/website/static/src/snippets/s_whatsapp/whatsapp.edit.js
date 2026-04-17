import { registry } from "@web/core/registry";
import { Whatsapp } from "./whatsapp.js";

export const WhatsappEdit = (I) =>
    class extends I {
        // We do not want lazy loading of the chatbox in edit mode
        setupLazyChatbox() {}
        // In edit mode, we don't want redirection when clicking the send
        // as it would be disruptive for the user who is trying to edit snippet.
        sendMessage() {}

        onKeydownMessage(ev) {
            ev.preventDefault();
        }

        toggleChat() {
            this.chatbox.classList.toggle("d-none");
        }
    };

registry.category("public.interactions.edit").add("website.whatsapp", {
    Interaction: Whatsapp,
    mixin: WhatsappEdit,
});
