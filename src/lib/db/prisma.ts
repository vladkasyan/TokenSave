import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as {
  __tokensavePrismaClients?: Map<string, PrismaClient>;
};

/**
 * Returns a cached PrismaClient instance when DATABASE_URL is configured,
 * or null when running in Supabase-REST-only or zero-config local/tmp mode.
 */
export function getPrismaClient(): PrismaClient | null {
  if (process.env.TOKENSAVE_DB_PATH?.trim()) return null;
  const url = process.env.DATABASE_URL?.trim();
  if (!url) return null;

  if (!globalForPrisma.__tokensavePrismaClients) {
    globalForPrisma.__tokensavePrismaClients = new Map<string, PrismaClient>();
  }

  let client = globalForPrisma.__tokensavePrismaClients.get(url);
  if (!client) {
    client = new PrismaClient({
      datasources: { db: { url } },
      log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
    });
    globalForPrisma.__tokensavePrismaClients.set(url, client);
  }

  return client;
}
