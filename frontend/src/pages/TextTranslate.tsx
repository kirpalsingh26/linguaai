import { motion, AnimatePresence } from "framer-motion";
import { useEffect, useState } from "react";
import { AuthModal } from "../components/AuthModal";
import { ConfidenceBar } from "../components/ConfidenceBar";
import { LanguageSelector } from "../components/LanguageSelector";
import { TranslationHistory } from "../components/TranslationHistory";
import { useTranslation } from "../hooks/useTranslation";
import { useWebSocket } from "../hooks/useWebSocket";
import { useStore } from "../store/useStore";
import type { SupportedLanguage } from "../types";
import { HiSparkles, HiPencil, HiGlobeAlt, HiSwitchHorizontal, HiClipboardCopy, HiVolumeUp, HiDownload, HiLightningBolt, HiExclamation } from "react-icons/hi";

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

export function TextTranslate(): JSX.Element {
  const [input, setInput] = useState("");
  const [showAuth, setShowAuth] = useState(false);
  const { src, tgt, setLanguages, swapLanguages, isAuthenticated, setAuthenticated } = useStore();
  const { result, loading, error, runManualTranslate } = useTranslation(input);
  const { streamText, connectAndStream } = useWebSocket();

  const speakText = (text: string): void => {
    if (!text.trim() || typeof window === "undefined" || !("speechSynthesis" in window)) return;
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = speechLangMap[tgt];
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utterance);
  };

  const handleManualTranslate = async (): Promise<void> => {
    const response = await runManualTranslate();
    if (response?.translation) {
      speakText(response.translation);
    }
  };

  // Debounce WebSocket streaming to avoid excessive connections
  useEffect(() => {
    if (!input.trim()) return;
    
    const timeoutId = window.setTimeout(() => {
      connectAndStream({ text: input, src, tgt });
    }, 500);
    
    return () => window.clearTimeout(timeoutId);
  }, [input, src, tgt, connectAndStream]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === "Escape") setInput("");
      if (event.ctrlKey && event.key === "Enter") void handleManualTranslate();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [runManualTranslate, tgt]);

  const charCount = input.length;
  const outputText = streamText || result?.translation || "";

  return (
    <section className="space-y-6">
      {/* Header */}
      <GlassCard className="p-6 overflow-hidden relative">
        <motion.div
          className="absolute -right-20 -top-20 h-40 w-40 rounded-full bg-accent/20 blur-3xl"
          animate={{ scale: [1, 1.2, 1], opacity: [0.3, 0.5, 0.3] }}
          transition={{ duration: 4, repeat: Infinity }}
        />
        <div className="relative">
          <div className="flex items-center gap-3 mb-2">
            <motion.span
              className="text-accent"
              animate={{ rotate: [0, 10, -10, 0] }}
              transition={{ duration: 2, repeat: Infinity }}
            >
              <HiSparkles className="w-7 h-7" />
            </motion.span>
            <span className="text-xs font-medium text-muted uppercase tracking-widest">Text Translation Studio</span>
          </div>
          <h1 className="text-3xl md:text-4xl font-bold">
            Translate with <span className="gradient-text">AI Precision</span>
          </h1>
          <p className="text-muted mt-2">Real-time streaming with confidence scoring</p>
        </div>
      </GlassCard>

      {/* Main Translation Grid */}
      <div className="grid gap-6 lg:grid-cols-[1fr_1fr_340px]">
        {/* Input Panel */}
        <GlassCard delay={0.1} className="p-6 space-y-5">
          <div className="flex items-center justify-between">
            <div>
              <div className="flex items-center gap-2">
                <HiPencil className="w-5 h-5 text-accent" />
                <span className="text-xs font-medium text-muted uppercase tracking-wider">Input</span>
              </div>
              <h2 className="text-2xl font-bold mt-1">Source Text</h2>
            </div>
            <motion.div
              className="h-3 w-3 rounded-full bg-emerald-400"
              animate={{ scale: [1, 1.2, 1], opacity: [1, 0.7, 1] }}
              transition={{ duration: 1.5, repeat: Infinity }}
            />
          </div>

          <div className="flex gap-2">
            <LanguageSelector value={src} allowAuto onChange={(value) => setLanguages(value, tgt)} />
            <motion.button
              onClick={swapLanguages}
              className="glass-card rounded-xl px-4 py-2 text-sm font-medium transition-all hover:bg-surface"
              whileHover={{ scale: 1.05, rotate: 180 }}
              whileTap={{ scale: 0.95 }}
            >
              <HiSwitchHorizontal className="w-5 h-5" />
            </motion.button>
          </div>

          <div className="relative">
            <textarea
              value={input}
              maxLength={5000}
              onChange={(event) => setInput(event.target.value)}
              className="input-futuristic h-80 w-full resize-none text-base"
              placeholder="Start typing to translate..."
            />
            <motion.div
              className="absolute bottom-3 right-3 rounded-lg bg-surface/80 px-2 py-1 text-xs text-muted backdrop-blur-sm"
              animate={{ opacity: input.length > 0 ? 1 : 0.5 }}
            >
              {charCount}/5000
            </motion.div>
          </div>

          <div className="flex items-center justify-between text-sm">
            <span className="text-muted">
              {src === "auto" ? (
                <span className="flex items-center gap-2">
                  <span className="h-2 w-2 rounded-full bg-accent" />
                  Detected: {result?.src_detected ?? "Waiting..."}
                </span>
              ) : (
                "Manual language selection"
              )}
            </span>
            <span className="text-xs text-muted">Press Ctrl+Enter or use Translate Now</span>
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
              <h2 className="text-2xl font-bold mt-1">Translation</h2>
            </div>
            <div className="flex items-center gap-3">
              <motion.button
                className="glow-button rounded-xl px-4 py-2.5 text-sm font-semibold text-white flex items-center gap-2 disabled:cursor-not-allowed disabled:opacity-60"
                onClick={() => void handleManualTranslate()}
                disabled={!input.trim() || loading}
                whileHover={{ scale: input.trim() && !loading ? 1.02 : 1 }}
                whileTap={{ scale: input.trim() && !loading ? 0.98 : 1 }}
              >
                <HiSparkles className="w-4 h-4" /> Translate Now
              </motion.button>
              {loading && (
                <motion.div
                  className="h-5 w-5 rounded-full border-2 border-accent border-t-transparent"
                  animate={{ rotate: 360 }}
                  transition={{ duration: 1, repeat: Infinity, ease: "linear" }}
                />
              )}
            </div>
          </div>

          <LanguageSelector value={tgt} onChange={(value) => setLanguages(src, value as Exclude<SupportedLanguage, "auto">)} />

          <div
            className={`input-futuristic min-h-[320px] overflow-auto ${
              (result?.translation_confidence ?? 1) < 0.85 ? "border-warning/50" : ""
            }`}
          >
            <AnimatePresence mode="wait">
              {loading ? (
                <motion.div
                  key="loading"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="flex items-center gap-2 text-muted"
                >
                  <div className="spinner-3d h-5 w-5" />
                  <span>Translating...</span>
                </motion.div>
              ) : outputText ? (
                <motion.p
                  key="output"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="text-base leading-relaxed"
                >
                  {outputText}
                  {streamText && (
                    <motion.span
                      className="ml-1 inline-block w-0.5 h-5 bg-accent"
                      animate={{ opacity: [1, 0, 1] }}
                      transition={{ duration: 0.6, repeat: Infinity }}
                    />
                  )}
                </motion.p>
              ) : (
                <motion.p key="placeholder" className="text-muted">
                  Translation will appear here...
                </motion.p>
              )}
            </AnimatePresence>
          </div>

          {result && <ConfidenceBar confidence={result.translation_confidence} />}

          {result && (
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="flex flex-wrap gap-2 text-xs"
            >
              <span className="rounded-full bg-surface px-3 py-1 text-muted">
                {result.src_detected}
              </span>
              <span className="rounded-full bg-surface px-3 py-1 text-muted">
                {(result.src_confidence * 100).toFixed(1)}% confident
              </span>
              <span className="rounded-full bg-surface px-3 py-1 text-muted">
                {result.model}
              </span>
              <span className="rounded-full bg-accent/20 px-3 py-1 text-accent flex items-center gap-1">
                <HiLightningBolt className="w-3 h-3" /> {result.latency_ms}ms
              </span>
            </motion.div>
          )}

          {result && result.translation_confidence < 0.7 && (
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              className="rounded-xl border border-warning/30 bg-warning/10 p-3 text-sm text-warning flex items-center gap-2"
            >
              <HiExclamation className="w-4 h-4" /> Translation may be inaccurate — try rephrasing your text.
            </motion.div>
          )}

          {error && (
            <motion.p
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className="text-sm text-error"
            >
              {error}
            </motion.p>
          )}

          {/* Action Buttons */}
          <div className="flex flex-wrap gap-3 pt-2">
            <motion.button
              className="glow-button rounded-xl px-4 py-2.5 text-sm font-semibold text-white flex items-center gap-2 disabled:cursor-not-allowed disabled:opacity-60"
              onClick={() => void handleManualTranslate()}
              disabled={!input.trim() || loading}
              whileHover={{ scale: input.trim() && !loading ? 1.02 : 1 }}
              whileTap={{ scale: input.trim() && !loading ? 0.98 : 1 }}
            >
              <HiSparkles className="w-4 h-4" /> Translate Now
            </motion.button>
            <motion.button
              className="glass-card rounded-xl px-4 py-2.5 text-sm font-medium transition-all hover:bg-surface flex items-center gap-2"
              onClick={() => navigator.clipboard.writeText(outputText)}
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
            >
              <HiClipboardCopy className="w-4 h-4" /> Copy
            </motion.button>
            <motion.button
              className="glass-card rounded-xl px-4 py-2.5 text-sm font-medium transition-all hover:bg-surface flex items-center gap-2"
              onClick={() => speakText(outputText)}
              disabled={!outputText.trim()}
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
            >
              <HiVolumeUp className="w-4 h-4" /> Listen
            </motion.button>
            <motion.button
              className="glow-button rounded-xl px-4 py-2.5 text-sm font-semibold text-white flex items-center gap-2"
              onClick={() => {
                if (!isAuthenticated) {
                  setShowAuth(true);
                  return;
                }
                window.alert("Download started");
              }}
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
            >
              <HiDownload className="w-4 h-4" /> Download Audio
            </motion.button>
          </div>
        </GlassCard>

        {/* History Panel */}
        <GlassCard delay={0.3} className="p-6">
          <TranslationHistory />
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
