import { registry } from '@web/core/registry';
import { SaleListRenderer } from '@sale/views/sale_onboarding_list/sale_onboarding_list_renderer';
import { saleManagementFileUploadListView } from '../sale_file_upload_list/sale_file_upload_list_view';

export const saleManagementOnboardingListView = {
    ...saleManagementFileUploadListView,
    Renderer: SaleListRenderer,
};

registry
    .category('views')
    .add('sale_onboarding_list', saleManagementOnboardingListView, { force: true });
