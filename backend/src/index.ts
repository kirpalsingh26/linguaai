import "dotenv/config";
import cors from "cors";
import express from "express";
import http from "http";
import morgan from "morgan";
import mongoose from "mongoose";
import { z } from "zod";
import { authRouter } from "./routes/auth.js";
import { detectRouter } from "./routes/detect.js";
import { downloadRouter } from "./routes/download.js";
import { sttRouter } from "./routes/stt.js";
import { translateRouter } from "./routes/translate.js";
import { ttsRouter } from "./routes/tts.js";
import { voiceRouter } from "./routes/voice.js";
import { errorHandler } from "./middleware/errorHandler.js";
import { apiRateLimit } from "./middleware/rateLimit.js";
import { logger } from "./utils/logger.js";
import { scheduleAudioCleanup } from "./utils/cleanup.js";
import { setupStreamServer } from "./websocket/streamHandler.js";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  PORT: z.coerce.number().default(3001),
  FRONTEND_URL: z.string().url().default("http://localhost:5173"),
  MONGODB_URI: z.string().min(1).default("mongodb://localhost:27017/linguaai"),
  JWT_SECRET: z.string().min(1).default("dev-only-secret-change-me")
});

const env = envSchema.parse(process.env);

const app = express();
app.use(express.json());
app.use(cors({ origin: env.FRONTEND_URL, credentials: true }));
app.use(morgan("combined"));
app.use(apiRateLimit);
app.use("/audio", express.static("/tmp/audio"));

app.get("/health", (_req, res) => {
  res.json({ status: "ok" });
});

app.use("/api", translateRouter);
app.use("/api", detectRouter);
app.use("/api", sttRouter);
app.use("/api", ttsRouter);
app.use("/api", voiceRouter);
app.use("/api", authRouter);
app.use("/api", downloadRouter);

app.use(errorHandler);

async function bootstrap(): Promise<void> {
  try {
    await mongoose.connect(env.MONGODB_URI);
    logger.info("mongodb_connected", { uri: env.MONGODB_URI });
  } catch (error) {
    logger.error("mongodb_connection_failed", {
      error: error instanceof Error ? error.message : "unknown"
    });

    if (env.NODE_ENV === "production") {
      throw error;
    }

    logger.warn("continuing_without_mongodb_in_development");
  }

  scheduleAudioCleanup();

  const server = http.createServer(app);
  setupStreamServer(server);

  server.listen(env.PORT, () => {
    logger.info("backend_started", { port: env.PORT });
  });
}

bootstrap().catch((error: unknown) => {
  logger.error("bootstrap_failed", {
    error: error instanceof Error ? error.message : "unknown"
  });
  process.exit(1);
});
