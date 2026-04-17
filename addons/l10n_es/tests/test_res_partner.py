from odoo.tests import TransactionCase, tagged


@tagged("post_install_l10n", "post_install", "-at_install")
class TestL10nEs(TransactionCase):

    def setUp(self):
        super().setUp()

    def test_child_partner_has_no_vat(self):
        Partner = self.env["res.partner"]
        p1, p2 = Partner.create(
            [
                {"name": "parent1", "vat": "A1234567Y"},
                {"name": "parent2", "vat": "A1235567Y", "country_code": "ES"},
            ]
        )
        c1, c2 = Partner.create(
            [
                {"name": "child1", "parent_id": p1.id},
                {"name": "child2", "parent_id": p2.id},
            ]
        )

        self.assertFalse(c1.vat, "child partner should not have parent's vat")
        self.assertFalse(c2.vat, "child partner should not have parent's vat")
