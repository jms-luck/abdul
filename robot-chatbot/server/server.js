import cors from "cors";
import dotenv from "dotenv";
import express from "express";
import rateLimit from "express-rate-limit";
import OpenAI from "openai";

dotenv.config();

const {
  PORT = 4000,
  FRONTEND_ORIGIN,
  AZURE_OPENAI_KEY,
  AZURE_OPENAI_ENDPOINT,
  AZURE_DEPLOYMENT = "robot-gpt",
  AZURE_OPENAI_API_VERSION = "2024-10-21",
  AZURE_SPEECH_KEY,
  AZURE_SPEECH_REGION,
} = process.env;

const app = express();

app.use(
  cors({
    origin(origin, callback) {
      if (!origin) {
        callback(null, true);
        return;
      }

      if (origin === FRONTEND_ORIGIN || /^http:\/\/localhost:\d+$/i.test(origin)) {
        callback(null, true);
        return;
      }

      callback(new Error("Not allowed by CORS"));
    },
    methods: ["GET", "POST"],
    credentials: false,
  })
);
app.use(express.json({ limit: "1mb" }));

const limiter = rateLimit({
  windowMs: 60 * 1000,
  max: 45,
  standardHeaders: true,
  legacyHeaders: false,
});
app.use(limiter);

if (!AZURE_OPENAI_KEY || !AZURE_OPENAI_ENDPOINT) {
  console.error("Missing Azure OpenAI configuration in environment variables.");
}

const normalizedEndpoint = AZURE_OPENAI_ENDPOINT?.replace(/\/$/, "");
const usesV1Endpoint = /\/openai\/v1$/i.test(normalizedEndpoint || "");
const openaiBaseURL = usesV1Endpoint
  ? normalizedEndpoint
  : `${normalizedEndpoint}/openai/deployments/${AZURE_DEPLOYMENT}`;

const openaiOptions = {
  apiKey: AZURE_OPENAI_KEY,
  baseURL: openaiBaseURL,
  defaultHeaders: { "api-key": AZURE_OPENAI_KEY },
};

if (!usesV1Endpoint) {
  openaiOptions.defaultQuery = { "api-version": AZURE_OPENAI_API_VERSION };
}

const openai = new OpenAI(openaiOptions);

async function withRetry(fn, retries = 2, delayMs = 300) {
  let lastError;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      if (attempt === retries) {
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, delayMs * (attempt + 1)));
    }
  }
  throw lastError;
}

app.get("/health", (_req, res) => {
  res.json({ ok: true });
});

app.post("/chat", async (req, res) => {
  const { message } = req.body ?? {};

  if (!message || typeof message !== "string") {
    return res.status(400).json({ error: "Message is required." });
  }

  console.log(`[chat] user message: ${message.slice(0, 120)}`);

  try {
    const completion = await withRetry(() =>
      openai.chat.completions.create({
        model: AZURE_DEPLOYMENT,
        messages: [
          {
            role: "system",
            content:
              "You are a friendly 3D robot assistant. Keep responses concise, helpful, and spoken-language friendly.",
          },
          { role: "user", content: message },
        ],
        temperature: 0.6,
      })
    );

    const reply = completion.choices?.[0]?.message?.content?.trim() || "I could not generate a response.";
    return res.json({ reply });
  } catch (error) {
    console.error("/chat error", error);
    return res.status(500).json({ reply: "Sorry, I had trouble processing that request." });
  }
});

app.post("/chat/stream", async (req, res) => {
  const { message } = req.body ?? {};

  if (!message || typeof message !== "string") {
    return res.status(400).json({ error: "Message is required." });
  }

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders?.();

  const sendEvent = (event, data) => {
    res.write(`event: ${event}\n`);
    res.write(`data: ${JSON.stringify(data)}\n\n`);
  };

  try {
    const stream = await withRetry(() =>
      openai.chat.completions.create({
        model: AZURE_DEPLOYMENT,
        stream: true,
        messages: [
          {
            role: "system",
            content:
              "You are a friendly 3D robot assistant. Keep responses concise, helpful, and spoken-language friendly.",
          },
          { role: "user", content: message },
        ],
        temperature: 0.6,
      })
    );

    let fullReply = "";
    for await (const chunk of stream) {
      const token = chunk.choices?.[0]?.delta?.content;
      if (token) {
        fullReply += token;
        sendEvent("token", { token, fullReply });
      }
    }

    sendEvent("done", { reply: fullReply.trim() });
    res.end();
  } catch (error) {
    console.error("/chat/stream error", error);
    sendEvent("error", { message: "Streaming failed." });
    res.end();
  }
});

app.get("/speech/token", async (_req, res) => {
  if (!AZURE_SPEECH_KEY || !AZURE_SPEECH_REGION) {
    return res.status(500).json({ error: "Speech service is not configured." });
  }

  try {
    const tokenResponse = await fetch(
      `https://${AZURE_SPEECH_REGION}.api.cognitive.microsoft.com/sts/v1.0/issueToken`,
      {
        method: "POST",
        headers: {
          "Ocp-Apim-Subscription-Key": AZURE_SPEECH_KEY,
          "Content-Type": "application/x-www-form-urlencoded",
          "Content-Length": "0",
        },
      }
    );

    if (!tokenResponse.ok) {
      const errorText = await tokenResponse.text();
      console.error("Speech token failure", errorText);
      return res.status(500).json({ error: "Failed to retrieve speech token." });
    }

    const token = await tokenResponse.text();
    return res.json({ token, region: AZURE_SPEECH_REGION });
  } catch (error) {
    console.error("/speech/token error", error);
    return res.status(500).json({ error: "Speech token request failed." });
  }
});

app.use((err, _req, res, _next) => {
  console.error("Unhandled server error", err);
  res.status(500).json({ error: "Internal server error" });
});

app.listen(PORT, () => {
  console.log(`Server listening on http://localhost:${PORT}`);
});
