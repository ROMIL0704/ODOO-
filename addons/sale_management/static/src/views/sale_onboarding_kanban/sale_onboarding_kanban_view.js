import { registry } from '@web/core/registry';
import { SaleKanbanRenderer } from '@sale/views/sale_onboarding_kanban/sale_onboarding_kanban_renderer';
import { saleManagementFileUploadKanbanView } from '../sale_file_upload_kanban/sale_file_upload_kanban_view';

export const saleManagementOnboardingKanbanView = {
    ...saleManagementFileUploadKanbanView,
    Renderer: SaleKanbanRenderer,
};

registry
    .category('views')
    .add('sale_onboarding_kanban', saleManagementOnboardingKanbanView, { force: true });
