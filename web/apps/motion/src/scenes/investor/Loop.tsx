import React from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { color, font } from "../../tokens";
import { Caption, Label, SceneProps, cycleFade, fadeIn, smooth } from "./common";

// beat 3 — the loop itself, and the first lime in the film. three nodes, three
// edges, one cycle. the pulse is the request: it leaves the application, the
// mark flares when the decision is made, and the outcome comes back along the
// bottom. by the end several pulses are in flight at once — the loop is not an
// event, it is the steady state.

export const LOOP_DURATION = 520;
export const LOOP_SHORT = 384;

type P = [number, number];

const APP: P = [400, 700];
const USER: P = [1520, 700];
const MARK: P = [960, 330];

const EDGES: { a: P; c: P; b: P; label: string; mono: boolean; lx: number; ly: number }[] = [
  {
    a: [452, 662],
    c: [612, 392],
    b: [866, 338],
    label: "select(context)",
    mono: true,
    lx: 556,
    ly: 470,
  },
  {
    a: [1054, 338],
    c: [1306, 386],
    b: [1452, 640],
    label: "the variant to serve",
    mono: false,
    lx: 1364,
    ly: 470,
  },
  {
    a: [1520, 745],
    c: [960, 912],
    b: [400, 745],
    label: "feedback(reward)",
    mono: true,
    lx: 960,
    ly: 902,
  },
];

// segment share of one cycle — the return edge is longer, so it gets longer
const SEG = [0, 0.3, 0.6, 1];
const CYCLE = 150;

function qpoint(a: P, c: P, b: P, t: number): P {
  const u = 1 - t;
  return [
    u * u * a[0] + 2 * u * t * c[0] + t * t * b[0],
    u * u * a[1] + 2 * u * t * c[1] + t * t * b[1],
  ];
}

function path(e: { a: P; c: P; b: P }): string {
  return `M ${e.a[0]} ${e.a[1]} Q ${e.c[0]} ${e.c[1]} ${e.b[0]} ${e.b[1]}`;
}

// where a pulse at cycle-phase t sits: which edge, and how far along it
function locate(t: number): { edge: number; u: number } {
  for (let i = 0; i < 3; i++) {
    if (t < SEG[i + 1]) {
      return { edge: i, u: (t - SEG[i]) / (SEG[i + 1] - SEG[i]) };
    }
  }
  return { edge: 2, u: 1 };
}

const Arrow: React.FC<{ p: P; deg: number; o: number }> = ({ p, deg, o }) => (
  <polygon
    points="0,-6 13,0 0,6"
    fill={color.textDim}
    opacity={o}
    transform={`translate(${p[0]} ${p[1]}) rotate(${deg})`}
  />
);

const Node: React.FC<{
  p: P;
  w: number;
  label: string;
  sub: string;
  o: number;
}> = ({ p, w, label, sub, o }) => (
  <div
    style={{
      position: "absolute",
      left: p[0] - w / 2,
      top: p[1] - 37,
      width: w,
      height: 74,
      borderRadius: 12,
      border: `1px solid ${color.borderStrong}`,
      backgroundColor: color.bgElevated,
      display: "flex",
      flexDirection: "column",
      alignItems: "center",
      justifyContent: "center",
      gap: 6,
      opacity: o,
      transform: `translateY(${(1 - o) * 12}px)`,
    }}
  >
    <span
      style={{
        fontFamily: font.sans,
        fontSize: 21,
        fontWeight: 600,
        letterSpacing: "-0.01em",
        color: color.textPrimary,
      }}
    >
      {label}
    </span>
    <Label size={11}>{sub}</Label>
  </div>
);

const PHASES = [0, 0.34, 0.66, 0.17, 0.5];

