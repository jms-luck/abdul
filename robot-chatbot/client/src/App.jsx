import { useEffect, useMemo, useRef, useState } from "react";
import ChatUI from "./components/ChatUI";
import RobotAvatar from "./components/RobotAvatar";
import { recognizeSpeechOnce, SpeechSynthesizerController } from "./components/VoiceController";
import { useLipSync } from "./components/useLipSync";
import { streamChat } from "./services/chatService";

const webAudioVisemeToStrength = {
  viseme_sil: 0,
  viseme_PP: 0.18,
  viseme_FF: 0.35,
  viseme_TH: 0.38,
  viseme_DD: 0.32,
  viseme_kk: 0.42,
  viseme_CH: 0.55,
  viseme_SS: 0.5,
  viseme_nn: 0.28,
  viseme_RR: 0.34,
  viseme_aa: 0.82,
  viseme_E: 0.66,
  viseme_I: 0.62,
  viseme_O: 0.74,
  viseme_U: 0.58,
};

export default function App() {
  const [messages, setMessages] = useState([
    { id: crypto.randomUUID(), role: "bot", text: "Hello, I am your 3D robot assistant." },
  ]);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("idle");
  const [error, setError] = useState("");
  const [visemeStrength, setVisemeStrength] = useState(0);
  const [accentColor, setAccentColor] = useState("#4c73ff");

  const speechController = useMemo(() => new SpeechSynthesizerController(), []);
  const { viseme, features, isConnected, connectAudio, disconnectAudio } = useLipSync();
  const speakingBufferRef = useRef("");
  const ttsQueueRef = useRef(Promise.resolve());

  useEffect(() => {
    if (status !== "speaking" || !isConnected) return;

    const baseStrength = webAudioVisemeToStrength[viseme] ?? 0.2;
    const volumeBoost = Math.min(0.22, (features.volume || 0) * 0.5);
    const target = Math.min(0.92, baseStrength + volumeBoost);

    setVisemeStrength((prev) => prev + (target - prev) * 0.35);
  }, [features.volume, isConnected, status, viseme]);

  function appendMessage(role, text) {
    setMessages((prev) => [...prev, { id: crypto.randomUUID(), role, text }]);
  }

  function updateLastBotMessage(text) {
    setMessages((prev) => {
      const copy = [...prev];
      const last = copy[copy.length - 1];
      if (last?.role === "bot") {
        copy[copy.length - 1] = { ...last, text };
      }
      return copy;
    });
  }

  function queueSpeak(chunk) {
    if (!chunk.trim()) return;

    ttsQueueRef.current = ttsQueueRef.current
      .catch(() => undefined)
      .then(() =>
        speechController.speakText(chunk, {
          onStart: () => {
            setStatus("speaking");
          },
          onAudioElement: (audioElement) => {
            connectAudio(audioElement);
          },
          onEnd: () => {
            disconnectAudio();
            setVisemeStrength(0);
          },
          onError: () => {
            disconnectAudio();
            setVisemeStrength(0);
          },
        })
      );
  }

  function flushChunkIfReady(force = false) {
    const text = speakingBufferRef.current;
    const shouldFlush = force || /[.!?]\s$/.test(text) || text.length > 120;
    if (!shouldFlush || !text.trim()) return;

    speakingBufferRef.current = "";
    queueSpeak(text.trim());
  }

  async function processChat(message) {
    setBusy(true);
    setError("");
    setStatus("thinking");
    appendMessage("user", message);
    appendMessage("bot", "");

    let finalReply = "";

    try {
      await streamChat(message, {
        onToken: ({ token, fullReply }) => {
          finalReply = fullReply;
          updateLastBotMessage(fullReply);

          speakingBufferRef.current += token;
          flushChunkIfReady(false);
        },
        onDone: ({ reply }) => {
          finalReply = reply || finalReply;
          updateLastBotMessage(finalReply || "I could not generate a response.");
        },
        onError: () => {
          throw new Error("Streaming failed");
        },
      });

      flushChunkIfReady(true);
      await ttsQueueRef.current;
      setStatus("idle");
    } catch (chatError) {
      console.error(chatError);
      setError("I ran into a network or API issue. Please try again.");
      updateLastBotMessage("Sorry, something went wrong while processing your request.");
      setStatus("idle");
    } finally {
      setBusy(false);
      setVisemeStrength(0);
    }
  }

  async function onMic() {
    try {
      setBusy(true);
      setStatus("listening");
      setError("");

      const speechText = await recognizeSpeechOnce();
      if (!speechText.trim()) {
        throw new Error("No speech detected");
      }

      await processChat(speechText);
    } catch (micError) {
      console.error(micError);
      const message = micError.message || "Speech recognition failed";
      setError(message);
      setStatus("idle");
      setBusy(false);
    }
  }

  function onUploadColor(color, uploadError) {
    if (uploadError) {
      setError(uploadError);
      return;
    }
    if (!color) return;
    setAccentColor(color);
    setError("");
  }

  function onClear() {
    speechController.stop();
    disconnectAudio();
    setMessages([{ id: crypto.randomUUID(), role: "bot", text: "Chat cleared. Ready for your next prompt." }]);
    setError("");
    setStatus("idle");
    setVisemeStrength(0);
  }

  return (
    <main className="app-shell">
      <section className="panel scene-panel">
        <RobotAvatar status={status} visemeStrength={visemeStrength} accentColor={accentColor} />
      </section>

      <ChatUI
        messages={messages}
        busy={busy}
        status={status}
        onSend={processChat}
        onMic={onMic}
        onClear={onClear}
        onUploadColor={onUploadColor}
        error={error}
      />
    </main>
  );
}
