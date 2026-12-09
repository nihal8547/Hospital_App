// Demo data for local development. Never run against production.
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.js';

try {
  process.loadEnvFile('.env');
} catch {
  /* use real environment */
}
if (process.env['NODE_ENV'] === 'production') throw new Error('Refusing to seed production');

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env['DATABASE_URL']! }) });

const DEMO_PHONE = '+97455000001';

async function main() {
  const westBay = await prisma.branch.create({
    data: { nameEn: 'West Bay Clinic', nameAr: 'عيادة الخليج الغربي', address: 'West Bay, Doha', latitude: 25.3236, longitude: 51.5311 },
  });
  const alWakra = await prisma.branch.create({
    data: { nameEn: 'Al Wakra Clinic', nameAr: 'عيادة الوكرة', address: 'Al Wakra', latitude: 25.1659, longitude: 51.5976 },
  });

  const doctors = await Promise.all([
    prisma.practitioner.create({ data: { licenseNumber: 'DHP-10001', nameEn: 'Dr. Aisha Al-Kuwari', nameAr: 'د. عائشة الكواري', specialty: 'Family Medicine', languages: ['ar', 'en'], gender: 'FEMALE', branchId: westBay.id } }),
    prisma.practitioner.create({ data: { licenseNumber: 'DHP-10002', nameEn: 'Dr. Rahul Menon', nameAr: 'د. راهول مينون', specialty: 'Internal Medicine', languages: ['en', 'ml', 'hi'], gender: 'MALE', branchId: westBay.id } }),
    prisma.practitioner.create({ data: { licenseNumber: 'DHP-10003', nameEn: 'Dr. Omar Haddad', nameAr: 'د. عمر حداد', specialty: 'Pediatrics', languages: ['ar', 'en'], gender: 'MALE', branchId: alWakra.id } }),
  ]);

  // 20-minute slots, 09:00 to 13:00 Qatar time, for the next 7 days.
  const today = new Date();
  for (let d = 0; d < 7; d++) {
    const day = new Date(today.getTime() + d * 86_400_000).toISOString().slice(0, 10);
    for (const doc of doctors) {
      const data = [];
      for (let m = 9 * 60; m < 13 * 60; m += 20) {
        const hh = String(Math.floor(m / 60)).padStart(2, '0');
        const mm = String(m % 60).padStart(2, '0');
        const startsAt = new Date(`${day}T${hh}:${mm}:00+03:00`);
        data.push({ practitionerId: doc.id, branchId: doc.branchId, startsAt, endsAt: new Date(startsAt.getTime() + 20 * 60_000) });
      }
      await prisma.slot.createMany({ data, skipDuplicates: true });
    }
  }

  const account = await prisma.account.upsert({ where: { phone: DEMO_PHONE }, create: { phone: DEMO_PHONE, language: 'en' }, update: {} });
  const patient = await prisma.patient.create({
    data: {
      fullNameEn: 'Demo Patient',
      fullNameAr: 'مريض تجريبي',
      dateOfBirth: new Date('1990-05-14'),
      gender: 'MALE',
      links: { create: { accountId: account.id, relationship: 'SELF' } },
    },
  });

  const hba1c = [
    { months: 9, value: '7.4', flag: 'HIGH' as const },
    { months: 5, value: '6.8', flag: 'HIGH' as const },
    { months: 1, value: '6.1', flag: 'NORMAL' as const },
  ];
  for (const r of hba1c) {
    const issuedAt = new Date(today.getTime() - r.months * 30 * 86_400_000);
    await prisma.diagnosticReport.create({
      data: {
        patientId: patient.id,
        title: 'Diabetes panel',
        category: 'LAB',
        issuedAt,
        releasedAt: issuedAt,
        releasedBy: doctors[1]!.nameEn,
        observations: {
          create: [
            { code: '4548-4', name: 'HbA1c', value: r.value, unit: '%', referenceLow: 4, referenceHigh: 5.6, flag: r.flag },
            { code: '1558-6', name: 'Fasting glucose', value: r.flag === 'HIGH' ? '7.2' : '5.4', unit: 'mmol/L', referenceLow: 3.9, referenceHigh: 5.6, flag: r.flag },
          ],
        },
      },
    });
  }
  // A report still waiting for doctor release: must NOT be visible to the patient.
  await prisma.diagnosticReport.create({
    data: { patientId: patient.id, title: 'Lipid profile', category: 'LAB', issuedAt: today, releasedAt: null },
  });

  await prisma.prescription.create({
    data: {
      patientId: patient.id,
      drugName: 'Metformin 500 mg tablet',
      dose: '1 tablet',
      frequency: 'Twice daily with meals',
      durationDays: 90,
      instructions: 'Take with breakfast and dinner.',
      prescribedBy: doctors[1]!.nameEn,
      prescribedAt: new Date(today.getTime() - 30 * 86_400_000),
      endsAt: new Date(today.getTime() + 60 * 86_400_000),
    },
  });

  console.log(`Seeded. Log in with ${DEMO_PHONE}; the OTP code prints in the API log.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
