import { setupInteractionWhiteList, startInteractions } from "@web/../tests/public/helpers";

import { describe, expect, press, test } from "@odoo/hoot";
import { animationFrame, clear, click, fill, select, setInputFiles } from "@odoo/hoot-dom";
import { advanceTime } from "@odoo/hoot-mock";

import { contains, onRpc } from "@web/../tests/web_test_helpers";
import {
    defineWebsiteModels,
    setupWebsiteBuilder,
} from "@website/../tests/builder/website_helpers";

setupInteractionWhiteList(["website.form", "website.post_link"]);
describe.current.tags("interaction_dev");

// Basic signup form with only required fields.
// Custom fields are added via builder options.
const signupFormTemplate = `
    <section class="s_website_form pt40 pb40 o_signup" data-vcss="001" data-snippet="s_website_form" data-name="Form">
        <div class="container">
            <form action="/web/signup" method="post" enctype="multipart/form-data"
                  class="oe_signup_form o_mark_required" data-mark="*"
                  data-model_name="res.users" data-success-mode="redirect"
                  data-success-page="/my" data-custom-url-submit="true">
                <div class="s_website_form_rows row s_col_no_bgcolor">
                    ${makeFormField({ type: "char", name: "name", label: "Name", required: true })}
                    ${makeFormField({
                        type: "char",
                        name: "login",
                        label: "Email",
                        required: true,
                    })}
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
                        <span id="s_website_form_result"/>
                    </div>
                </div>
            </form>
        </div>
    </section>
`;

// Generates a standard form field HTML string.
function makeFormField({ type, name, label, required = false, extraClasses = "" }) {
    const inputType = type === "password" ? "password" : "text";
    const requiredAttr = required ? 'required=""' : "";
    const requiredMark = required ? '<span class="s_website_form_mark"> *</span>' : "";
    const modelRequired = required ? " s_website_form_model_required" : "";
    const extra = extraClasses ? ` ${extraClasses}` : "";
    return /* html */ `
        <div data-name="Field" class="s_website_form_field mb-3 col-12${modelRequired}${extra}" data-type="${type}">
            <div class="row s_col_no_resize s_col_no_bgcolor">
                <label class="col-form-label col-sm-auto s_website_form_label" for="${name}">
                    <span class="s_website_form_label_content">${label}</span>
                    ${requiredMark}
                </label>
                <div class="col-sm">
                    <input class="form-control s_website_form_input" type="${inputType}" name="${name}" ${requiredAttr} id="${name}"/>
                </div>
            </div>
        </div>`;
}

