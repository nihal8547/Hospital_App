import { Module } from '@nestjs/common';
import { AccountController } from './account.controller.js';
import { PatientsController } from './patients.controller.js';
import { PatientsService } from './patients.service.js';

@Module({ controllers: [PatientsController, AccountController], providers: [PatientsService], exports: [PatientsService] })
export class PatientsModule {}
