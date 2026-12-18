# LinguaAI System Architecture and DFD

## 1) System Architecture Diagram

```mermaid
flowchart TB
    U[End User\nWeb/Mobile Browser]
    N[Nginx Reverse Proxy\n:8080]
    F[Frontend\nReact + Vite + TypeScript\n:5173]
    B[Backend API\nNode.js + Express + WebSocket\n:3001]

    R[(Redis\nCache)]
    M[(MongoDB\nUsers + Translation Logs)]

    W[Whisper Service\nFastAPI\nSTT + Language Detection\n:8001]
    T[Translation Service\nFastAPI + LibreTranslate Proxy\n:8002]
    S[TTS Service\nFastAPI + Coqui TTS\n:8003]

    MM[(MyMemory API\nFallback Translation)]

    U -->|HTTP/HTTPS| N
    U -->|WebSocket /api/stream| N

    N --> F
    N --> B

    F -->|REST API calls| B
    F -->|WebSocket streaming| B

    B --> R
    B --> M

    B -->|/transcribe, /detect| W
    B -->|/translate, /languages| T
    B -->|/synthesize, /voices| S

    T -->|Fallback| MM
```

---

## 2) DFD Level 0 (Context Diagram)

```mermaid
flowchart LR
    E1[User]
    E2[External AI Providers\n(LibreTranslate/MyMemory fallback)]

    P0((LinguaAI Translation System))

    D1[(MongoDB)]
    D2[(Redis Cache)]

    E1 -->|Text, Audio, Login Credentials, Stream Chunks| P0
    P0 -->|Translated Text, Transcript, Synthesized Audio URL, Tokens| E1

    P0 -->|Translation Requests/Fallback| E2
    E2 -->|Translated Text Response| P0

    P0 <--> |Users, Translation Logs| D1
    P0 <--> |Cache Read/Write| D2
```

---

## 3) DFD Level 1 (Decomposition)

```mermaid
flowchart TB
    U[User]

    P1((1.0 Auth & Session))
    P2((2.0 Text Language Detection))
    P3((3.0 Translation Processing))
    P4((4.0 Speech-to-Text Processing))
    P5((5.0 Text-to-Speech Processing))
    P6((6.0 Voice Pipeline Orchestration\nSTT -> Translate -> TTS))
    P7((7.0 Real-time WebSocket Streaming))

    D1[(D1 MongoDB\nUsers + Translation Logs)]
    D2[(D2 Redis\nTranslation Cache)]
    D3[(D3 Temporary Audio Storage\n/tmp/audio)]

    E1[Whisper Microservice]
    E2[Translation Microservice]
    E3[TTS Microservice]
    E4[MyMemory Fallback API]

    U -->|Email + Password| P1
    P1 -->|User Lookup / Verify| D1
    P1 -->|JWT Cookie/Token| U

    U -->|Text Input| P2
    P2 -->|Language Detect Request| E1
    E1 -->|Detected Lang + Confidence| P2

    U -->|Text + src/tgt| P3
    P3 -->|Check/Set Cache| D2
    P3 -->|Primary Translate| E2
    P3 -->|Fallback Translate| E4
    P3 -->|Save Translation Log| D1
    P3 -->|Translated Text + Metadata| U

    U -->|Audio File| P4
    P4 -->|Transcribe/Detect| E1
    P4 -->|Transcript + Confidence| U

    U -->|Text + Voice Settings| P5
    P5 -->|Synthesize Request| E3
    P5 -->|Audio URL + Duration| D3
    P5 -->|Audio Response| U

    U -->|Audio + Target Lang + Voice| P6
    P6 -->|Step 1 STT| E1
    P6 -->|Step 2 Translate| E2
    P6 -->|Step 3 Synthesize| E3
    P6 -->|Optional Cache| D2
    P6 -->|Optional Log| D1
    P6 -->|End-to-End Result| U

    U -->|WS: translate / voice_chunk / voice_end| P7
    P7 -->|Translate Tokens| E2
    P7 -->|Voice STT| E1
    P7 -->|Voice TTS| E3
    P7 -->|Token Stream / Voice Result| U
```

---

## 4) Google Gemini Prompts for Image Creation

### A. Prompt for System Architecture Diagram

Create a professional system architecture diagram for a project named "LinguaAI".

Requirements:
- Style: clean, modern, engineering architecture style, white background, subtle colors.
- Main layers/components:
  1) End User (browser/mobile)
  2) Nginx Reverse Proxy (port 8080)
  3) Frontend (React + Vite + TypeScript, port 5173)
  4) Backend API (Node.js + Express + WebSocket, port 3001)
  5) Data stores: Redis cache and MongoDB
  6) Python microservices:
     - Whisper STT + language detection (FastAPI, port 8001)
     - Translation service with LibreTranslate proxy (FastAPI, port 8002)
     - TTS service with Coqui TTS (FastAPI, port 8003)
  7) External fallback API: MyMemory translation API.
- Show directional arrows for request/response flow.
- Show REST and WebSocket labels between frontend and backend.
- Show backend calling each Python microservice.
- Show translation service fallback to MyMemory API.
- Include clear labels, icon-like boxes, and a small legend.
- Output as a high-resolution diagram suitable for technical documentation.

### B. Prompt for DFD Level 0

Create a Data Flow Diagram (DFD) Level 0 / Context Diagram for "LinguaAI".

Include:
- External entities: User, External AI Provider (LibreTranslate/MyMemory fallback).
- Single process: "LinguaAI Translation System".
- Data stores: MongoDB and Redis Cache.
- Data flows:
  - User -> System: text, audio, credentials, stream chunks.
  - System -> User: translations, transcript, synthesized audio URL, stream tokens.
  - System <-> MongoDB: user data and translation logs.
  - System <-> Redis: translation cache read/write.
  - System <-> External AI Provider: translation/fallback requests and responses.
- Use standard DFD notation and clear arrow labels.
- Make it visually clean and presentation-ready.

### C. Prompt for DFD Level 1

Create a Data Flow Diagram (DFD) Level 1 for "LinguaAI", decomposing the main process into sub-processes.

Sub-processes:
- 1.0 Auth & Session
- 2.0 Text Language Detection
- 3.0 Translation Processing
- 4.0 Speech-to-Text Processing
- 5.0 Text-to-Speech Processing
- 6.0 Voice Pipeline Orchestration (STT -> Translate -> TTS)
- 7.0 Real-time WebSocket Streaming

Data stores:
- D1 MongoDB (users, translation logs)
- D2 Redis (translation cache)
- D3 Temporary audio storage (/tmp/audio)

External systems/entities:
- User
- Whisper Microservice
- Translation Microservice
- TTS Microservice
- MyMemory fallback API

Required flows:
- Login credentials and JWT token handling in 1.0 with MongoDB.
- Cache read/write in 3.0 with Redis.
- Primary translate in 3.0 through Translation Microservice with fallback to MyMemory.
- Audio transcription in 4.0 through Whisper.
- Speech synthesis in 5.0 through TTS and audio storage.
- End-to-end pipeline in 6.0 calling Whisper -> Translation -> TTS.
- WebSocket token and voice chunk streaming in 7.0.

Render with standard DFD notation, distinct process numbering, directional labeled arrows, and a polished technical style.
