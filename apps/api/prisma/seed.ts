// Demo data for local development. Never run against production.
// Running it again wipes the local database first.
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { hashPassword } from '../src/staff/password.js';

try {
  process.loadEnvFile('.env');
} catch {
  /* use real environment */
}
if (process.env['NODE_ENV'] === 'production') throw new Error('Refusing to seed production');

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env['DATABASE_URL']! }) });

const DEMO_PHONE = '+97455000001';
const STAFF_PASSWORD = process.env['SEED_STAFF_PASSWORD'] ?? 'change-me-locally-123';
const DAY = 86_400_000;

async function wipe() {
  await prisma.$transaction([
    prisma.auditEvent.deleteMany(),
    prisma.webhookDelivery.deleteMany(),
    prisma.webhookSubscription.deleteMany(),
    prisma.apiClient.deleteMany(),
    prisma.emrConnection.deleteMany(),
    prisma.emrImport.deleteMany(),
    prisma.notification.deleteMany(),
    prisma.refillRequest.deleteMany(),
    prisma.doseLog.deleteMany(),
    prisma.prescription.deleteMany(),
    prisma.observation.deleteMany(),
    prisma.diagnosticReport.deleteMany(),
    prisma.appointment.deleteMany(),
    prisma.slot.deleteMany(),
    prisma.staffUser.deleteMany(),
    prisma.practitioner.deleteMany(),
    prisma.branch.deleteMany(),
    prisma.patientLink.deleteMany(),
    prisma.patient.deleteMany(),
    prisma.otpChallenge.deleteMany(),
    prisma.account.deleteMany(),
  ]);
}

