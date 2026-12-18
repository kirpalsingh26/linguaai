import { Router } from "express";
import { z } from "zod";
import { upload } from "../middleware/upload.js";
import { 
  transcribeAudio, 
  detectLanguage as detectAudioLanguage,
  checkHealth as checkWhisperHealth 
} from "../services/whisperService.js";
import { 
  translate, 
  translateBatch,
  getSupportedLanguages,
  checkHealth as checkTranslationHealth 
} from "../services/translationService.js";
import { 
  synthesizeSpeech, 
  getVoices,
  checkHealth as checkTTSHealth 
} from "../services/ttsService.js";
import { logger } from "../utils/logger.js";

const bodySchema = z.object({
  src: z.string().min(2).max(8).default("auto"),
  tgt: z.string().min(2).max(8).default("en"),
  voice: z.string().min(1).default("default"),
  speed: z.coerce.number().min(0.5).max(2).default(1),
  format: z.enum(["wav", "mp3"]).default("wav"),
  session_id: z.string().uuid()
});

const textTranslateSchema = z.object({
  text: z.string().min(1).max(5000),
  src: z.string().min(2).max(8).default("auto"),
  tgt: z.string().min(2).max(8).default("en"),
  voice: z.string().optional(),
  speed: z.coerce.number().min(0.5).max(2).optional(),
  synthesize: z.coerce.boolean().default(false)
});

export const voiceRouter = Router();

/**
 * Full voice translation pipeline
 * Audio → Transcription → Translation → Speech Synthesis
 */
voiceRouter.post("/voice/translate", upload.single("audio"), async (req, res) => {
  const startedAt = Date.now();

  try {
    const body = bodySchema.parse(req.body);
    if (!req.file) {
      res.status(400).json({ error: "Audio file missing" });
      return;
    }

    logger.info("voice_pipeline_started", {
      session_id: body.session_id,
      src: body.src,
      tgt: body.tgt,
      file_size: req.file.size
    });

    // Step 1: Transcribe audio to text
    const stt = await transcribeAudio(req.file.buffer, req.file.originalname, body.src);
    
    // Step 2: Translate text
    const tr = await translate({ 
      text: stt.transcript, 
      src: stt.detected_lang || body.src, 
      tgt: body.tgt 
    });
    
    // Step 3: Synthesize translated text to speech
    const tts = await synthesizeSpeech(
      tr.translation, 
      body.tgt, 
      body.voice, 
      body.speed,
      body.format
    );

    const totalLatency = Date.now() - startedAt;
    
    logger.info("voice_pipeline_complete", {
      session_id: body.session_id,
      total_latency_ms: totalLatency,
      transcript_length: stt.transcript.length,
      translation_length: tr.translation.length
    });

    res.json({
      // Transcription results
      transcript: stt.transcript,
      detected_lang: stt.detected_lang,
      stt_confidence: stt.confidence,
      words: stt.words,
      stt_duration_ms: stt.duration_ms,
      
      // Translation results
      translation: tr.translation,
      src_detected: tr.src_detected,
      translation_confidence: tr.translation_confidence,
      translation_model: tr.model,
      translation_cached: tr.cached,
      
      // TTS results
      audio_url: tts.audio_url,
      audio_duration_ms: tts.duration_ms,
      audio_format: tts.format || body.format,
      
      // Meta
      latency_ms: totalLatency,
      session_id: body.session_id
    });
  } catch (error) {
    logger.error("voice_pipeline_error", {
      error: error instanceof Error ? error.message : "unknown",
      stack: error instanceof Error ? error.stack : undefined
    });
    
    if (error instanceof z.ZodError) {
      res.status(400).json({ 
        error: "Invalid request parameters",
        details: error.errors 
      });
      return;
    }
    
    res.status(500).json({ error: "Voice translation failed" });
  }
});

/**
 * Text-only translation with optional TTS
 */
voiceRouter.post("/voice/translate-text", async (req, res) => {
  const startedAt = Date.now();
  
  try {
    const body = textTranslateSchema.parse(req.body);
    
    // Translate text
    const tr = await translate({
      text: body.text,
      src: body.src,
      tgt: body.tgt
    });
    
    let tts = null;
    if (body.synthesize && tr.translation) {
      tts = await synthesizeSpeech(
        tr.translation,
        body.tgt,
        body.voice || "default",
        body.speed || 1.0,
        "wav"
      );
    }
    
    res.json({
      translation: tr.translation,
      src_detected: tr.src_detected,
      translation_confidence: tr.translation_confidence,
      model: tr.model,
      cached: tr.cached,
      latency_ms: Date.now() - startedAt,
      ...(tts && {
        audio_url: tts.audio_url,
        audio_duration_ms: tts.duration_ms
      })
    });
  } catch (error) {
    logger.error("text_translation_error", {
      error: error instanceof Error ? error.message : "unknown"
    });
    
    if (error instanceof z.ZodError) {
      res.status(400).json({ 
        error: "Invalid request parameters",
        details: error.errors 
      });
      return;
    }
    
    res.status(500).json({ error: "Text translation failed" });
  }
});

/**
 * Detect language from audio
 */
voiceRouter.post("/voice/detect-language", upload.single("audio"), async (req, res) => {
  try {
    if (!req.file) {
      res.status(400).json({ error: "Audio file missing" });
      return;
    }
    
    const result = await detectAudioLanguage(req.file.buffer, req.file.originalname);
    res.json(result);
  } catch (error) {
    logger.error("language_detection_error", {
      error: error instanceof Error ? error.message : "unknown"
    });
    res.status(500).json({ error: "Language detection failed" });
  }
});

/**
 * Get available voices for TTS
 */
voiceRouter.get("/voice/voices", async (_req, res) => {
  try {
    const voices = await getVoices();
    res.json(voices);
  } catch (error) {
    res.status(500).json({ error: "Failed to fetch voices" });
  }
});

/**
 * Get supported languages
 */
voiceRouter.get("/voice/languages", async (_req, res) => {
  try {
    const languages = await getSupportedLanguages();
    res.json({ languages });
  } catch (error) {
    res.status(500).json({ error: "Failed to fetch languages" });
  }
});

/**
 * Health check for all voice services
 */
voiceRouter.get("/voice/health", async (_req, res) => {
  try {
    const [whisper, translation, tts] = await Promise.all([
      checkWhisperHealth(),
      checkTranslationHealth(),
      checkTTSHealth()
    ]);
    
    const allHealthy = 
      whisper.status === "ok" && 
      translation.status === "ok" && 
      tts.status === "ok";
    
    res.status(allHealthy ? 200 : 503).json({
      status: allHealthy ? "healthy" : "degraded",
      services: {
        whisper,
        translation,
        tts
      }
    });
  } catch (error) {
    res.status(503).json({ 
      status: "error",
      error: error instanceof Error ? error.message : "unknown"
    });
  }
});

