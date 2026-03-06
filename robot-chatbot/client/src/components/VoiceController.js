import * as SpeechSDK from "microsoft-cognitiveservices-speech-sdk";
import { getSpeechToken } from "../services/speechService";

export async function recognizeSpeechOnce() {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  stream.getTracks().forEach((track) => track.stop());

  const { token, region } = await getSpeechToken();
  const speechConfig = SpeechSDK.SpeechConfig.fromAuthorizationToken(token, region);
  speechConfig.speechRecognitionLanguage = "en-US";

  const audioConfig = SpeechSDK.AudioConfig.fromDefaultMicrophoneInput();
  const recognizer = new SpeechSDK.SpeechRecognizer(speechConfig, audioConfig);

  return new Promise((resolve, reject) => {
    const timeoutId = setTimeout(() => {
      recognizer.close();
      reject(new Error("Speech recognition timeout"));
    }, 10000);

    recognizer.recognizeOnceAsync(
      (result) => {
        clearTimeout(timeoutId);
        recognizer.close();

        if (result.reason === SpeechSDK.ResultReason.NoMatch) {
          reject(new Error("No speech detected"));
          return;
        }

        resolve(result.text || "");
      },
      (error) => {
        clearTimeout(timeoutId);
        recognizer.close();
        reject(new Error(`Speech recognition failed: ${error}`));
      }
    );
  });
}

export class SpeechSynthesizerController {
  synthesizer = null;
  active = false;
  activeAudio = null;

  escapeXml(text) {
    return String(text)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/\"/g, "&quot;")
      .replace(/'/g, "&apos;");
  }

  buildSsml(text) {
    const safeText = this.escapeXml(text);
    return [
      '<speak version="1.0" xmlns="https://www.w3.org/2001/10/synthesis"',
      ' xmlns:mstts="https://www.w3.org/2001/mstts" xml:lang="en-US">',
      '  <voice name="en-US-AvaMultilingualNeural">',
      '    <mstts:viseme type="FacialExpression"/>',
      `    <prosody rate="0%">${safeText}</prosody>`,
      "  </voice>",
      "</speak>",
    ].join("\n");
  }

  async ensureSynthesizer() {
    if (this.synthesizer) {
      return this.synthesizer;
    }

    const { token, region } = await getSpeechToken();
    const speechConfig = SpeechSDK.SpeechConfig.fromAuthorizationToken(token, region);
    speechConfig.speechSynthesisVoiceName = "en-US-AvaMultilingualNeural";

    const audioConfig = SpeechSDK.AudioConfig.fromDefaultSpeakerOutput();
    this.synthesizer = new SpeechSDK.SpeechSynthesizer(speechConfig, audioConfig);
    return this.synthesizer;
  }

  async speakText(text, { onViseme, onStart, onEnd, onError, onAudioElement }) {
    if (!text?.trim()) return;

    const synthesizer = await this.ensureSynthesizer();
    this.stop();
    this.active = true;
    const ssml = this.buildSsml(text);

    synthesizer.visemeReceived = (_sender, event) => {
      onViseme?.(event.visemeId);
    };

    onStart?.();

    return new Promise((resolve, reject) => {
      synthesizer.speakSsmlAsync(
        ssml,
        (result) => {
          synthesizer.visemeReceived = undefined;

          if (!result?.audioData?.byteLength) {
            this.active = false;
            onEnd?.();
            resolve();
            return;
          }

          const audioBlob = new Blob([result.audioData], { type: "audio/wav" });
          const audioUrl = URL.createObjectURL(audioBlob);
          const audio = new Audio(audioUrl);
          this.activeAudio = audio;

          onAudioElement?.(audio);

          audio.onplay = () => {
            onStart?.();
          };

          audio.onended = () => {
            URL.revokeObjectURL(audioUrl);
            this.active = false;
            this.activeAudio = null;
            onEnd?.();
            resolve();
          };

          audio.onerror = () => {
            URL.revokeObjectURL(audioUrl);
            this.active = false;
            this.activeAudio = null;
            onError?.("Audio playback failed");
            reject(new Error("Audio playback failed"));
          };

          audio.play().catch((playError) => {
            URL.revokeObjectURL(audioUrl);
            this.active = false;
            this.activeAudio = null;
            onError?.(playError);
            reject(playError);
          });
        },
        (error) => {
          this.active = false;
          this.activeAudio = null;
          synthesizer.visemeReceived = undefined;
          onError?.(error);
          reject(error);
        }
      );
    });
  }

  stop() {
    if (this.activeAudio) {
      this.activeAudio.pause();
      this.activeAudio.currentTime = 0;
      this.activeAudio = null;
    }

    if (this.synthesizer && this.active) {
      this.synthesizer.stopSpeakingAsync(() => {
        this.active = false;
        this.synthesizer.visemeReceived = undefined;
      });
    }
  }
}
