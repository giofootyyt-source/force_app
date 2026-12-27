// The Gemini key is read from Netlify. Never write it in this file.
export default async (req) => {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
  const key = process.env.GEMINI_API_KEY;
  if (!key) return Response.json({ error: "GEMINI_API_KEY is not set" }, { status: 500 });
  const origin = req.headers.get("origin");
  if (origin && origin !== new URL(req.url).origin) return new Response("Forbidden", { status: 403 });

  let body;
  try { body = await req.json(); } catch { return new Response("Bad request", { status: 400 }); }
  const { image, lang } = body || {};
  if (typeof image !== "string" || !image || image.length > 2_000_000) return new Response("Bad image", { status: 400 });

  const language = lang === "en" ? "English" : "Georgian (informal შენ form)";
  const prompt = `The image is a photo taken in a gym. Identify the exercise machine or equipment and explain to a complete beginner how to use it safely. Write every text value in natural, simple ${language}. Reply with only JSON: {"found":true,"sure":true,"name":"","muscles":"","setup":["..."],"steps":["..."],"mistakes":["..."]}. Set found to false if there is no gym equipment, and sure to false if you are uncertain.`;

  // If one model is busy, try the next one.
  const models = [process.env.GEMINI_MODEL, "gemini-flash-latest", "gemini-flash-lite-latest", "gemini-3.1-flash-lite"].filter(Boolean);
  const request = JSON.stringify({
    contents: [{ parts: [{ inline_data: { mime_type: "image/jpeg", data: image } }, { text: prompt }] }],
    generationConfig: { responseMimeType: "application/json" },
  });
  let res;
  for (const model of models) {
    res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": key },
      body: request,
    });
    if (![404, 429, 500, 503].includes(res.status)) break;
    console.warn("Model unavailable", model, res.status);
  }
  if (!res.ok) {
    console.error("Gemini error", res.status, await res.text());
    return new Response("AI error", { status: res.status === 429 ? 429 : 502 });
  }
  try {
    const data = await res.json();
    const text = data.candidates[0].content.parts.map((p) => p.text || "").join("");
    return Response.json(JSON.parse(text));
  } catch {
    return new Response("Unreadable answer", { status: 502 });
  }
};

export const config = {
  path: "/api/scan",
  rateLimit: { windowLimit: 5, windowSize: 60, aggregateBy: ["ip", "domain"] },
};
