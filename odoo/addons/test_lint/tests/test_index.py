from __future__ import annotations

from collections import defaultdict
from typing import TYPE_CHECKING

from odoo.tests import TransactionCase, tagged

if TYPE_CHECKING:
    from odoo.fields import Field, Many2one

BTREE_INDEX_PY_DEFS = (True, '1', 'btree', 'btree_not_null')
# Ignore list of models and fields we don't want to index,
# usually because the table is known to always be small,
# or there is a custom index that covers this btree index
# A separate ignore list for models is provided to simplify maintenance.
BTREE_INDEX_IGNORE_MODELS = {  # model._name
    'account.account',
    'account.asset',
    'account.batch.payment',
    'account.report',
    'account.report.external.value',
    'account.return',
    'account.return.check',
    'account.tax',
    'account.tax.group',
    'account.transfer.model',
    'appointment.type',
    'base.automation',
    'card.campaign',
    'certificate.certificate',
    'clearing.label',
    'crm.team',
    'crm.lead.scoring.frequency.field',
    'data_cleaning.model',
    'data_cleaning.rule',
    'data_merge.group',
    'data_merge.model',
    'data_recycle.model',
    'delivery.carrier',
    'digest.digest',
    'documents.account.folder.setting',
    'esg.emission.factor',
    'esg.metric',
    'event.booth.category',
    'res.company',
    'stock.warehouse',
    'event.type',
    'event.type.mail',
    'event.type.ticket',
    'helpdesk.sla',
    'helpdesk.sla.status',
    'helpdesk.team',
    'hr.appraisal.skill',
    'hr.contract.salary.benefit',
    'hr.departure.reason',
    'hr.payroll.structure.type',
    'hr.payroll.warning',
    'hr.referral.reward',
    'hr.rule.parameter',
    'hr.work.entry.type',
    'iap.account',
    'ir.actions.server',
    'ir.sequence',
    'ir.sequence.date_range',
    'ir.module.module',
    'ir.module.module.dependency',
    'ir.module.module.exclusion',
    'l10n.be.hr.payroll.export.partena',
    'l10n_be.273s',
    'l10n_be.274_xx',
    'l10n_be.281_10',
    'l10n_be.281_45',
    'l10n_be.form.325',
    'lunch.product.category',
    'lunch.supplier',
    'lunch.topping',
    'mail.alias',
    'mail.template',
    'mailing.filter',
    'mailing.mailing',
    'mrp.eco',
    'mrp.eco.approval',
    'mrp.eco.routing.change',
    'mrp.unbuild',
    'mrp.workcenter.productivity.loss',
    'mrp.workcenter.productivity',
    'payment.provider',
    'planning.slot.template',
    'platform.order.entity',
    'platform.order.provider',
    'pos.payment.method',
    'pos.preset',
    'pos.printer',
    'product.pricelist',
    'res.partner.grade',
    'sale.order.template.line',
    'sign.item.type',
    'sms.template',
    'sms.twilio.number',
    'soda.analytic.mapping',
    'stock.package.type',
    'stock.picking.type',
    'studio.approval.rule',
    'studio.export.model',
    'uom.uom',
    'website',
    'website.sale.extra.field',
    'whatsapp.template',
}
BTREE_INDEX_IGNORE_FIELDS = {  # str(field)  (fully-qualified field name)
    'account.bank.statement.journal_id',                # covered by first key of _first_line_index_idx
    'account.edi.document.edi_format_id',               # covered by first key of _unique_edi_document_by_move_by_format
    'account.move.journal_id',                          # covered by first key of _journal_id_company_id_idx
    'account.move.line.account_id',                     # covered by first key of _account_id_date_idx
    'account.move.line.partner_id',                     # covered by first key of _partner_id_ref_idx
    'account.payment.journal_id',                       # covered by first key of _journal_id_company_id_idx
    'mail.message.res_id',                              # covered by _model_res_id_idx, should always be accessed via a domain adding the model
    'ir.attachment.res_id',                             # covered by _res_idx, should always be accessed via a domain adding the model
    'spreadsheet.revision.res_id',                      # covered by _res_model_res_id_idx, should be accessed via a domain adding the model
    'discuss.channel.member.channel_id',                # covered by first key of _seen_message_id_idx
    'discuss.channel.rtc.session.channel_member_id',    # covered by _channel_member_unique
    'documents.document.attachment_id',                 # covered by _attachment_unique, which is enforced with an unique btree index
    'account.fiscal.position.account.position_id',      # covered by first key of _account_src_dest_uniq
    'mailing.subscription.contact_id',                  # covered by first key of _unique_contact_list
    'knowledge.article.member.article_id',              # covered by first key of _unique_article_partner
    'slide.channel.forum_id',                           # covered by _forum_uniq
    'hr.appraisal.skill.appraisal_id',                  # covered by first key of __unique_skill
    'mail.presence.user_id',                            # covered by _user_unique
    'mail.presence.guest_id',                           # covered by _guest_unique
    'res.users.settings.user_id',                       # covered by _unique_user_id
    'project.collaborator.project_id',                  # covered by first key of _unique_collaborator
    'hr.employee.location.employee_id',                 # covered by first key of _uniq_exceptional_per_day
    'hr.payslip.line.slip_id',                          # covered by first key of _slip_id_code
}


