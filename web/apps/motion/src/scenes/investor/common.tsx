import React from "react";
import { interpolate } from "remotion";
import { color, font } from "../../tokens";

export function smooth(x: number): number {
  const c = Math.max(0, Math.min(1, x));
  return c * c * (3 - 2 * c);
}

export function hexToRgb(hex: string): [number, number, number] {
  return [
    parseInt(hex.slice(1, 3), 16),
    parseInt(hex.slice(3, 5), 16),
    parseInt(hex.slice(5, 7), 16),
  ];
}

export function lerpColor(a: string, b: string, t: number): string {
  const ca = hexToRgb(a);
  const cb = hexToRgb(b);
  const c = ca.map((v, i) => Math.round(v + (cb[i] - v) * t));
  return `rgb(${c[0]}, ${c[1]}, ${c[2]})`;
}

export function fadeIn(frame: number, at: number, len = 28): number {
  return interpolate(frame, [at, at + len], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
}

export function hold(
  frame: number,
  inAt: number,
  outAt: number | null,
  len = 28
): number {
  const a = fadeIn(frame, inAt, len);
  if (outAt === null) return a;
  const b = interpolate(frame, [outAt, outAt + len], [1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  return a * b;
}

// a counter that re-renders every frame strobes: the eye reads changing digits
// as flicker rather than as motion. sample the value on a slower clock than the
// animation it belongs to — the bars stay smooth, the digits stop buzzing.
export function quant(frame: number, every: number): number {
  return Math.floor(frame / every) * every;
}

// a dot travelling a 0..1 cycle teleports from 1 back to 0. ramp it out and
// back in across the seam so the wrap is a breath rather than a pop.
export function cycleFade(t: number, w = 0.07): number {
  return smooth(Math.min(t, 1 - t) / w);
}

export function group(n: number): string {
  return Math.round(n)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

export type SceneProps = { bg?: boolean; compact?: boolean };

// the one caption treatment across the film — Geist regular, thin and slick,
// bottom-centred, rising a touch as it arrives.
export const Caption: React.FC<{
  frame: number;
  text: string;
  in: number;
  out: number | null;
  size?: number;
  bottom?: number;
}> = ({ frame, text, in: inAt, out, size = 46, bottom = 62 }) => {
  const o = hold(frame, inAt, out);
  if (o <= 0) return null;
  const rise = 1 - fadeIn(frame, inAt);
  return (
    <div
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        bottom,
        textAlign: "center",
        fontFamily: font.sans,
        fontSize: size,
        fontWeight: 400,
        letterSpacing: "-0.02em",
        color: color.textPrimary,
        opacity: o,
        transform: `translateY(${rise * 16}px)`,
      }}
    >
      {text}
    </div>
  );
};

// tracked mono micro-label — panel tags, column headers, HUD keys
export const Label: React.FC<{
  children: React.ReactNode;
  c?: string;
  size?: number;
  style?: React.CSSProperties;
}> = ({ children, c = color.textFaint, size = 14, style }) => (
  <span
    style={{
      fontFamily: font.mono,
      fontSize: size,
      letterSpacing: "0.16em",
      textTransform: "uppercase",
      color: c,
      ...style,
    }}
  >
    {children}
  </span>
);

export const Num: React.FC<{
  children: React.ReactNode;
  c?: string;
  size?: number;
  weight?: number;
  style?: React.CSSProperties;
}> = ({ children, c = color.textPrimary, size = 28, weight = 500, style }) => (
  <span
    style={{
      fontFamily: font.mono,
      fontSize: size,
      fontWeight: weight,
      fontVariantNumeric: "tabular-nums",
      letterSpacing: "-0.01em",
      color: c,
      ...style,
    }}
  >
    {children}
  </span>
);

// simulated-data watermark — every scene that shows money or volume carries it
export const Simulated: React.FC<{ opacity?: number }> = ({ opacity = 1 }) => (
  <div style={{ position: "absolute", right: 56, bottom: 44, opacity: opacity * 0.5 }}>
    <Label size={12} c={color.textFaint}>
      Simulated data
    </Label>
  </div>
);
