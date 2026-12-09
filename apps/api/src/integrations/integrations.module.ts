import { Global, Module } from '@nestjs/common';
import { StaffGuard } from '../staff/staff.guard.js';
import { ApiClientsService, ApiKeyGuard } from './api-clients.js';
import { EmrConnections } from './emr-connections.js';
import { ExtApiController } from './ext-api.controller.js';
import { ImportService } from './import.service.js';
import { InboundWebhookController } from './inbound-webhook.controller.js';
import { IntegrationsController } from './integrations.controller.js';
import { SyncService } from './sync.service.js';
import { WebhooksService } from './webhooks.service.js';

/** Global so booking and result release can emit outbound webhook events. */
@Global()
@Module({
  controllers: [IntegrationsController, InboundWebhookController, ExtApiController],
  providers: [ImportService, EmrConnections, SyncService, ApiClientsService, ApiKeyGuard, WebhooksService, StaffGuard],
  exports: [WebhooksService],
})
export class IntegrationsModule {}
