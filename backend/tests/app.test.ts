import { describe, it, expect } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";
import { parseEnv, parseCorsAllowlist } from "../src/config/env.js";
import { redactSensitiveErrorData } from "../src/middleware/errorHandler.js";

const app = createApp();

describe("CampuFix Backend - P01 Foundation", () => {
  describe("Health Check Endpoint", () => {
    it("should return 200 OK for /api/health with expected JSON structure", async () => {
      const res = await request(app).get("/api/health");

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty("status", "ok");
      expect(res.body).toHaveProperty("success", true);
      expect(res.body).toHaveProperty("message", "CampuFix Backend is running!");
      expect(res.body).toHaveProperty("timestamp");
      expect(res.body).toHaveProperty("service", "campufix-api");
      expect(res.body.data).toHaveProperty("status", "ok");
    });

    it("should return 200 OK for /api/v1/health matching API contract path", async () => {
      const res = await request(app).get("/api/v1/health");

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty("status", "ok");
      expect(res.body).toHaveProperty("success", true);
    });
  });

  describe("CORS and Headers", () => {
    it("should include CORS headers for allowed origins and security headers", async () => {
      const res = await request(app)
        .get("/api/health")
        .set("Origin", "http://localhost:5173");

      expect(res.headers["access-control-allow-origin"]).toBe("http://localhost:5173");
      expect(res.headers["x-powered-by"]).toBeUndefined();
      expect(res.headers["x-content-type-options"]).toBe("nosniff");
      expect(res.headers["x-frame-options"]).toBe("DENY");
    });

    it("should deny unauthorized origins with 403 CORS_ORIGIN_DENIED", async () => {
      const res = await request(app)
        .get("/api/health")
        .set("Origin", "https://evil.example.com");

      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe("CORS_ORIGIN_DENIED");
      expect(res.headers["access-control-allow-origin"]).toBeUndefined();
    });
  });

  describe("Configuration & Secret Redaction", () => {
    it("should reject wildcard CORS_ORIGIN and missing production secrets", () => {
      expect(() => parseEnv({ NODE_ENV: "development", CORS_ORIGIN: "*" })).toThrow(
        "Invalid environment configuration"
      );

      expect(() =>
        parseEnv({
          NODE_ENV: "production",
          CORS_ORIGIN: "https://app.campufix.edu"
        })
      ).toThrow("Invalid environment configuration");

      const validProd = parseEnv({
        NODE_ENV: "production",
        CORS_ORIGIN: "https://app.campufix.edu/, https://admin.campufix.edu",
        DATABASE_URL: "postgresql://user:pass@localhost:5432/db",
        SUPABASE_URL: "https://example.supabase.co",
        SUPABASE_ANON_KEY: "anon-key"
      });

      expect(parseCorsAllowlist(validProd.CORS_ORIGIN)).toEqual([
        "https://app.campufix.edu",
        "https://admin.campufix.edu"
      ]);
    });

    it("should redact secrets, tokens, and credentials from error log payloads", () => {
      const fakeJwt =
        "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjMifQ.signaturepart";
      const redacted = redactSensitiveErrorData({
        message: `Auth failed for Bearer ${fakeJwt}`,
        password: "SuperSecretPassword!",
        headers: {
          authorization: `Bearer ${fakeJwt}`,
          "x-api-key": "secret-key-value"
        },
        nested: {
          service_role_key: "top-secret-role-key",
          safeField: "ok"
        }
      }) as Record<string, unknown>;

      const serialized = JSON.stringify(redacted);
      expect(serialized).not.toContain("SuperSecretPassword!");
      expect(serialized).not.toContain("secret-key-value");
      expect(serialized).not.toContain("top-secret-role-key");
      expect(serialized).not.toContain(fakeJwt);
      expect(serialized).toContain("ok");
    });
  });

  describe("Error Handling", () => {
    it("should return 404 for nonexistent routes in standard error format", async () => {
      const res = await request(app).get("/api/nonexistent-route");

      expect(res.status).toBe(404);
      expect(res.body).toEqual({
        error: {
          code: "NOT_FOUND",
          message: "Cannot GET /api/nonexistent-route"
        }
      });
    });

    it("should return 400 for malformed JSON request bodies without leaking internal traces", async () => {
      const res = await request(app)
        .post("/api/health")
        .set("Content-Type", "application/json")
        .send("{ broken json");

      expect(res.status).toBe(400);
      expect(res.body).toHaveProperty("error");
      expect(res.body.error).toHaveProperty("code", "INVALID_JSON");
      expect(res.body.error).not.toHaveProperty("stack");
    });
  });
});