@tagged('post_install', '-at_install')
class TestIndex(TransactionCase):

    def should_ignore(self, field: Many2one) -> bool:
        model = self.env[field.model_name]

        is_tableless = not model._auto or model._abstract
        if is_tableless:
            return True

        if model.is_transient():
            return True

        has_column = field.store and field.column_type
        if not has_column:
            return True

        if field.model_name in BTREE_INDEX_IGNORE_MODELS:
            return True

        if str(field) in BTREE_INDEX_IGNORE_FIELDS:
            return True

        if field.index in BTREE_INDEX_PY_DEFS:
            return True

        ir_model_id = self.env['ir.model']._get_id(field.model_name)
        modules = self.env['ir.model.data'].search_fetch([
            ('model', '=', 'ir.model'),
            ('res_id', '=', ir_model_id),
        ], ['module']).mapped('module')
        is_in_test_modules = modules and all('test' in module for module in modules)
        if is_in_test_modules:  # noqa: SIM103
            return True

        return False

    def test_enforce_index_on_one2many_inverse(self):
        """Ensure btree indexes are enforced on the stored inverse fields of One2many relations."""
        fields_to_index = set()
        for model_name in self.env.registry:
            model = self.env[model_name]
            for field in model._fields.values():
                if field.type == 'one2many' and field.inverse_name:
                    comodel = self.env[field.comodel_name]
                    inverse_field = comodel._fields.get(field.inverse_name).base_field
                    if inverse_field and not self.should_ignore(inverse_field):
                        fields_to_index.add(f"{inverse_field} (inverse of {field})")
        if fields_to_index:
            msg = ("The following fields should be indexed with a btree index,\n"
                   "as they are inverse of an One2many field:\n"
                   "- if the field is sparse -> 'btree_not_null'\n"
                   "- if the field is Required or low fraction of False/NULL values -> True or 'btree'\n"
                   "- if not sure -> 'btree_not_null': \n%s" % "\n".join(sorted(fields_to_index)))
            self.fail(msg)

    def test_enforce_index_on_related_field_path(self):
        """
        Ensure btree indexes are enforced on the fields
        that serve as a 'path' for the value of a related field.
        """

        def collect_path_segments(
            field: Field,
            visited: set[Field] | None = None,
        ) -> list[Field]:
            assert field.related is not None

            if visited is None:
                visited: set = set()

            segments = []
            model_name = field.model_name
            for segment_name in field.related.split('.')[:-1]:
                segment_field = self.env[model_name]._fields[segment_name].base_field
                if segment_field in visited:
                    break

                visited.add(segment_field)
                segments.append(segment_field)

                if segment_field.related:
                    segments.extend(collect_path_segments(segment_field, visited))

                model_name = segment_field.comodel_name
                if not model_name:
                    break

            return segments

        fields_to_index: dict[str, set[str]] = defaultdict(set)

        for model_name in self.env.registry:
            model = self.env[model_name]
            for field in model._fields.values():
                if not field.related:
                    continue

                for segment_field in collect_path_segments(field):
                    # If the segment_field.type is:
                    # - 'one2many' -> covered by `test_enforce_index_on_one2many_inverse`
                    # - 'many2many' -> already indexed with a compositive index by default
                    if (
                        segment_field.type == 'many2one'
                        and not self.should_ignore(segment_field)
                    ):
                        fields_to_index[str(segment_field)].add(str(field))

        if fields_to_index:
            field_lines = [
                f'{segment} (used by: {", ".join(sorted(sources))})'
                for segment, sources in sorted(fields_to_index.items())
            ]
            msg = (
                "The following fields should be indexed with a btree index,\n"
                "as they are used as a path segment for a related field:\n"
                "- if the field is sparse -> 'btree_not_null'\n"
                "- if the field is Required or low fraction of False/NULL values -> True or 'btree'\n"
                "- if not sure -> 'btree_not_null':\n%s" % "\n".join(field_lines)
            )
            self.fail(msg)