async function main() {
  await wipe();
  const branch = (nameEn: string, nameAr: string, area: string, latitude: number, longitude: number) =>
    prisma.branch.create({ data: { nameEn, nameAr, area, address: `${area}, Doha`, latitude, longitude } });
  const [westBay, alSadd, pearl, wakrah] = await Promise.all([
    branch('West Bay Clinic', 'عيادة الخليج الغربي', 'West Bay', 25.3236, 51.5311),
    branch('Al Sadd Clinic', 'عيادة السد', 'Al Sadd', 25.2847, 51.4997),
    branch('The Pearl Clinic', 'عيادة اللؤلؤة', 'The Pearl', 25.3712, 51.5508),
    branch('Al Wakrah Clinic', 'عيادة الوكرة', 'Al Wakrah', 25.1659, 51.5976),
  ]);

  const doc = (data: Parameters<typeof prisma.practitioner.create>[0]['data']) => prisma.practitioner.create({ data });
  const doctors = await Promise.all([
    doc({ licenseNumber: 'DHP-10001', nameEn: 'Dr. Ahmed Al-Kuwari', nameAr: 'د. أحمد الكواري', specialty: 'Cardiology', title: 'Consultant Cardiologist', languages: ['ar', 'en'], gender: 'MALE', branchId: westBay.id, yearsExperience: 15, feeQar: 300, rating: 4.9, reviewCount: 212, offersVideo: true, bio: 'Heart health, blood pressure and cholesterol care. Trained at Hamad Medical Corporation and in London.' }),
    doc({ licenseNumber: 'DHP-10002', nameEn: 'Dr. Priya Nair', nameAr: 'د. بريا ناير', specialty: 'Paediatrics', title: 'Specialist Paediatrician', languages: ['en', 'ml', 'hi'], gender: 'FEMALE', branchId: alSadd.id, yearsExperience: 11, feeQar: 250, rating: 4.8, reviewCount: 187, offersVideo: true, bio: 'Care for newborns, children and teenagers, including vaccinations and growth checks.' }),
    doc({ licenseNumber: 'DHP-10003', nameEn: 'Dr. Mona Hassan', nameAr: 'د. منى حسن', specialty: 'Dermatology', title: 'Consultant Dermatologist', languages: ['ar', 'en'], gender: 'FEMALE', branchId: pearl.id, yearsExperience: 13, feeQar: 350, rating: 4.7, reviewCount: 143, bio: 'Skin, hair and nail conditions for adults and children.' }),
    doc({ licenseNumber: 'DHP-10004', nameEn: 'Dr. Yousef Saleh', nameAr: 'د. يوسف صالح', specialty: 'General Practice', title: 'General Practitioner', languages: ['ar', 'en'], gender: 'MALE', branchId: wakrah.id, yearsExperience: 8, feeQar: 150, rating: 4.6, reviewCount: 98, offersVideo: true, slotMinutes: 15, bio: 'Everyday health problems, check-ups and diabetes follow-up.' }),
  ]);
  const [kuwari, nair, , saleh] = doctors;

  // Slots 09:00 to 13:00 and 16:00 to 19:00 Qatar time for 14 days, no Fridays.
  const today = new Date();
  for (let d = 0; d < 14; d++) {
    const date = new Date(today.getTime() + d * DAY);
    const day = new Date(date.getTime() + 3 * 3_600_000).toISOString().slice(0, 10);
    if (new Date(`${day}T12:00:00+03:00`).getUTCDay() === 5) continue;
    for (const p of doctors) {
      const data = [];
      for (const [from, to] of [[9 * 60, 13 * 60], [16 * 60, 19 * 60]] as const) {
        for (let m = from; m < to; m += p.slotMinutes) {
          const startsAt = new Date(`${day}T${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}:00+03:00`);
          data.push({ practitionerId: p.id, branchId: p.branchId, startsAt, endsAt: new Date(startsAt.getTime() + p.slotMinutes * 60_000) });
        }
      }
      await prisma.slot.createMany({ data, skipDuplicates: true });
    }
  }

  const account = await prisma.account.create({ data: { phone: DEMO_PHONE, language: 'en' } });
  const patient = await prisma.patient.create({
    data: {
      mrn: 'CLN-000101',
      qid: '28935600101',
      fullNameEn: 'Mohammed Rahman',
      fullNameAr: 'محمد رحمن',
      dateOfBirth: new Date('1989-05-14'),
      gender: 'MALE',
      bloodGroup: 'B+',
      allergies: 'Penicillin',
      phone: DEMO_PHONE,
      links: { create: { accountId: account.id, relationship: 'SELF' } },
    },
  });
  const family = [
    { fullNameEn: 'Sara Rahman', fullNameAr: 'سارة رحمن', dateOfBirth: new Date('1992-09-02'), gender: 'FEMALE' as const, relationship: 'SPOUSE' as const },
    { fullNameEn: 'Adam Rahman', fullNameAr: 'آدم رحمن', dateOfBirth: new Date('2019-03-21'), gender: 'MALE' as const, relationship: 'CHILD' as const },
  ];
  const [, child] = await Promise.all(
    family.map(({ relationship, ...data }) => prisma.patient.create({ data: { ...data, links: { create: { accountId: account.id, relationship } } } })),
  );

  // An upcoming booking for the child, so Home and Family show a next appointment.
  const childSlot = await prisma.slot.findFirst({ where: { practitionerId: nair!.id, startsAt: { gt: new Date(today.getTime() + 2 * DAY) } }, orderBy: { startsAt: 'asc' } });
  if (childSlot) {
    await prisma.appointment.create({
      data: { slotId: childSlot.id, patientId: child!.id, bookedById: account.id, status: 'BOOKED', bookingRef: 'QA-48213', amountQar: nair!.feeQar, paymentMethod: 'PAY_AT_CLINIC', paymentStatus: 'UNPAID', reason: 'Vaccination' },
    });
  }

  // HbA1c trend over a year, the newest still a little high.
  const hba1c = ['7.8', '7.5', '7.2', '7.0', '6.9', '6.8'];
  for (const [i, value] of hba1c.entries()) {
    const issuedAt = new Date(today.getTime() - (hba1c.length - i) * 60 * DAY);
    const high = Number(value) > 5.6;
    await prisma.diagnosticReport.create({
      data: {
        patientId: patient.id,
        title: 'Diabetes panel',
        category: 'LAB',
        issuedAt,
        releasedAt: issuedAt,
        releasedBy: saleh!.nameEn,
        orderedBy: saleh!.nameEn,
        doctorNote: i === hba1c.length - 1 ? 'Good progress. Keep taking Metformin and walking daily. We will check again in 3 months.' : null,
        observations: {
          create: [
            { code: '4548-4', name: 'HbA1c', value, unit: '%', referenceLow: 4, referenceHigh: 5.6, flag: high ? 'HIGH' : 'NORMAL' },
            { code: '1558-6', name: 'Fasting glucose', value: high ? '6.4' : '5.3', unit: 'mmol/L', referenceLow: 3.9, referenceHigh: 5.6, flag: high ? 'HIGH' : 'NORMAL' },
          ],
        },
      },
    });
  }
  const cbcAt = new Date(today.getTime() - 5 * DAY);
  await prisma.diagnosticReport.create({
    data: {
      patientId: patient.id, title: 'Complete blood count', category: 'LAB', issuedAt: cbcAt, releasedAt: cbcAt, releasedBy: saleh!.nameEn, orderedBy: saleh!.nameEn,
      observations: { create: [
        { code: '718-7', name: 'Haemoglobin', value: '14.2', unit: 'g/dL', referenceLow: 13, referenceHigh: 17, flag: 'NORMAL' },
        { code: '6690-2', name: 'White cells', value: '6.8', unit: '10^9/L', referenceLow: 4, referenceHigh: 11, flag: 'NORMAL' },
        { code: '777-3', name: 'Platelets', value: '250', unit: '10^9/L', referenceLow: 150, referenceHigh: 400, flag: 'NORMAL' },
      ] },
    },
  });
  // Waiting for the doctor: must NOT be visible to the patient until released in the staff portal.
  await prisma.diagnosticReport.create({
    data: {
      patientId: patient.id, title: 'Lipid profile', category: 'LAB', issuedAt: today, orderedBy: kuwari!.nameEn,
      observations: { create: [
        { code: '2093-3', name: 'Total cholesterol', value: '5.9', unit: 'mmol/L', referenceHigh: 5.2, flag: 'HIGH' },
        { code: '2085-9', name: 'HDL cholesterol', value: '1.3', unit: 'mmol/L', referenceLow: 1, flag: 'NORMAL' },
      ] },
    },
  });

  const rx = (data: Omit<Parameters<typeof prisma.prescription.create>[0]['data'], 'patient' | 'patientId'>) =>
    prisma.prescription.create({ data: { ...data, patientId: patient.id } as Parameters<typeof prisma.prescription.create>[0]['data'] });
  await rx({ drugName: 'Metformin 500 mg', dose: '1 tablet', frequency: 'Twice daily with meals', doseTimes: ['08:00', '20:00'], durationDays: 90, instructions: 'Take with breakfast and dinner.', prescribedBy: saleh!.nameEn, prescribedAt: new Date(today.getTime() - 80 * DAY), endsAt: new Date(today.getTime() + 10 * DAY), refillsLeft: 2 });
  await rx({ drugName: 'Atorvastatin 20 mg', dose: '1 tablet', frequency: 'Once daily at night', doseTimes: ['21:00'], durationDays: 90, prescribedBy: kuwari!.nameEn, prescribedAt: new Date(today.getTime() - 30 * DAY), endsAt: new Date(today.getTime() + 60 * DAY), refillsLeft: 1 });
  await rx({ drugName: 'Vitamin D3 1000 IU', dose: '1 capsule', frequency: 'Once daily', doseTimes: ['08:00'], durationDays: 60, prescribedBy: saleh!.nameEn, prescribedAt: new Date(today.getTime() - 20 * DAY), endsAt: new Date(today.getTime() + 40 * DAY) });

  await prisma.notification.createMany({
    data: [
      { accountId: account.id, patientId: patient.id, kind: 'RESULT', title: 'New lab result ready', body: 'Your Complete blood count result is ready to view.', link: '/labs', createdAt: cbcAt },
      { accountId: account.id, patientId: child!.id, kind: 'APPOINTMENT', title: 'Appointment booked', body: `Adam's visit with ${nair!.nameEn} is confirmed.`, link: '/appointments' },
      { accountId: account.id, patientId: patient.id, kind: 'MEDICINE', title: 'Refill soon', body: 'Metformin runs out in 10 days. Request a refill in the app.', link: '/medicines' },
    ],
  });

  const passwordHash = await hashPassword(STAFF_PASSWORD);
  await prisma.staffUser.createMany({
    data: [
      { email: 'admin@clinic.local', name: 'Clinic Admin', role: 'ADMIN', passwordHash },
      { email: 'saleh@clinic.local', name: saleh!.nameEn, role: 'DOCTOR', passwordHash, practitionerId: saleh!.id },
      { email: 'kuwari@clinic.local', name: kuwari!.nameEn, role: 'DOCTOR', passwordHash, practitionerId: kuwari!.id },
      { email: 'lab@clinic.local', name: 'Lab Technician', role: 'LAB', passwordHash },
      { email: 'desk@clinic.local', name: 'Front Desk', role: 'FRONT_DESK', passwordHash },
    ],
  });

  console.log(`Seeded. Patient app: ${DEMO_PHONE} (OTP prints in the API log).`);
  console.log('Staff portal: admin@clinic.local, saleh@clinic.local, lab@clinic.local, desk@clinic.local with SEED_STAFF_PASSWORD.');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
