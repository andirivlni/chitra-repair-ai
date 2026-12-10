import { DEFAULT_CAMERAS } from "@/lib/mock-data";
import { prisma } from "@/lib/prisma";

const LEGACY_CAMERA_LOCATIONS: Record<string, string> = {
  "cctv-01": "Repair Workshop",
  "cctv-02": "Bay C & Wash Area",
};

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
      continue;
    }

    const patch: { streamUrl?: string; location?: string } = {};
    if (
      existing.streamType === "simulation" &&
      !existing.streamUrl &&
      def.streamUrl
    ) {
      patch.streamUrl = def.streamUrl;
    }
    if (existing.location === LEGACY_CAMERA_LOCATIONS[def.id]) {
      patch.location = def.location;
    }

    if (Object.keys(patch).length > 0) {
      const updated = await prisma.camera.update({
        where: { id: existing.id },
        data: patch,
      });
      byCode.set(updated.code, updated);
    }
  }

  return byCode;
}
