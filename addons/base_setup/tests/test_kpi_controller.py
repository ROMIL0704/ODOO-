from datetime import datetime, timedelta

from odoo.tests import HttpCase, new_test_user, patch, tagged


@tagged('post_install', '-at_install')
class KpiTest(HttpCase):

    @classmethod
    def setUpClass(cls):
        super().setUpClass()

        cls.kpi_user = new_test_user(cls.env, 'kpi_user@domain.tld')
        cls.kpi_user_api_key = cls.env['res.users.apikeys'].with_user(cls.kpi_user)._generate(
            scope='rpc', name='test', expiration_date=datetime.now() + timedelta(days=0.5))

        # Make db_connect return the current cursor, so that it sees the prepared transaction without needing a commit
        cls.startClassPatcher(patch('odoo.addons.base_setup.controllers.kpi.db_connect',
                                    **{'return_value.cursor.return_value.__enter__.return_value': cls.env.cr}))

        # Mock the KPI providers with the test's ones
        cls.kpi_providers = []
        cls.startClassPatcher(patch('odoo.addons.base_setup.controllers.kpi._get_kpi_providers', side_effect=lambda: cls.kpi_providers))

    def _make_json_request(self, url, json=None):
        response = self.url_open(url, json=json)
        response.raise_for_status()
        result = response.json()
        if 'error' in result:
            self.fail("JSON request encountered an error:\n"
                      f"{result['error']['data']['name']}: {result['error']['data']['message']}\n"
                      f"{result['error']['data']['debug']}")
        return result['result']

    def test_get_kpi_summary(self):
        self.kpi_providers = [
            ('some_module', lambda cr, uid: ['some_module result 1', 'some_module result 2']),
            ('another_module', lambda cr, uid: ['another_module result 1', 'another_module result 2']),
        ]

        params = {
            'credentials': [[self.env.cr.dbname, self.kpi_user_api_key]],
        }
        result = self._make_json_request('/kpi/summary', json={'params': params})
        self.assertCountEqual(result, {
            self.env.cr.dbname: [
                'another_module result 1',
                'another_module result 2',
                'some_module result 1',
                'some_module result 2',
            ],
        })

    def test_get_kpi_summary_with_invalid_credential(self):
        params = {
            'credentials': [[self.env.cr.dbname, 'invalid_token']],
        }
        result = self._make_json_request('/kpi/summary', json={'params': params})
        self.assertEqual(result, {
            self.env.cr.dbname: {'error': 'Invalid apikey'},
        })

    def test_get_kpi_summary_on_unexistant_database(self):
        # Avoid leaking information about missing database to prevent scanning databases hosted on the same server
        params = {
            'credentials': [['missing-database', 'any_token']],
        }
        result = self._make_json_request('/kpi/summary', json={'params': params})
        self.assertEqual(result, {
            'missing-database': {'error': 'Invalid apikey'},
        })

    def test_get_kpi_summary_limits_credentials_count(self):
        credentials = [['some-db', 'some_token']] * 501
        params = {'credentials': credentials}
        response = self.url_open('/kpi/summary', json={'params': params})
        response.raise_for_status()
        result = response.json()
        self.assertEqual(result['error']['data']['message'], 'Too many credentials')
