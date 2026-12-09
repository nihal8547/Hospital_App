import { Module } from '@nestjs/common';
import { PatientsModule } from '../patients/patients.module.js';
import { PrescriptionsController } from './prescriptions.controller.js';

@Module({ imports: [PatientsModule], controllers: [PrescriptionsController] })
export class PrescriptionsModule {}
