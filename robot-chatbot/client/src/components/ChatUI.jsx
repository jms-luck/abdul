import { useMemo, useState } from "react";
import ImageUploader from "./ImageUploader";

export default function ChatUI({
  messages,
  busy,
  status,
  onSend,
  onMic,
  onClear,
  onUploadColor,
  error,
}) {
  const [input, setInput] = useState("");

  const statusLabel = useMemo(() => {
    if (busy && status === "thinking") return "Thinking...";
    if (busy && status === "speaking") return "Speaking...";
    if (busy && status === "listening") return "Listening...";
    return "Idle";
  }, [busy, status]);

  const disabled = busy;

  function handleSubmit(event) {
    event.preventDefault();
    const message = input.trim();
    if (!message || disabled) return;
    onSend(message);
    setInput("");
  }

  return (
    <div className="chat-panel panel">
      <div className="chat-header">
        <strong>Robot Chatbot</strong>
        <span className="status-text">{statusLabel}</span>
      </div>

      <div className="chat-history">
        {messages.map((message) => (
          <div key={message.id} className={`message ${message.role}`}>
            {message.text}
          </div>
        ))}
        {busy && status === "thinking" ? <div className="message bot">...</div> : null}
        {error ? <div className="message bot">{error}</div> : null}
      </div>

      <form className="composer" onSubmit={handleSubmit}>
        <input
          value={input}
          disabled={disabled}
          onChange={(event) => setInput(event.target.value)}
          placeholder="Type your message"
        />
        <button className="btn" type="submit" disabled={disabled || !input.trim()}>
          Send
        </button>
        <button className="btn" type="button" disabled={disabled} onClick={onMic}>
          Mic
        </button>
      </form>

      <div className="toolbar">
        <button className="btn" type="button" disabled={disabled} onClick={onClear}>
          Clear chat
        </button>

        <ImageUploader
          disabled={disabled}
          onColorReady={onUploadColor}
          onError={(uploadError) => onUploadColor(null, uploadError)}
        />
      </div>
    </div>
  );
}
