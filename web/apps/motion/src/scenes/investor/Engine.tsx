import React from "react";
import { AbsoluteFill, useCurrentFrame } from "remotion";
import { color, font } from "../../tokens";
import { Caption, Label, Num, SceneProps, cycleFade, fadeIn, lerpColor, smooth } from "./common";

// beat 7 — the engine, argued once rather than twice. the two paths are the
// architecture claim (the decision stays fast because learning is not on it)
// and the portfolio inside the training box is the product claim (nobody has
// to pick an algorithm). the contextual learner earns weight during the shot,
// which is the previous beat paying off.

export const ENGINE_DURATION = 560;

const PANEL_X = 300;
const PANEL_W = 1320;

const TOP_Y = 200;
const TOP_H = 200;
const BOT_Y = 500;
const BOT_H = 360;

const NODE_CX = [520, 960, 1400];

const LEARNERS = [
  { name: "Thompson", from: 0.44, to: 0.36 },
  { name: "UCB1-Tuned", from: 0.34, to: 0.22 },
  { name: "LinTS · contextual", from: 0.22, to: 0.42 },
];

const Panel: React.FC<{
  y: number;
  h: number;
  title: string;
  tag: string;
  tagAccent?: boolean;
  opacity: number;
  children: React.ReactNode;
}> = ({ y, h, title, tag, tagAccent = false, opacity, children }) => (
  <div
    style={{
      position: "absolute",
      left: PANEL_X,
      top: y,
      width: PANEL_W,
      height: h,
      borderRadius: 16,
      border: `1px solid ${color.borderStrong}`,
      backgroundColor: color.bgElevated,
      opacity,
      transform: `translateY(${(1 - opacity) * 14}px)`,
    }}
  >
    <div
      style={{
        position: "absolute",
        left: 26,
        right: 26,
        top: 20,
        display: "flex",
        justifyContent: "space-between",
        alignItems: "baseline",
      }}
    >
      <Label size={13} c={color.textSecondary}>
        {title}
      </Label>
      <Label size={12} c={tagAccent ? color.accent : color.textFaint}>
        {tag}
      </Label>
    </div>
    {children}
  </div>
);

const Node: React.FC<{
  cx: number;
  cy: number;
  w: number;
  label: string;
  mono?: boolean;
  lit?: number;
}> = ({ cx, cy, w, label, mono = false, lit = 0 }) => (
  <div
    style={{
      position: "absolute",
      left: cx - w / 2,
      top: cy - 31,
      width: w,
      height: 62,
      borderRadius: 10,
      border: `1px solid ${lit > 0.4 ? `rgba(196,248,42,${0.2 + lit * 0.5})` : color.borderStrong}`,
      backgroundColor: color.bgSurface,
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
    }}
  >
    <span
      style={{
        fontFamily: mono ? font.mono : font.sans,
        fontSize: mono ? 17 : 19,
        fontWeight: mono ? 400 : 500,
        letterSpacing: mono ? "0.01em" : "-0.01em",
        color: color.textSecondary,
      }}
    >
      {label}
    </span>
  </div>
);

// a dashed rail with a lit dot running along it
const Rail: React.FC<{
  x1: number;
  x2: number;
  y: number;
  phase: number;
  o: number;
}> = ({ x1, x2, y, phase, o }) => (
  <>
    <line
      x1={x1}
      y1={y}
      x2={x2}
      y2={y}
      stroke={color.borderStrong}
      strokeWidth={1.5}
      strokeDasharray="3 12"
      strokeDashoffset={-phase * 60}
      opacity={o * 0.8}
    />
    <circle
      cx={x1 + (x2 - x1) * (((phase % 1) + 1) % 1)}
      cy={y}
      r={4.5}
      fill={color.accentBright}
      opacity={o * cycleFade(((phase % 1) + 1) % 1, 0.12)}
      style={{ filter: "drop-shadow(0 0 9px rgba(196,248,42,0.8))" }}
    />
  </>
);

