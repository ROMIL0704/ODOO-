from odoo.tests import tagged

from odoo.addons.account.tests.common import AccountTestInvoicingCommon


@tagged('post_install', '-at_install')
class TestIntercoClearing(AccountTestInvoicingCommon):

    @classmethod
    def _target(cls, obj_or_name):
        return cls.env[obj_or_name] if isinstance(obj_or_name, str) else obj_or_name

    @classmethod
    def _belgian(cls, obj_or_name):
        return cls._target(obj_or_name).with_company(cls.company_be)

    @classmethod
    def _kenyian(cls, obj_or_name):
        return cls._target(obj_or_name).with_company(cls.company_ke)

    @classmethod
    def _create_interco_journal(cls, company):
        return cls.env['account.journal'].create({
            'name': 'Intercompany clearings',
            'type': 'general',
            'company_id': company.id,
        })

    @classmethod
    def _setup_company_for_interco(cls, **kwargs):
        country = kwargs.pop('country')
        company_data = cls.setup_other_company(**kwargs)
        company = company_data['company']
        company.country_id = country
        company.account_interco_clearing_journal_id = cls._create_interco_journal(company)
        return company_data, company

    @classmethod
    def _setup_outstanding_account(cls, bank_journal):
        Account = cls.env['account.account'].with_company(bank_journal.company_id)
        payment_method_line = bank_journal.inbound_payment_method_line_ids[0]
        payment_method_line.payment_account_id = (
            payment_method_line.payment_account_id
            or Account.search([('code', '=', '101403')])
            or Account.create({
                'name': 'Outstanding Receipts',
                'code': '101403',
                'account_type': 'asset_current',
                'reconcile': True,
            })
        )

    @classmethod
    @AccountTestInvoicingCommon.setup_chart_template('generic_coa')
    def setUpClass(cls):
        super().setUpClass()

        # Master data lookup -------------------------------
        belgium, kenya, euro, shelling, usd = (
            cls.env.ref(f'base.{x}')
            for x in ('be', 'ke', 'EUR', 'KES', 'USD')
        )

        # Partner
        cls.kenyan_partner = cls.env['res.partner'].create({
            'name': 'Ndovu Holdings',
            'country_id': kenya.id,
            'vat': 'P000607371B',
        })

        # Kenya ----------------------------------------------
        cls.company_data_ke, cls.company_ke = cls._setup_company_for_interco(
            country=kenya,
            name='Odoo KE LTD',
            vat='P052112956W',
            currency_id=shelling.id,
        )
        cls.invoice = cls._create_invoice(
            company_id=cls.company_ke.id,
            move_type='out_invoice',
            partner_id=cls.kenyan_partner.id,
            invoice_date='2026-03-12',
            currency_id=usd.id,
            invoice_line_ids=[
                cls._prepare_invoice_line(price_unit=40.60, product_id=cls.product_a.id),
                cls._prepare_invoice_line(price_unit=11.15, product_id=cls.product_b.id, quantity=20),
            ],
            ref='SO2026/6699065-20260115030906',
            post=True,
        )

        # Belgium --------------------------------------------
        cls.company_data_be, cls.company_be = cls._setup_company_for_interco(
            country=belgium,
            name='Odoo SA',
            vat='BE0477472701',
            currency_id=euro.id,
        )

        # Accounts -------------------------------------------
        cls.company_be.account_interco_payable_id = cls._belgian('account.account').create({
            'name': 'c/c interco Odoo KE',
            'code': '489285',
            'account_type': 'liability_payable',
            'reconcile': True,
        })
        cls._kenyian(cls.company_be).partner_id.property_account_payable_id = cls._kenyian('account.account').create({
            'name': 'AP to Belgium Odoo SA',
            'code': '210001',
            'account_type': 'liability_payable',
            'reconcile': True,
        })

    def _create_payment(self):
        usd = self.env.ref('base.USD')
        return self._belgian('account.payment').create({
            'payment_type': 'inbound',
            'partner_type': 'customer',
            'company_id': self.company_be.id,
            'partner_id': self.kenyan_partner.sudo().id,
            'currency_id': usd.id,
            'amount': self.invoice.amount_total_in_currency_signed,
            'journal_id': self.company_data_be['default_journal_bank'].id,
            'memo': self.invoice.ref,
        })

    def _check_accounting_installed(self, expected=True):
        if ('accountant' in self.env["ir.module.module"]._installed()) != expected:
            self.skipTest(f"`accountant` is {'not ' if expected else ''}installed.")

    def _search_interco_entry(self, payment_be):
        return self.env['account.move'].with_company(self.company_be).search([
            ('ref', '=', payment_be.memo),
            ('move_type', '=', 'entry'),
            ('id', '!=', payment_be.move_id.id),
        ])

    def _check_interco_move(self, payment_be):
        be_interco_entry = self._search_interco_entry(payment_be)
        self.assertTrue(be_interco_entry)
        self.assertEqual(be_interco_entry.state, 'posted')
        self.assertRecordValues(be_interco_entry.line_ids.sorted('name'), [
            {
                'name': 'Counterpart',
                'debit': payment_be.amount,
                'credit': 0.0,
                'reconciled': True,
                'amount_residual': 0.0,
            },
            {
                'name': 'Intercompany',
                'debit': 0.0,
                'credit': payment_be.amount,
                'reconciled': False,
                'amount_residual': -payment_be.amount,
            }
        ])
        payment_receivable_line = payment_be.move_id.line_ids.filtered(
            lambda line: line.account_id == payment_be.destination_account_id
        )
        self.assertRecordValues(payment_receivable_line, [{
            'reconciled': True,
            'amount_residual': 0.0,
        }])

    def _check_payment_and_invoice(self):
        """ Test that posting the payment in BE automatically reconciles the payment entries. """
        # Create the payment
        payment_be = self._create_payment()
        payment_be.action_post()

        # Check the payment state
        self.assertEqual(self.invoice.payment_state, 'paid')

        # Check the Kenyan invoice
        invoice_ar_line = self.invoice.line_ids.filtered(lambda line: line.account_type == 'asset_receivable')
        self.assertRecordValues(invoice_ar_line, [{
            'reconciled': True,
            'amount_residual': 0.0,
            'amount_residual_currency': 0.0,
        }])

        # Check the new Kenyan clearing entry
        ke_clearing_entry = self.env['account.move'].sudo().search([
            ('ref', '=ilike', f'%{payment_be.memo}'),
            ('company_id', '=', self.company_ke.id),
            ('move_type', '=', 'entry'),
            ('state', '=', 'posted'),
        ])
        self.assertTrue(ke_clearing_entry)
        entry_receivable_line = ke_clearing_entry.line_ids.filtered(
            lambda line: line.account_id == invoice_ar_line.account_id
        )
        self.assertRecordValues(entry_receivable_line, [{
            'reconciled': True,
            'amount_currency': -payment_be.amount,
            'amount_residual_currency': 0.0,
        }])

        return payment_be

    def test_interco_accounting(self):
        self._check_accounting_installed()
        self._setup_outstanding_account(bank_journal=self.company_data_be['default_journal_bank'])
        payment_be = self._check_payment_and_invoice()
        self._check_interco_move(payment_be)

    def test_interco_accounting_no_outstanding(self):
        self._check_accounting_installed()
        payment_be = self._check_payment_and_invoice()
        be_interco_entry = self._search_interco_entry(payment_be)
        self.assertFalse(be_interco_entry)

    def test_interco_no_accounting(self):
        self._check_accounting_installed(expected=False)
        payment_be = self._check_payment_and_invoice()
        self._check_interco_move(payment_be)
