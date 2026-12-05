export type ScenarioType = 'water_clear' | 'water_ambiguous' | 'leg_pain';

export interface ClinicalScenario {
  id: ScenarioType;
  title: string;
  shortLabel: string;
  subtitle: string;
  spokenHint: string;
  visualCue: string;
  expectedRouting: 'confirm_single' | 'clarify_top_2' | 'escalate_to_nurse';
  badgeColor: 'emerald' | 'amber' | 'rose';
}

export const SCENARIOS: ClinicalScenario[] = [
  {
    id: 'water_clear',
    title: "Scenario 1: Mumbled 'wa...' + Reaching for Cup",
    shortLabel: "Mumbled 'wa...' + Reaching",
    subtitle: 'High-clarity hydration request',
    spokenHint: 'wa... wuh...',
    visualCue: 'Hand reaching steadily toward water cup centered on bedside table',
    expectedRouting: 'confirm_single',
    badgeColor: 'emerald',
  },
  {
    id: 'water_ambiguous',
    title: "Scenario 2: 'wa...' + Cup Near Edge",
    shortLabel: "'wa...' + Cup Near Edge",
    subtitle: 'Ambiguous: drink water vs move cup',
    spokenHint: 'wa... uh...',
    visualCue: 'Water cup precariously near table edge with patient gesturing',
    expectedRouting: 'clarify_top_2',
    badgeColor: 'amber',
  },
  {
    id: 'leg_pain',
    title: 'Scenario 3: Grimace + Holding Leg',
    shortLabel: 'Grimace + Holding Leg',
    subtitle: 'Acute pain escalation',
    spokenHint: 'ahh... ngh...',
    visualCue: 'Patient grimacing and clutching lower right leg on bed',
    expectedRouting: 'escalate_to_nurse',
    badgeColor: 'rose',
  },
];

function uint8ArrayToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

/**
 * Generates a valid 16kHz 16-bit mono PCM WAV audio clip encoded as raw base64
 * (without a data URL prefix) so `/api/infer` can pass it directly to Gemini.
 */
export function generateScenarioAudioBase64(type: ScenarioType): string {
  const sampleRate = 16000;
  const durationSec = type === 'leg_pain' ? 1.1 : 0.9;
  const numSamples = Math.floor(sampleRate * durationSec);
  const dataByteLength = numSamples * 2;
  const buffer = new ArrayBuffer(44 + dataByteLength);
  const view = new DataView(buffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  // RIFF / WAVE header
  writeString(0, 'RIFF');
  view.setUint32(4, 36 + dataByteLength, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // Byte rate
  view.setUint16(32, 2, true); // Block align
  view.setUint16(34, 16, true); // Bits per sample
  writeString(36, 'data');
  view.setUint32(40, dataByteLength, true);

  // Synthesize distinct vocal-like formant contours per clinical scenario
  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    let sample = 0;

    if (type === 'water_clear') {
      // Soft two-syllable "wa... wuh..." contour
      const env =
        t < 0.38
          ? Math.sin((Math.PI * t) / 0.38)
          : t > 0.48 && t < 0.82
            ? Math.sin((Math.PI * (t - 0.48)) / 0.34) * 0.75
            : 0.02;
      const f0 = 165 + 20 * Math.sin(2 * Math.PI * 2.5 * t);
      sample =
        env *
        (0.55 * Math.sin(2 * Math.PI * f0 * t) +
          0.3 * Math.sin(2 * Math.PI * f0 * 2.1 * t) +
          0.15 * Math.sin(2 * Math.PI * 520 * t));
    } else if (type === 'water_ambiguous') {
      // Hesitant rising inflection "wa...?"
      const env =
        t < 0.35
          ? Math.sin((Math.PI * t) / 0.35) * 0.8
          : t > 0.5 && t < 0.85
            ? Math.sin((Math.PI * (t - 0.5)) / 0.35) * 0.65
            : 0.02;
      const f0 = 175 + 55 * (t / durationSec);
      sample =
        env *
        (0.5 * Math.sin(2 * Math.PI * f0 * t) +
          0.35 * Math.sin(2 * Math.PI * f0 * 2 * t) +
          0.15 * Math.sin(2 * Math.PI * 640 * t));
    } else {
      // Strained acute pain groan / sharp breathy pulse
      const env =
        t < 0.5
          ? Math.sin((Math.PI * t) / 0.5)
          : Math.sin((Math.PI * (t - 0.5)) / 0.6) * 0.85;
      const f0 = 240 - 40 * t + 14 * Math.sin(2 * Math.PI * 8 * t);
      sample =
        env *
        (0.5 * Math.sin(2 * Math.PI * f0 * t) +
          0.35 * Math.sin(2 * Math.PI * f0 * 3 * t) +
          0.15 * Math.sin(2 * Math.PI * 880 * t));
    }

    const clamped = Math.max(-1, Math.min(1, sample * 0.6));
    view.setInt16(44 + i * 2, Math.round(clamped * 32767), true);
  }

  return uint8ArrayToBase64(new Uint8Array(buffer));
}

function drawWaterCup(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  tilted = false
) {
  ctx.save();
  ctx.translate(x, y);
  if (tilted) {
    ctx.rotate(0.08);
  }

  // Cup shadow
  ctx.fillStyle = 'rgba(15, 23, 42, 0.16)';
  ctx.beginPath();
  ctx.ellipse(0, 62, 34, 9, 0, 0, Math.PI * 2);
  ctx.fill();

  // Cup body
  ctx.fillStyle = '#e0f2fe';
  ctx.strokeStyle = '#0284c7';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-28, -45);
  ctx.lineTo(28, -45);
  ctx.lineTo(22, 58);
  ctx.lineTo(-22, 58);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Water inside cup
  ctx.fillStyle = '#38bdf8';
  ctx.beginPath();
  ctx.moveTo(-24, -10);
  ctx.lineTo(24, -10);
  ctx.lineTo(20, 54);
  ctx.lineTo(-20, 54);
  ctx.closePath();
  ctx.fill();

  // Lid
  ctx.fillStyle = '#0369a1';
  ctx.beginPath();
  ctx.roundRect(-31, -55, 62, 13, 6);
  ctx.fill();

  // Straw
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(6, -52);
  ctx.lineTo(14, -85);
  ctx.lineTo(34, -92);
  ctx.stroke();

  ctx.restore();
}

