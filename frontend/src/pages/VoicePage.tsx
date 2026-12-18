import { motion, AnimatePresence } from "framer-motion";
import { useMemo, useRef, useState } from "react";
import { AudioPlayer } from "../components/AudioPlayer";
import { AuthModal } from "../components/AuthModal";
import { LanguageSelector } from "../components/LanguageSelector";
import { WaveformVisualizer } from "../components/WaveformVisualizer";
import { useAudioRecorder } from "../hooks/useAudioRecorder";
import { useStore } from "../store/useStore";
import type { SupportedLanguage } from "../types";
import { HiMicrophone, HiStop, HiVolumeUp, HiGlobeAlt, HiLightningBolt, HiDownload, HiPencil, HiTranslate, HiSwitchHorizontal } from "react-icons/hi";

const speechLangMap: Record<Exclude<SupportedLanguage, "auto">, string> = {
  en: "en-US",
  hi: "hi-IN",
  pa: "pa-IN",
  bn: "bn-BD",
  ta: "ta-IN",
  te: "te-IN",
  mr: "mr-IN",
  gu: "gu-IN",
  ur: "ur-PK",
  fr: "fr-FR",
  de: "de-DE",
  es: "es-ES",
  ar: "ar-SA",
  zh: "zh-CN",
  ja: "ja-JP",
  ko: "ko-KR",
  ru: "ru-RU",
  pt: "pt-PT",
  it: "it-IT",
  nl: "nl-NL",
  tr: "tr-TR",
  pl: "pl-PL"
};

function GlassCard({ children, className = "", delay = 0 }: { children: React.ReactNode; className?: string; delay?: number }): JSX.Element {
  return (
    <motion.div
      initial={{ opacity: 0, y: 30 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.6, delay, ease: "easeOut" }}
      className={`glass-card holographic rounded-2xl ${className}`}
    >
      {children}
    </motion.div>
  );
}

