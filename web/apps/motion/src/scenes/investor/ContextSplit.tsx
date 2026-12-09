import React from "react";
import { AbsoluteFill, useCurrentFrame } from "remotion";
import { color, font } from "../../tokens";
import { Caption, Label, Num, SceneProps, fadeIn, smooth } from "./common";
import { VARIANTS } from "./CheckoutCard";

// beat 6 — the turn. the global split from the previous beat splits again, one
// row per context, and one of the rows disagrees with the global answer. this
// is the moment the film stops being about experimentation and starts being
// about decision infrastructure.

export const CONTEXT_SPLIT_DURATION = 540;

const GLOBAL: [number, number, number] = [0.08, 0.12, 0.8];

const SEGMENTS: { label: string; shares: [number, number, number] }[] = [
  { label: "US · mobile", shares: [0.12, 0.18, 0.7] },
  { label: "EU · desktop", shares: [0.08, 0.73, 0.19] },
  { label: "Returning · pro", shares: [0.05, 0.14, 0.81] },
];

const LABEL_X = 300;
const BAR_X = 648;
const BAR_W = 880;
const BAR_H = 48;

const GLOBAL_Y = 258;
const RULE_Y = 368;
const SEG_Y = 428;
const SEG_GAP = 112;

const SPLIT_AT = 150;

function winnerOf(s: number[]): number {
  return s.indexOf(Math.max(...s));
}

const Row: React.FC<{
  y: number;
  label: string;
  sub?: string;
  shares: number[];
  opacity: number;
  shift: number;
  tag: number;
  strong?: boolean;
  agrees?: boolean;
}> = ({ y, label, sub, shares, opacity, shift, tag, strong = false, agrees = false }) => {
  const win = winnerOf(shares);
  return (
    <div
      style={{
        position: "absolute",
        left: 0,
        top: y + shift,
        width: 1920,
        opacity,
      }}
    >
      <div
        style={{
          position: "absolute",
          left: LABEL_X,
          top: BAR_H / 2 - 18,
          width: 320,
          display: "flex",
          flexDirection: "column",
          gap: 5,
        }}
      >
        <span
          style={{
            fontFamily: font.sans,
            fontSize: strong ? 26 : 24,
            fontWeight: strong ? 600 : 500,
            letterSpacing: "-0.015em",
            color: strong || !agrees ? color.textPrimary : color.textDim,
          }}
        >
          {label}
        </span>
        {sub && <Label size={11}>{sub}</Label>}
      </div>

      <div
        style={{
          position: "absolute",
          left: BAR_X,
          top: 0,
          width: BAR_W,
          height: BAR_H,
          display: "flex",
          gap: 3,
        }}
      >
        {shares.map((s, i) => {
          const isWin = i === win;
          return (
            <div
              key={i}
              style={{
                width: `${s * 100}%`,
                borderRadius: 7,
                backgroundColor: isWin ? color.accent : color.bgSurface,
                border: isWin ? "none" : `1px solid ${color.borderStrong}`,
                opacity: isWin && !strong ? 0.9 : 1,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 10,
                overflow: "hidden",
                boxShadow: isWin ? "0 0 18px rgba(196,248,42,0.12)" : undefined,
              }}
            >
              {s > 0.14 && (
                <>
                  <span
                    style={{
                      fontFamily: font.mono,
                      fontSize: 15,
                      letterSpacing: "0.1em",
                      color: isWin ? "rgba(8,9,10,0.55)" : color.textFaint,
                    }}
                  >
                    {VARIANTS[i].key}
                  </span>
                  <Num size={19} c={isWin ? color.bg : color.textDim}>
                    {`${Math.round(s * 100)}%`}
                  </Num>
                </>
              )}
            </div>
          );
        })}
      </div>

      <div
        style={{
          position: "absolute",
          left: BAR_X + BAR_W + 26,
          top: BAR_H / 2 - 11,
          opacity: tag,
        }}
      >
        <Label size={12} c={agrees ? color.textFaint : color.accent}>
          {VARIANTS[win].name}
        </Label>
      </div>
    </div>
  );
};

export const ContextSplit: React.FC<SceneProps> = ({ bg = true }) => {
  const frame = useCurrentFrame();

  const globalWin = winnerOf(GLOBAL);
  const globalIn = fadeIn(frame, 10, 30);
  const splitIn = smooth((frame - SPLIT_AT) / 40);

  return (
    <AbsoluteFill style={{ backgroundColor: bg ? color.bg : undefined }}>
      <Row
        y={GLOBAL_Y}
        label="All traffic"
        sub="10,000 sessions"
        shares={GLOBAL}
        opacity={globalIn}
        shift={0}
        tag={fadeIn(frame, 46, 30)}
        strong
      />

      <div
        style={{
          position: "absolute",
          left: LABEL_X,
          top: RULE_Y,
          width: BAR_X + BAR_W - LABEL_X,
          height: 1,
          backgroundColor: color.borderStrong,
          opacity: splitIn * 0.8,
          transform: `scaleX(${splitIn})`,
          transformOrigin: "left",
        }}
      />
      <div
        style={{
          position: "absolute",
          left: LABEL_X,
          top: RULE_Y + 16,
          opacity: splitIn,
        }}
      >
        <Label size={12}>Split by context</Label>
      </div>

      {SEGMENTS.map((seg, i) => {
        const appear = fadeIn(frame, SPLIT_AT + 14 + i * 26, 30);
        const morph = smooth((frame - (224 + i * 36)) / 72);
        const shares = GLOBAL.map((g, k) => g + (seg.shares[k] - g) * morph);
        return (
          <Row
            key={seg.label}
            y={SEG_Y + i * SEG_GAP}
            label={seg.label}
            shares={shares}
            opacity={appear}
            shift={(1 - appear) * -22}
            tag={smooth((morph - 0.62) / 0.3)}
            agrees={winnerOf(seg.shares) === globalWin}
          />
        );
      })}

      <Caption frame={frame} text="A global winner is an average." in={54} out={186} />
      <Caption frame={frame} text="Nobody is the average." in={296} out={414} />
      <Caption
        frame={frame}
        text="Send context, and the split follows it."
        in={444}
        out={null}
      />

      <div style={{ position: "absolute", right: 56, bottom: 44, opacity: globalIn * 0.5 }}>
        <Label size={12}>Simulated data</Label>
      </div>
    </AbsoluteFill>
  );
};
