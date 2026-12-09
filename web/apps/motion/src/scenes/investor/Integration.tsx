import React from "react";
import { AbsoluteFill, useCurrentFrame } from "remotion";
import { color, font, syntax } from "../../tokens";
import { Caption, Label, SceneProps, fadeIn } from "./common";

// beat 8 — the credibility stamp, deliberately short. the whole loop is two
// calls. the facts underneath are capability, not traction: nothing here is a
// number about the business.

export const INTEGRATION_DURATION = 424;

type Tok = { t: string; c: string };

const K = syntax.keyword;
const FN = syntax.fn;
const S = syntax.string;
const M = syntax.muted;
const P = syntax.primary;

const LINES: (Tok[] | null)[] = [
  [
    { t: "const", c: K },
    { t: " { ", c: M },
    { t: "arm", c: P },
    { t: ", ", c: M },
    { t: "requestId", c: P },
    { t: " } ", c: M },
    { t: "=", c: K },
    { t: " ", c: M },
    { t: "await", c: K },
    { t: " ", c: M },
    { t: "qbrix", c: P },
    { t: ".", c: M },
    { t: "select", c: FN },
    { t: "(", c: M },
    { t: '"checkout-cta"', c: S },
    { t: ", {", c: M },
  ],
  [
    { t: "  ", c: M },
    { t: "id", c: P },
    { t: ": ", c: M },
    { t: "user.id", c: P },
    { t: ",", c: M },
  ],
  [
    { t: "  ", c: M },
    { t: "metadata", c: P },
    { t: ": { ", c: M },
    { t: "plan", c: P },
    { t: ": ", c: M },
    { t: "user.plan", c: P },
    { t: ", ", c: M },
    { t: "device", c: P },
    { t: ": ", c: M },
    { t: "user.device", c: P },
    { t: " },", c: M },
  ],
  [{ t: "});", c: M }],
  null,
  [
    { t: "render", c: FN },
    { t: "(", c: M },
    { t: "arm.name", c: P },
    { t: ");", c: M },
  ],
  null,
  [
    { t: "await", c: K },
    { t: " ", c: M },
    { t: "qbrix", c: P },
    { t: ".", c: M },
    { t: "feedback", c: FN },
    { t: "(", c: M },
    { t: "requestId", c: P },
    { t: ", ", c: M },
    { t: "revenue", c: P },
    { t: ");", c: M },
  ],
];

const CODE_X = 500;
const CODE_TOP = 262;
const LINE_H = 44;
const FONT_SIZE = 25;

const FACTS: [string, string][] = [
  ["SDKs", "TypeScript · Python · REST"],
  ["Decision", "p50 < 50 ms"],
  ["Learning", "continuous, off the request path"],
];

export const Integration: React.FC<SceneProps> = ({ bg = true }) => {
  const frame = useCurrentFrame();

  const gutter = fadeIn(frame, 130, 40);
  const factsIn = fadeIn(frame, 236, 40);

  return (
    <AbsoluteFill style={{ backgroundColor: bg ? color.bg : undefined }}>
      <div
        style={{
          position: "absolute",
          left: CODE_X - 30,
          top: CODE_TOP + 6,
          width: 3,
          height: 4 * LINE_H - 12,
          borderRadius: 2,
          backgroundColor: color.accent,
          opacity: gutter * 0.75,
          transform: `scaleY(${gutter})`,
          transformOrigin: "top",
        }}
      />
      <div
        style={{
          position: "absolute",
          left: CODE_X - 30,
          top: CODE_TOP + 7 * LINE_H + 6,
          width: 3,
          height: LINE_H - 12,
          borderRadius: 2,
          backgroundColor: color.accent,
          opacity: gutter * 0.75,
          transform: `scaleY(${gutter})`,
          transformOrigin: "top",
        }}
      />

      {LINES.map((toks, i) => {
        if (!toks) return null;
        const o = fadeIn(frame, 14 + i * 15, 26);
        return (
          <div
            key={i}
            style={{
              position: "absolute",
              left: CODE_X,
              top: CODE_TOP + i * LINE_H,
              fontFamily: font.mono,
              fontSize: FONT_SIZE,
              lineHeight: `${LINE_H}px`,
              whiteSpace: "pre",
              opacity: o,
              transform: `translateY(${(1 - o) * -8}px)`,
            }}
          >
            {toks.map((t, j) => (
              <span key={j} style={{ color: t.c }}>
                {t.t}
              </span>
            ))}
          </div>
        );
      })}

      <div
        style={{
          position: "absolute",
          left: CODE_X,
          top: 692,
          width: 1320,
          display: "flex",
          gap: 88,
          opacity: factsIn,
          transform: `translateY(${(1 - factsIn) * 12}px)`,
        }}
      >
        {FACTS.map(([k, v]) => (
          <div key={k} style={{ display: "flex", flexDirection: "column", gap: 11 }}>
            <Label size={12}>{k}</Label>
            <span
              style={{
                fontFamily: font.mono,
                fontSize: 19,
                color: color.textSecondary,
                letterSpacing: "0.01em",
              }}
            >
              {v}
            </span>
          </div>
        ))}
      </div>

      <Caption frame={frame} text="That's the integration." in={196} out={null} />
    </AbsoluteFill>
  );
};
