from datetime import datetime

from odoo import api, fields, models


class L10nPlAccountPayment(models.Model):
    _inherit = 'account.payment'

    l10n_pl_verification_id = fields.Many2one(
        string='PL Bank Verification',
        comodel_name='l10n_pl.bank.account.verification',
        readonly=True,
    )
    l10n_pl_verification_status = fields.Selection(related='l10n_pl_verification_id.verification_status')
    l10n_pl_verification_timestamp = fields.Datetime(related='l10n_pl_verification_id.verification_timestamp')
    l10n_pl_verification_request_id = fields.Char(related='l10n_pl_verification_id.verification_request_id')
    l10n_pl_verification_fail_reason = fields.Selection(related='l10n_pl_verification_id.verification_fail_reason')

    def action_post(self):
        # EXTENDS account.payment
        super().action_post()
        if self.company_id.country_code != 'PL':
            return

        partner_banks_to_check = self.env['res.partner.bank']
        date = datetime.now().date()
        for pay in self:
            partner = pay.partner_id
            if not partner or not self._payment_need_check(partner, pay.payment_type, [pay.amount], pay.currency_id):
                continue

            partner_bank = pay.partner_bank_id or (partner.bank_ids[0] if partner.bank_ids else self.env['res.partner.bank'])
            if not partner_bank:
                continue  # Should we create an incomplete_partner failed verification ?

            partner_banks_to_check |= partner_bank

        verifications = self.env['l10n_pl.bank.account.verification']._l10n_pl_get_verification(partner_banks_to_check, date)

        for pay in self:
            partner = pay.partner_id
            if not partner:
                continue

            partner_bank = pay.partner_bank_id or (partner.bank_ids[0] if partner.bank_ids else self.env['res.partner.bank'])
            if partner_bank:
                pay.l10n_pl_verification_id = verifications.filtered(lambda verif: verif.partner_bank_id == partner_bank).id

    @api.model
    def _payment_need_check(self, partner, payment_type, amounts, currency):
        """
        :param amounts: list of amounts in case values are coming from a batch
        """
        pln = self.env.ref('base.PLN', raise_if_not_found=False)

        return (
            partner.country_code == 'PL'
            and payment_type == 'outbound'
            and currency == pln
            and any(pln.compare_amounts(amount, 15000) >= 0 for amount in amounts)
        )
