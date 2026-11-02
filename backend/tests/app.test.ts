import { describe, it, expect } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";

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
    it("should include CORS headers in responses", async () => {
      const res = await request(app)
        .get("/api/health")
        .set("Origin", "http://localhost:5173");

      expect(res.headers["access-control-allow-origin"]).toBe("http://localhost:5173");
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

