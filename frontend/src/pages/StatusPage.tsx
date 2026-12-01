import React, { useEffect, useState } from "react";
import { checkHealth, API_BASE_URL } from "../lib/api";
import type { HealthResponse } from "../lib/api";

export const StatusPage: React.FC = () => {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [lastChecked, setLastChecked] = useState<Date | null>(null);

  useEffect(() => {
    let ignore = false;

    checkHealth()
      .then((data) => {
        if (!ignore) {
          setHealth(data);
          setError(null);
          setLastChecked(new Date());
          setLoading(false);
        }
      })
      .catch((err: unknown) => {
        if (!ignore) {
          setError(err instanceof Error ? err.message : "Failed to connect to backend");
          setHealth(null);
          setLastChecked(new Date());
          setLoading(false);
        }
      });

    return () => {
      ignore = true;
    };
  }, []);

  const refreshHealth = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await checkHealth();
      setHealth(data);
      setLastChecked(new Date());
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to connect to backend");
      setHealth(null);
      setLastChecked(new Date());
    } finally {
      setLoading(false);
    }
  };

  const isConnected = !!health && !error;

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          System Foundation & Health
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Monitor the live connectivity between the CampuFix frontend and Express backend.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Backend Status Card */}
        <div className="bg-white p-6 rounded-lg border border-slate-200 shadow-sm flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-slate-500 uppercase tracking-wider">
                Backend API
              </span>
              <span
                className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                  loading
                    ? "bg-amber-100 text-amber-800"
                    : isConnected
                    ? "bg-emerald-100 text-emerald-800"
                    : "bg-rose-100 text-rose-800"
                }`}
              >
                {loading ? "Checking..." : isConnected ? "Online" : "Disconnected"}
              </span>
            </div>

            <div className="mt-4 space-y-2 text-sm text-slate-700">
              <div className="flex justify-between border-b border-slate-100 pb-2">
                <span className="text-slate-500">Target Endpoint</span>
                <code className="text-xs bg-slate-100 px-2 py-0.5 rounded text-slate-800">
                  {API_BASE_URL}/api/health
                </code>
              </div>

              {health && (
                <>
                  <div className="flex justify-between border-b border-slate-100 pb-2">
                    <span className="text-slate-500">Service</span>
                    <span className="font-medium text-slate-800">{health.service || "campufix-api"}</span>
                  </div>
                  <div className="flex justify-between border-b border-slate-100 pb-2">
                    <span className="text-slate-500">Server Message</span>
                    <span className="font-medium text-emerald-700">{health.message}</span>
                  </div>
                  <div className="flex justify-between border-b border-slate-100 pb-2">
                    <span className="text-slate-500">Server Timestamp</span>
                    <span className="text-xs text-slate-600">
                      {new Date(health.timestamp).toLocaleString()}
                    </span>
                  </div>
                </>
              )}

              {error && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded text-rose-700 text-xs mt-3">
                  <strong>Connection Error:</strong> {error}
                </div>
              )}
            </div>
          </div>

          <div className="mt-6 pt-4 border-t border-slate-100 flex items-center justify-between">
            <span className="text-xs text-slate-400">
              {lastChecked ? `Checked: ${lastChecked.toLocaleTimeString()}` : "Not checked yet"}
            </span>
            <button
              onClick={refreshHealth}
              disabled={loading}
              className="inline-flex items-center px-3 py-1.5 border border-slate-300 shadow-sm text-xs font-medium rounded text-slate-700 bg-white hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 disabled:opacity-50"
            >
              {loading ? "Checking..." : "Recheck Connection"}
            </button>
          </div>
        </div>

        {/* Frontend Environment Card */}
        <div className="bg-white p-6 rounded-lg border border-slate-200 shadow-sm flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-slate-500 uppercase tracking-wider">
                Frontend App
              </span>
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800">
                Running
              </span>
            </div>

            <div className="mt-4 space-y-2 text-sm text-slate-700">
              <div className="flex justify-between border-b border-slate-100 pb-2">
                <span className="text-slate-500">Stack</span>
                <span className="font-medium text-slate-800">React + Vite + Tailwind CSS</span>
              </div>
              <div className="flex justify-between border-b border-slate-100 pb-2">
                <span className="text-slate-500">Router</span>
                <span className="font-medium text-slate-800">React Router v7</span>
              </div>
              <div className="flex justify-between border-b border-slate-100 pb-2">
                <span className="text-slate-500">Environment</span>
                <span className="font-medium text-slate-800">
                  {import.meta.env.MODE || "development"}
                </span>
              </div>
              <div className="flex justify-between border-b border-slate-100 pb-2">
                <span className="text-slate-500">Phase Status</span>
                <span className="font-semibold text-indigo-700">
                  P09 — Frontend API Integration
                </span>
              </div>
            </div>
          </div>

          <div className="mt-6 pt-4 border-t border-slate-100 text-xs text-slate-500">
            Phase 9 acceptance: Role-based screens (STUDENT, STAFF, ADMIN, TECHNICIAN), request submission, workflow transitions, priority &amp; technician assignment, resolution verification, and privacy-safe DTOs connected to live APIs.
          </div>
        </div>
      </div>
    </div>
  );
};
