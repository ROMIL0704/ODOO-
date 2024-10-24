import {
    clickOnSave,
    registerWebsitePreviewTour,
    changeOptionInPopover,
} from "@website/js/tours/tour_utils";

function addNewField() {
    return [
        {
            content: "Click the 'Field' button to add a new field",
            trigger: "div[data-container-title='Field'] button.btn-success",
            run: "click",
        },
        {
            content: "Select the 'Field' option from the dropdown",
            trigger: ".o_popover .o-dropdown-item:contains('Field')",
            run: "click",
        },
        {
            content: "Select the newly added field to configure it",
            trigger:
                ":iframe .s_website_form_field:has(.s_website_form_label_content:contains('Custom Text'))",
            run: "click",
        },
        {
            content: "Wait until the new field type options are displayed",
            trigger: "[data-label='Type'] button:contains('text')",
        },
    ];
}

function fillInputField(selector, value) {
    return [
        {
            content: `Fill the input field with the value ${value}`,
            trigger: `${selector}`,
            run: `edit ${value}`,
        },
    ];
}
function checkFieldValue(value) {
    return [
        {
            content: `Verify that the field is correctly set to '${value}'`,
            trigger: `input[value='${value}']`,
        },
    ];
}

registerWebsitePreviewTour(
    "website_signup_form_add_custom_field",
    {
        edition: true,
    },
    () => [
        {
            content: "Select the 'Confirm Password' field to continue",
            trigger: ":iframe input#confirm_password",
            run: "click",
        },
        ...addNewField(),
        ...changeOptionInPopover("Field", "Type", "[data-action-value='zip']"),
        ...addNewField(),
        ...changeOptionInPopover("Field", "Type", "[data-action-value='city']"),
        ...addNewField(),
        ...changeOptionInPopover("Field", "Type", "[data-action-value='country_id']"),
        ...addNewField(),
        ...changeOptionInPopover("Field", "Type", "[data-action-value='company_ids']"),
        ...addNewField(),
        ...changeOptionInPopover("Field", "Type", "[data-action-value='binary']"),
        {
            content: "Set the label of the new field to file_1",
            trigger: "[data-action-id='setLabelText'] input",
            run: "edit file_1",
        },
        ...addNewField(),
        {
            content: "Set the label of the new field to 'field_1'",
            trigger: "[data-action-id='setLabelText'] input",
            run: "edit field_1",
        },
        ...clickOnSave(),
    ]
);

registerWebsitePreviewTour("website_signup_custom_form_submit", {}, () => [
    {
        content: "Click the 'Don't have an account?' link",
        trigger: ".oe_login_buttons a:contains('Don't have an account?')",
        expectUnloadPage: true,
        run: "click",
    },
    {
        content: "Verify that the signup form is displayed",
        trigger: ".o_signup",
    },
    ...fillInputField("input#login", "odoo@odoo.com"),
    ...fillInputField("input#name", "odoo_bot"),
    ...fillInputField("input#password", "123456789"),
    ...fillInputField("input#confirm_password", "123456789"),
    ...fillInputField("input[name='zip']", "380006"),
    ...fillInputField("input[name='city']", "Gandhinagar"),
    {
        content: "Select 'India' from the country dropdown",
        trigger: "select[name='country_id']",
        run: "select option:contains('India')",
    },
    {
        content: "Select a company from the company field",
        trigger: "[data-name='company_ids'] input",
        run: "click",
    },
    {
        content: "Upload a file into the custom file field",
        trigger: "input[name='file_1']",
        async run({ inputFiles }) {
            const file = new File(
                [
                    await (
                        await fetch(
                            "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIW2P4v5ThPwAG7wKklwQ/bwAAAABJRU5ErkJggg=="
                        )
                    ).blob(),
                ],
                "image.png",
                { type: "image/png" }
            );
            await inputFiles("input[name='file_1']", [file]);
        },
    },
    ...fillInputField("input[name='field_1']", "this_is_the_text_of_field_1"),
    {
        content: "Submit the signup form to create the user account",
        trigger: ".s_website_form_send",
        expectUnloadPage: true,
        run: "click",
    },
    {
        content: "Navigate to the 'Edit Information' section",
        trigger: "a[href='/my/account']",
        expectUnloadPage: true,
        run: "click",
    },
    ...checkFieldValue("odoo_bot"),
    ...checkFieldValue("odoo@odoo.com"),
    ...checkFieldValue("380006"),
    ...checkFieldValue("Gandhinagar"),
]);