// Builds the full signup form by injecting custom fields before the submit
// button. Represents the saved result after fields are added via builder.
function buildSignupFormWithCustomFields() {
    const customFields = /* html */ `
        <div data-name="Field" class="s_website_form_field mb-3 col-12 s_website_form_custom" data-type="char">
            <div class="row s_col_no_resize s_col_no_bgcolor">
                <label class="col-form-label col-sm-auto s_website_form_label" for="zip">
                    <span class="s_website_form_label_content">Zip</span>
                </label>
                <div class="col-sm">
                    <input class="form-control s_website_form_input" type="text" name="zip" id="zip"/>
                </div>
            </div>
        </div>
        <div data-name="Field" class="s_website_form_field mb-3 col-12 s_website_form_custom" data-type="char">
            <div class="row s_col_no_resize s_col_no_bgcolor">
                <label class="col-form-label col-sm-auto s_website_form_label" for="city">
                    <span class="s_website_form_label_content">City</span>
                </label>
                <div class="col-sm">
                    <input class="form-control s_website_form_input" type="text" name="city" id="city"/>
                </div>
            </div>
        </div>
        <div data-name="Field" class="s_website_form_field mb-3 col-12" data-type="many2one">
            <div class="row s_col_no_resize s_col_no_bgcolor">
                <label class="col-form-label col-sm-auto s_website_form_label" for="country_id">
                    <span class="s_website_form_label_content">Country</span>
                </label>
                <div class="col-sm">
                    <select class="form-select s_website_form_input" name="country_id" id="country_id">
                        <option value="">Country...</option>
                        <option value="105">India</option>
                        <option value="23">Belgium</option>
                    </select>
                </div>
            </div>
        </div>
        <div data-name="Field" class="s_website_form_field mb-3 col-12 s_website_form_custom" data-type="one2many">
            <div class="row s_col_no_resize s_col_no_bgcolor">
                <label class="col-form-label col-sm-auto s_website_form_label" for="company_ids">
                    <span class="s_website_form_label_content">Companies</span>
                </label>
                <div class="col-sm">
                    <div class="s_website_form_multiple" data-name="company_ids" data-display="horizontal">
                        <div class="checkbox col-12">
                            <div class="form-check">
                                <input type="checkbox" class="s_website_form_input form-check-input" id="company_ids_0" name="company_ids" value="My Company"/>
                                <label class="form-check-label s_website_form_check_label" for="company_ids_0">My Company</label>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </div>
        <div data-name="Field" class="s_website_form_field mb-3 col-12 s_website_form_custom" data-type="binary">
            <div class="row s_col_no_resize s_col_no_bgcolor">
                <label class="col-form-label col-sm-auto s_website_form_label" for="file_1">
                    <span class="s_website_form_label_content">file_1</span>
                </label>
                <div class="col-sm">
                    <input class="form-control s_website_form_input" type="file" name="file_1" id="file_1"/>
                </div>
            </div>
        </div>
        <div data-name="Field" class="s_website_form_field mb-3 col-12 s_website_form_custom" data-type="char">
            <div class="row s_col_no_resize s_col_no_bgcolor">
                <label class="col-form-label col-sm-auto s_website_form_label" for="field_1">
                    <span class="s_website_form_label_content">field_1</span>
                </label>
                <div class="col-sm">
                    <input class="form-control s_website_form_input" type="text" name="field_1" id="field_1"/>
                </div>
            </div>
        </div>
        <input type="hidden" name="csrf_token" value="fake_csrf"/>`;

    return `<div id="wrapwrap">${signupFormTemplate.replace(
        '<div class="text-center s_website_form_submit',
        `${customFields}\n<div class="text-center s_website_form_submit`
    )}</div>`;
}

async function addNewField() {
    await contains("div[data-container-title='Form'] button.btn-success").click();
}

async function changeFieldType(actionValue) {
    await contains("[data-container-title='Field'] [data-label='Type'] .dropdown-toggle").click();
    await contains(`.o_popover [data-action-value='${actionValue}']`).click();
    await animationFrame();
}

// Fills an input: click, clear, then type value.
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

        // Start with only 4 basic fields
        expect(":iframe .s_website_form_field").toHaveCount(4);

        // Activate form options via Confirm Password field
        await contains(":iframe input#confirm_password").click();

        // Add model-mapped fields and verify each input appears
        const modelFields = [
            { type: "zip", selector: ":iframe .s_website_form_input[name='zip']" },
            { type: "city", selector: ":iframe .s_website_form_input[name='city']" },
            { type: "country_id", selector: ":iframe .s_website_form_input[name='country_id']" },
            { type: "company_ids", selector: ":iframe [name='company_ids']" },
        ];
        for (const { type, selector } of modelFields) {
            await addNewField();
            await changeFieldType(type);
            expect(selector).toHaveCount(1);
        }

        // Add a Binary (file) field with a custom label
        await addNewField();
        await changeFieldType("binary");
        await contains("[data-action-id='setLabelText'] input").edit("file_1");
        await press("Tab");
        expect(":iframe span.s_website_form_label_content:contains('file_1')").toHaveCount(1);

        // Add a custom text field with a custom label
        await addNewField();
        await contains("[data-action-id='setLabelText'] input").edit("field_1");
        await press("Tab");
        expect(":iframe span.s_website_form_label_content:contains('field_1')").toHaveCount(1);

        // 4 basic + 6 custom = 10 total fields
        expect(":iframe .s_website_form_field").toHaveCount(10);
    });
});

test("signup form submits all fields with correct values", async () => {
    await startInteractions(buildSignupFormWithCustomFields());

    // Fill required fields (clear first since data-fill-with may pre-populate some)
    await fillInput("input[name='name']", "odoo_bot");
    await fillInput("input[name='login']", "odoo@odoo.com");
    await click("input[name='password']");
    await fill("123456789");
    await click("input[name='confirm_password']");
    await fill("123456789");

    // Fill custom fields
    await click("input[name='zip']");
    await fill("380006");
    await click("input[name='city']");
    await fill("Gandhinagar");

    // Select country
    await click("select[name='country_id']");
    await select("105");

    // Select company checkbox
    await click("input#company_ids_0");

    // Upload a file
    await click("input[name='file_1']");
    await setInputFiles([new File(["fake_file_content"], "image.png", { type: "image/png" })]);

    // Fill custom text field
    await click("input[name='field_1']");
    await fill("this_is_the_text_of_field_1");

    // Wait for debounce
    await advanceTime(400);

    // Expected form data: [fieldName, expectedValue]
    const expectedFormData = [
        ["name", "odoo_bot"],
        ["login", "odoo@odoo.com"],
        ["password", "123456789"],
        ["confirm_password", "123456789"],
        ["zip", "380006"],
        ["city", "Gandhinagar"],
        ["country_id", "105"],
        ["company_ids", "My Company"],
        ["field_1", "this_is_the_text_of_field_1"],
    ];

    const rpcDone = Promise.withResolvers();
    onRpc("/web/signup", async (request) => {
        const formData = await request.formData();

        for (const [field, expected] of expectedFormData) {
            expect(formData.get(field)).toBe(expected);
            expect.step(field);
        }

        // File inputs are indexed as name[i][j]
        // by the form interaction.
        expect(formData.get("file_1[0][0]")).toBeInstanceOf(File);
        expect.step("file_1");

        rpcDone.resolve();
        return { id: 1 };
    });

    await click("a.s_website_form_send");
    await rpcDone.promise;

    expect.verifySteps([
        "name",
        "login",
        "password",
        "confirm_password",
        "zip",
        "city",
        "country_id",
        "company_ids",
        "field_1",
        // file_1 uses a different assertion (File)
        "file_1",
    ]);
});
