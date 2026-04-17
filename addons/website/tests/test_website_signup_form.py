# Part of Odoo. See LICENSE file for full copyright and licensing details.

import logging
from odoo.tests import HttpCase, tagged

_logger = logging.getLogger(__name__)


@tagged('post_install', '-at_install')
class TestWebsiteAuthSignupCustomFieldFlow(HttpCase):

    def setUp(self):
        super().setUp()
        # enable public signup (correct way for your version)
        self.env['res.config.settings'].create({
            'auth_signup_uninvited': 'b2c'
        }).execute()

    def test_website_auth_signup_custom_field(self):
        # enable website form access + whitelist fields
        self.env.ref('base.model_res_users').website_form_access = True
        self.env['ir.model.fields'].formbuilder_whitelist(
            'res.users', ['zip', 'city', 'country_id']
        )

        # clean state
        self.env['res.users'].sudo().search([
            ('login', '=', 'odoo@odoo.com')
        ]).unlink()

        # NOTE: no logout needed (HttpCase already public)

        # perform signup POST
        response = self.url_open('/web/signup', data={
            'name': 'odoo_bot',
            'login': 'odoo@odoo.com',
            'password': '123456789',
            'confirm_password': '123456789',
            'zip': '380006',
            'city': 'Gandhinagar',
            'country_id': '105',
            'field_1': 'this_is_the_text_of_field_1',
            'csrf_token': self.csrf_token(),
        }, files=[
            ('file_1[0][0]', ('image.png', b'fake_file_content', 'image/png')),
        ])

        _logger.info("Signup response status: %s", response.status_code)

        # --- check user creation ---
        user = self.env['res.users'].search(
            [('login', '=', 'odoo@odoo.com')], limit=1
        )
        _logger.info("Created user: %s", user)

        self.assertTrue(user, "User should be created")

        partner = user.partner_id
        _logger.info("Linked partner: %s", partner)

        self.assertTrue(partner, "Partner should be linked to user")

        # --- check stored values ---
        _logger.info(
            "Partner values → zip: %s, city: %s, country_id: %s",
            partner.zip, partner.city, partner.country_id.id
        )

        self.assertEqual(partner.zip, '380006')
        self.assertEqual(partner.city, 'Gandhinagar')
        self.assertEqual(partner.country_id.id, 105)

        # --- check chatter (custom field) ---
        messages = partner.message_ids.mapped('body')
        _logger.info("Chatter messages: %s", messages)

        self.assertIn(
            'this_is_the_text_of_field_1',
            ''.join(messages),
        )

        # --- check attachments ---
        attachments = partner.message_ids.mapped('attachment_ids.name')
        _logger.info("Attachments: %s", attachments)

        self.assertIn('image.png', attachments)
