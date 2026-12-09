import React from "react";
import { AbsoluteFill, random, useCurrentFrame } from "remotion";
import { color, font } from "../../tokens";
import {
  Caption,
  Label,
  Num,
  SceneProps,
  fadeIn,
  group,
  lerpColor,
  quant,
  smooth,
} from "./common";
import { CARD_W, CheckoutCard, VARIANTS } from "./CheckoutCard";

// beat 5 — volume. the same three cards, now under ten thousand sessions. the
// decision strip along the top is the argument in miniature: every tick is one
// served request, and the strip turns lime as the split moves. the money block
// is a relative delta against a frozen even split, never an absolute claim.

export const LIVE_TRAFFIC_DURATION = 648;
export const LIVE_TRAFFIC_SHORT = 432;

const TOTAL = 10_000;
const AOV = 149;

// per-variant conversion, the ground truth the engine has to discover
const CR = [0.155, 0.19, 0.268];
const CR_MEAN = (CR[0] + CR[1] + CR[2]) / 3;

const CARD_CX = [460, 960, 1460];
const CARD_TOP = 268;
const CARD_SCALE = 0.9;
const CARD_VH = 446 * CARD_SCALE;
const READOUT_Y = CARD_TOP + CARD_VH + 30;

const STRIP_Y = 198;
const STRIP_X = 274;
const STRIP_W = 1372;
const SLOTS = 118;
const SLOT_W = STRIP_W / SLOTS;
const TICK_RATE = 0.85; // decisions per frame on the strip

const TICK_COLD = ["#2E3138", "#585D66"];

const PCT_SIZE = 34;

function clamp01(x: number): number {
  return Math.max(0, Math.min(1, x));
}

type Clock = { from: number; to: number };

function progress(f: number, c: Clock): number {
  return clamp01((f - c.from) / (c.to - c.from));
}

function sessionsAt(f: number, c: Clock): number {
  return TOTAL * Math.pow(progress(f, c), 1.8);
}

function sharesAt(f: number, c: Clock): [number, number, number] {
  const k = Math.pow(smooth(sessionsAt(f, c) / TOTAL), 0.9);
  const w = [1, 1 + k * 0.6, 1 + k * 9];
  const s = w[0] + w[1] + w[2];
  return [w[0] / s, w[1] / s, w[2] / s];
}

// cumulative revenue under the adaptive split, integrated over the run
function revenueAt(f: number, c: Clock): number {
  const steps = 96;
  let acc = 0;
  let prev = 0;
  for (let i = 1; i <= steps; i++) {
    const fi = c.from + ((f - c.from) * i) / steps;
    const n = sessionsAt(fi, c);
    const sh = sharesAt(fi, c);
    const cr = sh[0] * CR[0] + sh[1] * CR[1] + sh[2] * CR[2];
    acc += (n - prev) * cr * AOV;
    prev = n;
  }
  return acc;
}

