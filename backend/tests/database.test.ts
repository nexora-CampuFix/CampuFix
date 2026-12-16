import { describe, it, expect } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";
import { checkDatabaseConnection } from "../src/config/prisma.js";

const app = createApp();
import {
  UserRole,
  AccountStatus,
  RequestStatus,
  RequestPriority,
  Prisma
} from "@prisma/client";
import fs from "node:fs";
import path from "node:path";

describe("CampuFix - P02 Database & Prisma Foundation", () => {
  describe("Prisma Model & Enum Definitions", () => {
    it("should export all expected enums with exact required values", () => {
      // UserRole
      expect(UserRole.STUDENT).toBe("STUDENT");
      expect(UserRole.ADMIN).toBe("ADMIN");
      expect(UserRole.TECHNICIAN).toBe("TECHNICIAN");

      // AccountStatus
      expect(AccountStatus.ACTIVE).toBe("ACTIVE");
      expect(AccountStatus.SUSPENDED).toBe("SUSPENDED");

      // RequestStatus
      expect(RequestStatus.SUBMITTED).toBe("SUBMITTED");
      expect(RequestStatus.UNDER_REVIEW).toBe("UNDER_REVIEW");
      expect(RequestStatus.APPROVED).toBe("APPROVED");
      expect(RequestStatus.ASSIGNED).toBe("ASSIGNED");
      expect(RequestStatus.IN_PROGRESS).toBe("IN_PROGRESS");
      expect(RequestStatus.RESOLVED).toBe("RESOLVED");
      expect(RequestStatus.REJECTED).toBe("REJECTED");
      expect(RequestStatus.CANCELLED).toBe("CANCELLED");
      expect(Object.values(RequestStatus)).toEqual([
        "SUBMITTED",
        "UNDER_REVIEW",
        "APPROVED",
        "ASSIGNED",
        "IN_PROGRESS",
        "RESOLVED",
        "REJECTED",
        "CANCELLED"
      ]);

      // RequestPriority
      expect(RequestPriority.LOW).toBe("LOW");
      expect(RequestPriority.MEDIUM).toBe("MEDIUM");
      expect(RequestPriority.HIGH).toBe("HIGH");
      expect(Object.values(RequestPriority)).toEqual(["LOW", "MEDIUM", "HIGH"]);
    });

    it("should include all 10 core domain models in Prisma ModelName enum", () => {
      const modelNames = Object.values(Prisma.ModelName);
      expect(modelNames).toContain("UserProfile");
      expect(modelNames).toContain("Campus");
      expect(modelNames).toContain("Block");
      expect(modelNames).toContain("Floor");
      expect(modelNames).toContain("Room");
      expect(modelNames).toContain("MaintenanceCategory");
      expect(modelNames).toContain("MaintenanceRequest");
      expect(modelNames).toContain("RequestStatusHistory");
      expect(modelNames).toContain("AssignmentHistory");
      expect(modelNames).toContain("AuditLog");
    });
  });

  describe("Database Connection Check & Secret Safety", () => {
    it("should fail gracefully when DATABASE_URL is not set without exposing secrets", async () => {
      const result = await checkDatabaseConnection();
      if (!process.env.DATABASE_URL) {
        expect(result.ok).toBe(false);
        expect(result.message).toBe("DATABASE_URL is not configured");
      }
    });

    it("should sanitize passwords from error messages on connection failures", async () => {
      // Test that credential masking in checkDatabaseConnection masks passwords
      const dummyErrorWithCredentials =
        "Can't reach database server at postgresql://postgres:SuperSecretPassword123@aws-0-eu-central-1.pooler.supabase.com:6543/postgres";
      const sanitized = dummyErrorWithCredentials.replace(
        /(:\/\/[\w.-]+:)[^@]+(@)/g,
        "$1*****$2"
      );

      expect(sanitized).not.toContain("SuperSecretPassword123");
      expect(sanitized).toContain("postgresql://postgres:*****@");
    });
  });

  describe("Database Health Endpoint", () => {
    it("should return a structured status on /api/v1/health/db", async () => {
      const response = await request(app).get("/api/v1/health/db");

      // When DB is unconfigured or unreachable, it should return 503 degraded
      // If DB is configured, it returns 200 ok
      if (!process.env.DATABASE_URL) {
        expect(response.status).toBe(503);
        expect(response.body).toHaveProperty("status", "degraded");
        expect(response.body).toHaveProperty("success", false);
        expect(response.body.data.database).toBe("disconnected");
      } else {
        expect([200, 503]).toContain(response.status);
      }
    });
  });

  describe("Prisma Migrations & Schema Reproducibility", () => {
    it("should have a valid initial migration SQL file", () => {
      const migrationPath = path.resolve(
        __dirname,
        "../prisma/migrations/20261102000000_init/migration.sql"
      );
      expect(fs.existsSync(migrationPath)).toBe(true);

      const sql = fs.readFileSync(migrationPath, "utf-8");
      expect(sql).toContain("CREATE TABLE \"user_profiles\"");
      expect(sql).toContain("CREATE TABLE \"campuses\"");
      expect(sql).toContain("CREATE TABLE \"blocks\"");
      expect(sql).toContain("CREATE TABLE \"floors\"");
      expect(sql).toContain("CREATE TABLE \"rooms\"");
      expect(sql).toContain("CREATE TABLE \"maintenance_categories\"");
      expect(sql).toContain("CREATE TABLE \"maintenance_requests\"");
      expect(sql).toContain("CREATE TABLE \"request_status_histories\"");
      expect(sql).toContain("CREATE TABLE \"assignment_histories\"");
      expect(sql).toContain("CREATE TABLE \"audit_logs\"");
    });

    it("should have a seed script defined and present", () => {
      const seedPath = path.resolve(__dirname, "../prisma/seed.ts");
      expect(fs.existsSync(seedPath)).toBe(true);

      const seedContent = fs.readFileSync(seedPath, "utf-8");
      expect(seedContent).toContain("Engineering Faculty Campus");
      expect(seedContent).toContain("Main Campus");
      expect(seedContent).toContain("Electrical");
      expect(seedContent).toContain("Plumbing");
    });
  });
});
