import { useRef } from "react";

function rgbToHex(r, g, b) {
  return `#${[r, g, b]
    .map((value) => value.toString(16).padStart(2, "0"))
    .join("")}`;
}

async function extractDominantColor(file) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const reader = new FileReader();

    reader.onload = () => {
      img.onload = () => {
        const canvas = document.createElement("canvas");
        const context = canvas.getContext("2d");
        if (!context) {
          reject(new Error("Could not process image"));
          return;
        }

        const sampleSize = 32;
        canvas.width = sampleSize;
        canvas.height = sampleSize;
        context.drawImage(img, 0, 0, sampleSize, sampleSize);

        const { data } = context.getImageData(0, 0, sampleSize, sampleSize);
        let r = 0;
        let g = 0;
        let b = 0;
        let count = 0;

        for (let i = 0; i < data.length; i += 4) {
          r += data[i];
          g += data[i + 1];
          b += data[i + 2];
          count += 1;
        }

        resolve(rgbToHex(Math.round(r / count), Math.round(g / count), Math.round(b / count)));
      };

      img.onerror = () => reject(new Error("Invalid image"));
      img.src = reader.result;
    };

    reader.onerror = () => reject(new Error("Could not read file"));
    reader.readAsDataURL(file);
  });
}

export default function ImageUploader({ disabled, onColorReady, onError }) {
  const inputRef = useRef(null);

  async function onChange(event) {
    const file = event.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      onError?.("Only image files are allowed.");
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      onError?.("Image must be smaller than 5MB.");
      return;
    }

    try {
      const color = await extractDominantColor(file);
      onColorReady?.(color);
    } catch (error) {
      onError?.(error.message || "Image processing failed");
    } finally {
      if (inputRef.current) {
        inputRef.current.value = "";
      }
    }
  }

  return (
    <label className="btn" style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
      Upload image
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        style={{ display: "none" }}
        disabled={disabled}
        onChange={onChange}
      />
    </label>
  );
}
