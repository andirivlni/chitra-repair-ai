import { DEFAULT_CAMERAS } from "@/lib/mock-data";
import { prisma } from "@/lib/prisma";

export async function ensureCamerasInDb() {
  const cams = await prisma.camera.findMany({
    orderBy: { code: "asc" },
  });
  const byCode = new Map(cams.map((c) => [c.code, c]));

  for (const def of DEFAULT_CAMERAS) {
    const existing = byCode.get(def.id);
    if (!existing) {
      const created = await prisma.camera.create({
        data: {
          code: def.id,
          name: def.name,
          location: def.location,
          status: def.status,
          streamType: def.streamType,
          streamUrl: def.streamUrl ?? null,
        },
      });
      byCode.set(created.code, created);
    } else if (
      existing.streamType === "simulation" &&
      !existing.streamUrl &&
      def.streamUrl
    ) {
      const updated = await prisma.camera.update({
        where: { id: existing.id },
        data: { streamUrl: def.streamUrl },
      });
      byCode.set(updated.code, updated);
    }
  }

  return byCode;
}
