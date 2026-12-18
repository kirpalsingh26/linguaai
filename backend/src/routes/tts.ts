import { Router } from "express";
import { z } from "zod";
import { synthesizeSpeech } from "../services/ttsService.js";
import { logger } from "../utils/logger.js";

const bodySchema = z.object({
  text: z.string().min(1).max(5000),
  lang: z.string().min(2).max(8),
  voice: z.string().min(1),
  speed: z.number().min(0.5).max(2)
});

export const ttsRouter = Router();

ttsRouter.post("/tts", async (req, res) => {
  try {
    const body = bodySchema.parse(req.body);
    const result = await synthesizeSpeech(body.text, body.lang, body.voice, body.speed, "wav");
    res.json(result);
  } catch (error) {
    logger.error("tts_route_error", { error: error instanceof Error ? error.message : "unknown" });
    res.status(400).json({ error: "Invalid TTS request" });
  }
});
