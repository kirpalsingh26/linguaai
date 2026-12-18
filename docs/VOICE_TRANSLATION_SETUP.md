# LinguaAI Voice Translation - Troubleshooting & Setup Guide

## Current Status ✅

All services are now running with working dependencies:

- **Frontend**: http://localhost:5173 (React + Vite)
- **Backend API**: http://localhost:3001 (Node.js + Express)
- **Whisper STT**: http://localhost:8001 (OpenAI Whisper - **WORKING**)
- **Translation**: http://localhost:8002 (LibreTranslate with MyMemory fallback)
- **TTS**: http://localhost:8003 (Edge TTS + gTTS - **WORKING**)

---

## Issues Fixed ✅

### 1. **Static Audio Serving Path**
**Problem**: Generated audio URLs like `/audio/{session}/{file}.wav` returned 404 errors.

**Fix**: Updated [backend/src/index.ts](backend/src/index.ts#L32)
```typescript
// Before
app.use("/audio/tmp", express.static("/tmp/audio"));

// After
app.use("/audio", express.static("/tmp/audio"));
```

### 2. **Missing Python Dependencies**
**Problem**: Whisper, Edge TTS, and gTTS packages were not installed.

**Fix**: Recreated virtual environment with Python 3.13 and installed:
- `openai-whisper` - Speech-to-text engine
- `edge-tts` - Microsoft Edge TTS (primary)
- `gTTS` - Google TTS (fallback)
- `pydub` - Audio format conversion

**Command**:
```bash
cd python
rm -rf venv
/opt/homebrew/bin/python3.13 -m venv venv
source venv/bin/activate
pip install --upgrade pip
pip install -r requirements.txt openai-whisper
```

### 3. **Whisper Model Loading**
**Status**: ✅ Now loads successfully
```
whisper-service: Loading Whisper model: base
whisper-service: Whisper model loaded successfully
```

Health endpoint confirms model is loaded:
```json
{
  "status": "ok",
  "service": "whisper",
  "mode": "whisper-local",
  "model": "base",
  "gpu_available": false
}
```

---

## How Voice Translation Works

### Pipeline Overview

```
User Audio Input
    ↓
[Frontend Audio Recorder] (/frontend/src/hooks/useAudioRecorder.ts)
    ↓ WebM format
[Backend /api/voice/translate] (/backend/src/routes/voice.ts)
    ↓
[Whisper STT] (/python/whisper_server.py) → Transcript
    ↓
[Translation Service] (/backend/src/services/translationService.ts) → Translated Text
    ↓
[TTS Service] (/python/tts_server.py) → Audio URL
    ↓ Audio Playback
[Frontend Audio Player]
```

### Testing Voice Translation

```bash
# 1. Generate real speech audio (or use your own)
# The system requires actual speech, not synthetic tones

# 2. Test directly with audio file:
curl -X POST http://localhost:3001/api/voice/translate \
  -F "audio=@your_audio.wav;type=audio/wav" \
  -F "src=en" \
  -F "tgt=hi" \
  -F "voice=default" \
  -F "speed=1" \
  -F "format=wav" \
  -F "session_id=$(uuidgen)"

# 3. Or test via frontend at http://localhost:5173
# - Navigate to "Voice Translation" page
# - Click "Record & Upload" mode
# - Speak into your microphone
# - Click "Process Recording"
```

---

## Frontend Components

### Voice Recording
- **File**: [frontend/src/hooks/useAudioRecorder.ts](frontend/src/hooks/useAudioRecorder.ts)
- **Recording Format**: WebM
- **Waveform Visualization**: Real-time audio level feedback
- **Max Duration**: 30 seconds of silence auto-stops recording

### Voice Page UI
- **File**: [frontend/src/pages/VoicePage.tsx](frontend/src/pages/VoicePage.tsx)
- **Two Modes**:
  1. **Record & Upload**: Records audio → Backend processing
  2. **Browser Speech (Live)**: Uses browser's built-in speech recognition
- **Output**: Transcript, Translation, Synthesized Audio

---

## Backend API Endpoints

### Voice Translation Pipeline
```http
POST /api/voice/translate
Content-Type: multipart/form-data

Fields:
  - audio: Binary audio file (WebM, WAV, MP3, etc.)
  - src: Source language code (default: "auto")
  - tgt: Target language code (required)
  - voice: TTS voice ID (default: "neutral")
  - speed: Playback speed 0.5-2.0 (default: 1)
  - format: Output format wav|mp3 (default: "wav")
  - session_id: UUID for session tracking

Response:
{
  "transcript": "English text from audio",
  "detected_lang": "en",
  "stt_confidence": 0.95,
  "translation": "अनुवादित पाठ",
  "audio_url": "/audio/{sessionId}/{fileId}.wav",
  "audio_duration_ms": 2500,
  "latency_ms": 3245,
  "session_id": "550e8400-e29b-41d4-a716-446655440000"
}
```

### Text Translation Only
```http
POST /api/translate
Content-Type: application/json

{
  "text": "Hello, how are you?",
  "src": "en",
  "tgt": "hi",
  "session_id": "550e8400-e29b-41d4-a716-446655440000"
}

Response:
{
  "translation": "नमस्ते, आप कैसे हैं?",
  "src_detected": "en",
  "translation_confidence": 0.85,
  "model": "mymemory",
  "cached": false,
  "latency_ms": 850
}
```

### Text-to-Speech
```http
POST /api/tts
Content-Type: application/json

{
  "text": "Hello world",
  "lang": "en",
  "voice": "default",
  "speed": 1.0
}

Response:
{
  "audio_url": "/audio/{sessionId}/{fileId}.wav",
  "duration_ms": 611,
  "sample_rate": 24000,
  "format": "wav",
  "voice": "en-US-AriaNeural"
}
```

### Language Detection
```http
POST /api/detect
Content-Type: application/json

{
  "text": "नमस्ते"
}

Response:
{
  "detected_lang": "pa",
  "confidence": 0.99
}
```

---

## Supported Languages

**Fully Supported** (18+ languages):
- English (en)
- Hindi (hi)
- Punjabi (pa)
- Bengali (bn)
- Tamil (ta)
- Telugu (te)
- Marathi (mr)
- Gujarati (gu)
- Urdu (ur)
- Spanish (es)
- French (fr)
- German (de)
- Arabic (ar)
- Chinese (zh)
- Japanese (ja)
- Korean (ko)
- Russian (ru)
- Portuguese (pt)
- Italian (it)
- Dutch (nl)
- Turkish (tr)
- Polish (pl)

---

## Cache & Storage

### Redis Cache
- **TTL**: 3600 seconds (1 hour)
- **Key Format**: `{src}:{tgt}:{hash(text)}`
- **Purpose**: Cache translation results for faster repeated queries
- **Status**: ⚠️ Optional (service works without Redis)

### MongoDB
- **Stores**: User accounts, translation history, logs
- **Collections**: `users`, `translationLogs`
- **Status**: ✅ Connected and working

### Temporary Audio Storage
- **Location**: `/tmp/audio/`
- **Structure**: `/tmp/audio/{sessionId}/{fileId}.{format}`
- **Cleanup**: Automatic deletion after 1 hour via cron
- **Status**: ✅ Accessible via `/audio/` route

---

## Troubleshooting

### Issue: "Whisper not installed"

**Check model load status**:
```bash
source python/venv/bin/activate
python3 -c "import whisper; print(whisper.__version__)"
python3 -c "import torch; print(torch.__version__)"
```

**Reinstall if needed**:
```bash
cd python/venv/bin
pip install openai-whisper --upgrade
```

### Issue: TTS audio URLs return 404

**Verify static route**:
```bash
curl http://localhost:3001/audio/test.txt # Should error if file doesn't exist
curl http://localhost:3001/health # Should return ok
```

**Check /tmp/audio directory**:
```bash
ls -la /tmp/audio/
```

### Issue: Empty transcript from Whisper

**Root Cause**: Audio must contain **actual speech** to transcribe.
- Synthetic tones or silence won't produce transcripts
- Browser recorder must have microphone access
- Audio file must be >200ms of audible speech

**Test with real audio**:
```bash
# Use your own speech recording or download a test audio file
curl -X POST http://localhost:3001/api/stt \
  -F "audio=@real_speech.wav" \
  -F "src=en" \
  -F "session_id=$(uuidgen)"
```

### Issue: Translation is slow

**Optimize**:
- Enable Redis caching for repeated translations
- Use shorter text inputs
- The fallback (MyMemory) is faster than primary translation service
- First Whisper model load takes ~2-3 seconds; subsequent calls are faster

### Issue: Services won't start

**Clean restart**:
```bash
# Kill lingering processes
lsof -ti:5173 | xargs kill -9 2>/dev/null || true
lsof -ti:3001 | xargs kill -9 2>/dev/null || true
lsof -ti:8001 | xargs kill -9 2>/dev/null || true
lsof -ti:8002 | xargs kill -9 2>/dev/null || true
lsof -ti:8003 | xargs kill -9 2>/dev/null || true

# Start fresh
cd /Users/kirpalsingh/Desktop/Desktop/Translation\ System/linguaai
bash ./start-all.sh
```

---

## Performance Notes

- **Whisper Model**: `base` (~140M parameters)
  - First load: ~2 seconds
  - Transcription: 1-5 seconds per minute of audio
  - No GPU support on macOS (CPU-only)

- **Translation**: MyMemory API (fallback)
  - Typically <1 second per request
  - Cached results are instant

- **TTS**: Edge TTS
  - <1 second for most text
  - Speech synthesis quality is professional grade

---

## Files Changed

1. [backend/src/index.ts](backend/src/index.ts#L32) - Fixed audio static route
2. `python/venv/` - Recreated with Python 3.13
3. `python/requirements.txt` - All dependencies now installed

---

## System Requirements

- **macOS** (M1/M2/M3 or Intel)
- **Python 3.13** installed via Homebrew (`/opt/homebrew/bin/python3.13`)
- **Node.js 20+** with npm
- **ffmpeg** (for audio format conversion)
- **8GB+ RAM** recommended (Whisper + Torch)
- **Internet connection** (for MyMemory API fallback)

---

## Next Steps

1. ✅ **Backend audio serving**: Fixed and working
2. ✅ **Python dependencies**: Installed (Whisper, Edge TTS, gTTS)
3. ✅ **Whisper model**: Loaded successfully
4. ✅ **TTS engines**: Both Edge TTS and gTTS operational
5. 🔄 **Voice translation**: Ready for testing with real speech audio

**To test**: Open http://localhost:5173 → Voice Translation → Record & Upload mode → Speak into microphone