export function VoicePage(): JSX.Element {
  const recorder = useAudioRecorder();
  const [voiceToVoice, setVoiceToVoice] = useState(true);
  const [showAuth, setShowAuth] = useState(false);
  const [transcript, setTranscript] = useState("");
  const [rawTranscript, setRawTranscript] = useState("");
  const [translation, setTranslation] = useState("");
  const [audioUrl, setAudioUrl] = useState<string>("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [useBrowserSTT, setUseBrowserSTT] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const latestTranscriptRef = useRef("");
  const { isAuthenticated, setAuthenticated, src, tgt, setLanguages, swapLanguages } = useStore();

  // Local state for voice page languages (synced with store)
  const [sourceLang, setSourceLang] = useState<SupportedLanguage>(src);
  const [targetLang, setTargetLang] = useState<Exclude<SupportedLanguage, "auto">>(tgt);

  const handleSourceChange = (lang: SupportedLanguage): void => {
    setSourceLang(lang);
    setLanguages(lang, targetLang);
  };

  const handleTargetChange = (lang: SupportedLanguage): void => {
    if (lang !== "auto") {
      setTargetLang(lang as Exclude<SupportedLanguage, "auto">);
      setLanguages(sourceLang, lang as Exclude<SupportedLanguage, "auto">);
    }
  };

  const handleSwapLanguages = (): void => {
    if (sourceLang !== "auto") {
      const newSource = targetLang;
      const newTarget = sourceLang as Exclude<SupportedLanguage, "auto">;
      setSourceLang(newSource);
      setTargetLang(newTarget);
      setLanguages(newSource, newTarget);
    }
  };

  const hasAudioBlob = useMemo(() => recorder.audioBlob !== null, [recorder.audioBlob]);

  const speakTranslatedText = (text: string): void => {
    if (!text.trim() || typeof window === "undefined" || !("speechSynthesis" in window)) return;
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = speechLangMap[targetLang];
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utterance);
  };

  // Browser Speech Recognition
  const startBrowserSpeechRecognition = (): void => {
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setError("Browser speech recognition not supported. Please use Chrome or Edge.");
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.lang = sourceLang === "auto" ? "en-US" : sourceLang;

    recognition.onstart = () => {
      setIsListening(true);
      setError(null);
      setTranscript("");
      setRawTranscript("");
      setTranslation("");
      setAudioUrl("");
      latestTranscriptRef.current = "";
    };

    recognition.onresult = (event: any) => {
      let interimTranscript = "";
      let finalTranscript = "";

      for (let i = event.resultIndex; i < event.results.length; i++) {
        const transcript = event.results[i][0].transcript;
        if (event.results[i].isFinal) {
          finalTranscript += transcript;
        } else {
          interimTranscript += transcript;
        }
      }

      const nextTranscript = (finalTranscript || interimTranscript).trim();
      latestTranscriptRef.current = nextTranscript;
      setRawTranscript(nextTranscript);
      setTranscript(nextTranscript);
    };

    recognition.onend = async () => {
      setIsListening(false);
      const currentTranscript = latestTranscriptRef.current.trim();
      if (currentTranscript) {
        await translateBrowserTranscript(currentTranscript);
      }
    };

    recognition.onerror = (event: any) => {
      setIsListening(false);
      setError(`Speech recognition error: ${event.error}`);
    };

    recognition.start();
  };

  const translateBrowserTranscript = async (text: string): Promise<void> => {
    if (!text.trim()) return;
    setLoading(true);
    setError(null);
    setRawTranscript(text.trim());
    
    try {
      const response = await fetch(`${import.meta.env.VITE_API_URL ?? "http://localhost:3001"}/api/translate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          text,
          src: sourceLang,
          tgt: targetLang,
          session_id: crypto.randomUUID()
        })
      });

      if (!response.ok) {
        throw new Error(`Translation failed: ${response.statusText}`);
      }

      const result = (await response.json()) as { translation: string; src_detected: string };
      setTranscript(`${result.src_detected}: ${text}`);
      setTranslation(result.translation);
      setAudioUrl("");

      if (voiceToVoice && result.translation) {
        speakTranslatedText(result.translation);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Translation failed");
    } finally {
      setLoading(false);
    }
  };

  const processAudio = async (): Promise<void> => {
    if (!recorder.audioBlob) return;
    setLoading(true);
    setError(null);
    try {
      const form = new FormData();
      form.append("audio", recorder.audioBlob, "recording.webm");
      form.append("src", sourceLang);
      form.append("tgt", targetLang);
      form.append("voice", "neutral");
      form.append("speed", "1");
      form.append("session_id", crypto.randomUUID());

      const pipelineRes = await fetch(`${import.meta.env.VITE_API_URL ?? "http://localhost:3001"}/api/voice/translate`, {
        method: "POST",
        body: form,
        credentials: "include"
      });

      if (!pipelineRes.ok) {
        throw new Error(`Translation failed: ${pipelineRes.statusText}`);
      }

      const pipeline = (await pipelineRes.json()) as {
        transcript: string;
        detected_lang: string;
        translation: string;
        audio_url: string;
      };

      // Check if backend returned fallback signal
      if (pipeline.transcript === "[USE_BROWSER_SPEECH_RECOGNITION]") {
        setError("Whisper unavailable. Please use 'Browser Speech' mode instead.");
        setUseBrowserSTT(true);
        return;
      }

      setRawTranscript(pipeline.transcript);
      setTranscript(`${pipeline.detected_lang}: ${pipeline.transcript}`);
      setTranslation(pipeline.translation);
      if (pipeline.audio_url) {
        setAudioUrl(`${import.meta.env.VITE_API_URL ?? "http://localhost:3001"}${pipeline.audio_url}`);
      }

      if (voiceToVoice && pipeline.translation) {
        speakTranslatedText(pipeline.translation);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Processing failed");
      console.error("Voice processing error:", err);
    } finally {
      setLoading(false);
    }
  };

  const handleManualTranslate = async (): Promise<void> => {
    const textToTranslate = rawTranscript.trim();
    if (!textToTranslate || loading) return;
    await translateBrowserTranscript(textToTranslate);
  };

  return (
    <section className="space-y-6">
      {/* Header */}
      <GlassCard className="p-6 overflow-hidden relative">
        <motion.div
          className="absolute -right-20 -top-20 h-40 w-40 rounded-full bg-accent2/20 blur-3xl"
          animate={{ scale: [1, 1.2, 1], opacity: [0.3, 0.5, 0.3] }}
          transition={{ duration: 4, repeat: Infinity }}
        />
        <div className="relative">
          <div className="flex items-center gap-3 mb-2">
            <motion.span
              className="text-accent"
              animate={{ scale: [1, 1.1, 1] }}
              transition={{ duration: 1.5, repeat: Infinity }}
            >
              <HiMicrophone className="w-7 h-7" />
            </motion.span>
            <span className="text-xs font-medium text-muted uppercase tracking-widest">Voice Translation Studio</span>
          </div>
          <h1 className="text-3xl md:text-4xl font-bold">
            Speak & <span className="gradient-text">Translate Instantly</span>
          </h1>
          <p className="text-muted mt-2">Record your voice and get AI-powered translations in real-time</p>
        </div>
      </GlassCard>

      {/* Language Selection */}
      <GlassCard delay={0.05} className="p-6">
        <div className="flex flex-col gap-4">
          {/* Mode Toggle */}
          <div className="flex items-center justify-center gap-4 mb-2">
            <motion.button
              onClick={() => setUseBrowserSTT(false)}
              className={`glass-card rounded-xl px-4 py-2 text-sm font-medium transition-all flex items-center gap-2 ${
                !useBrowserSTT ? "border-accent bg-accent/10 text-accent" : "text-muted"
              }`}
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
            >
              <HiMicrophone className="w-4 h-4" />
              Record & Upload
            </motion.button>
            <motion.button
              onClick={() => setUseBrowserSTT(true)}
              className={`glass-card rounded-xl px-4 py-2 text-sm font-medium transition-all flex items-center gap-2 ${
                useBrowserSTT ? "border-accent bg-accent/10 text-accent" : "text-muted"
              }`}
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
            >
              <HiGlobeAlt className="w-4 h-4" />
              Browser Speech (Live)
            </motion.button>
          </div>

          <div className="flex flex-col sm:flex-row items-center gap-4">
            {/* Source Language */}
            <div className="flex-1 w-full">
              <label className="block text-xs font-medium text-muted uppercase tracking-wider mb-2">
                Speaking Language
              </label>
              <LanguageSelector 
                value={sourceLang} 
                onChange={handleSourceChange} 
                allowAuto={!useBrowserSTT}
              />
            </div>

            {/* Swap Button */}
            <motion.button
              onClick={handleSwapLanguages}
              disabled={sourceLang === "auto"}
              className="glass-card rounded-xl p-3 text-muted transition-all hover:text-accent hover:bg-surface disabled:opacity-50 disabled:cursor-not-allowed mt-6 sm:mt-0"
              whileHover={sourceLang !== "auto" ? { scale: 1.1, rotate: 180 } : {}}
              whileTap={sourceLang !== "auto" ? { scale: 0.9 } : {}}
              title={sourceLang === "auto" ? "Cannot swap when using auto-detect" : "Swap languages"}
            >
              <HiSwitchHorizontal className="w-5 h-5" />
            </motion.button>

            {/* Target Language */}
            <div className="flex-1 w-full">
              <label className="block text-xs font-medium text-muted uppercase tracking-wider mb-2">
                Translate To
              </label>
              <LanguageSelector 
                value={targetLang} 
                onChange={handleTargetChange} 
                allowAuto={false} 
              />
            </div>
          </div>
        </div>
      </GlassCard>

      {/* Main Grid */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Recording Panel */}
        <GlassCard delay={0.1} className="p-6 space-y-6">
          <div className="flex items-center justify-between">
            <div>
              <div className="flex items-center gap-2">
                <HiMicrophone className="w-5 h-5 text-accent" />
                <span className="text-xs font-medium text-muted uppercase tracking-wider">Input</span>
              </div>
              <h2 className="text-2xl font-bold mt-1">
                {useBrowserSTT ? "Live Speech" : "Voice Capture"}
              </h2>
            </div>
            <AnimatePresence>
              {(recorder.isRecording || isListening) && (
                <motion.div
                  initial={{ scale: 0, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  exit={{ scale: 0, opacity: 0 }}
                  className="flex items-center gap-2 rounded-full bg-error/20 px-3 py-1"
                >
                  <motion.div
                    className="h-2 w-2 rounded-full bg-error"
                    animate={{ scale: [1, 1.3, 1], opacity: [1, 0.5, 1] }}
                    transition={{ duration: 0.8, repeat: Infinity }}
                  />
                  <span className="text-xs font-medium text-error">
                    {isListening ? "Listening" : "Recording"}
                  </span>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Waveform Visualizer */}
          {!useBrowserSTT && <WaveformVisualizer bars={recorder.bars} />}
          
          {/* Browser STT Info */}
          {useBrowserSTT && (
            <motion.div 
              className="glass-card rounded-xl p-4 text-center"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
            >
              <p className="text-muted text-sm mb-2">
                Using browser's built-in speech recognition
              </p>
              <p className="text-xs text-muted/60">
                Click the button below and start speaking. Translation happens automatically when you stop.
              </p>
            </motion.div>
          )}

          {/* Recording Controls */}
          <div className="flex flex-col items-center gap-6">
            {/* Main Record Button */}
            {useBrowserSTT ? (
              <motion.button
                onClick={startBrowserSpeechRecognition}
                disabled={isListening || loading}
                className={`relative h-24 w-24 rounded-full ${
                  isListening
                    ? "bg-gradient-to-br from-error to-rose-600"
                    : "bg-gradient-to-br from-accent to-accent2"
                } disabled:opacity-50`}
                whileHover={{ scale: 1.05 }}
                whileTap={{ scale: 0.95 }}
              >
                {isListening && (
                  <>
                    <motion.div
                      className="absolute inset-0 rounded-full bg-error"
                      animate={{ scale: [1, 1.5], opacity: [0.5, 0] }}
                      transition={{ duration: 1, repeat: Infinity }}
                    />
                  </>
                )}
                <span className="relative z-10 flex flex-col items-center text-white">
                  <HiMicrophone className="w-8 h-8" />
                  <span className="mt-1 text-xs font-medium">
                    {isListening ? "Listening..." : "Speak"}
                  </span>
                </span>
                <motion.div
                  className={`absolute inset-0 rounded-full ${isListening ? "bg-error" : "bg-accent"}`}
                  style={{ filter: "blur(20px)", zIndex: -1 }}
                  animate={{ opacity: [0.3, 0.6, 0.3] }}
                  transition={{ duration: 2, repeat: Infinity }}
                />
              </motion.button>
            ) : (
              <motion.button
                onClick={() => (recorder.isRecording ? recorder.stop() : void recorder.start())}
                className={`relative h-24 w-24 rounded-full ${
                  recorder.isRecording
                    ? "bg-gradient-to-br from-error to-rose-600"
                    : "bg-gradient-to-br from-accent to-accent2"
                }`}
                whileHover={{ scale: 1.05 }}
                whileTap={{ scale: 0.95 }}
              >
                {/* Pulse animation when recording */}
                {recorder.isRecording && (
                  <>
                    <motion.div
                      className="absolute inset-0 rounded-full bg-error"
                      animate={{ scale: [1, 1.5], opacity: [0.5, 0] }}
                      transition={{ duration: 1, repeat: Infinity }}
                    />
                    <motion.div
                      className="absolute inset-0 rounded-full bg-error"
                      animate={{ scale: [1, 1.3], opacity: [0.3, 0] }}
                      transition={{ duration: 1, repeat: Infinity, delay: 0.3 }}
                    />
                  </>
                )}
                
                {/* Button content */}
                <span className="relative z-10 flex flex-col items-center text-white">
                  {recorder.isRecording ? <HiStop className="w-8 h-8" /> : <HiMicrophone className="w-8 h-8" />}
                  <span className="mt-1 text-xs font-medium">{recorder.isRecording ? "Stop" : "Record"}</span>
                </span>

                {/* Glow effect */}
                <motion.div
                  className={`absolute inset-0 rounded-full ${
                    recorder.isRecording ? "bg-error" : "bg-accent"
                  }`}
                  style={{ filter: "blur(20px)", zIndex: -1 }}
                  animate={{ opacity: [0.3, 0.6, 0.3] }}
                  transition={{ duration: 2, repeat: Infinity }}
                />
              </motion.button>
            )}

            {/* Time and Controls */}
            <div className="flex items-center gap-4">
              {!useBrowserSTT && (
                <motion.div
                  className="glass-card rounded-xl px-4 py-2 font-mono text-lg"
                  animate={recorder.isRecording ? { scale: [1, 1.02, 1] } : {}}
                  transition={{ duration: 0.5, repeat: Infinity }}
                >
                  {recorder.timeLabel}
                </motion.div>
              )}
              
              <motion.button
                onClick={() => setVoiceToVoice((v) => !v)}
                className={`glass-card rounded-xl px-4 py-2 text-sm font-medium transition-all flex items-center gap-2 ${
                  voiceToVoice ? "border-accent bg-accent/10" : ""
                }`}
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.98 }}
              >
                <HiVolumeUp className="w-4 h-4" />
                Voice-to-Voice: {voiceToVoice ? "ON" : "OFF"}
              </motion.button>
            </div>

            {/* Process Button - Only show for Record & Upload mode */}
            {!useBrowserSTT && (
              <motion.button
                disabled={!hasAudioBlob || loading}
                onClick={() => void processAudio()}
                className="glow-button w-full max-w-xs rounded-xl py-4 text-base font-semibold text-white disabled:opacity-50 disabled:cursor-not-allowed"
                whileHover={hasAudioBlob && !loading ? { scale: 1.02 } : {}}
                whileTap={hasAudioBlob && !loading ? { scale: 0.98 } : {}}
              >
                {loading ? (
                  <span className="flex items-center justify-center gap-2">
                    <div className="spinner-3d h-5 w-5" />
                    Processing...
                  </span>
                ) : (
                  <span className="flex items-center justify-center gap-2">
                    <HiLightningBolt className="w-5 h-5" />
                    Process Recording
                  </span>
                )}
              </motion.button>
            )}

            {/* Error Display */}
            <AnimatePresence>
              {error && (
                <motion.div
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  className="w-full max-w-xs rounded-xl bg-error/10 border border-error/20 px-4 py-3 text-sm text-error"
                >
                  {error}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </GlassCard>

        {/* Output Panel */}
        <GlassCard delay={0.2} className="p-6 space-y-5">
          <div className="flex items-center justify-between">
            <div>
              <div className="flex items-center gap-2">
                <HiGlobeAlt className="w-5 h-5 text-accent2" />
                <span className="text-xs font-medium text-muted uppercase tracking-wider">Output</span>
              </div>
              <h2 className="text-2xl font-bold mt-1">Translation Result</h2>
            </div>
            <div className="flex items-center gap-3">
              <motion.button
                onClick={() => void handleManualTranslate()}
                disabled={!rawTranscript.trim() || loading}
                className="glow-button rounded-xl px-4 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
                whileHover={rawTranscript.trim() && !loading ? { scale: 1.02 } : {}}
                whileTap={rawTranscript.trim() && !loading ? { scale: 0.98 } : {}}
              >
                <span className="flex items-center gap-2">
                  <HiTranslate className="w-4 h-4" />
                  Translate Now
                </span>
              </motion.button>
              {translation && (
                <span className="text-xs font-medium text-muted px-3 py-1 glass-card rounded-lg">
                  → {targetLang.toUpperCase()}
                </span>
              )}
            </div>
          </div>

          {/* Transcript Card */}
          <motion.div
            className="glass-card rounded-xl p-5 space-y-2"
            whileHover={{ y: -2, boxShadow: "0 10px 40px -10px rgba(139, 92, 246, 0.2)" }}
          >
            <div className="flex items-center gap-2">
              <HiPencil className="w-5 h-5 text-accent" />
              <span className="text-xs font-medium text-muted uppercase tracking-wider">Transcript</span>
            </div>
            <AnimatePresence mode="wait">
              <motion.p
                key={transcript || "empty"}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                className={transcript ? "text-base" : "text-muted"}
              >
                {transcript || "Your transcribed speech will appear here..."}
              </motion.p>
            </AnimatePresence>
          </motion.div>

          {/* Translation Card */}
          <motion.div
            className="glass-card rounded-xl p-5 space-y-2 bg-gradient-to-br from-accent/5 to-accent2/5"
            whileHover={{ y: -2, boxShadow: "0 10px 40px -10px rgba(6, 182, 212, 0.2)" }}
          >
            <div className="flex items-center gap-2">
              <HiTranslate className="w-5 h-5 text-accent2" />
              <span className="text-xs font-medium text-muted uppercase tracking-wider">Translation</span>
            </div>
            <AnimatePresence mode="wait">
              <motion.p
                key={translation || "empty"}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                className={translation ? "text-lg font-medium gradient-text" : "text-muted"}
              >
                {translation || "Translation will appear here..."}
              </motion.p>
            </AnimatePresence>
          </motion.div>

          {/* Audio Player */}
          <AnimatePresence>
            {audioUrl && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={{ opacity: 0, height: 0 }}
              >
                <AudioPlayer src={audioUrl} />
              </motion.div>
            )}
          </AnimatePresence>

          <motion.button
            onClick={() => speakTranslatedText(translation)}
            disabled={!translation.trim()}
            className="glass-card w-full rounded-xl py-3 text-base font-medium transition-all hover:bg-surface disabled:cursor-not-allowed disabled:opacity-50"
            whileHover={translation.trim() ? { scale: 1.02 } : {}}
            whileTap={translation.trim() ? { scale: 0.98 } : {}}
          >
            <span className="flex items-center justify-center gap-2">
              <HiVolumeUp className="w-5 h-5" />
              Speak Translation
            </span>
          </motion.button>

          {/* Download Button */}
          <motion.button
            onClick={() => {
              if (!isAuthenticated) {
                setShowAuth(true);
                return;
              }
              window.alert("Download started");
            }}
            className="glow-button w-full rounded-xl py-3 text-base font-semibold text-white"
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.98 }}
          >
            <span className="flex items-center justify-center gap-2">
              <HiDownload className="w-5 h-5" />
              Download Audio
            </span>
          </motion.button>
        </GlassCard>
      </div>

      <AuthModal
        open={showAuth}
        onClose={() => setShowAuth(false)}
        onSuccess={() => setAuthenticated(true)}
      />
    </section>
  );
}
