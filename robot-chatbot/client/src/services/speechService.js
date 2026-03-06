const API_BASE = import.meta.env.VITE_API_BASE || "http://localhost:4000";

export async function getSpeechToken() {
  const response = await fetch(`${API_BASE}/speech/token`);
  if (!response.ok) {
    throw new Error("Failed to get speech token");
  }
  return response.json();
}
