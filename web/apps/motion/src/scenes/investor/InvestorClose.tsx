import React from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { color, font } from "../../tokens";
import { Label, SceneProps, fadeIn, hold, smooth } from "./common";

// beat 9 — the close. two lines, then the mark. the second line is the only
// place in the film where lime carries type rather than a state.

export const INVESTOR_CLOSE_DURATION = 320;
export const INVESTOR_CLOSE_SHORT = 248;

const HANDOFF_FULL = 168;

export const InvestorClose: React.FC<SceneProps> = ({ bg = true, compact = false }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const k = compact ? INVESTOR_CLOSE_SHORT / INVESTOR_CLOSE_DURATION : 1;
  const HANDOFF = HANDOFF_FULL * k;

  const l1 = hold(frame, 18 * k, HANDOFF - 4, 28);
  const l2 = hold(frame, 62 * k, HANDOFF - 4, 28);
  const card = fadeIn(frame, HANDOFF + 22, 42);
  const rise = 1 - smooth((frame - (HANDOFF + 22)) / 42);

  const breathe = 0.5 + 0.5 * Math.sin((2 * Math.PI * 0.5 * frame) / fps);

  return (
    <AbsoluteFill style={{ backgroundColor: bg ? color.bg : undefined }}>
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          top: 436,
          textAlign: "center",
          fontFamily: font.sans,
          fontSize: 62,
          fontWeight: 500,
          letterSpacing: "-0.03em",
          color: color.textDim,
          opacity: l1,
        }}
      >
        Don&apos;t run experiments.
      </div>
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          top: 528,
          textAlign: "center",
          fontFamily: font.sans,
          fontSize: 62,
          fontWeight: 500,
          letterSpacing: "-0.03em",
          color: color.textPrimary,
          opacity: l2,
        }}
      >
        Run an adaptive system.
      </div>

      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          top: 404,
          textAlign: "center",
          opacity: card,
          transform: `translateY(${rise * 18}px)`,
        }}
      >
        <div
          style={{
            fontFamily: font.sans,
            fontSize: 104,
            fontWeight: 600,
            letterSpacing: "-0.035em",
            color: color.textPrimary,
            // one tight glow, not a wide low-alpha halo: a broad glow at
            // ~0.1 alpha over #08090A spans only a couple of code values and
            // bands badly once h264 quantises it
            textShadow: `0 0 ${20 + breathe * 16}px rgba(196,248,42,${0.3 + breathe * 0.16})`,
          }}
        >
          qbrix
        </div>
        <div
          style={{
            marginTop: 34,
            fontFamily: font.sans,
            fontSize: 30,
            fontWeight: 400,
            letterSpacing: "-0.01em",
            color: color.textDim,
          }}
        >
          Every decision. Continuously optimized.
        </div>
        <div style={{ marginTop: 46 }}>
          <Label size={16} c={color.textFaint}>
            qbrix.io
          </Label>
        </div>
      </div>
    </AbsoluteFill>
  );
};