export const Loop: React.FC<SceneProps> = ({ bg = true, compact = false }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const k = compact ? LOOP_SHORT / LOOP_DURATION : 1;
  const s = (f: number) => f * k;

  const nodesIn = [fadeIn(frame, s(8), 26), fadeIn(frame, s(26), 26), fadeIn(frame, s(44), 26)];
  const edgesIn = [fadeIn(frame, s(54), 30), fadeIn(frame, s(74), 30), fadeIn(frame, s(94), 30)];
  const markIn = fadeIn(frame, s(26), 30);

  // pulses start once the diagram exists, then multiply
  const t0 = s(132);
  const density = smooth((frame - s(300)) / s(110));
  const count = 1 + Math.floor(density * (PHASES.length - 1) + 0.001);

  const pulses = PHASES.slice(0, count).map((ph) => {
    const t = (((frame - t0) / CYCLE + ph) % 1 + 1) % 1;
    return { t, o: cycleFade(t), ...locate(t) };
  });

  const alive = frame >= t0;

  // the mark flares when a decision is made (a pulse crosses into edge 2)
  let flare = 0;
  for (const p of pulses) {
    const d = Math.min(Math.abs(p.t - SEG[1]), Math.abs(p.t - 1));
    flare = Math.max(flare, Math.max(0, 1 - d * 13));
  }
  const breathe = 0.5 + 0.5 * Math.sin((2 * Math.PI * 0.7 * frame) / fps);
  const glow = Math.max(flare, breathe * 0.45);

  const latencyIn = fadeIn(frame, s(196), 30);

  return (
    <AbsoluteFill style={{ backgroundColor: bg ? color.bg : undefined }}>
      <svg width={1920} height={1080} viewBox="0 0 1920 1080" style={{ position: "absolute", inset: 0 }}>
        {EDGES.map((e, i) => (
          <path
            key={i}
            d={path(e)}
            fill="none"
            stroke={color.borderStrong}
            strokeWidth={2}
            strokeLinecap="round"
            strokeDasharray="3 13"
            strokeDashoffset={-frame * 1.6}
            opacity={edgesIn[i] * 0.62}
          />
        ))}

        {/* the traveling comet: a short lit span of the edge behind each pulse */}
        {alive &&
          pulses.map((p, i) => {
            const e = EDGES[p.edge];
            const pts: string[] = [];
            for (let k = 0; k <= 12; k++) {
              const u = Math.max(0, p.u - (k / 12) * 0.22);
              const q = qpoint(e.a, e.c, e.b, u);
              pts.push(`${q[0]},${q[1]}`);
            }
            return (
              <polyline
                key={`c${i}`}
                points={pts.join(" ")}
                fill="none"
                stroke={color.accent}
                strokeWidth={3}
                strokeLinecap="round"
                opacity={0.5 * p.o}
                style={{ filter: "drop-shadow(0 0 7px rgba(196,248,42,0.55))" }}
              />
            );
          })}

        <Arrow p={[866, 338]} deg={-18} o={edgesIn[0] * 0.9} />
        <Arrow p={[1452, 640]} deg={62} o={edgesIn[1] * 0.9} />
        <Arrow p={[400, 745]} deg={198} o={edgesIn[2] * 0.9} />

        {alive &&
          pulses.map((p, i) => {
            const e = EDGES[p.edge];
            const q = qpoint(e.a, e.c, e.b, p.u);
            return (
              <circle
                key={`p${i}`}
                cx={q[0]}
                cy={q[1]}
                r={6}
                fill={color.accentBright}
                opacity={p.o}
                style={{ filter: "drop-shadow(0 0 12px rgba(196,248,42,0.9))" }}
              />
            );
          })}
      </svg>

      {/* edge labels */}
      {EDGES.map((e, i) => (
        <div
          key={i}
          style={{
            position: "absolute",
            left: e.lx - 200,
            top: e.ly,
            width: 400,
            textAlign: "center",
            fontFamily: e.mono ? font.mono : font.sans,
            fontSize: e.mono ? 20 : 21,
            letterSpacing: e.mono ? "0.01em" : "-0.01em",
            color: color.textSecondary,
            opacity: edgesIn[i] * 0.95,
          }}
        >
          {e.label}
        </div>
      ))}

      <Node p={APP} w={320} label="Your application" sub="any stack" o={nodesIn[0]} />
      <Node p={USER} w={240} label="Your user" sub="one request" o={nodesIn[2]} />

      {/* the engine is the wordmark, never a box */}
      <div
        style={{
          position: "absolute",
          left: MARK[0] - 140,
          top: MARK[1] - 32,
          width: 280,
          textAlign: "center",
          fontFamily: font.sans,
          fontSize: 54,
          fontWeight: 600,
          letterSpacing: "-0.02em",
          color: color.textPrimary,
          opacity: markIn * (0.84 + glow * 0.16),
          textShadow: `0 0 ${18 + glow * 30}px rgba(196,248,42,${0.35 + glow * 0.4}), 0 0 ${
            54 + glow * 40
          }px rgba(196,248,42,${0.14 + glow * 0.16})`,
        }}
      >
        qbrix
      </div>
      <div
        style={{
          position: "absolute",
          left: MARK[0] - 140,
          top: MARK[1] + 30,
          width: 280,
          textAlign: "center",
          opacity: markIn * 0.55,
        }}
      >
        <Label size={11} c={color.textFaint}>
          deciding
        </Label>
      </div>

      {/* the one number that matters on the hot path */}
      <div
        style={{
          position: "absolute",
          left: 1164,
          top: 508,
          width: 400,
          textAlign: "center",
          opacity: latencyIn,
          transform: `translateY(${(1 - latencyIn) * 8}px)`,
        }}
      >
        <span
          style={{
            fontFamily: font.mono,
            fontSize: 19,
            letterSpacing: "0.02em",
            color: color.textFaint,
          }}
        >
          &lt; 100 ms
        </span>
      </div>

      <Caption frame={frame} text="Your application asks. qbrix decides." in={s(78)} out={s(272)} />
      <Caption
        frame={frame}
        text="Send the outcome back. The next decision is better."
        in={s(306)}
        out={null}
      />
    </AbsoluteFill>
  );
};
