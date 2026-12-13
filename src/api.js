export async function readResponse(response) {
  const data = await response.json();
  if (!response.ok) {
    const error = new Error(data.error || "Не удалось выполнить запрос");
    error.code = data.code;
    throw error;
  }
  return data;
}
export default async function api(url, body, method, signal) {
  return readResponse(
    await fetch("/api" + url, {
      method: method || (body ? "POST" : "GET"),
      headers: body ? { "Content-Type": "application/json" } : {},
      body: body ? JSON.stringify(body) : undefined,
      signal,
    }),
  );
}
export async function uploadMod(url, file) {
  return readResponse(
    await fetch("/api" + url + "?filename=" + encodeURIComponent(file.name), {
      method: "POST",
      headers: { "Content-Type": "application/java-archive" },
      body: file,
    }),
  );
}
