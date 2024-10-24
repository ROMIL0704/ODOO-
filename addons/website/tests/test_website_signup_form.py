# Part of Odoo. See LICENSE file for full copyright and licensing details.
from odoo.tests import HttpCase, tagged


@tagged('post_install', '-at_install')
class TestWebsiteAuthSignupCustomFieldFlow(HttpCase):

    def setUp(self):
        super().setUp()
        self.env['res.config.settings'].create({'auth_signup_uninvited': 'b2c'}).execute()

    def test_website_auth_signup_custom_field(self):
        self.start_tour(self.env['website'].get_client_action_url('/web/signup', True), 'website_signup_form_add_custom_field', login='admin')
        self.start_tour(self.env['website'].get_client_action_url('/web/login'), 'website_signup_custom_form_submit', login=None)

        # Verify that custom fields added dynamically to the signup form are not
        # stored as user model fields but are instead logged in the
        # res.partner's chatter:
        # - Text input (field_1) should appear in the log note (message body)
        # - Uploaded file (file_1) should be stored as an attachment linked to
        #   the message
        partner = self.env['res.partner'].search([('name', '=', 'odoo_bot')], limit=1)
        self.assertIn(
            'this_is_the_text_of_field_1',
            ''.join(partner.message_ids.mapped('body')),
        )
        self.assertIn(
            'image.png',
            partner.message_ids.mapped('attachment_ids.name'),
        )
