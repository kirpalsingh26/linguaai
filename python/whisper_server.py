"""
LinguaAI Whisper Service - Enhanced Speech-to-Text
===================================================
Local OpenAI Whisper integration with streaming support,
multiple audio formats, and word-level timestamps.
"""

from __future__ import annotations/

import asyncio
import io
import math
import os
import tempfile
import time
import logging
from concurrent.futures import ThreadPoolExecutor
from contextlib import asynccontextmanager
from typing import Any

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
import json

from lang_detect import detect_language

# Configure logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("whisper-service")

# Try to import Whisper
try:
    import whisper
    WHISPER_AVAILABLE = True
except ImportError:
    whisper = None
    WHISPER_AVAILABLE = False

# Try to import pydub for audio conversion
try:
    from pydub import AudioSegment
    PYDUB_AVAILABLE = True
except ImportError:
    AudioSegment = None
    PYDUB_AVAILABLE = False

# Global model instance
_MODEL = None
_MODEL_LOCK = asyncio.Lock()
_EXECUTOR = ThreadPoolExecutor(max_workers=4)

# Configuration
WHISPER_MODEL = os.getenv("WHISPER_MODEL", "base")
MAX_AUDIO_DURATION_S = int(os.getenv("MAX_AUDIO_DURATION_S", "300"))
SUPPORTED_FORMATS = {".wav", ".mp3", ".webm", ".ogg", ".flac", ".m4a", ".aac"}


class DetectRequest(BaseModel):
    text: str


class TranscribeResponse(BaseModel):
    transcript: str
    detected_lang: str
    confidence: float
    duration_ms: int
    words: list[dict[str, Any]]
    processing_time_ms: int = 0


class HealthResponse(BaseModel):
    status: str
    service: str
    mode: str
    model: str
    gpu_available: bool


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Load model on startup, cleanup on shutdown."""
    global _MODEL
    if WHISPER_AVAILABLE:
        logger.info(f"Loading Whisper model: {WHISPER_MODEL}")
        try:
            _MODEL = whisper.load_model(WHISPER_MODEL)
            logger.info("Whisper model loaded successfully")
        except Exception as e:
            logger.error(f"Failed to load Whisper model: {e}")
            _MODEL = None
    else:
        logger.warning("Whisper not installed, using fallback mode")
    
    yield
    
    _EXECUTOR.shutdown(wait=False)
    logger.info("Whisper service shutdown complete")


app = FastAPI(
    title="LinguaAI Whisper Service",
    description="Speech-to-text transcription using OpenAI Whisper",
    version="2.0.0",
    lifespan=lifespan
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def _score_from_avg_logprob(avg_logprob: float | None) -> float:
    """Convert Whisper's avg_logprob to a confidence score (0-1)."""
    if avg_logprob is None:
        return 0.75
    sigmoid = 1 / (1 + math.exp(-avg_logprob - 0.5))
    return max(0.5, min(0.999, float(sigmoid)))


def _convert_audio_to_wav(audio_bytes: bytes, suffix: str) -> bytes:
    """Convert various audio formats to WAV for Whisper processing."""
    if not PYDUB_AVAILABLE:
        return audio_bytes
    
    try:
        format_map = {
            ".webm": "webm", ".mp3": "mp3", ".ogg": "ogg",
            ".flac": "flac", ".m4a": "m4a", ".aac": "aac", ".wav": "wav"
        }
        audio_format = format_map.get(suffix.lower(), "webm")
        audio = AudioSegment.from_file(io.BytesIO(audio_bytes), format=audio_format)
        audio = audio.set_channels(1).set_frame_rate(16000)
        wav_buffer = io.BytesIO()
        audio.export(wav_buffer, format="wav")
        return wav_buffer.getvalue()
    except Exception as e:
        logger.warning(f"Audio conversion failed: {e}")
        return audio_bytes


def _transcribe_sync(audio_path: str, language: str | None) -> dict[str, Any]:
    """Synchronous transcription (runs in thread pool)."""
    if _MODEL is None:
        raise RuntimeError("Model not loaded")
    
    options = {"word_timestamps": True, "task": "transcribe", "verbose": False}
    if language and language != "auto":
        options["language"] = language
    
    return _MODEL.transcribe(audio_path, **options)


@app.get("/health", response_model=HealthResponse)
def health():
    """Health check endpoint."""
    gpu_available = False
    if WHISPER_AVAILABLE and _MODEL is not None:
        try:
            import torch
            gpu_available = torch.cuda.is_available()
        except ImportError:
            pass
    
    return HealthResponse(
        status="ok",
        service="whisper",
        mode="whisper-local" if _MODEL is not None else "fallback",
        model=WHISPER_MODEL if _MODEL is not None else "none",
        gpu_available=gpu_available
    )


