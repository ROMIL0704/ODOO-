import json
import requests

from datetime import datetime

from odoo import api, fields, models
from odoo.exceptions import ValidationError
from odoo.tools import SQL
from odoo.tools.urls import urljoin


class PlNipError(Exception):
    pass


class BankAccountVerification(models.Model):
    _name = 'l10n_pl.bank.account.verification'

    verification_status = fields.Selection(
        selection=[
            ('valid', 'Valid'),
            ('invalid', 'Invalid'),  # Bank account not referenced (in gov files) for partner's vat number
            ('failed', 'Verification Failed'),  # Missing datas inside odoo or unknown error while calling gov api
        ],
        string="Verification Status",
        readonly=True,
        required=True,
    )
    verification_timestamp = fields.Datetime("Verification Timestamp", readonly=True)
    # Technical field to ease search
    verification_date = fields.Date(
        compute='_compute_verification_date',
        compute_sql='_compute_sql_verification_date',
        compute_sudo=True,
    )
    verification_request_id = fields.Char("Correlation ID", readonly=True)
    verification_fail_reason = fields.Selection(
        selection=[
            ('incomplete_partner', 'Partner has no VAT'),
            ('not_found_partner', 'Partner VAT not found in Government files'),
            ('unknown', 'An error occurred during check with Government API'),
        ],
        string="Verification Failure Reason",
        readonly=True,
    )
    partner_bank_id = fields.Many2one('res.partner.bank', readonly=True, string="Bank Account")
    # We need to store the bank account number itself to prevent changes on the res.partner.bank record
    # Still we keep the Many2one to ease search ?
    partner_bank_account_number = fields.Char(
        compute='_compute_partner_bank_account_number',
        readonly=True,
        store=True,
    )
    partner_id = fields.Many2one('res.partner', readonly=True, string="Partner")
    # We need to store the partner VAT itself to prevent changes on the res.partner record
    # Still we keep the Many2one to ease search ?
    partner_vat = fields.Char(
        compute='_compute_partner_vat',
        readonly=True,
        store=True,
    )

    @api.depends('verification_timestamp')
    def _compute_verification_date(self):
        for verification in self:
            verification.verification_date = verification.verification_timestamp.date()

    def _compute_sql_verification_date(self, table):
        return SQL("CAST(%(date)s AS DATE)", date=table.verification_timestamp)

    @api.depends('partner_bank_id')
    def _compute_partner_bank_account_number(self):
        for verification in self:
            # Only write at creation, to prevent account number changes
            if not verification.partner_bank_account_number:
                verification.partner_bank_account_number = verification.partner_bank_id.sanitized_account_number

    @api.depends('partner_id')
    def _compute_partner_vat(self):
        for verification in self:
            # Only write at creation, to prevent VAT changes
            if not verification.partner_vat:
                verification.partner_vat = verification.partner_id.vat

    def _l10n_pl_get_verification(self, partner_banks, date):
        """
        Returns a recordset of l10n_pl.bank.account.verification for all res.partner.bank in param
        """
        verifications = self.search([
            ('partner_bank_id', 'in', partner_banks.ids),
            ('partner_bank_account_number', 'in', partner_banks.mapped('sanitized_account_number')),
            ('partner_vat', 'in', partner_banks.partner_id.mapped('vat')),
            ('verification_date', '=', date),
        ])

        partner_banks_to_check = self.env['res.partner.bank']
        create_vals = []

        for partner_bank in partner_banks:
            if self.env['res.partner']._is_vat_void(partner_bank.partner_id.vat):
                create_vals += self._get_creation_vals('failed', partner_banks=partner_bank, fail_reason='incomplete_partner')
                continue

            if not partner_bank in verifications.partner_bank_id or verifications.filtered(lambda verif: verif.partner_bank_id == partner_bank).verification_status == 'failed':
                partner_banks_to_check |= partner_bank

        if not partner_banks_to_check:
            return verifications

        # Create endpoints to call, API supports 30 vat numbers per request
        endpoints = {}  # {endpoint: recordset(res.partner)}
        if len(partner_banks_to_check) == 1:
            partner = partner_banks_to_check.partner_id
            sanitized_vat = partner.vat.removeprefix('pl').removeprefix('PL')
            endpoints[f'/search/nip/{sanitized_vat}'] = partner
        else:
            partners_to_check = partner_banks_to_check.mapped('partner_id')
            for i in range(int(len(partners_to_check) / 30) + 1):
                partners = partners_to_check[i * 30: i * 30 + 30]
                sanitized_vats = ",".join(partners.mapped(lambda partner: partner.vat.removeprefix('pl').removeprefix('PL')))
                endpoints[f'/search/nips/{sanitized_vats}'] = partners

        # Call API for every endpoint
        for endpoint, partners in endpoints.items():
            try:
                response = self._make_request(endpoint, params={'date': date})
                response_content = self._handle_response(response)
            except PlNipError:
                create_vals += self._get_creation_vals('failed', partner_banks=partners.bank_ids, fail_reason='not_found_partner')
                continue
            except ValidationError:
                create_vals += self._get_creation_vals('failed', partner_banks=partners.bank_ids, fail_reason='unknown')
                continue

            try:
                datas = json.loads(response_content)['result']
                request_id = datas['requestId']
                timestamp = datetime.strptime(datas['requestDateTime'], "%d-%m-%Y %H:%M:%S")

                for entry in datas.get('entries', [datas]):
                    identifier = entry.get('identifier')
                    if entry.get('error'):
                        partner = self._get_partner_from_identifier(identifier)
                        create_vals += self._get_creation_vals('failed', partner_banks=partner.bank_ids, fail_reason='not_found_partner')
                        continue

                    subject = entry.get('subjects', list(filter(lambda s: s is not None, [entry.get('subject')])))
                    if not subject:  # case where code = 200, but subject is null or empty
                        if identifier:
                            # identifier has a value -> we're in a multiple request, use this identifier
                            partner = self._get_partner_from_identifier(identifier)
                        else:
                            # otherwise -> we're in a single request, use partners
                            partner = partners
                        create_vals += self._get_creation_vals('invalid', partner_banks=partner.bank_ids, request_id=request_id)
                        continue
                    else:
                        subject = subject[0]

                    partner = self._get_partner_from_identifier(identifier or subject['nip'])
                    for partner_bank in partner.bank_ids:
                        account_number = partner_bank.sanitized_account_number.removeprefix('pl').removeprefix('PL')
                        status = 'valid' if account_number in subject.get('accountNumbers', []) else 'invalid'
                        create_vals += self._get_creation_vals(
                            status,
                            partner_banks=partner_bank,
                            timestamp=timestamp,
                            request_id=request_id,
                        )

            except (KeyError, json.decoder.JSONDecodeError):
                create_vals += self._get_creation_vals('failed', partner_banks=partners.bank_ids, fail_reason='unknown')
                continue

        # Check failed verifications to update
        failed_verifications = verifications.filtered(lambda verif: verif.verification_status == 'failed')
        to_create = []
        for vals in create_vals:
            if verif := failed_verifications.filtered(lambda verif: verif.partner_bank_id.id == vals['partner_bank_id'] and verif.partner_vat == vals['partner_vat']):
                verif.write(vals)
            else:
                to_create.append(vals)

        if to_create:
            verifications |= self.create(to_create)
        return verifications

    @api.model
    def _make_request(self, endpoint, params=None):
        """
        Send request to the government API
        :param endpoint: The endpoint to call in the API
        :param params: Params to include in request
        :return: response
        """
        params = params or {}
        url = urljoin('https://wl-api.mf.gov.pl/api', endpoint)
        response = requests.request(
            'GET',
            url,
            headers={'Content-Type': 'application/json'},
            params=params,
            timeout=5,
        )
        return response

    @api.model
    def _handle_response(self, response):
        """
        Handle response given by the API
        :param response: The response received by the API
        :return: Response content or raise an error
        """
        if response.status_code == 200:
            return response.content.decode()
        elif response.status_code == 400:
            content = json.loads(response.content.decode())
            if content['code'] in ['WL-113', 'WL-115']:  # 113: incorrect format, 115: vat not found
                raise PlNipError(self.env._("The partner has an invalid nip"))
            else:
                raise ValidationError(self.env._(
                    "An unknown error occurred while calling the government API. Please contact support with the following information:\n"
                    "Status code: %(status_code)s\n"
                    "Error message: %(msg)s", status_code=response.status_code, msg=response.content.decode()
                ))
        elif 500 <= response.status_code < 600:
            raise ValidationError(self.env._("An error occurred during call to government API. Please try again later"))
        else:
            raise ValidationError(self.env._(
                "An unknown error occurred while calling the government API. Please contact support with the following information:\n"
                "Status code: %(status_code)s\n"
                "Error message: %(msg)s", status_code=response.status_code, msg=response.content.decode()
            ))

    def _get_creation_vals(self, status, partner_banks=[], timestamp=None, request_id=False, fail_reason=False):
        create_vals = []
        default_vals = {
            'verification_status': status,
            'verification_timestamp': timestamp or datetime.now(),
            'verification_request_id': request_id,
            'verification_fail_reason': fail_reason,
        }

        for partner_bank in partner_banks:
            vals = dict(default_vals)
            vals.update({
                'partner_bank_id': partner_bank.id,
                'partner_id': partner_bank.partner_id.id,
                'partner_vat': partner_bank.partner_id.vat,
            })
            create_vals.append(vals)

        return create_vals

    @api.model
    def _get_partner_from_identifier(self, identifier):
        identifiers = [identifier, 'pl' + identifier, 'PL' + identifier]
        return self.env['res.partner'].search([('vat', 'in', identifiers)], limit=1)
