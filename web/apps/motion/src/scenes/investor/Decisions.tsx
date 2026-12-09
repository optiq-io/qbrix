import React from "react";
import { AbsoluteFill, useCurrentFrame } from "remotion";
import { color, font } from "../../tokens";
import { Caption, SceneProps, fadeIn, lerpColor, smooth } from "./common";

// beat 1 — the premise. the headline settles into a header while the questions
// pile up underneath it, each arriving bright and decaying into the stack. the
// stack is the point: these are not five decisions, they are a category.

export const DECISIONS_DURATION = 402;
export const DECISIONS_SHORT = 246;

const QUESTIONS = [
  "Which price?",
  "Which headline?",
  "Which recommendation?",
  "Which checkout?",
  "Which model?",
];

const COL_X = 620;
const ROW_TOP = 376;
const ROW_H = 82;

const HEAD_SIZE = 46;
const HEAD_START = 62;

export const Decisions: React.FC<SceneProps> = ({ bg = true, compact = false }) => {
  const frame = useCurrentFrame();
  const k = compact ? DECISIONS_SHORT / DECISIONS_DURATION : 1;
  const s = (f: number) => f * k;

  // scale the head, not the type: animating font-size re-rasterises the glyphs
  // every frame and reads as shimmer. a transform is resampled cleanly.
  const lift = smooth((frame - s(76)) / s(38));
  const headY = 462 - lift * 222;
  const headScale = 1 + (1 - lift) * (HEAD_START / HEAD_SIZE - 1);
  const headIn = fadeIn(frame, s(10), s(32));

  const qStart = s(110);
  const qStagger = s(30);
  const dimAt = s(286);

  const dimAll = 1 - smooth((frame - dimAt) / s(32)) * 0.55;

  const lastIn = qStart + (QUESTIONS.length - 1) * qStagger;
  const spine = smooth((frame - qStart) / (lastIn + s(28) - qStart));

  return (
    <AbsoluteFill style={{ backgroundColor: bg ? color.bg : undefined }}>
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          top: headY,
          textAlign: "center",
          fontFamily: font.sans,
          fontSize: HEAD_SIZE,
          fontWeight: 400,
          letterSpacing: "-0.025em",
          color: lerpColor("#EDEEF0", "#B4BCC8", lift),
          opacity: headIn * (1 - lift * 0.12),
          transform: `scale(${headScale})`,
          transformOrigin: "50% 50%",
        }}
      >
        Every product is a pile of decisions.
      </div>

      <div style={{ opacity: dimAll }}>
        <div
          style={{
            position: "absolute",
            left: COL_X - 34,
            top: ROW_TOP - 4,
            width: 1,
            height: (QUESTIONS.length - 1) * ROW_H + 44,
            backgroundColor: color.borderStrong,
            opacity: 0.6,
            transform: `scaleY(${spine})`,
            transformOrigin: "top",
          }}
        />

        {QUESTIONS.map((q, i) => {
          const at = qStart + i * qStagger;
          const o = fadeIn(frame, at, s(20));
          if (o <= 0) return null;
          // bright on arrival, then settles back into the stack — as a colour
          // ramp, never a switch, so no frame snaps from one value to another
          const settle = smooth((frame - (at + s(26))) / s(34));
          return (
            <div
              key={q}
              style={{
                position: "absolute",
                left: COL_X,
                top: ROW_TOP + i * ROW_H,
                fontFamily: font.sans,
                fontSize: 42,
                fontWeight: 400,
                letterSpacing: "-0.02em",
                color: lerpColor("#EDEEF0", "#878D97", settle),
                opacity: o * (1 - settle * 0.18),
                transform: `translateY(${(1 - o) * 14}px)`,
              }}
            >
              {q}
            </div>
          );
        })}

        {/* the pile keeps going past what we show */}
        <div
          style={{
            position: "absolute",
            left: COL_X,
            top: ROW_TOP + QUESTIONS.length * ROW_H - 6,
            fontFamily: font.sans,
            fontSize: 42,
            letterSpacing: "0.18em",
            color: color.textFaint,
            opacity: fadeIn(frame, lastIn + s(22), s(28)) * 0.7,
          }}
        >
          …
        </div>
      </div>

      <Caption
        frame={frame}
        text="Most of them are still hard-coded."
        in={dimAt + s(10)}
        out={null}
      />
    </AbsoluteFill>
  );
};
