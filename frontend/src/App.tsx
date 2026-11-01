
import { useEffect, useState } from "react";

interface HealthResponse {
  success: boolean;
  message: string;
  timestamp: string;
}

function App() {
  const [status, setStatus] = useState("Connecting...");
  const [error, setError] = useState("");

  useEffect(() => {
    fetch("http://localhost:5000/api/health")
      .then((response) => {
        if (!response.ok) {
          throw new Error("Backend request failed");
        }
        return response.json();
      })
      .then((data: HealthResponse) => {
        setStatus(data.message);
      })
      .catch(() => {
        setError("Cannot connect to CampuFix Backend");
      });
  }, []);

  return (
    <main>
      <h1>CampuFix</h1>
      <h2>Frontend + Backend Connection</h2>

      {error ? (
        <p>{error}</p>
      ) : (
        <p>{status}</p>
      )}
    </main>
  );
}

export default App;
