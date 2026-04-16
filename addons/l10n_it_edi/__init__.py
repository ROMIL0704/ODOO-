import logging

from . import controllers, models, tools

_logger = logging.getLogger(__name__)


def _l10n_it_edi_post_init(env):
    env['ir.config_parameter'].set_param('l10n_it_edi.proxy_user_edi_mode', 'prod')
    _l10n_it_edi_post_init(env)


def _l10n_it_edi_post_init(env):
    edi_fields = [k for k, f in env['account.tax']._fields.items() if k.startswith('l10n_it_')]

    for company in env['res.company'].search([('chart_template', '=', 'it'), ('parent_id', '=', False)]):
        ChartTemplate = env['account.chart.template'].with_company(company)
        all_tax_data = ChartTemplate._get_it_withholding_account_tax()

        for xml_id, values in all_tax_data.items():
            tax = ChartTemplate.ref(xml_id, raise_if_not_found=False)

            if tax:
                update_vals = {}
                for field in edi_fields:
                    csv_value = values.get(field)
                    if csv_value:
                        current_db_value = tax[field]
                        if not current_db_value:
                            update_vals[field] = csv_value
                if update_vals:
                    tax.write(update_vals)
            else:
                ChartTemplate._load_data({'account.tax': {xml_id: values}})


def uninstall_hook(env):
    env["res.partner"]._clear_removed_edi_formats("it_edi_xml")
