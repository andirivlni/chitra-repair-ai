import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  console.log("Seeding Chitra Paratama Workshop data to Neon PostgreSQL...");

  // 1. Cameras
  const cctv1 = await prisma.camera.upsert({
    where: { code: "cctv-01" },
    update: {
      name: "CCTV 01",
      location: "Repair WS 1",
    },
    create: {
      code: "cctv-01",
      name: "CCTV 01",
      location: "Repair WS 1",
      status: "online",
      streamType: "simulation",
    },
  });

  const cctv2 = await prisma.camera.upsert({
    where: { code: "cctv-02" },
    update: {
      name: "CCTV 02",
      location: "Repair WS 2",
      status: "online",
      streamUrl: "/video/repair-ws-2.mp4",
    },
    create: {
      code: "cctv-02",
      name: "CCTV 02",
      location: "Repair WS 2",
      status: "online",
      streamType: "simulation",
      streamUrl: "/video/repair-ws-2.mp4",
    },
  });

  // Delete CCTV 03 if exists in DB
  await prisma.camera.deleteMany({
    where: { code: "cctv-03" },
  });

  // 2. Zones for CCTV 01 & CCTV 02
  const existingCctv2Zones = await prisma.zone.findMany({
    where: { cameraId: cctv2.id },
  });
  if (existingCctv2Zones.length === 0) {
    await prisma.zone.createMany({
      data: [
        {
          code: "Z1",
          name: "Repair Bay A",
          color: "#eab308",
          cameraId: cctv2.id,
          pointsJson: JSON.stringify([
            { x: 18, y: 84 },
            { x: 30, y: 50 },
            { x: 62, y: 52 },
            { x: 56, y: 88 },
          ]),
        },
        {
          code: "Z2",
          name: "Repair Bay B",
          color: "#9333ea",
          cameraId: cctv2.id,
          pointsJson: JSON.stringify([
            { x: 26, y: 36 },
            { x: 46, y: 32 },
            { x: 56, y: 44 },
            { x: 31, y: 48 },
          ]),
        },
        {
          code: "Z3",
          name: "Support Area",
          color: "#06b6d4",
          cameraId: cctv2.id,
          pointsJson: JSON.stringify([
            { x: 68, y: 34 },
            { x: 86, y: 36 },
            { x: 83, y: 80 },
            { x: 64, y: 76 },
          ]),
        },
      ],
    });
  }
  const existingZones = await prisma.zone.findMany({
    where: { cameraId: cctv1.id },
  });

  if (existingZones.length === 0) {
    const z1 = await prisma.zone.create({
      data: {
        code: "Z1",
        name: "Repair Bay A",
        color: "#eab308",
        cameraId: cctv1.id,
        pointsJson: JSON.stringify([
          { x: 11, y: 88 },
          { x: 26, y: 46 },
          { x: 64, y: 49 },
          { x: 58, y: 92 },
        ]),
      },
    });

    const z2 = await prisma.zone.create({
      data: {
        code: "Z2",
        name: "Repair Bay B",
        color: "#9333ea",
        cameraId: cctv1.id,
        pointsJson: JSON.stringify([
          { x: 24, y: 31 },
          { x: 46, y: 27 },
          { x: 56, y: 39 },
          { x: 29, y: 43 },
        ]),
      },
    });

    const z3 = await prisma.zone.create({
      data: {
        code: "Z3",
        name: "Support Area",
        color: "#06b6d4",
        cameraId: cctv1.id,
        pointsJson: JSON.stringify([
          { x: 67, y: 31 },
          { x: 86, y: 34 },
          { x: 83, y: 82 },
          { x: 63, y: 78 },
        ]),
      },
    });

    // Initial Durations for Shift 1
    const today = new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10);
    await prisma.shiftDuration.createMany({
      data: [
        {
          zoneId: z1.id,
          shiftName: "Shift 1",
          date: today,
          repairingMinutes: 320,
          notRepairingMinutes: 80,
        },
        {
          zoneId: z2.id,
          shiftName: "Shift 1",
          date: today,
          repairingMinutes: 280,
          notRepairingMinutes: 140,
        },
        {
          zoneId: z3.id,
          shiftName: "Shift 1",
          date: today,
          repairingMinutes: 30,
          notRepairingMinutes: 390,
        },
      ],
    });

    // Initial Recent Detections
    await prisma.detectionEvent.createMany({
      data: [
        {
          cameraId: cctv1.id,
          zoneId: z1.id,
          label: "Repairing",
          confidence: 0.94,
          trackId: "T-03",
        },
        {
          cameraId: cctv1.id,
          zoneId: z2.id,
          label: "Repairing",
          confidence: 0.91,
          trackId: "T-06",
        },
        {
          cameraId: cctv1.id,
          zoneId: z3.id,
          label: "Not Repairing",
          confidence: 0.81,
          trackId: "T-09",
        },
      ],
    });
  }

  // 3. AI Models
  const existingModels = await prisma.aIModelConfig.findMany();
  if (existingModels.length === 0) {
    await prisma.aIModelConfig.createMany({
      data: [
        {
          name: "YOLO Workshop Activity (exp-5.pt)",
          version: "5.0.0",
          source: "Afi Vision",
          classes: "Repairing,Not Working,Sweeping,Moving Tire",
          confidenceThreshold: 0.35,
          active: true,
          workflowName: "Workshop Activity 4-Class YOLO26s (exp-5)",
          endpointUrl: "/api/events",
          fileName: "exp-5.pt",
        },
        {
          name: "YOLO Workshop Activity (exp-4.pt)",
          version: "4.0.0",
          source: "Afi Vision",
          classes: "Repairing,Not Working,Sweeping,Moving Tire",
          confidenceThreshold: 0.35,
          active: false,
          workflowName: "Workshop Activity 4-Class YOLO (exp-4)",
          endpointUrl: "/api/events",
          fileName: "exp-4.pt",
        },
        {
          name: "Repair Activity v1.0",
          version: "1.0.0",
          source: "Afi Vision",
          classes: "Repairing,Not Repairing",
          confidenceThreshold: 0.7,
          active: false,
          workflowName: "Workshop Repair Multi-Zone + Timer",
          endpointUrl: "/api/events",
        },
        {
          name: "RF-DETR Baseline",
          version: "0.9.2",
          source: "Afi Vision",
          classes: "Repairing,Not Repairing",
          confidenceThreshold: 0.65,
          active: false,
          workflowName: "Baseline Detection",
          endpointUrl: "/api/events",
        },
      ],
    });
  }

  console.log("Seeding to Neon PostgreSQL finished successfully!");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
