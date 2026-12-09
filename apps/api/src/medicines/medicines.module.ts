import { Module } from '@nestjs/common';
import { PatientsModule } from '../patients/patients.module.js';
import { MedicinesController } from './medicines.controller.js';
import { MedicinesService } from './medicines.service.js';

@Module({ imports: [PatientsModule], controllers: [MedicinesController], providers: [MedicinesService], exports: [MedicinesService] })
export class MedicinesModule {}
