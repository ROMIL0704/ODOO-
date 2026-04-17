import { setupInteractionWhiteList } from "@web/../tests/public/helpers";

import { describe, expect, press, test } from "@odoo/hoot";
import { animationFrame, clear, click, fill } from "@odoo/hoot-dom";

import { contains, onRpc } from "@web/../tests/web_test_helpers";
import {
    defineWebsiteModels,
    setupWebsiteBuilder,
} from "@website/../tests/builder/website_helpers";

setupInteractionWhiteList(["website.form", "website.post_link"]);
describe.current.tags("interaction_dev");

const signupFormTemplate = `
<section class="s_website_form pt40 pb40 o_signup">
    <div class="container">
        <form action="/web/signup" method="post"
              class="oe_signup_form o_mark_required"
              data-model_name="res.users"
              data-success-mode="redirect"
              data-success-page="/my">
            <div class="s_website_form_rows row">
                ${makeFormField({ type: "char", name: "name", label: "Name", required: true })}
                ${makeFormField({ type: "char", name: "login", label: "Email", required: true })}
                ${makeFormField({
                    type: "password",
                    name: "password",
                    label: "Password",
                    required: true,
                })}
                ${makeFormField({
                    type: "password",
                    name: "confirm_password",
                    label: "Confirm Password",
                    required: true,
                    extraClasses: "s_website_form_custom oe_unremovable",
                })}
                <div class="text-center s_website_form_submit d-grid pt-3">
                    <a role="button" class="btn btn-primary s_website_form_send">Sign up</a>
                </div>
            </div>
        </form>
    </div>
</section>
`;

function makeFormField({ type, name, label, required = false, extraClasses = "" }) {
    return `
    <div class="s_website_form_field col-12 ${
        required ? "s_website_form_model_required" : ""
    } ${extraClasses}" data-type="${type}">
        <label class="s_website_form_label">
            <span class="s_website_form_label_content">${label}</span>${required ? " *" : ""}
        </label>
        <input class="s_website_form_input"
               type="${type === "password" ? "password" : "text"}"
               name="${name}" ${required ? "required" : ""} id="${name}"/>
    </div>`;
}

async function addNewField() {
    await contains("div[data-container-title='Block'] button.btn-success").click();
}

async function changeFieldType(actionValue) {
    await contains("[data-label='Type'] .dropdown-toggle").click();
    await contains(`.o_popover [data-action-value='${actionValue}']`).click();
    await animationFrame();
}

async function fillInput(selector, value) {
    await click(selector);
    await clear();
    await fill(value);
}

const authorizedFieldsMock = {
    zip: { name: "zip", type: "char", string: "Zip" },
    city: { name: "city", type: "char", string: "City" },
    country_id: {
        name: "country_id",
        type: "many2one",
        relation: "res.country",
        string: "Country",
    },
    company_ids: {
        name: "company_ids",
        type: "many2many",
        relation: "res.company",
        string: "Companies",
    },
};

describe("form fields", () => {
    defineWebsiteModels();

    test("add custom fields to signup form via builder options", async () => {
        onRpc("get_authorized_fields", () => authorizedFieldsMock);
        await setupWebsiteBuilder(signupFormTemplate);

        expect(":iframe .s_website_form_field").toHaveCount(4);

        await contains(":iframe input#confirm_password").click();

        const modelFields = [
            { type: "zip", selector: ":iframe [name='zip']" },
            { type: "city", selector: ":iframe [name='city']" },
            { type: "country_id", selector: ":iframe [name='country_id']" },
            { type: "company_ids", selector: ":iframe [name='company_ids']" },
        ];

        for (const { type, selector } of modelFields) {
            await addNewField();
            await changeFieldType(type);
            expect(selector).toHaveCount(1);
        }

        // binary field
        await addNewField();
        await changeFieldType("binary");
        await fillInput("[data-action-id='setLabelText'] input", "file_1");
        await press("Tab");
        expect(":iframe span.s_website_form_label_content:contains('file_1')").toHaveCount(1);

        // custom text field
        await addNewField();
        await fillInput("[data-action-id='setLabelText'] input", "field_1");
        await press("Tab");
        expect(":iframe span.s_website_form_label_content:contains('field_1')").toHaveCount(1);

        expect(":iframe .s_website_form_field").toHaveCount(10);
    });
});
