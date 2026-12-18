import { useEffect, useMemo, useState } from "react";
import { translateText } from "../services/api";
import { useStore } from "../store/useStore";
import type { TranslateResponse } from "../types";

export function useTranslation(input: string): {
  result: TranslateResponse | null;
  loading: boolean;
  error: string | null;
  runManualTranslate: () => Promise<TranslateResponse | null>;
} {
  const { src, tgt, addHistory } = useStore();
  const [result, setResult] = useState<TranslateResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const sessionId = useMemo(() => crypto.randomUUID(), []);

  const execute = async (): Promise<TranslateResponse | null> => {
    if (!input.trim()) {
      setResult(null);
      return null;
    }

    setLoading(true);
    setError(null);
    try {
      const response = await translateText({
        text: input,
        src,
        tgt,
        session_id: sessionId
      });
      setResult(response);
      addHistory({
        id: crypto.randomUUID(),
        sourceText: input,
        translatedText: response.translation,
        src,
        tgt,
        timestamp: Date.now()
      });
      return response;
    } catch (translationError) {
      setError(translationError instanceof Error ? translationError.message : "Unexpected error");
      return null;
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      void execute();
    }, 800);
    return () => window.clearTimeout(timeoutId);
  }, [input, src, tgt]);

  return { result, loading, error, runManualTranslate: execute };
}
