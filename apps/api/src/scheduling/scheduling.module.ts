import { Module } from '@nestjs/common';
import { PatientsModule } from '../patients/patients.module.js';
import { SchedulingController } from './scheduling.controller.js';
import { SchedulingService } from './scheduling.service.js';

@Module({ imports: [PatientsModule], controllers: [SchedulingController], providers: [SchedulingService] })
export class SchedulingModule {}
