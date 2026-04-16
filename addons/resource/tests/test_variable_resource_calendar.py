# Part of Odoo. See LICENSE file for full copyright and licensing details.
from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

from odoo.exceptions import UserError
from odoo.tests import Form
from odoo.tests.common import TransactionCase


class TestVariableResourceCalendar(TransactionCase):

    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        cls.variable_calendar, cls.fixed_calendar = cls.env['resource.calendar'].create([{
            'name': 'Test Variable Calendar',
            'calendar_type': 'variable',
        }, {
            'name': 'Test Fixed Calendar',
            'calendar_type': 'fixed',
        }])

    def test_attendance_intervals_batch_variable_calendar(self):
        """Test that _attendance_intervals_batch returns only attendances in the selected date range"""
        start = date(1, 1, 1)
        self.variable_calendar.attendance_ids = [(5, 0, 0)] + [
            (0, 0,
                {
                    'date': start + timedelta(days=day, weeks=week),
                    'hour_from': hour,
                    'hour_to': hour + 4,
                    'recurrency': True,
                    'recurrency_type': 'weeks',
                    'recurrency_interval': 2,
                })
            for day in range(5)
            for week in range(2)
            for hour in [8, 13]
        ]

        tz = ZoneInfo('UTC')
        start_dt = datetime(2025, 11, 10, 0, 0, 0, tzinfo=tz)
        end_dt = datetime(2025, 11, 20, 23, 59, 59, tzinfo=tz)

        intervals = self.variable_calendar._attendance_intervals_batch(start_dt, end_dt)[False]

        # Should only take attendance with date between Nov 10 and Nov 20 (18 attendances)
        # Attendances based on dayofweek are ignored in variable calendars
        self.assertEqual(len(intervals), 18, "Should have 18 attendance in range")
        self.assertEqual(intervals._items[0][0:2], (datetime(2025, 11, 10, 8, 0, tzinfo=tz), datetime(2025, 11, 10, 12, 0, tzinfo=tz)))
        self.assertEqual(intervals._items[-1][0:2], (datetime(2025, 11, 20, 13, 0, tzinfo=tz), datetime(2025, 11, 20, 17, 0, tzinfo=tz)))

    def test_copy_from_week(self):
        """Test copying attendances from one week to another"""
        source_date = date(2026, 1, 7)
        target_date = date(2026, 1, 14)

        source_monday = date(2026, 1, 5)
        self.variable_calendar.attendance_ids = [(5, 0, 0)] + [
            (0, 0,
                {
                    'date': source_monday + timedelta(days=weekday),
                    'hour_from': 8,
                    'hour_to': 17,
                })
            for weekday in range(0, 5)
        ]

        self.assertEqual(len(self.variable_calendar.attendance_ids.filtered_domain([
            ('date', '>=', date(2026, 1, 12)),
            ('date', '<=', date(2026, 1, 18)),
        ])), 0, "Should have 0 attendances in target week")

        self.variable_calendar.copy_from(source_date, target_date)

        target_attendances = self.variable_calendar.attendance_ids.filtered_domain([
            ('date', '>=', date(2026, 1, 12)),
            ('date', '<=', date(2026, 1, 18)),
        ])

        self.assertEqual(len(target_attendances), 5, "Should have 5 attendances in target week")

        target_monday = date(2026, 1, 12)
        for weekday in range(0, 5):
            att_date = target_monday + timedelta(days=weekday)
            matching_atts = target_attendances.filtered(lambda att: att.date == att_date and att.hour_from == 8 and att.hour_to == 17)
            self.assertEqual(len(matching_atts), 1, f"Should have attendance on {att_date} from 8 to 17")
        self.assertFalse(target_attendances.filtered(lambda att: int(att.dayofweek) >= 5), "Should have no attendance on weekends")

    def test_dayofweek_compute(self):
        """Test that the dayofweek is correctly computed based on the date"""
        attendance = self.env['resource.calendar.attendance'].create({
            'calendar_id': self.variable_calendar.id,
            'date': date(1, 1, 5),  # This is a Friday
            'hour_from': 8,
            'hour_to': 17,
        })
        self.assertEqual(attendance.dayofweek, '4', "Attendance on Friday should have dayofweek 4")

        attendance.date = date(1, 1, 3)  # This is a Wednesday
        self.assertEqual(attendance.dayofweek, '2', "Attendance on Wednesday should have dayofweek 2")

        attendance = self.env['resource.calendar.attendance'].create({
            'calendar_id': self.fixed_calendar.id,
            'dayofweek': '1',
            'hour_from': 8,
            'hour_to': 17,
        })
        self.assertEqual(attendance.dayofweek, '1', "Attendance with no date should keep the manually set dayofweek")

    def test_change_calendar_type(self):
        calendar = self.env['resource.calendar'].create({
            'name': 'Test Attendance Unlinking',
            # By default it should be fixed schedule type
        })
        self.assertGreaterEqual(len(calendar.attendance_ids), 5, "Should have default attendances created.")

        with Form(calendar) as calendar_form:
            # Should NOT raise an error.
            calendar_form.calendar_type = 'variable'

        self.assertEqual(len(calendar.attendance_ids), 0, "Changing schedule type should unlink attendances of the other type")

        self.env['resource.calendar.attendance'].create({
            'calendar_id': calendar.id,
            'date': date(2025, 1, 1),
            'hour_from': 8,
            'hour_to': 17,
        })
        calendar.calendar_type = 'fixed'
        self.assertEqual(len(calendar.attendance_ids), 0, "Changing schedule type should unlink attendances of the other type")

        calendar = self.env['resource.calendar'].create({
            'name': 'Test Attendance Unlinking 2',
            'calendar_type': 'variable',
        })
        self.assertEqual(len(calendar.attendance_ids), 0, "Variable calendar should not have default attendances created.")

    def setup_collision(self):
        """
        DB = Duration Based; TB = Time Based

        R1 : 1d + 2025-01-02  -  duration: 2h; hour_from: 6h; hour_to: 8h; until: 2025-01-25;
        R2 : 1w + 2025-01-01  -  duration: 8h; hour_from: 8h; hour_to: 16h; until: 2025-01-31;
        R4 : 2d + 2025-01-03  -  duration: 1h; hour_from: 16h; hour_to: 17h;
        R8 : 0  + 2025-01-26  -  duration: 2h;

        2025-01 -----
        S|M|T|W|T|F|S
              2 9 5 1
        5 1 5 3 5 1 5
        1 5 1 7 1 5 1
        5 1 5 3 5 1 5
        8 4 8 6 8 4
        """

        self.variable_calendar.attendance_ids = [(5, 0, 0),
            (0, 0, {
                'hour_from': 6,
                'hour_to': 8,
                'recurrency': True,
                'date': "2025-01-02",
                'recurrency_interval': 1,
                'recurrency_type': "days",
                'recurrency_until': "2025-01-25",
            }),
            (0, 0, {
                'hour_from': 8,
                'hour_to': 16,
                'recurrency': True,
                'date': "2025-01-01",
                'recurrency_interval': 1,
                'recurrency_type': "weeks",
                'recurrency_until': "2025-01-31",
            }),
            (0, 0, {
                'hour_from': 16,
                'hour_to': 17,
                'recurrency': True,
                'date': "2025-01-03",
                'recurrency_interval': 2,
                'recurrency_type': "days",
            }),
            (0, 0, {
                'duration_hours': 2,
                'recurrency': True,
                'date': "2025-01-26",
                'recurrency_interval': 2,
                'recurrency_type': "days",
            }),
        ]

    def test_collision_overlap_adhoc_recurrence(self):
        self.setup_collision()
        with self.assertRaises(UserError):
            self.env["resource.calendar.attendance"].create([
                {
                    'calendar_id': self.variable_calendar.id,
                    'hour_from': 7,
                    'hour_to': 9,
                    'date': '2025-01-08',
                },
            ])

    def test_collision_overlap_recurrence_recurrence(self):
        self.setup_collision()
        with self.assertRaises(UserError):
            self.env["resource.calendar.attendance"].create([
                {
                    'calendar_id': self.variable_calendar.id,
                    'hour_from': 7,
                    'hour_to': 9,
                    'recurrency': True,
                    'recurrency_interval': 1,
                    'recurrency_type': "weeks",
                    'date': '2025-01-08',
                },
            ])

    def test_collision_overlap_adhoc_adhoc(self):
        self.env["resource.calendar.attendance"].create([
            {
                'calendar_id': self.variable_calendar.id,
                'hour_from': 7,
                'hour_to': 9,
                'date': '2024-12-31',
            },
        ])
        with self.assertRaises(UserError):
            self.env["resource.calendar.attendance"].create([
                {
                    'calendar_id': self.variable_calendar.id,
                    'hour_from': 8,
                    'hour_to': 10,
                    'date': '2024-12-31',
                },
            ])

    def test_collision_overlap_recurrence_adhoc(self):
        self.env["resource.calendar.attendance"].create([
            {
                'calendar_id': self.variable_calendar.id,
                'hour_from': 7,
                'hour_to': 9,
                'recurrency': True,
                'recurrency_interval': 1,
                'recurrency_type': "days",
                'date': '2024-12-01',
            },
        ])
        with self.assertRaises(UserError):
            self.env["resource.calendar.attendance"].create([
                {
                    'calendar_id': self.variable_calendar.id,
                    'hour_from': 8,
                    'hour_to': 10,
                    'date': '2024-12-31',
                },
            ])

    def test_collision_duration_adhoc_on_3recurrences(self):
        """
        Adhoc that can make a day with multiple recurrence collision the total duration exceed 24h
        R1: 2h
        R2: 8h
        R3: 1h
        On 2025-01-15: R123 = 11h => +13h not possible
        """
        self.setup_collision()
        self.variable_calendar.attendance_ids.duration_based = True
        with self.assertRaises(UserError):
            self.env["resource.calendar.attendance"].create([
                {
                    'calendar_id': self.variable_calendar.id,
                    'duration_hours': 13.1,
                    'date': '2025-01-15',
                },
            ])
        self.env["resource.calendar.attendance"].create([
            {
                'calendar_id': self.variable_calendar.id,
                'duration_hours': 13,
                'date': '2025-01-15',
            },
        ])

    def test_collision_duration_recurrency_on_3recurrences(self):
        """
        Adhoc that can make a day with multiple recurrence collision the total duration exceed 24h
        R1: 2h
        R2: 8h
        R3: 1h
        On 2025-01-15: R123 = 11h => +13h not possible
        """
        self.setup_collision()
        self.variable_calendar.attendance_ids.duration_based = True
        with self.assertRaises(UserError):
            self.env["resource.calendar.attendance"].create([
                {
                    'calendar_id': self.variable_calendar.id,
                    'duration_hours': 13.1,
                    'recurrency': True,
                    'recurrency_interval': 1,
                    'recurrency_type': 'days',
                    'date': '2025-01-12',
                },
            ])
        self.env["resource.calendar.attendance"].create([
            {
                'calendar_id': self.variable_calendar.id,
                'duration_hours': 13,
                'recurrency': True,
                'recurrency_interval': 1,
                'recurrency_type': 'days',
                'date': '2025-01-12',
            },
        ])

    def test_exclusion_first_occurence(self):
        date_to_exclude = date(2025, 1, 1)
        recurrency = self.env["resource.calendar.attendance"].create([{
            'calendar_id': self.variable_calendar.id,
            'duration_hours': 12,
            'recurrency': True,
            'recurrency_interval': 1,
            'recurrency_type': 'days',
            'date': date_to_exclude,
        }])
        recurrency.exclude_occurence('2025-01-01')
        result = self.variable_calendar.attendance_ids._filter_by_date(date_to_exclude)
        self.assertEqual(len(result), 0)

    def test_exclusion_allows_new_adhoc_on_excluded_date(self):
        """Excluding an occurrence should allow a new adhoc attendance to overlap that date without raising"""
        recurrency = self.env["resource.calendar.attendance"].create({
            'calendar_id': self.variable_calendar.id,
            'hour_from': 8,
            'hour_to': 12,
            'recurrency': True,
            'recurrency_interval': 1,
            'recurrency_type': 'days',
            'date': date(2025, 1, 1),
        })
        recurrency.exclude_occurence('2025-01-05')

        # 2025-01-05 overlaps R1's time range (8-12) but its occurrence is excluded → no error
        self.env["resource.calendar.attendance"].create({
            'calendar_id': self.variable_calendar.id,
            'hour_from': 9,
            'hour_to': 11,
            'date': date(2025, 1, 5),
        })

    def test_exclusion_allows_new_recurrence_on_excluded_date(self):
        """Excluding an occurrence should allow a new recurrence whose only conflicting date is the excluded one"""
        recurrency = self.env["resource.calendar.attendance"].create({
            'calendar_id': self.variable_calendar.id,
            'hour_from': 8,
            'hour_to': 12,
            'recurrency': True,
            'recurrency_interval': 1,
            'recurrency_type': 'days',
            'date': date(2025, 1, 1),
            'recurrency_until': date(2025, 1, 10),
        })
        recurrency.exclude_occurence('2025-01-05')

        # New recurrence scoped to 2025-01-05 only (recurrency_until == date): its sole occurrence
        # overlaps R1's time range (8-12) but that date is excluded → no error
        self.env["resource.calendar.attendance"].create({
            'calendar_id': self.variable_calendar.id,
            'hour_from': 9,
            'hour_to': 11,
            'recurrency': True,
            'recurrency_interval': 1,
            'recurrency_type': 'days',
            'date': date(2025, 1, 5),
            'recurrency_until': date(2025, 1, 5),
        })

    def test_recurrency_count_one_occurrence(self):
        """Test that setting recurrency_count to 1 computes recurrency_until equal to the attendance date."""
        attendance = self.env["resource.calendar.attendance"].create({
            'calendar_id': self.variable_calendar.id,
            'date': date(2025, 3, 10),
            'hour_from': 8,
            'hour_to': 12,
            'recurrency': True,
            'recurrency_interval': 1,
            'recurrency_type': 'weeks',
            'recurrency_end_type': 'times',
            'recurrency_count': 1,
        })
        self.assertEqual(attendance.recurrency_until, date(2025, 3, 10),
            "With 1 occurrence, recurrency_until should equal the attendance date")
