import React from "react";
import { Link } from "react-router-dom";

export const NotFoundPage: React.FC = () => {
  return (
    <div className="text-center py-12">
      <h2 className="text-3xl font-extrabold text-slate-900 tracking-tight">404</h2>
      <p className="mt-2 text-base text-slate-500">Page not found.</p>
      <div className="mt-6">
        <Link
          to="/"
          className="text-sm font-medium text-indigo-600 hover:text-indigo-500"
        >
          ← Go back to System Status
        </Link>
      </div>
    </div>
  );
};

