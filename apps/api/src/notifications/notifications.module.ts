import { Module } from '@nestjs/common';
import { WhatsappIntegrationController, WhatsappPreferenceController } from './notifications.controller.js';
import { NotificationsService } from './notifications.service.js';

/** WhatsApp updates through n8n + Evolution API. See docs/whatsapp-automation.md. */
@Module({
  controllers: [WhatsappPreferenceController, WhatsappIntegrationController],
  providers: [NotificationsService],
  exports: [NotificationsService],
})
export class NotificationsModule {}