function drawHand(
  ctx: CanvasRenderingContext2D,
  startX: number,
  startY: number,
  targetX: number,
  targetY: number
) {
  ctx.save();
  // Forearm / sleeve
  ctx.strokeStyle = '#bae6fd';
  ctx.lineWidth = 36;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(startX, startY);
  ctx.lineTo((startX + targetX) / 2, (startY + targetY) / 2);
  ctx.stroke();

  // Hand / wrist
  ctx.strokeStyle = '#f1c27d';
  ctx.lineWidth = 26;
  ctx.beginPath();
  ctx.moveTo((startX + targetX) / 2, (startY + targetY) / 2);
  ctx.lineTo(targetX, targetY);
  ctx.stroke();

  // Fingers reaching
  const angle = Math.atan2(targetY - startY, targetX - startX);
  for (let offset = -0.25; offset <= 0.25; offset += 0.16) {
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(targetX, targetY);
    ctx.lineTo(
      targetX + Math.cos(angle + offset) * 26,
      targetY + Math.sin(angle + offset) * 26
    );
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Draws a clean, recognizable hospital bedside scene on an HTMLCanvasElement
 * and returns raw PNG base64 (without the `data:image/png;base64,` prefix).
 */
export function generateScenarioImageBase64(type: ScenarioType): string {
  if (typeof document === 'undefined') {
    return '';
  }

  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 480;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return '';
  }

  // Soft clinical room backdrop
  const bg = ctx.createLinearGradient(0, 0, 0, 480);
  bg.addColorStop(0, '#f1f5f9');
  bg.addColorStop(1, '#e2e8f0');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 640, 480);

  // Subtle hospital wall rail
  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(0, 110, 640, 12);

  if (type === 'water_clear') {
    // Overbed table centered
    ctx.fillStyle = '#d6b88d';
    ctx.strokeStyle = '#a17f52';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(110, 270, 420, 130, 16);
    ctx.fill();
    ctx.stroke();

    // Cup safely in the center of the table
    drawWaterCup(ctx, 360, 240, false);

    // Patient hand reaching steadily toward the cup
    drawHand(ctx, 70, 430, 285, 265);
  } else if (type === 'water_ambiguous') {
    // Overbed table ending abruptly on the right
    ctx.fillStyle = '#d6b88d';
    ctx.strokeStyle = '#a17f52';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(60, 270, 380, 130, 16);
    ctx.fill();
    ctx.stroke();

    // Floor drop-off shadow on right
    ctx.fillStyle = 'rgba(239, 68, 68, 0.12)';
    ctx.fillRect(440, 260, 140, 180);

    // Cup precariously right on the edge of the table
    drawWaterCup(ctx, 428, 242, true);

    // Warning arc near the edge
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 4;
    ctx.setLineDash([8, 6]);
    ctx.beginPath();
    ctx.arc(432, 265, 58, -Math.PI * 0.4, Math.PI * 0.4);
    ctx.stroke();
    ctx.setLineDash([]);

    // Patient hand gesturing from left
    drawHand(ctx, 70, 420, 250, 290);
  } else {
    // Hospital bed mattress & blanket
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(60, 250, 520, 175, 20);
    ctx.fill();
    ctx.stroke();

    // Blanket fold
    ctx.fillStyle = '#dbeafe';
    ctx.beginPath();
    ctx.roundRect(80, 265, 480, 140, 14);
    ctx.fill();

    // Patient torso & grimacing face on left
    ctx.fillStyle = '#f1c27d';
    ctx.beginPath();
    ctx.arc(155, 195, 38, 0, Math.PI * 2);
    ctx.fill();

    // Grimace expression (furrowed brows & tense mouth)
    ctx.strokeStyle = '#7c2d12';
    ctx.lineWidth = 3.5;
    ctx.lineCap = 'round';
    // Brows
    ctx.beginPath();
    ctx.moveTo(136, 182);
    ctx.lineTo(148, 188);
    ctx.moveTo(174, 182);
    ctx.lineTo(162, 188);
    ctx.stroke();
    // Grimace mouth
    ctx.beginPath();
    ctx.moveTo(140, 212);
    ctx.quadraticCurveTo(155, 202, 170, 212);
    ctx.stroke();

    // Leg contour under blanket bent in pain
    ctx.strokeStyle = '#60a5fa';
    ctx.lineWidth = 44;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(220, 320);
    ctx.lineTo(355, 285);
    ctx.lineTo(485, 330);
    ctx.stroke();

    // Both hands clutching the knee/lower leg
    drawHand(ctx, 210, 230, 345, 285);

    // Radiating acute pain indicator around leg
    ctx.strokeStyle = '#e11d48';
    ctx.lineWidth = 4;
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      ctx.beginPath();
      ctx.moveTo(360 + Math.cos(a) * 42, 290 + Math.sin(a) * 42);
      ctx.lineTo(360 + Math.cos(a) * 64, 290 + Math.sin(a) * 64);
      ctx.stroke();
    }
  }

  const dataUrl = canvas.toDataURL('image/png');
  return dataUrl.replace(/^data:image\/png;base64,/, '');
}
