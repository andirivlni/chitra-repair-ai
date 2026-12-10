import { PrismaClient } from "@prisma/client";
import { buildPostgresDatasourceUrl } from "@/lib/prisma-url";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

function createPrismaClient(): PrismaClient {
  const datasourceUrl = buildPostgresDatasourceUrl(process.env.DATABASE_URL);
  const client = new PrismaClient({
    ...(datasourceUrl ? { datasourceUrl } : {}),
    log:
      process.env.NODE_ENV === "development"
        ? [
            { emit: "event", level: "error" },
            { emit: "stdout", level: "warn" },
          ]
        : [{ emit: "event", level: "error" }],
  });

  client.$on("error", (event) => {
    // Neon serverless / pgBouncer closes idle TCP sockets; Prisma recovers automatically on the next query.
    if (event.message.includes("kind: Closed")) {
      return;
    }
    console.error("prisma:error", event.message);
  });

  return client;
}

export const prisma = globalForPrisma.prisma ?? createPrismaClient();

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;
