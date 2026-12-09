import { Module } from '@nestjs/common';
import { PatientsModule } from '../patients/patients.module.js';
import { ResultsController } from './results.controller.js';
import { ResultsService } from './results.service.js';

@Module({ imports: [PatientsModule], controllers: [ResultsController], providers: [ResultsService] })
export class ResultsModule {}
