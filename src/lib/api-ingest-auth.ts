import { NextRequest, NextResponse } from "next/server";
import {
  extractProvidedSecret,
  timingSafeSecretMatch,
} from "@/lib/ingest-secret";
import { getRolePermissionsFromDb, getServerAuthSession } from "@/lib/rbac";
import { hasMenuPermission, MenuAction, MenuKey } from "@/lib/rbac-shared";

export interface SessionPermissionRequirement {
  menu: MenuKey;
  action?: MenuAction;
}

export interface IngestAuthOptions {
  secretEnvVars: readonly string[];
  headerNames: readonly string[];
  sessionPermissions: readonly SessionPermissionRequirement[];
  corsHeaders?: Record<string, string>;
}

type IngestAuthSuccess =
  | { ok: true; mode: "secret" }
  | {
      ok: true;
      mode: "session";
      user: NonNullable<
        Awaited<ReturnType<typeof getServerAuthSession>>
      >["user"];
    };

type IngestAuthFailure = {
  ok: false;
  response: NextResponse;
};

export type IngestAuthResult = IngestAuthSuccess | IngestAuthFailure;

/**
 * Authorizes an API request using either a configured machine-to-machine secret
 * header (e.g. X-Webhook-Secret / Authorization: Bearer) or an authenticated
 * dashboard session whose role satisfies one of the required menu permissions.
 */
export async function authorizeIngestOrSession(
  request: NextRequest,
  options: IngestAuthOptions
): Promise<IngestAuthResult> {
  const providedSecret = extractProvidedSecret(
    request.headers,
    options.headerNames
  );

  if (providedSecret !== null) {
    const configuredSecrets = options.secretEnvVars
      .map((envKey) => process.env[envKey]?.trim())
      .filter((val): val is string => Boolean(val));

    if (configuredSecrets.length === 0) {
      return {
        ok: false,
        response: NextResponse.json(
          {
            ok: false,
            code: "SECRET_NOT_CONFIGURED",
            error:
              "Secret integrasi belum dikonfigurasi di environment server.",
          },
          { status: 503, headers: options.corsHeaders }
        ),
      };
    }

    const matched = configuredSecrets.some((expected) =>
      timingSafeSecretMatch(providedSecret, expected)
    );

    if (!matched) {
      return {
        ok: false,
        response: NextResponse.json(
          {
            ok: false,
            code: "INVALID_SECRET",
            error: "Webhook secret atau API key tidak valid.",
          },
          { status: 401, headers: options.corsHeaders }
        ),
      };
    }

    return { ok: true, mode: "secret" };
  }

  const current = await getServerAuthSession();
  if (!current) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          ok: false,
          code: "UNAUTHORIZED",
          error:
            "Autentikasi diperlukan. Login terlebih dahulu atau sertakan header secret yang valid.",
        },
        { status: 401, headers: options.corsHeaders }
      ),
    };
  }

  const permissions = await getRolePermissionsFromDb(current.role);
  const allowed = options.sessionPermissions.some((req) =>
    hasMenuPermission(permissions, req.menu, req.action ?? "view")
  );

  if (!allowed) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          ok: false,
          code: "FORBIDDEN",
          error: `Akses ditolak untuk role '${current.role}'.`,
        },
        { status: 403, headers: options.corsHeaders }
      ),
    };
  }

  return { ok: true, mode: "session", user: current.user };
}
