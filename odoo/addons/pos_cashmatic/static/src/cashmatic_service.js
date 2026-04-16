import { POST_REQUESTS } from "@pos_cashmatic/utils/constants";
import { reactive } from "@odoo/owl";

const DEFAULT_PORT = 50301;
export class CashmaticService {
    connect(ip, username, password, forceHttp = false) {
        this.initState();
        this.ip = ip;
        this.username = username;
        this.password = password;
        this.forceHttp = forceHttp;
    }

    initState() {
        this.ip = null;
        this.username = null;
        this.password = null;
        this.token = null;
        this.forceHttp = false;
        this.state = reactive({ amountInserted: 0, amountDispensed: 0 });
    }

    async _sendRequest(operation, params) {
        const protocol = this.forceHttp ? "http:" : window.location.protocol;
        const url = `${protocol}//${this.ip}:${DEFAULT_PORT}${operation}`;
        const response = await fetch(url, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${this.token}`,
            },
            body: JSON.stringify(params),
        });

        if (!response.ok) {
            throw new Error(response.statusText);
        }

        const cashmaticResult = await response.json();
        if (cashmaticResult.code !== 0) {
            throw new Error(cashmaticResult.message);
        }
        return cashmaticResult.data;
    }

    async cancelCurrentPayment() {
        await this.renewOrLogin();
        await this._sendRequest(POST_REQUESTS.cancelPayment, {});
    }
    async sendPaymentRequest(amount) {
        this.state.amountInserted = 0;
        this.state.amountDispensed = 0;
        await this.renewOrLogin();
        await this._sendRequest(POST_REQUESTS.startPayment, {
            amount,
        });
        return await this._cashmaticStatus();
    }

    async _cashmaticStatus() {
        const response = await this._sendRequest(POST_REQUESTS.activeTransaction, {});
        if (response.operation !== "idle") {
            await new Promise((resolve) => setTimeout(resolve, 200));
            this.state.amountInserted = response.inserted;
            this.state.amountDispensed = response.dispensed;
            return await this._cashmaticStatus();
        }
        const lastResponse = await this._sendRequest(POST_REQUESTS.lastTransaction, {});
        return lastResponse.notDispensed;
    }
    async renewOrLogin() {
        try {
            const response = await this._sendRequest(POST_REQUESTS.renewToken, {});
            if (!response?.token) {
                throw new Error("No token");
            }
            this.token = response.token;
        } catch {
            const response = await this._sendRequest(POST_REQUESTS.login, {
                username: this.username,
                password: this.password,
            });
            if (!response?.token) {
                throw new Error("No token");
            }
            this.token = response.token;
        }
    }
}