export const LiveTraffic: React.FC<SceneProps> = ({ bg = true, compact = false }) => {
  const frame = useCurrentFrame();
  const k = compact ? LIVE_TRAFFIC_SHORT / LIVE_TRAFFIC_DURATION : 1;
  const s = (f: number) => f * k;
  const clock: Clock = { from: s(30), to: s(556) };

  const chromeIn = fadeIn(frame, s(6), 28);
  const sh = sharesAt(frame, clock);
  const heats = sh.map((x) => clamp01((x - 0.36) / 0.4));

  // the readouts sample a slower clock than the bars they sit under
  const tick = quant(frame, 3);
  const shText = sharesAt(tick, clock);
  const sessionsText = sessionsAt(tick, clock);
  const revQ = revenueAt(tick, clock);
  const revFixed = sessionsText * CR_MEAN * AOV;
  const delta = revQ - revFixed;
  const moneyIn = fadeIn(frame, s(214), 40);

  return (
    <AbsoluteFill style={{ backgroundColor: bg ? color.bg : undefined }}>
      {/* volume */}
      <div
        style={{
          position: "absolute",
          left: STRIP_X,
          top: 74,
          display: "flex",
          flexDirection: "column",
          gap: 12,
          opacity: chromeIn,
        }}
      >
        <Label>Sessions served</Label>
        <Num size={52} c={color.textPrimary}>
          {group(sessionsText)}
        </Num>
      </div>

      {/* the relative delta — never an absolute claim */}
      <div
        style={{
          position: "absolute",
          left: STRIP_X + STRIP_W - 460,
          top: 60,
          width: 460,
          opacity: moneyIn,
          transform: `translateY(${(1 - moneyIn) * 10}px)`,
        }}
      >
        {[
          { key: "qbrix", v: `€ ${group(revQ)}`, c: color.textPrimary, rule: false },
          { key: "even split", v: `€ ${group(revFixed)}`, c: color.textDim, rule: true },
          { key: "delta", v: `+ € ${group(delta)}`, c: color.accent, rule: false },
        ].map((r) => (
          <div key={r.key}>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "baseline",
                padding: "3px 0",
              }}
            >
              <Label size={13} c={color.textFaint}>
                {r.key}
              </Label>
              <Num size={r.key === "delta" ? 28 : 25} c={r.c}>
                {r.v}
              </Num>
            </div>
            {r.rule && (
              <div style={{ height: 1, backgroundColor: color.borderStrong, margin: "5px 0" }} />
            )}
          </div>
        ))}
      </div>

      {/* every tick is one served request. its identity, colour and position
          all derive from its id, so it only ever travels left — the first cut
          recomputed colour per frame and stepped the offset the wrong way
          between whole ticks, which read as a flickering barcode. */}
      <svg
        width={STRIP_W}
        height={30}
        viewBox={`0 0 ${STRIP_W} 30`}
        style={{ position: "absolute", left: STRIP_X, top: STRIP_Y, opacity: chromeIn }}
      >
        {Array.from({ length: SLOTS }, (_, j) => {
          const age = frame * TICK_RATE;
          const id = Math.floor(age) - j;
          if (id < 0) return null;
          const emitted = id / TICK_RATE; // fixed for the life of this tick
          const es = sharesAt(emitted, clock);
          const r = random(`dec-${id}`);
          const which = r < es[0] ? 0 : r < es[0] + es[1] ? 1 : 2;
          const x = STRIP_W - (age - id) * SLOT_W;
          const win = which === 2;
          return (
            <rect
              key={j}
              x={x}
              y={win ? 3 : 7}
              width={3}
              height={win ? 24 : 16}
              rx={1.5}
              fill={win ? color.accent : TICK_COLD[which]}
              opacity={win ? 0.95 : 0.9}
            />
          );
        })}
      </svg>

      {/* the three treatments, unchanged from the single-session beat */}
      {VARIANTS.map((v, i) => {
        const heat = heats[i];
        const dim = 1 - (1 - heat) * 0.46;
        const lift = -heat * 16;
        const fillC = lerpColor(color.textDim, color.accentBright, heat);
        const pctC = lerpColor(color.textDim, color.accent, heat);
        const serving = clamp01((heat - 0.5) * 2);

        return (
          <div key={v.key} style={{ opacity: chromeIn }}>
            <div
              style={{
                position: "absolute",
                left: CARD_CX[i] - (CARD_W * CARD_SCALE) / 2,
                top: CARD_TOP + lift,
                opacity: dim,
                transform: `scale(${CARD_SCALE * (1 + heat * 0.02)})`,
                transformOrigin: "top center",
              }}
            >
              <CheckoutCard variant={v} heat={heat} />
            </div>

            <div
              style={{
                position: "absolute",
                left: CARD_CX[i] - 170,
                top: READOUT_Y + lift * 0.5,
                width: 340,
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: 12,
                opacity: 0.6 + heat * 0.4,
              }}
            >
              <Label size={12} c={lerpColor("#5E626B", "#C4F82A", serving)}>
                {`${v.key} · ${v.name}`}
              </Label>
              <div
                style={{
                  display: "flex",
                  alignItems: "baseline",
                  gap: 16,
                  // scale, never font-size: a fractionally growing glyph gets
                  // re-hinted every frame and shimmers
                  transform: `scale(${1 + heat * 0.12})`,
                  transformOrigin: "center center",
                }}
              >
                <Num size={PCT_SIZE} c={pctC}>
                  {(shText[i] * 100).toFixed(1)}%
                </Num>
                {serving > 0 && (
                  <span
                    style={{
                      fontFamily: font.mono,
                      fontSize: 13,
                      letterSpacing: "0.14em",
                      color: color.accent,
                      opacity: serving,
                    }}
                  >
                    ▸ SERVING
                  </span>
                )}
              </div>
              <div
                style={{
                  position: "relative",
                  width: 232,
                  height: 4,
                  marginTop: heat * 10,
                }}
              >
                <div
                  style={{
                    position: "absolute",
                    inset: 0,
                    borderRadius: 2,
                    backgroundColor: color.borderStrong,
                    opacity: 0.6,
                  }}
                />
                <div
                  style={{
                    position: "absolute",
                    left: 0,
                    top: -1,
                    width: 232 * sh[i],
                    height: 6,
                    borderRadius: 3,
                    backgroundColor: fillC,
                    boxShadow:
                      serving > 0 ? `0 0 12px rgba(196,248,42,${0.4 * serving})` : undefined,
                  }}
                />
              </div>
            </div>
          </div>
        );
      })}

      <Caption
        frame={frame}
        text="No waiting. The split moves as evidence arrives."
        in={s(52)}
        out={s(244)}
      />
      <Caption
        frame={frame}
        text="Traffic stops going where it doesn't work."
        in={s(286)}
        out={compact ? null : s(478)}
      />
      {!compact && (
        <Caption
          frame={frame}
          text="Same traffic. More of it spent well."
          in={s(512)}
          out={null}
        />
      )}

      <div style={{ position: "absolute", right: 56, bottom: 44, opacity: chromeIn * 0.5 }}>
        <Label size={12}>Simulated data</Label>
      </div>
    </AbsoluteFill>
  );
};
