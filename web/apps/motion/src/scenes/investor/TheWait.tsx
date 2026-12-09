import React from "react";
import { AbsoluteFill, interpolate, useCurrentFrame } from "remotion";
import { color, font } from "../../tokens";
import { Caption, Label, Num, SceneProps, fadeIn, group, hold, quant, smooth } from "./common";

// beat 2 — the world before. deliberately monochrome: not a single lime pixel,
// so the accent landing in beat 3 reads as arrival. the allocation never moves
// while the clock and the wasted-traffic counter do all the running.

export const THE_WAIT_DURATION = 400;

const PANEL_X = 360;
const PANEL_W = 1200;
const BAR_Y = 372;
const BAR_H = 66;
const RULE_Y = 496;
const DAYS = 14;

const RUN_FROM = 46;
const RUN_TO = 296;
const TOTAL_SESSIONS = 412_000;

export const TheWait: React.FC<SceneProps> = ({ bg = true }) => {
  const frame = useCurrentFrame();

  const panelIn = fadeIn(frame, 8, 30);
  const p = interpolate(frame, [RUN_FROM, RUN_TO], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const day = Math.min(DAYS, 1 + Math.floor(p * DAYS));
  // the counters sample a slower clock than the playhead they sit under
  const pText = interpolate(quant(frame, 3), [RUN_FROM, RUN_TO], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const sessions = TOTAL_SESSIONS * pText;

  const verdict = smooth((frame - 322) / 30);

  return (
    <AbsoluteFill style={{ backgroundColor: bg ? color.bg : undefined }}>
      <div
        style={{
          position: "absolute",
          left: PANEL_X,
          top: 288,
          width: PANEL_W,
          display: "flex",
          justifyContent: "space-between",
          alignItems: "baseline",
          opacity: panelIn,
        }}
      >
        <span
          style={{
            fontFamily: font.sans,
            fontSize: 32,
            fontWeight: 600,
            letterSpacing: "-0.02em",
            color: color.textSecondary,
          }}
        >
          Traditional A/B test
        </span>
        <div style={{ display: "flex", alignItems: "baseline", gap: 14 }}>
          <Label>Fixed allocation</Label>
          <Num size={22} c={color.textDim}>
            {`day ${String(day).padStart(2, "0")} / ${DAYS}`}
          </Num>
        </div>
      </div>

      {/* the bar that never moves */}
      <div
        style={{
          position: "absolute",
          left: PANEL_X,
          top: BAR_Y,
          width: PANEL_W,
          height: BAR_H,
          borderRadius: 12,
          overflow: "hidden",
          border: `1px solid ${color.borderStrong}`,
          display: "flex",
          opacity: panelIn,
        }}
      >
        {(["A", "B"] as const).map((k, i) => (
          <div
            key={k}
            style={{
              width: "50%",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 16,
              backgroundColor: color.bgSurface,
              borderLeft: i === 1 ? `1px solid ${color.borderStrong}` : "none",
            }}
          >
            <Num size={17} c={color.textFaint} weight={400}>
              {k}
            </Num>
            <Num size={21} c={color.textDim}>
              50.0%
            </Num>
          </div>
        ))}
      </div>

      {/* the clock that does */}
      <div
        style={{
          position: "absolute",
          left: PANEL_X,
          top: RULE_Y,
          width: PANEL_W,
          opacity: panelIn,
        }}
      >
        <div style={{ position: "relative", height: 22 }}>
          <div
            style={{
              position: "absolute",
              left: 0,
              top: 10,
              width: PANEL_W,
              height: 1,
              backgroundColor: color.borderStrong,
            }}
          />
          {Array.from({ length: DAYS }, (_, i) => (
            <div
              key={i}
              style={{
                position: "absolute",
                left: (PANEL_W / DAYS) * (i + 0.5),
                top: 4,
                width: 1,
                height: 13,
                backgroundColor: color.borderStrong,
                opacity: i < day ? 1 : 0.4,
              }}
            />
          ))}
          <div
            style={{
              position: "absolute",
              left: PANEL_W * p,
              top: 0,
              width: 2,
              height: 22,
              backgroundColor: color.textSecondary,
              boxShadow: `0 0 14px rgba(180,188,200,0.4)`,
            }}
          />
        </div>
      </div>

      {/* what the wait costs */}
      <div
        style={{
          position: "absolute",
          left: PANEL_X,
          top: 574,
          width: PANEL_W,
          display: "flex",
          gap: 96,
          opacity: fadeIn(frame, 58, 30),
        }}
      >
        {[
          { k: "Sessions served", v: group(sessions), c: color.textDim, s: 34 },
          {
            k: "Sent to the losing variant",
            v: group(sessions / 2),
            c: color.textPrimary,
            s: 48,
          },
        ].map((r) => (
          <div key={r.k} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <Label>{r.k}</Label>
            <Num size={r.s} c={r.c}>
              {r.v}
            </Num>
          </div>
        ))}
      </div>

      {/* and only at the very end, an answer */}
      <div
        style={{
          position: "absolute",
          left: PANEL_X,
          top: 574,
          width: PANEL_W,
          display: "flex",
          justifyContent: "flex-end",
          opacity: verdict,
          transform: `translateY(${(1 - verdict) * 10}px)`,
        }}
      >
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 12,
            alignItems: "flex-end",
          }}
        >
          <Label c={color.textDim}>Result</Label>
          <span
            style={{
              fontFamily: font.sans,
              fontSize: 40,
              fontWeight: 600,
              letterSpacing: "-0.02em",
              color: color.textPrimary,
            }}
          >
            B wins
          </span>
        </div>
      </div>

      <Caption
        frame={frame}
        text="Weeks to answer one question."
        in={78}
        out={252}
      />
      <Caption
        frame={frame}
        text="And it only answers it once."
        in={286}
        out={null}
      />

      <div style={{ position: "absolute", right: 56, bottom: 44, opacity: hold(frame, 40, null) * 0.5 }}>
        <Label size={12}>Simulated data</Label>
      </div>
    </AbsoluteFill>
  );
};
