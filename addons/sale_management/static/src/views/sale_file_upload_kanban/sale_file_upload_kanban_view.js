import { registry } from '@web/core/registry';
import { saleFileUploadKanbanView } from '@sale/views/sale_file_upload_kanban/sale_file_upload_kanban_view';
import { SaleFileUploadKanbanController } from './sale_file_upload_kanban_controller';

export const saleManagementFileUploadKanbanView = {
    ...saleFileUploadKanbanView,
    Controller: SaleFileUploadKanbanController,
    buttonTemplate: 'sale.SaleTemplateKanbanView.Buttons',
};

registry
    .category('views')
    .add('sale_file_upload_kanban', saleManagementFileUploadKanbanView, { force: true });
