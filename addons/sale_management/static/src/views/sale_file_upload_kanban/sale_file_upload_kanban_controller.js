import { SaleFileUploadKanbanController as BaseSaleFileUploadKanbanController } from '@sale/views/sale_file_upload_kanban/sale_file_upload_kanban_controller';
import { SaleTemplateDropdown } from '@sale_management/views/sale_template_common/sale_template_dropdown';

export class SaleFileUploadKanbanController extends BaseSaleFileUploadKanbanController {
    static components = {
        ...BaseSaleFileUploadKanbanController.components,
        SaleTemplateDropdown,
    };
}
