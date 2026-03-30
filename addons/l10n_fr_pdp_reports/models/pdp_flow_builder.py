import re
from collections import defaultdict
from lxml import etree


from odoo import _, api, fields, models
from odoo.addons.account.tools import dict_to_xml
from odoo.addons.l10n_fr_pdp_reports.utils import drom_com_territories
from odoo.tools import float_round, frozendict


G1_05_RE = re.compile(r'^(?! )(?!.*  )[A-Za-z0-9+\-_/ ]{1,20}(?<! )$')  # can't start with space, can't have 2 consecutive spaces, max 20 chars, allowed chars are alphanumeric, space, -, _, /, can't end with space
VALID_TAX_CODES = {
    'S'  # Taux de TVA standard
    'E'  # Exonéré de TVA
    'AE'  # Autoliquidation de TVA
    'K'  #  Exonération pour cause de livraison intracommunautaire
    'G'  # Exonération de TVA pour Export hors UE
    'O'  # Hors du périmètre d'application de la TVA
    'Z'  # Taux de TVA égal à 0 (cf. G1.47)
}
MOVE_ERRORS = {
    'delivery': {
        'LineOne': "Missing address street (line 1)",
        'CityName': "Missing address city",
        'PostalZone': "Missing address zip",
        'CountryId': "Missing address country",
    },
}
class PdpFlow10Buider(models.AbstractModel):
    '''Build Flow 10 XML for a flow'''
    _name = 'pdp.flow.10.xml.builder'
    _inherit = 'account.edi.common'
    _description = 'Flow 10 XML Builder'

    @api.model
    def _build_payload(self, flow):
        valid_moves = flow.move_ids - flow.error_move_ids
        if not valid_moves:
            return False

        documnent = {
            '_tag': 'Report',
        }

        if flow.report_type == 'transaction':
            self._add_transacitons(documnent, flow, valid_moves)  # TB-2
        else:
            self._add_payments(documnent, flow, valid_moves)  # TB-3

        xml = dict_to_xml(
            node=documnent,
            nsmap={'xsi': 'http://www.w3.org/2001/XMLSchema-instance'},
        )
        return etree.tostring(xml, pretty_print=True, xml_declaration=True, encoding='UTF-8').decode()

    def _split_moves_by_transaction_type(self, flow, moves):
        if flow.operation_type == 'purchase':
            return [], moves
        b2c_moves = []
        international_moves = []
        for move in moves:
            transaction_type = move._get_l10n_fr_pdp_transaction_type()
            if transaction_type == 'b2c':
                b2c_moves.append(move)
            elif transaction_type == 'international':
                international_moves.append(move)
        return b2c_moves, international_moves

    def _add_payments(self, document, flow, moves):
        b2c_moves, international_moves = self._split_moves_by_transaction_type(flow, moves)


        # move._get_reconciled_invoices_partials ???????


        # B2BI for invoices with VAT due on payment
        for move in international_moves:
            if self._round_amount(move.amount_total) == 0:
                continue
            subtotals = []
            for summary in self._get_move_tax_summary(move):
                subtotals.append({
                    'TaxPercent': {'_text': summary['tax_percent']},
                    'TaxableAmount': {'_text': summary['taxable_amount']},
                    'TaxTotal': {'_text': summary['tax_amount']},
                })
            invoice = {
                'Id': {'_text': move.name},
                'IssueDate': {'_text': self._format_date(move.date)},
            }


    def _is_line_for_payment_reporting(self, line):
        return any(tax.tax_exigibility == 'on_payment' for tax in line.tax_ids)

    def _is_payment_partial_aml(self, aml):
        """Return True when a reconciled AML corresponds to an actual payment."""
        return bool(aml.move_id.origin_payment_id or aml.move_id.statement_line_id)

    @api.model
    def _add_transacitons(self, document, flow, moves):
        b2c_moves, international_moves = self._split_moves_by_transaction_type(flow, moves)
        international_invoices = []
        error_move_ids = []
        # B2BI
        for move in international_moves:
            is_purchase = move.is_purchase_document(include_receipts=False)
            seller = move.commercial_partner_id if is_purchase else move.company_id.partner_id
            buyer = move.company_id.partner_id if is_purchase else move.commercial_partner_id
            invoice = {
                'Id': {'_text': move.name},
                'IssueDate': {'_text': self._format_date(move.date)},
                'TypeCode': {'_text': self._get_move_typecode(move)},
                'CurrencyCode': {'_text': move.currency_id.name},
                'DueDate': {'_text': self._format_date(move.invoice_date_due or move.date)},
            }
            if any((
                self._invoice_add_due_date_type_code(invoice, move),
                self._invoice_add_notes(invoice, move),     
                self._invoice_add_business_process(invoice, move),
                self._invoice_add_referenced_documents(invoice, move),
                self._invoice_add_partner_vals(document, seller, 'Seller'),
                self._invoice_add_partner_vals(document, buyer, 'Buyer'),
                self._invoice_add_seller_tax_representative(invoice, move),
                self._invoice_add_delivery_vals(invoice, move),
                self._invoice_add_invoice_period(invoice, move, flow),
                self._invoice_add_allowance_charges(invoice, move, seller, buyer),
                self._invoice_add_monetary_total(invoice, move),
                self._invoice_add_tax_sub_total(invoice, move, seller, buyer),
                self._invoice_add_lines(invoice, move),
            )):
                error_move_ids.append(move.id)
                continue
            international_invoices.append(invoice)

        # B2C
        b2c_agregates = []
        groups = defaultdict(lambda:  {
            'taxable_amount_total': 0,
            'tax_total': 0,
            'subtotals': defaultdict(lambda: {
                'taxable_amount': 0,
                'tax_total': 0,
            })
        })
        for move in b2c_moves:
            base_lines, _tax_lines = move._get_rounded_base_and_tax_lines()
            for line in base_lines:
                key = frozendict({
                    'date': move.date,
                    'currency_id': move.currency_id,
                    'tax_due_date_type_code': self._get_tax_due_date_type_code(move),
                    'category_code': self._get_line_category_code(line),
                })
                for tax in self._get_move_tax_summary(move, buyer, seller):
                    group = groups[key]
                    subtotals = group['subtotals'][tax['tax_percent']]
                    subtotals['taxable_amount'] += tax['taxable_amount']
                    subtotals['tax_sub_total'] += tax['tax_amount']
                    group['taxable_amount_total'] += tax['taxable_amount']
                    group['tax_total'] += tax['tax_amount']

        for agregate, taxes in groups.items():
            b2c_agregates.append({
                'Date': {'_text': self._format_date(agregate['date'])},
                'TransactionsCurrency': {'_text': agregate['currency_id'].name},
                'TaxDueDateTypeCode': {'_text': agregate['tax_due_date_type_code']},
                'CategoryCode': {'_text': agregate['category_code']},
                'TaxExclusiveAmount': {'_text': agregate['taxable_amount_total']},
                'TaxTotal': {'_text': agregate['tax_total']},
                'TaxSubtotal': [{
                    'TaxPercent': {'_text': tax_percent},
                    'TaxableAmount': {'_text': tax['taxable_amount']},
                    'TaxTotal': {'_text': tax['tax_sub_total']},
                } for tax_percent, tax in taxes.items()],
            })

        if international_invoices or b2c_agregates:
            document['TransactionsReport'] = {
                'ReportPeriod': {
                    'StartDate' : {'_text': self._format_date(flow.period_start or flow.reporting_date)},
                    'EndDate': {'_text': self._format_date(flow.period_end or flow.reporting_date)},
                },
                'Invoice': international_invoices,
                'Transactions': b2c_agregates,
            }

        return error_move_ids

    def _invoice_add_due_date_type_code(self, invoice, move):
        tax_due_date_type_code = self._get_tax_due_date_type_code(move)
        if tax_due_date_type_code:
            invoice['TaxDueDateTypeCode'] = {'_text': tax_due_date_type_code}

    def _get_line_category_code(self, line):
        # TODO: ADD TMA1 Margin scheme when applicable, add field on tax ??
        if all(tax.amount == 0 for tax in line.tax_ids):
            return 'TNT1'
        if any(tax.tax_scope == 'service' for tax in line.tax_ids):
            return 'TPS1'
        if any(tax.tax_scope == 'consu' for tax in line.tax_ids):
            return 'TLB1'
        if line.product_id and line.product_id.type == 'service':
            return 'TPS1'
        return 'TLB1'

    def _get_tax_due_date_type_code(self, move):
        # Should only be '5' when invoice is service (or mixed ?) and some services are subject to VAT invoice date.
        # Should be UNTDID 2475 Subset:
        # 5 Date of invoice <- only this one
        # 29 Date of delivery of goods to establishments/domicile/site
        # 72 Payment date
        return '5' if (
            self._get_business_process_scope(move) == 'S'
            and any(tax.tax_eligibility in (None, 'on_invoice') for tax in move.line_ids.tax_ids)
         ) else None

    def _invoice_add_notes(self, invoice, move):
        # TODO: implement logic
        pass

    def _invoice_add_business_process(self, invoice, move):
        '''Determine billing framework ID (TT-28) from invoice'''
        prefix = self._get_business_process_scope(move)
        if move._is_downpayment():
            if any(line.display_type == 'product' and not line.is_downpayment for line in move.invoice_line_ids):
                suffix = '4'
            else:
                suffix = '2' if move.payment_state in ('paid', 'reversed') else '1'
        else:
            suffix = '1'
        invoice['BusinessProcess'] = {
            'Id': {'_texte': f'{prefix}{suffix}'},
            'TypeID': {'_texte': 'urn.cpro.gouv.fr:1p0:ereporting'},
        }

    def _get_business_process_scope(self, move):
        # S = service, B = good, M = mixed.
        service, consu = False, False
        for line in move.invoice_line_ids:
            if line.display_type != 'product':
                continue
            if any(tax.tax_scope == 'service' for tax in line.tax_ids):
                if consu:
                    return 'M'
                service = True
            if any(tax.tax_scope == 'consu' for tax in line.tax_ids):
                if service:
                    return 'M'
                consu = True
        return 'S' if service else 'B'

    def _invoice_add_referenced_documents(self, invoice, move):
        referenced_documents = []  # TODO implement logic to find referenced documents
        if referenced_documents:
            invoice['ReferencedDocument'] = [{
                'Id': {'_text': id},
                'IssueDate': {'_text': self._format_date(issuedate)}
            } for id, issuedate in referenced_documents]

    def _invoice_add_partner_vals(self, invoice, partner, tag):
        # Country codes for DROM-COM territories are mapped to 'FR' for PPF transmission
        mapped_country_code = drom_com_territories.map_country_code_for_ppf(partner.country_id.code)
        # Check for specific identifier schemes (RIDET, TAHITI, etc.)
        specific_scheme = drom_com_territories.get_specific_identifier_scheme(partner.country_id.code)

        # Determine company scheme and ID
        if specific_scheme and partner.ref:
            # Use specific identifier for territories like NC (RIDET), PF (TAHITI), WF
            company_scheme = specific_scheme['qualifier']
            company_id = partner.ref
        elif partner.siret:
            # Standard French SIREN
            company_scheme = '0002'
            company_id = partner.siret[:9]
        elif partner.vat:
            # VAT scheme
            company_scheme = '0223'
            company_id = partner.vat
        else:
            company_scheme = False
            company_id = partner.ref or ''

        partner_vals = {
            'CompanyId': {
                '_text': company_id,
                'schemeId': company_scheme,
            }
        }
        if partner.vat:
            partner_vals['TaxRegistrationId'] = {
                '_text': partner.vat,
                'qualifyingId': 'VAT',
            }
        if mapped_country_code:
            partner_vals['PostalAddress'] = {'CountryId': {
                '_text': mapped_country_code,
            }}

        invoice[tag] = partner_vals

    def _invoice_add_invoice_period(self, invoice, move, flow):
        invoice['InvoicePeriod'] = {
            'StartDate': {'_text': self._format_date(flow.period_start or move.date)},
            'EndDate': {'_text': self._format_date(flow.period_end or move.invoice_date_due or move.date)},
        }

    def _invoice_add_delivery_vals(self, invoice, move):
        if move.partner_shipping_id:
            location = {
                'LineOne': {'_text': move.partner_shipping_id.street},
                **({'LineTwo': {'_text': move.partner_shipping_id.street2}} if move.partner_shipping_id.street2 else {}),
                'CityName': {'_text': move.partner_shipping_id.city},
                'PostalZone': {'_text': move.partner_shipping_id.zip},
                **({'CountrySubentity': {'_text': move.partner_shipping_id.state_id}} if move.partner_shipping_id.state_id else {}),
                'CountryId': {'_text': move.partner_shipping_id.country_id.code},
            }
            errors = []
            for key, message in MOVE_ERRORS['delivery'].items():
                if not location[key]['_text']:
                    errors.append(_(message))
            invoice['Delivery'] = {
                'Date': {'_text': self._format_date(move.date)},
                'Location':location,
            }
            return errors

    def _invoice_add_seller_tax_representative(self, invoice, move):
        # TODO: implement
        # invoice['SellerTaxRepresentative'] = {}
        pass

    def _invoice_add_allowance_charges(self, invoice, move, seller, buyer):
        # TODO: This is for disounts (AllowanceCharge = False). What about "Carges ou frais" see TG-21
        invoice['AllowanceCharge'] = []
        for line in move.invoice_line_ids:
            if not any((line.discount, line.price_unit, line.quantity)):
                continue
            base_amount = line.price_unit * line.quantity
            if move.currency_id != move.company_id.currency_id:
                base_amount = base_amount / line.currency_rate
            amount = self._round_amount(abs(base_amount * (line.discount / 100.0)))
            for tax in line.tax_ids or [False]:
                tax_code, _exemption_reason_code, _exemption_reason = self._get_tax_codes_and_exemption(buyer, seller, tax)
                invoice['AllowanceCharge'].append({
                    'Amount': {'_text': amount},
                    'TaxCategoryCode': {'_text': tax_code},
                    'TaxPercent': {'_text': tax.amount if tax else 0},
                    'AllowanceCharge': 'false',
                })

    def _invoice_add_monetary_total(self, invoice, move):
        invoice['MonetaryTotal'] = {
            'TaxExclusiveAmount': {'_text': abs(move.amount_untaxed_signed)},
            'TaxAmount': {
                '_text': abs(move.amount_tax_signed),
                'CurrencyCode': 'EUR',
            },
        }

    def _get_move_tax_summary(self, move, buyer=None, seller=None):
        _base_lines, tax_lines = move._get_rounded_base_and_tax_lines()
        if not tax_lines:
            return [{
                'taxable_amount': abs(move.amount_total_signed),
                'tax_amount': 0,
                'tax_category_code': 'E',
                'tax_percent': 0,
            }]
        else:
            res = []
            for tax_line in tax_lines:
                tax = tax_line['record'].tax_line_id
                if buyer and seller:
                    tax_code, exemption_code, exemption_reason = self._get_tax_codes_and_exemption(buyer, seller, tax)
                else:
                    tax_code, exemption_code, exemption_reason = None, None, None
                res.append({
                    'taxable_amount': tax_line['record'].tax_base_amount,
                    'tax_amount': abs(tax_line['balance']),
                    'tax_category_code': tax_code,
                    'tax_percent': tax.amount,
                    **({
                        'exemption_reason': exemption_reason,
                        'exemption_code': exemption_code,
                    } if exemption_code else {}),
                })

    def _invoice_add_tax_sub_total(self, invoice, move, seller, buyer):
        _base_lines, tax_lines = move._get_rounded_base_and_tax_lines()
        invoice['TaxSubTotal'] = []
        for tax_summary in self._get_move_tax_summary(move, buyer, seller):
            invoice['TaxSubTotal'].append({
                'TaxableAmount': {'_text': tax_summary['taxable_amount']},
                'TaxAmount': {'_text': tax_summary['tax_amount']},
                'TaxCategory': {
                    'Code': {'_text': tax_summary['tax_category_code'],},
                    'Percent': {'_text': tax_summary['tax_percent']},
                    **({
                        'TaxExemptionReason': {'_text': tax_summary['exemption_reason']},
                        'TaxExemptionReasonCode': {'_text': tax_summary['exemption_code']},
                    } if tax_summary.get('exemption_code') else {}),
                }
            })

    def _invoice_add_lines(self, invoice, move):
        invoice['Line'] = []
        sale_line_ids_in_fields = 'sale_line_ids' in move.invoice_line_ids._fields
        for line in move.invoice_line_ids:
            if line.display_type != 'product':
                continue
            res = {
                # TODO add NOTE
                'BilledQuantity': {
                    '_text': line.quantity,
                    'unitCode': self._get_uom_unece_code(line.product_uom_id),
                },
            }
            if sale_line_ids_in_fields:
                refs = []
                for sale_line in line.sale_line_ids:
                    for previous_move in sale_line.invoice_lines.move_id:
                        if not previous_move or previous_move == move or previous_move.state != 'posted':
                            continue
                        refs.append((previous_move.name, previous_move.date))
                if refs:
                    ref_id, ref_date = sorted(refs, key=lambda vals: (vals[1] or fields.Date.today(), vals[0]))[0]
                    res['ReferencedDocument'] = {
                        'ID': {'_text': ref_id},
                        'IssueDate': {'_text': self._format_date(ref_date)},
                    }
            # res['Price']
            allowance_charge_base = line.price_unit / line.currency_rate
            allowance_charge = self._round_amount(allowance_charge_base * line.discount / 100.0)
            allowance_charge_base = self._round_amount(allowance_charge_base)
            price = self._round_amount(allowance_charge_base - allowance_charge)
            res['Price'] = {
                'PriceAmount': {'_text': price},
                'AllowanceChargeAmount': {'_text': allowance_charge},
                'AllowanceChargeBaseAmount': {'_text': allowance_charge_base},
            }
            res['Product'] = {
                'Name': {'_text': line.display_name},
            }

            invoice['Line'].append(res)

    def _get_tax_codes_and_exemption(self, buyer, seller, tax):
        res = self._get_tax_unece_codes(buyer, seller, tax or self.env['account.tax'])
        tax_code = res.get('tax_category_code')
        exemption_reason_code = res.get('tax_exemption_reason_code')
        exemption_reason = res.get('tax_exemption_reason')
        if tax_code not in VALID_TAX_CODES:
            tax_code = 'S'
        return tax_code, exemption_reason_code, exemption_reason


    def _get_move_business_process_id(self, move):
        """Determine billing framework code (TT-28) from invoice"""
        product_lines = move.invoice_line_ids.filtered(lambda ln: ln.display_type == 'product')
        scopes = set(product_lines.tax_ids.mapped('tax_scope'))
        if 'service' in scopes:
            if 'consu' in scopes:
                prefix = 'M'
            else:
                prefix = 'S'
        else:
            prefix = 'B'

        if move._is_downpayment():
            if any(line.display_type == 'product' and not line.is_downpayment for line in move.invoice_line_ids):
                suffix = '4'
            else:
                suffix = '2' if move.payment_state in ('paid', 'reversed') else '1'
        else:
            suffix = '1'
        return f'{prefix}{suffix}'


    @api.model
    def _get_move_typecode(self, move):
        if move.journal_id.is_self_billing:
            return '389' if move.is_inbound() else '261'
        else:
            return '380' if move.is_inbound() else '381'

    @api.model
    def _get_payments(self, flow):
        return {
            'PaymentsReport': {
                **self._get_report_period(flow),
            }
        }

    @api.model
    def _get_report_period(self, flow):
        return {
            'ReportPeriod': {
                'StartDate': self._format_date(flow.period_start or flow.reporting_date),
                'EndDate': self._format_date(flow.period_end or flow.reporting_date),
            }
        }

    def _partition_moves(self, moves):
        """Split moves into B2C and international buckets."""
        if self.flow.operation_type == 'purchase':
            return self.env['account.move'].browse(), moves
        b2c = []
        international = []
        for move in moves:
            transaction_type = move._get_l10n_fr_pdp_transaction_type()
            if transaction_type == 'b2c':
                b2c.append(move)
            elif transaction_type == 'international':
                international.append(move)
        return b2c, international

    def _format_date(self, date):
        """Format date as YYYYMMDD string."""
        if isinstance(date, str):
            date = fields.Date.from_string(date)
        return date.strftime('%Y%m%d')

    def _round_amount(self, amount):
        return float_round(amount, 2)  # G1.14 round at 2 decimals
