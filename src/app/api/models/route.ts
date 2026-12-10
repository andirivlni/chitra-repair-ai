import { NextRequest, NextResponse } from "next/server";
import { AIModelConfig as PrismaAIModelConfig } from "@prisma/client";
import { DEFAULT_MODELS } from "@/lib/mock-data";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/rbac";
import { hasMenuPermission } from "@/lib/rbac-shared";
import { ActivityClass, AIModelConfig } from "@/types/workshop";

function formatModel(row: PrismaAIModelConfig): AIModelConfig {
  const classes = row.classes
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean) as ActivityClass[];

  return {
    id: row.id,
    name: row.name,
    version: row.version,
    source: row.source === "Custom Upload" ? "Custom Upload" : "Afi Vision",
    classes:
      classes.length > 0
        ? classes
        : ["Repairing", "Not Working", "Sweeping", "Moving Tire"],
    confidenceThreshold: row.confidenceThreshold,
    active: row.active,
    uploadedAt: row.uploadedAt.toISOString().slice(0, 16).replace("T", " "),
    workflowName: row.workflowName ?? undefined,
    endpointUrl: row.endpointUrl ?? "/api/events",
    fileName: row.fileName ?? undefined,
  };
}

async function ensureDefaultModelsInDb() {
  const count = await prisma.aIModelConfig.count();
  if (count > 0) return;

  for (const m of DEFAULT_MODELS) {
    await prisma.aIModelConfig.create({
      data: {
        name: m.name,
        version: m.version,
        source: m.source,
        classes: m.classes.join(","),
        confidenceThreshold: m.confidenceThreshold,
        active: m.active,
        workflowName: m.workflowName ?? null,
        endpointUrl: m.endpointUrl ?? "/api/events",
        fileName: m.fileName ?? null,
      },
    });
  }
}

async function listFormattedModels(): Promise<AIModelConfig[]> {
  const rows = await prisma.aIModelConfig.findMany({
    orderBy: [{ active: "desc" }, { uploadedAt: "desc" }],
  });
  return rows.map(formatModel);
}

function clampThreshold(value: unknown, fallback = 0.5): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.max(0.05, Math.min(0.99, Number(value.toFixed(2))));
}

