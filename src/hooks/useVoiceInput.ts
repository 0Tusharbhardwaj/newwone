"use client";

import { useCallback, useEffect, useRef, useState } from "react";

interface SpeechRecognitionAlternative {
  transcript: string;
}

interface SpeechRecognitionResult {
  isFinal: boolean;
  0: SpeechRecognitionAlternative;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResult>;
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionInstance;

export interface UseVoiceInputOptions {
  onTranscript: (text: string) => void;
  preferGeminiAudio?: boolean;
}

export function useVoiceInput({ onTranscript, preferGeminiAudio = false }: UseVoiceInputOptions) {
  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [liveTranscript, setLiveTranscript] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [engine, setEngine] = useState<"web-speech" | "gemini-audio" | "unsupported">("unsupported");

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const finalBufferRef = useRef<string>("");
  const onTranscriptRef = useRef(onTranscript);

  useEffect(() => {
    onTranscriptRef.current = onTranscript;
  }, [onTranscript]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const win = window as unknown as {
      SpeechRecognition?: SpeechRecognitionConstructor;
      webkitSpeechRecognition?: SpeechRecognitionConstructor;
    };
    const hasSpeech = Boolean(win.SpeechRecognition || win.webkitSpeechRecognition);
    const hasMediaRecorder =
      typeof navigator !== "undefined" &&
      Boolean(navigator.mediaDevices?.getUserMedia) &&
      typeof MediaRecorder !== "undefined";

    if (preferGeminiAudio && hasMediaRecorder) {
      setEngine("gemini-audio");
    } else if (hasSpeech) {
      setEngine("web-speech");
    } else if (hasMediaRecorder) {
      setEngine("gemini-audio");
    } else {
      setEngine("unsupported");
    }
  }, [preferGeminiAudio]);

  const cleanupMediaStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
  }, []);

  const startGeminiRecording = useCallback(async () => {
    try {
      setError(null);
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      audioChunksRef.current = [];

      const preferredTypes = [
        "audio/webm;codecs=opus",
        "audio/webm",
        "audio/mp4",
        "audio/ogg",
      ];
      const mimeType =
        preferredTypes.find((type) => MediaRecorder.isTypeSupported(type)) ?? "";

      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      recorder.onstop = async () => {
        cleanupMediaStream();
        setIsRecording(false);

        const blob = new Blob(audioChunksRef.current, {
          type: recorder.mimeType || "audio/webm",
        });

        if (blob.size < 200) return;

        setIsTranscribing(true);
        try {
          const formData = new FormData();
          formData.append("audio", blob, "recording.webm");

          const response = await fetch("/api/transcribe", {
            method: "POST",
            body: formData,
          });
          const data = await response.json();
          if (!response.ok) {
            throw new Error(data.error || "Audio transcription failed");
          }
          if (data.text?.trim()) {
            onTranscriptRef.current(data.text.trim());
          }
        } catch (err) {
          setError(err instanceof Error ? err.message : "Failed to transcribe audio");
        } finally {
          setIsTranscribing(false);
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
    } catch (err) {
      cleanupMediaStream();
      setError(
        err instanceof Error
          ? err.message
          : "Microphone access was denied or unavailable"
      );
      setIsRecording(false);
    }
  }, [cleanupMediaStream]);

  const startWebSpeech = useCallback(() => {
    const win = window as unknown as {
      SpeechRecognition?: SpeechRecognitionConstructor;
      webkitSpeechRecognition?: SpeechRecognitionConstructor;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechRec) {
      void startGeminiRecording();
      return;
    }

    setError(null);
    finalBufferRef.current = "";
    setLiveTranscript("");

    const recognition = new SpeechRec();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = "en-US";

    recognition.onresult = (event) => {
      let interim = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        const text = result[0]?.transcript ?? "";
        if (result.isFinal) {
          finalBufferRef.current = `${finalBufferRef.current} ${text}`.trim();
        } else {
          interim += text;
        }
      }
      setLiveTranscript(`${finalBufferRef.current} ${interim}`.trim());
    };

    recognition.onerror = (event) => {
      if (event.error === "not-allowed" || event.error === "service-not-allowed") {
        setError("Microphone permission denied. Please allow mic access in your browser.");
        setIsRecording(false);
      } else if (event.error !== "aborted" && event.error !== "no-speech") {
        // Fall back to Gemini audio if Web Speech fails (e.g. network error in browser speech service)
        setIsRecording(false);
        recognitionRef.current = null;
        void startGeminiRecording();
      }
    };

    recognition.onend = () => {
      setIsRecording(false);
      const finalText = finalBufferRef.current.trim();
      setLiveTranscript("");
      finalBufferRef.current = "";
      if (finalText) {
        onTranscriptRef.current(finalText);
      }
    };

    recognitionRef.current = recognition;
    recognition.start();
    setIsRecording(true);
  }, [startGeminiRecording]);

  const startRecording = useCallback(() => {
    if (isRecording || isTranscribing) return;
    if (engine === "gemini-audio") {
      void startGeminiRecording();
    } else if (engine === "web-speech") {
      startWebSpeech();
    } else {
      setError("Voice input is not supported in this browser.");
    }
  }, [engine, isRecording, isTranscribing, startGeminiRecording, startWebSpeech]);

  const stopRecording = useCallback(() => {
    if (recognitionRef.current) {
      recognitionRef.current.stop();
      recognitionRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
      mediaRecorderRef.current = null;
    }
  }, []);

  const toggleRecording = useCallback(() => {
    if (isRecording) {
      stopRecording();
    } else {
      startRecording();
    }
  }, [isRecording, startRecording, stopRecording]);

  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // ignore
        }
      }
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // ignore
        }
      }
      cleanupMediaStream();
    };
  }, [cleanupMediaStream]);

  return {
    isSupported: engine !== "unsupported",
    engine,
    isRecording,
    isTranscribing,
    liveTranscript,
    error,
    startRecording,
    stopRecording,
    toggleRecording,
    clearError: () => setError(null),
  };
}
