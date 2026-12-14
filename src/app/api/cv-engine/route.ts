import { NextRequest, NextResponse } from "next/server";
import { resolveSafeEngineUrl } from "@/lib/cv-engine-url";
import { requireAuth } from "@/lib/rbac";

const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;

function resolveConfiguredEngineUrl(raw?: string | null): string | null {
  return resolveSafeEngineUrl(
    raw,
    process.env.CV_ENGINE_URL?.trim() || "http://127.0.0.1:8000"
  );
}

export async function GET(request: NextRequest) {
  const guard = await requireAuth(undefined, {
    menu: "cv_config",
    action: "view",
  });
  if (!guard.ok) return guard.response;

  const { searchParams } = new URL(request.url);
  const envDefaultUrl =
    process.env.CV_ENGINE_URL?.trim() || "http://127.0.0.1:8000";
  const hasServerApiKey = Boolean(process.env.CV_ENGINE_API_KEY?.trim());
  const engineUrl = resolveConfiguredEngineUrl(searchParams.get("engineUrl"));
  if (!engineUrl) {
    return NextResponse.json(
      {
        ok: false,
        connected: false,
        defaultEngineUrl: envDefaultUrl,
        hasServerApiKey,
        error: "URL server FastAPI tidak valid.",
      },
      { status: 400 }
    );
  }

  const startedAt = performance.now();
  try {
    const upstream = await fetch(`${engineUrl}/api/health`, {
      method: "GET",
      cache: "no-store",
      signal: AbortSignal.timeout(4000),
    });
    const latencyMs = Math.round(performance.now() - startedAt);
    const data = await upstream.json().catch(() => null);

    if (!upstream.ok) {
      return NextResponse.json(
        {
          ok: false,
          connected: false,
          latencyMs,
          error: `Server merespons status ${upstream.status}.`,
        },
        { status: 502 }
      );
    }

    return NextResponse.json({
      ok: true,
      connected: true,
      latencyMs,
      engineUrl,
      defaultEngineUrl: envDefaultUrl,
      hasServerApiKey,
      health: data,
    });
  } catch {
    return NextResponse.json(
      {
        ok: false,
        connected: false,
        latencyMs: null,
        engineUrl,
        defaultEngineUrl: envDefaultUrl,
        hasServerApiKey,
        error: `cv-engine di ${engineUrl} tidak dapat dijangkau (offline).`,
      },
      { status: 502 }
    );
  }
}

export async function POST(request: NextRequest) {
  const guard = await requireAuth(undefined, {
    menu: "cv_config",
    action: "edit",
  });
  if (!guard.ok) return guard.response;

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json(
      { ok: false, error: "Payload harus berupa multipart/form-data." },
      { status: 400 }
    );
  }

  const action = String(form.get("action") ?? "detect");
  const engineUrl = resolveConfiguredEngineUrl(
    typeof form.get("engineUrl") === "string"
      ? String(form.get("engineUrl"))
      : null
  );
  if (!engineUrl) {
    return NextResponse.json(
      { ok: false, error: "URL server FastAPI tidak valid." },
      { status: 400 }
    );
  }

  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return NextResponse.json(
      { ok: false, error: "File gambar wajib diunggah." },
      { status: 400 }
    );
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return NextResponse.json(
      { ok: false, error: "Ukuran gambar maksimal 15 MB." },
      { status: 400 }
    );
  }

  const providedKey =
    typeof form.get("apiKey") === "string" ? String(form.get("apiKey")).trim() : "";
  const apiKey = providedKey || process.env.CV_ENGINE_API_KEY?.trim() || "";

  const headers: Record<string, string> = {};
  if (apiKey) {
    headers["X-API-Key"] = apiKey;
  }

  const upstreamForm = new FormData();
  upstreamForm.append("file", file, file.name || "frame.jpg");

  let targetPath = "/api/v1/cv/detect";
  if (action === "filter") {
    targetPath = "/api/v1/cv/filter";
    upstreamForm.append(
      "filter_type",
      String(form.get("filter_type") ?? "canny_edge")
    );
    upstreamForm.append("canny1", String(form.get("canny1") ?? "100"));
    upstreamForm.append("canny2", String(form.get("canny2") ?? "200"));
    upstreamForm.append("blur_kernel", String(form.get("blur_kernel") ?? "5"));
  } else {
    const rawConf = Number(form.get("confidence") ?? 0.5);
    const conf = Number.isFinite(rawConf)
      ? Math.max(0.05, Math.min(0.99, rawConf))
      : 0.5;
    upstreamForm.append("confidence", String(conf));

    const modelName =
      typeof form.get("model_name") === "string"
        ? String(form.get("model_name")).trim()
        : "";
    if (modelName && modelName !== "default") {
      upstreamForm.append("model_name", modelName);
    }
  }

  try {
    const upstream = await fetch(`${engineUrl}${targetPath}`, {
      method: "POST",
      headers,
      body: upstreamForm,
      signal: AbortSignal.timeout(30_000),
    });

    const data = await upstream.json().catch(() => null);
    if (!upstream.ok) {
      const detail =
        data?.detail ||
        data?.error ||
        `cv-engine mengembalikan status ${upstream.status}.`;
      return NextResponse.json(
        {
          ok: false,
          error:
            upstream.status === 401
              ? "Autentikasi cv-engine ditolak. Periksa API Key cv-engine Anda."
              : String(detail),
        },
        { status: upstream.status }
      );
    }

    return NextResponse.json({
      ok: true,
      action,
      result: data,
    });
  } catch {
    return NextResponse.json(
      {
        ok: false,
        error: `Gagal terhubung ke cv-engine di ${engineUrl}. Pastikan server FastAPI sedang berjalan.`,
      },
      { status: 502 }
    );
  }
}