export async function GET() {
  const guard = await requireAuth();
  if (!guard.ok) return guard.response;

  const canView =
    hasMenuPermission(guard.permissions, "model_ai", "view") ||
    hasMenuPermission(guard.permissions, "overview", "view") ||
    hasMenuPermission(guard.permissions, "live_cctv", "view") ||
    hasMenuPermission(guard.permissions, "zona", "view") ||
    hasMenuPermission(guard.permissions, "cv_config", "view");
  if (!canView) {
    return NextResponse.json(
      { ok: false, code: "FORBIDDEN", error: "Akses ditolak." },
      { status: 403 }
    );
  }

  try {
    await ensureDefaultModelsInDb();
    const models = await listFormattedModels();
    return NextResponse.json({
      ok: true,
      source: "neon-postgresql",
      models,
    });
  } catch {
    return NextResponse.json(
      { ok: false, error: "Gagal mengambil daftar model dari database." },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  const guard = await requireAuth(undefined, { menu: "model_ai", action: "edit" });
  if (!guard.ok) return guard.response;

  try {
    const body = (await request.json()) as Partial<AIModelConfig>;
    const name = typeof body.name === "string" ? body.name.trim() : "";
    const version = typeof body.version === "string" ? body.version.trim() : "";

    if (!name || !version) {
      return NextResponse.json(
        { ok: false, error: "Field 'name' dan 'version' wajib diisi." },
        { status: 400 }
      );
    }

    await ensureDefaultModelsInDb();

    const activate = body.active ?? true;
    const classesArr =
      Array.isArray(body.classes) && body.classes.length > 0
        ? body.classes.map((c) => String(c).trim()).filter(Boolean)
        : ["Repairing", "Not Working", "Sweeping", "Moving Tire"];

    const created = await prisma.$transaction(async (tx) => {
      if (activate) {
        await tx.aIModelConfig.updateMany({ data: { active: false } });
      }
      return tx.aIModelConfig.create({
        data: {
          name: name.slice(0, 120),
          version: version.slice(0, 32),
          source:
            body.source === "Custom Upload" ? "Custom Upload" : "Afi Vision",
          classes: classesArr.join(","),
          confidenceThreshold: clampThreshold(body.confidenceThreshold, 0.7),
          active: activate,
          workflowName:
            typeof body.workflowName === "string" && body.workflowName.trim()
              ? body.workflowName.trim().slice(0, 120)
              : null,
          endpointUrl:
            typeof body.endpointUrl === "string" && body.endpointUrl.trim()
              ? body.endpointUrl.trim().slice(0, 200)
              : "/api/events",
          fileName:
            typeof body.fileName === "string" && body.fileName.trim()
              ? body.fileName.trim().slice(0, 120)
              : null,
        },
      });
    });

    const models = await listFormattedModels();

    return NextResponse.json({
      ok: true,
      source: "neon-postgresql",
      model: formatModel(created),
      models,
    });
  } catch {
    return NextResponse.json(
      { ok: false, error: "Gagal menyimpan model ke database." },
      { status: 500 }
    );
  }
}

export async function PATCH(request: NextRequest) {
  const guard = await requireAuth();
  if (!guard.ok) return guard.response;

  let body: {
    id?: string;
    active?: boolean;
    confidenceThreshold?: number;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: "Format JSON tidak valid." },
      { status: 400 }
    );
  }

  const canManageModels = hasMenuPermission(guard.permissions, "model_ai", "edit");
  const canAdjustThreshold =
    canManageModels || hasMenuPermission(guard.permissions, "cv_config", "edit");

  if (body.active !== undefined && !canManageModels) {
    return NextResponse.json(
      { ok: false, code: "FORBIDDEN", error: "Tidak memiliki izin mengubah model aktif." },
      { status: 403 }
    );
  }

  if (!canAdjustThreshold) {
    return NextResponse.json(
      { ok: false, code: "FORBIDDEN", error: "Akses ditolak." },
      { status: 403 }
    );
  }

  if (!body.id || typeof body.id !== "string") {
    return NextResponse.json(
      { ok: false, error: "Field 'id' wajib diisi." },
      { status: 400 }
    );
  }

  try {
    const existing = await prisma.aIModelConfig.findUnique({
      where: { id: body.id },
    });
    if (!existing) {
      return NextResponse.json(
        { ok: false, error: "Model tidak ditemukan." },
        { status: 404 }
      );
    }

    const updated = await prisma.$transaction(async (tx) => {
      if (body.active === true) {
        await tx.aIModelConfig.updateMany({ data: { active: false } });
      }
      return tx.aIModelConfig.update({
        where: { id: existing.id },
        data: {
          active: typeof body.active === "boolean" ? body.active : existing.active,
          confidenceThreshold:
            typeof body.confidenceThreshold === "number"
              ? clampThreshold(
                  body.confidenceThreshold,
                  existing.confidenceThreshold
                )
              : existing.confidenceThreshold,
        },
      });
    });

    const models = await listFormattedModels();

    return NextResponse.json({
      ok: true,
      model: formatModel(updated),
      models,
    });
  } catch {
    return NextResponse.json(
      { ok: false, error: "Gagal memperbarui model." },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  const guard = await requireAuth(undefined, { menu: "model_ai", action: "delete" });
  if (!guard.ok) return guard.response;

  const id = new URL(request.url).searchParams.get("id");
  if (!id) {
    return NextResponse.json(
      { ok: false, error: "Parameter 'id' wajib diisi." },
      { status: 400 }
    );
  }

  try {
    const existing = await prisma.aIModelConfig.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json(
        { ok: false, error: "Model tidak ditemukan." },
        { status: 404 }
      );
    }
    if (existing.active) {
      return NextResponse.json(
        { ok: false, error: "Model yang sedang aktif tidak boleh dihapus." },
        { status: 400 }
      );
    }

    await prisma.aIModelConfig.delete({ where: { id } });
    const models = await listFormattedModels();

    return NextResponse.json({
      ok: true,
      deletedId: id,
      models,
    });
  } catch {
    return NextResponse.json(
      { ok: false, error: "Gagal menghapus model." },
      { status: 500 }
    );
  }
}
