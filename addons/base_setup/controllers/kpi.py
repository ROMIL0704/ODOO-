from functools import lru_cache
import glob
import logging
import psycopg2

import odoo
from odoo.addons.base.models.res_users import _check_apikey_credentials
from odoo.exceptions import ValidationError
from odoo.http import Controller, route
from odoo.sql_db import db_connect

_logger = logging.getLogger(__name__)


@lru_cache(maxsize=1)  # no need to call more than once per worker
def _ensure_kpi_providers_loaded():
    """
    Load all modules from addons path providing a models.kpi_provider python module.

    Subsequent calls are ignored, considering that modules structure don't change during execution.
    Therefore we only explore the filesystem once by worker execution.
    """
    for path in odoo.addons.__path__:
        for python_module in glob.glob('*/models/kpi_provider.py', root_dir=path):
            module = python_module.partition('/')[0]
            if not hasattr(odoo.addons, module):
                __import__(f'odoo.addons.{module}')


def _get_kpi_providers():
    """
    Retrieve all the all the get_kpi_summary methods defined in a models.kpi_provider python module.

    Introspects existing odoo.addons structure to extract the list, which is a memory-only job.
    """
    # On a fresh worker, we might have Odoo modules that haven't been loaded by Python yet.
    # They would be loaded when the registry of a database using this module is loaded.
    # However, /kpi/summary will connect to databases without loading their registry to speed up things,
    # so we need to ensure that all the KPI providers are discoverable from odoo.addons.
    _ensure_kpi_providers_loaded()

    for module_name, module in vars(odoo.addons).items():
        if (
            not hasattr(module, 'models')
            or not hasattr(module.models, 'kpi_provider')
            or not hasattr(module.models.kpi_provider, 'get_kpi_summary')
        ):
            continue

        yield module_name, module.models.kpi_provider.get_kpi_summary


def _db_kpi_summary(database, api_key):
    """
    Retrieve the KPI summary from a single database
    """
    try:
        cr = db_connect(database).cursor()
    except psycopg2.Error:
        # Avoid leaking information about missing database to prevent scanning databases hosted on the same server
        return {'error': "Invalid apikey"}

    with cr:
        uid = _check_apikey_credentials(cr, scope='rpc', key=api_key)
        if not uid:
            return {'error': "Invalid apikey"}
        result = []
        for module, get_kpi_summary in _get_kpi_providers():
            try:
                result.extend(get_kpi_summary(cr, uid))
            except Exception:  # noqa: BLE001
                message = f"get_kpi_summary error in module {module!r}"
                _logger.exception(message)
                return {'error': message}
        return result


class KpiController(Controller):
    @route('/kpi/summary', type='jsonrpc', auth='none', save_session=False)
    def kpi_summary(self, credentials):
        if len(credentials) > 500:
            raise ValidationError("Too many credentials")

        result = {}
        for database, api_key in credentials:
            try:
                result[database] = _db_kpi_summary(database, api_key)
            except Exception:  # noqa: BLE001
                message = "get_kpi_summary error"
                _logger.exception(message)
                result[database] = {'error': message}
        return result
