import { SaleFileUploadListController as BaseSaleFileUploadListController } from '@sale/views/sale_file_upload_list/sale_file_upload_list_controller';
import { SaleTemplateDropdown } from '@sale_management/views/sale_template_common/sale_template_dropdown';

export class SaleFileUploadListController extends BaseSaleFileUploadListController {
    static components = {
        ...BaseSaleFileUploadListController.components,
        SaleTemplateDropdown,
    };
}
