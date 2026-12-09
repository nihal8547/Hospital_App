import { Module } from '@nestjs/common';
import { StaffGuard } from '../staff/staff.guard.js';
import { EmrConnections } from './emr-connections.js';
import { ImportService } from './import.service.js';
import { IntegrationsController } from './integrations.controller.js';

@Module({ controllers: [IntegrationsController], providers: [ImportService, EmrConnections, StaffGuard] })
export class IntegrationsModule {}
