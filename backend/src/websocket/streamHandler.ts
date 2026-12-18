import { WebSocketServer } from "ws";
import { translate } from "../services/translationService.js";
import { transcribeAudio } from "../services/whisperService.js";
import { synthesizeSpeech } from "../services/ttsService.js";
import { logger } from "../utils/logger.js";

export function setupStreamServer(server: import("http").Server): void {
  const wss = new WebSocketServer({ server, path: "/api/stream" });

  wss.on("connection", (socket) => {
    const voiceChunks: Buffer[] = [];

    socket.on("message", async (rawMessage) => {
      try {
        const payload = JSON.parse(String(rawMessage)) as {
          type: string;
          text: string;
          src: string;
          tgt: string;
          chunk_base64?: string;
          voice?: string;
          speed?: number;
          file_name?: string;
        };

        if (payload.type === "voice_chunk") {
          if (payload.chunk_base64) {
            voiceChunks.push(Buffer.from(payload.chunk_base64, "base64"));
          }
          socket.send(JSON.stringify({ type: "ack", received_chunks: voiceChunks.length }));
          return;
        }

        if (payload.type === "voice_end") {
          if (voiceChunks.length === 0) {
            socket.send(JSON.stringify({ type: "error", message: "No voice chunks received" }));
            return;
          }

          const audioBuffer = Buffer.concat(voiceChunks);
          voiceChunks.length = 0;

          const stt = await transcribeAudio(audioBuffer, payload.file_name ?? "stream.webm", payload.src ?? "auto");
          const tr = await translate({ text: stt.transcript, src: payload.src ?? "auto", tgt: payload.tgt ?? "en" });
          const tts = await synthesizeSpeech(tr.translation, payload.tgt ?? "en", payload.voice ?? "neutral", payload.speed ?? 1, "wav");

          socket.send(
            JSON.stringify({
              type: "voice_result",
              transcript: stt.transcript,
              detected_lang: stt.detected_lang,
              translation: tr.translation,
              confidence: tr.translation_confidence,
              audio_url: tts.audio_url,
              duration_ms: tts.duration_ms
            })
          );
          return;
        }

        if (payload.type !== "translate") {
          socket.send(JSON.stringify({ type: "error", message: "Unsupported message type" }));
          return;
        }

        const result = await translate({ text: payload.text, src: payload.src, tgt: payload.tgt });
        for (const token of result.translation.split(/(\s+)/)) {
          if (!token) continue;
          socket.send(JSON.stringify({ type: "token", token }));
        }
        socket.send(JSON.stringify({ type: "done", confidence: result.translation_confidence, latency_ms: result.latency_ms }));
      } catch (error) {
        logger.error("ws_stream_error", { error: error instanceof Error ? error.message : "unknown" });
        socket.send(JSON.stringify({ type: "error", message: "Streaming failed" }));
      }
    });
  });
}
