import { Module } from '@nestjs/common';
import { StaffAuthController } from './staff-auth.controller.js';
import { StaffController } from './staff.controller.js';
import { StaffGuard } from './staff.guard.js';
import { StaffService } from './staff.service.js';

@Module({ controllers: [StaffAuthController, StaffController], providers: [StaffService, StaffGuard] })
export class StaffModule {}
