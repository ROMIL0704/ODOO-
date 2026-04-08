from odoo import fields, models


class CalendarEventMultiDeleteWizard(models.TransientModel):
    _name = 'calendar.event.multi.delete.wizard'
    _description = 'Calendar Event Multi Delete Wizard'

    def _default_delete_wizard_ids(self):
        event_ids = self.env.context.get('active_model') == 'calendar.event' and self.env.context.get('active_ids') or []
        return [fields.Command.create({'calendar_event_id': event_id}) for event_id in event_ids]

    delete_wizard_ids = fields.One2many('calendar.event.delete.wizard', 'multi_delete_wizard_id', default=_default_delete_wizard_ids)

    def action_delete(self):
        self.delete_wizard_ids.calendar_event_id.unlink()
        return {'type': 'ir.actions.client', 'tag': 'soft_reload'}

    def action_send_mails_and_delete(self):
        self.env['mail.mail'].sudo().create([wizard._prepare_mail_values() for wizard in self.delete_wizard_ids])
        return self.action_delete()
