import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import { createClient } from "@supabase/supabase-js";

dotenv.config();

const app = express();
const PORT = process.env.PORT || 5000;

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_PUBLISHABLE_KEY;

if (!supabaseUrl || !supabaseKey) {
  throw new Error("Supabase environment variables are missing");
}

export const supabase = createClient(supabaseUrl, supabaseKey);

app.use(cors());
app.use(express.json());

app.get("/api/health", (req, res) => {
  res.status(200).json({
    success: true,
    message: "CampuFix Backend is running!",
    supabaseConfigured: true,
    timestamp: new Date().toISOString()
  });
});

app.get("/api/db-test", async (req, res) => {
  try {
    const { data, error } = await supabase
      .from("profiles")
      .select("*")
      .limit(1);

    if (error) {
      return res.status(500).json({
        success: false,
        message: "Supabase database connection failed",
        error: error.message
      });
    }

    return res.status(200).json({
      success: true,
      message: "Supabase database connection successful"
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Unexpected database error"
    });
  }
});

app.listen(PORT, () => {
  console.log(`CampuFix API running on http://localhost:${PORT}`);
  console.log("Supabase client initialized successfully");
});