@app.post("/detect")
def detect(req: DetectRequest) -> dict[str, object]:
    """Detect language from text."""
    if not req.text.strip():
        return {"detected_lang": "en", "confidence": 0.0}
    lang, confidence = detect_language(req.text)
    return {"detected_lang": lang, "confidence": confidence}


@app.post("/transcribe", response_model=TranscribeResponse)
async def transcribe(
    audio: UploadFile = File(...),
    src: str = Form("auto")
) -> TranscribeResponse:
    """
    Transcribe audio file to text with word-level timestamps.
    
    Supports: WAV, MP3, WebM, OGG, FLAC, M4A, AAC
    """
    start_time = time.time()
    
    audio_bytes = await audio.read()
    if not audio_bytes:
        raise HTTPException(status_code=400, detail="Empty audio file")
    
    filename = audio.filename or "audio.webm"
    suffix = os.path.splitext(filename)[1].lower() or ".webm"
    
    if suffix not in SUPPORTED_FORMATS:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported format. Supported: {', '.join(SUPPORTED_FORMATS)}"
        )
    
    # Fallback mode - return helpful message for client-side handling
    if _MODEL is None:
        logger.info("Using fallback mode - Whisper model not loaded")
        return TranscribeResponse(
            transcript="[USE_BROWSER_SPEECH_RECOGNITION]",
            detected_lang="en" if src == "auto" else src,
            confidence=0.0,
            duration_ms=min(len(audio_bytes) // 32, 5000),
            words=[],
            processing_time_ms=int((time.time() - start_time) * 1000)
        )
    
    # Convert audio if needed
    if suffix != ".wav":
        audio_bytes = _convert_audio_to_wav(audio_bytes, suffix)
    
    # Write to temp file
    with tempfile.NamedTemporaryFile(delete=False, suffix=".wav") as temp_file:
        temp_file.write(audio_bytes)
        temp_path = temp_file.name
    
    try:
        loop = asyncio.get_event_loop()
        language = None if src == "auto" else src
        transcription = await loop.run_in_executor(
            _EXECUTOR, _transcribe_sync, temp_path, language
        )
    except Exception as e:
        logger.error(f"Transcription failed: {e}")
        raise HTTPException(status_code=500, detail=f"Transcription failed: {str(e)}")
    finally:
        try:
            os.unlink(temp_path)
        except OSError:
            pass
    
    # Extract results
    transcript = str(transcription.get("text", "")).strip()
    detected_lang = str(transcription.get("language", "en"))
    segments = transcription.get("segments", []) or []
    
    # Calculate confidence
    avg_logprob_values = [
        seg.get("avg_logprob") for seg in segments
        if isinstance(seg.get("avg_logprob"), (int, float))
    ]
    avg_logprob = sum(avg_logprob_values) / len(avg_logprob_values) if avg_logprob_values else None
    confidence = _score_from_avg_logprob(avg_logprob)
    
    # Extract word timestamps
    words: list[dict[str, object]] = []
    for segment in segments:
        for word_item in segment.get("words", []) or []:
            word_text = str(word_item.get("word", "")).strip()
            if not word_text:
                continue
            word_prob = word_item.get("probability", confidence)
            words.append({
                "word": word_text,
                "start": round(float(word_item.get("start", 0.0)), 3),
                "end": round(float(word_item.get("end", 0.0)), 3),
                "confidence": round(float(word_prob) if word_prob else confidence, 3)
            })
    
    duration_s = float(segments[-1].get("end", 0.0)) if segments else 0.0
    
    return TranscribeResponse(
        transcript=transcript,
        detected_lang=detected_lang,
        confidence=round(confidence, 3),
        duration_ms=int(duration_s * 1000),
        words=words,
        processing_time_ms=int((time.time() - start_time) * 1000)
    )


@app.post("/transcribe/stream")
async def transcribe_stream(
    audio: UploadFile = File(...),
    src: str = Form("auto")
):
    """Stream transcription for real-time processing."""
    audio_bytes = await audio.read()
    if not audio_bytes:
        raise HTTPException(status_code=400, detail="Empty audio file")
    
    async def generate():
        result = await transcribe(audio, src)
        yield f"data: {json.dumps(result.model_dump())}\n\n"
        yield "data: [DONE]\n\n"
    
    return StreamingResponse(generate(), media_type="text/event-stream")


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8001)
