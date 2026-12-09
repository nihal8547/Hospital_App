import { Module } from '@nestjs/common';
import { MedicinesModule } from '../medicines/medicines.module.js';
import { PatientsModule } from '../patients/patients.module.js';
import { HomeController } from './home.controller.js';

@Module({ imports: [PatientsModule, MedicinesModule], controllers: [HomeController] })
export class HomeModule {}