export const Engine: React.FC<SceneProps> = ({ bg = true }) => {
  const frame = useCurrentFrame();

  const topIn = fadeIn(frame, 8, 30);
  const botIn = fadeIn(frame, 40, 30);
  const returnIn = fadeIn(frame, 118, 34);

  const fast = frame / 40;
  const slow = frame / 96;

  const morph = smooth((frame - 168) / 250);
  const weights = LEARNERS.map((l) => l.from + (l.to - l.from) * morph);
  const wsum = weights.reduce((a, b) => a + b, 0);
  const norm = weights.map((w) => w / wsum);
  const lead = norm.indexOf(Math.max(...norm));

  const topRowY = TOP_Y + 118;
  const botRowY = BOT_Y + 190;

  return (
    <AbsoluteFill style={{ backgroundColor: bg ? color.bg : undefined }}>
      <Panel
        y={TOP_Y}
        h={TOP_H}
        title="Decision path"
        tag="on the request · < 100 ms"
        tagAccent
        opacity={topIn}
      >
        <Node cx={NODE_CX[0] - PANEL_X} cy={118} w={224} label="request + context" />
        <Node cx={NODE_CX[1] - PANEL_X} cy={118} w={224} label="current strategy" lit={1} />
        <Node cx={NODE_CX[2] - PANEL_X} cy={118} w={224} label="variant" />
      </Panel>

      <Panel
        y={BOT_Y}
        h={BOT_H}
        title="Learning path"
        tag="off the request"
        opacity={botIn}
      >
        <Node cx={NODE_CX[0] - PANEL_X} cy={190} w={224} label="feedback events" />
        <Node cx={NODE_CX[2] - PANEL_X} cy={190} w={224} label="new parameters" />

        {/* the portfolio: nobody picks an algorithm */}
        <div
          style={{
            position: "absolute",
            left: NODE_CX[1] - PANEL_X - 240,
            top: 78,
            width: 480,
            height: 224,
            borderRadius: 12,
            border: `1px solid ${color.borderStrong}`,
            backgroundColor: color.bgSurface,
            padding: "20px 24px",
            display: "flex",
            flexDirection: "column",
            gap: 16,
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
            <Label size={12} c={color.textDim}>
              auto
            </Label>
            <Label size={11}>strategy portfolio</Label>
          </div>
          {LEARNERS.map((l, i) => {
            const on = i === lead;
            const c = on ? color.accent : color.textDim;
            return (
              <div key={l.name} style={{ display: "flex", alignItems: "center", gap: 14 }}>
                <span
                  style={{
                    fontFamily: font.mono,
                    fontSize: 16,
                    color: on ? color.textPrimary : color.textDim,
                    width: 178,
                  }}
                >
                  {l.name}
                </span>
                <div style={{ position: "relative", flex: 1, height: 5 }}>
                  <div
                    style={{
                      position: "absolute",
                      inset: 0,
                      borderRadius: 3,
                      backgroundColor: color.borderStrong,
                      opacity: 0.5,
                    }}
                  />
                  <div
                    style={{
                      position: "absolute",
                      left: 0,
                      top: -0.5,
                      width: `${norm[i] * 100}%`,
                      height: 6,
                      borderRadius: 3,
                      backgroundColor: lerpColor(color.textDim, color.accentBright, on ? 1 : 0),
                      boxShadow: on ? "0 0 12px rgba(196,248,42,0.4)" : undefined,
                    }}
                  />
                </div>
                <Num size={17} c={c} style={{ width: 52, textAlign: "right" }}>
                  {`${Math.round(norm[i] * 100)}%`}
                </Num>
              </div>
            );
          })}
        </div>
      </Panel>

      <svg width={1920} height={1080} viewBox="0 0 1920 1080" style={{ position: "absolute", inset: 0 }}>
        <Rail x1={NODE_CX[0] + 112} x2={NODE_CX[1] - 112} y={topRowY} phase={fast} o={topIn} />
        <Rail x1={NODE_CX[1] + 112} x2={NODE_CX[2] - 112} y={topRowY} phase={fast + 0.5} o={topIn} />
        <Rail x1={NODE_CX[0] + 112} x2={NODE_CX[1] - 240} y={botRowY} phase={slow} o={botIn} />
        <Rail x1={NODE_CX[1] + 240} x2={NODE_CX[2] - 112} y={botRowY} phase={slow + 0.5} o={botIn} />

        {/* learning feeds the hot path without standing on it */}
        <path
          d={`M ${NODE_CX[2]} ${BOT_Y - 4} Q 1200 430 ${NODE_CX[1] + 6} ${TOP_Y + TOP_H + 4}`}
          fill="none"
          stroke={color.borderStrong}
          strokeWidth={1.5}
          strokeDasharray="3 12"
          strokeDashoffset={frame * 0.9}
          opacity={returnIn * 0.9}
        />
        <polygon
          points="0,-6 12,0 0,6"
          fill={color.textDim}
          opacity={returnIn * 0.9}
          transform={`translate(${NODE_CX[1] + 6} ${TOP_Y + TOP_H + 4}) rotate(186)`}
        />
      </svg>

      <div
        style={{
          position: "absolute",
          left: 1000,
          top: 448,
          width: 320,
          opacity: returnIn,
        }}
      >
        <Label size={12}>parameters, refreshed</Label>
      </div>

      <Caption frame={frame} text="No algorithm to choose." in={64} out={228} />
      <Caption frame={frame} text="qbrix runs a portfolio and backs what works." in={262} out={428} />
      <Caption
        frame={frame}
        text="The decision stays fast. Learning happens beside it."
        in={462}
        out={null}
      />
    </AbsoluteFill>
  );
};
