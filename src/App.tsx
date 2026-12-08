// Placeholder until piece 5: shows the API is up. The real page replaces this.
import { useEffect, useState } from "react";
import { api } from "./api.ts";

export function App() {
  const [status, setStatus] = useState("Waking the server...");

  useEffect(() => {
    api.health().then((h) => setStatus(`${h.openings} openings loaded`)).catch(() => setStatus("Server not answering"));
  }, []);

  return (
    <main>
      <h1>Byway</h1>
      <p className="status">{status}</p>
    </main>
  );
}
