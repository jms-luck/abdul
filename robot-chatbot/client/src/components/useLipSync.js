import { useState, useRef, useEffect, useCallback } from "react";

export const useLipSync = () => {
  const [viseme, setViseme] = useState("viseme_PP");
  const [features, setFeatures] = useState({ volume: 0, centroid: 0, bands: [] });
  const [isConnected, setIsConnected] = useState(false);

  const animationFrameRef = useRef(null);
  const audioAnalyserRef = useRef(null);
  const audioContextRef = useRef(null);
  const mediaSourceRef = useRef(null);

  const startAnalysis = useCallback(() => {
    if (animationFrameRef.current) return;

    const analyzeAudio = () => {
      if (audioAnalyserRef.current && audioContextRef.current) {
        try {
          const dataArray = new Uint8Array(audioAnalyserRef.current.frequencyBinCount);
          audioAnalyserRef.current.getByteFrequencyData(dataArray);

          const average = dataArray.reduce((sum, value) => sum + value, 0) / dataArray.length;
          const volume = average / 255;

          let weightedSum = 0;
          let sum = 0;
          for (let i = 0; i < dataArray.length; i += 1) {
            const freq = (i * (audioContextRef.current.sampleRate / 2)) / dataArray.length;
            weightedSum += freq * dataArray[i];
            sum += dataArray[i];
          }
          const centroid = sum > 0 ? weightedSum / sum : 0;

          const numBands = 8;
          const bandsArray = [];
          const bandSize = Math.floor(dataArray.length / numBands);
          for (let i = 0; i < numBands; i += 1) {
            const start = i * bandSize;
            const end = start + bandSize;
            const bandAvg = dataArray.slice(start, end).reduce((acc, value) => acc + value, 0) / bandSize;
            bandsArray.push(bandAvg / 255);
          }

          let currentViseme = "viseme_sil";

          if (volume > 0.02) {
            const f1 = dataArray.slice(0, 8).reduce((acc, value) => acc + value, 0) / 8;
            const f2 = dataArray.slice(8, 20).reduce((acc, value) => acc + value, 0) / 12;
            const f3 = dataArray.slice(20, 40).reduce((acc, value) => acc + value, 0) / 20;
            const f4 = dataArray.slice(40, 70).reduce((acc, value) => acc + value, 0) / 30;
            const highF = dataArray.slice(70, 110).reduce((acc, value) => acc + value, 0) / 40;

            const totalEnergy = f1 + f2 + f3 + f4 + highF;

            if (totalEnergy > 10) {
              const nf1 = f1 / totalEnergy;
              const nf2 = f2 / totalEnergy;
              const nf3 = f3 / totalEnergy;
              const nhighF = highF / totalEnergy;

              if (nf1 > 0.25 && nf2 < 0.2) {
                currentViseme = "viseme_aa";
              } else if (nf2 > 0.25 && nhighF > 0.2) {
                currentViseme = "viseme_I";
              } else if (nf1 > 0.2 && nf2 > 0.2) {
                currentViseme = "viseme_E";
              } else if (nf1 < 0.15 && nf2 < 0.2 && nhighF > 0.25) {
                currentViseme = "viseme_U";
              } else if (nf1 < 0.2 && nf2 > 0.2 && nf3 > 0.2) {
                currentViseme = "viseme_O";
              } else if (nhighF > 0.35) {
                currentViseme = Math.random() > 0.5 ? "viseme_SS" : "viseme_CH";
              } else if (nhighF > 0.25) {
                currentViseme = Math.random() > 0.5 ? "viseme_FF" : "viseme_TH";
              } else if (nf1 < 0.15 && nf2 < 0.2 && nhighF < 0.2) {
                currentViseme = "viseme_PP";
              } else if (nf2 < 0.2 && nf3 > 0.2) {
                currentViseme = "viseme_kk";
              } else {
                currentViseme = "viseme_DD";
              }
            }
          }

          setViseme(currentViseme);
          setFeatures({ volume, centroid, bands: bandsArray });
        } catch (error) {
          console.error("Lip sync analysis error", error);
        }
      }

      animationFrameRef.current = requestAnimationFrame(analyzeAudio);
    };

    analyzeAudio();
  }, []);

  const connectAudio = useCallback(
    (audioElement) => {
      if (!audioElement) return;

      if (!audioContextRef.current) {
        try {
          const audioContext = new (window.AudioContext || window.webkitAudioContext)();
          audioContextRef.current = audioContext;

          const analyser = audioContext.createAnalyser();
          analyser.fftSize = 256;
          analyser.smoothingTimeConstant = 0.8;
          audioAnalyserRef.current = analyser;

          const source = audioContext.createMediaElementSource(audioElement);
          source.connect(analyser);
          analyser.connect(audioContext.destination);
          mediaSourceRef.current = source;
        } catch (error) {
          console.error("WebAudio connect error", error);
          setIsConnected(false);
          return;
        }
      } else {
        if (audioContextRef.current.state === "suspended") {
          audioContextRef.current.resume();
        }

        try {
          mediaSourceRef.current?.disconnect();
        } catch {}

        try {
          const source = audioContextRef.current.createMediaElementSource(audioElement);
          source.connect(audioAnalyserRef.current);
          mediaSourceRef.current = source;
        } catch (error) {
          console.error("WebAudio reconnect error", error);
          setIsConnected(false);
          return;
        }
      }

      setIsConnected(true);

      if (!animationFrameRef.current) {
        startAnalysis();
      }
    },
    [startAnalysis]
  );

  const disconnectAudio = useCallback(() => {
    if (animationFrameRef.current) {
      cancelAnimationFrame(animationFrameRef.current);
      animationFrameRef.current = null;
    }

    try {
      mediaSourceRef.current?.disconnect();
    } catch {}

    mediaSourceRef.current = null;

    setIsConnected(false);
    setViseme("viseme_PP");
    setFeatures({ volume: 0, centroid: 0, bands: [] });
  }, []);

  useEffect(() => {
    return () => {
      disconnectAudio();
    };
  }, [disconnectAudio]);

  return {
    viseme,
    features,
    isConnected,
    connectAudio,
    disconnectAudio,
  };
};
