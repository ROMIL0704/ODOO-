import { registry } from "@web/core/registry";
import { browser } from "@web/core/browser/browser";
import { Interaction } from "@web/public/interaction";

export class Whatsapp extends Interaction {
    static selector = ".s_whatsapp";
    dynamicContent = {
        ".wa-fab": { "t-on-click": this.toggleChat },
        ".wa-send": { "t-on-click": this.sendMessage },
        ".wa-cta-btn": { "t-on-click": this.sendMessage },
        ".wa-close-btn": { "t-on-click": this.toggleChat },
        ".wa-user-message": {
            "t-on-keydown": this.onKeydownMessage,
            "t-on-input": this.autoGrow,
        },
    };

    start() {
        this.chatbox = this.el.querySelector(".chatbox");
        // If no WhatsApp number is configured, we set the company phone number
        // as default WhatsApp number.
        const rawNumber = this.el.dataset.whatsappNumber || "";
        this.companyNumber = rawNumber.replace(/[^\d]/g, "");
        const hasNumber = !!this.companyNumber;
        const warningEl = this.chatbox.querySelector(".wa-warning");
        const userInputEl = this.chatbox.querySelector(".wa-user-input");
        // Show warning if no WhatsApp number is configured
        warningEl?.classList.toggle("d-none", hasNumber);
        userInputEl?.classList.toggle("d-none", !hasNumber);
        this.setupLazyChatbox();
    }

    setupLazyChatbox() {
        this.chatboxTemplateEl = this.chatbox.cloneNode(true);
        // Ensure chatbox is restored if interaction is destroyed/reinitialized
        this.registerCleanup(() => {
            if (!this.el.querySelector(".chatbox")) {
                this.el.append(this.chatboxTemplateEl.cloneNode(true));
            }
        });
        // Remove chatbox from DOM to enable lazy rendering
        this.chatbox.remove();
        this.chatbox = null;
    }

    toggleChat() {
        // If chatbox is not mounted, create and append it
        if (!this.chatbox && this.chatboxTemplateEl) {
            this.chatbox = this.chatboxTemplateEl.cloneNode(true);
            this.el.append(this.chatbox);
            this.chatbox.classList.remove("d-none");
            return;
        }
        // Otherwise, remove it (toggle behavior)
        this.chatbox.remove();
        this.chatbox = null;
    }

    sendMessage() {
        const inputEl = this.chatbox.querySelector(".wa-user-message");
        const messageText = inputEl.value.trim() || "";
        const whatsappUrl = `https://wa.me/${this.companyNumber}?text=${encodeURIComponent(
            messageText
        )}`;
        browser.open(whatsappUrl, "_blank");
    }

    onKeydownMessage(ev) {
        if (ev.key === "Enter" && !ev.shiftKey) {
            ev.preventDefault();
            this.sendMessage();
        }
    }

    autoGrow(ev) {
        const textAreaEl = ev.target;
        textAreaEl.style.height = "auto";
        textAreaEl.style.height = `${textAreaEl.scrollHeight}px`;
    }
}

registry.category("public.interactions").add("website.whatsapp", Whatsapp);
