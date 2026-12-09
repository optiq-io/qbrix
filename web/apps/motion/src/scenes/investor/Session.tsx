import React from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { color, font } from "../../tokens";
import { Caption, Label, Num, SceneProps, fadeIn, smooth } from "./common";
import { CARD_H, CARD_W, CheckoutCard, VARIANTS } from "./CheckoutCard";

// beat 4 — one request, end to end, three times. the page opens as the
// standard checkout and qbrix changes it on the first decision. the second
// session does not convert, and its zero travels back exactly like the win
// did: the loop does not care which way the outcome went.

export const SESSION_DURATION = 404;

const MARK: [number, number] = [830, 548];
const CARD_CX = 1400;
const CARD_TOP = 300;
const TICKET = { x: 200, y: 404, w: 356 };

type Session = {
  id: string;
  rows: [string, string][];
  variant: number;
  converted: boolean;
  start: number;
  len: number;
};

const SESSIONS: Session[] = [
  {
    id: "84291",
    rows: [
      ["country", "US"],
      ["device", "mobile"],
      ["plan", "premium"],
    ],
    variant: 2,
    converted: true,
    start: 34,
    len: 132,
  },
  {
    id: "84296",
    rows: [
      ["country", "DE"],
      ["device", "desktop"],
      ["plan", "free"],
    ],
    variant: 1,
    converted: false,
    start: 166,
    len: 118,
  },
  {
    id: "84302",
    rows: [
      ["country", "US"],
      ["device", "mobile"],
      ["plan", "returning"],
    ],
    variant: 2,
    converted: true,
    start: 284,
    len: 106,
  },
];

const OPENING_VARIANT = 0;

function seg(t: number, a: number, b: number): number {
  return Math.max(0, Math.min(1, (t - a) / (b - a)));
}

function bump(t: number, a: number, b: number): number {
  const u = seg(t, a, b);
  return Math.sin(u * Math.PI);
}

// straight run from the ticket to the mark
function leg1(u: number): [number, number] {
  return [566 + u * (MARK[0] - 60 - 566), 548];
}

// mark to the card's left edge
function leg2(u: number): [number, number] {
  const a: [number, number] = [MARK[0] + 76, 540];
  const c: [number, number] = [1060, 462];
  const b: [number, number] = [CARD_CX - CARD_W / 2 - 8, 500];
  const v = 1 - u;
  return [
    v * v * a[0] + 2 * v * u * c[0] + u * u * b[0],
    v * v * a[1] + 2 * v * u * c[1] + u * u * b[1],
  ];
}

// the outcome coming home
function leg3(u: number): [number, number] {
  const a: [number, number] = [CARD_CX, 838];
  const c: [number, number] = [1100, 900];
  const b: [number, number] = [MARK[0], 600];
  const v = 1 - u;
  return [
    v * v * a[0] + 2 * v * u * c[0] + u * u * b[0],
    v * v * a[1] + 2 * v * u * c[1] + u * u * b[1],
  ];
}

export const Session: React.FC<SceneProps> = ({ bg = true }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const scaffold = fadeIn(frame, 6, 30);

  let idx = -1;
  for (let i = 0; i < SESSIONS.length; i++) {
    if (frame >= SESSIONS[i].start) idx = i;
  }
  const s = idx >= 0 ? SESSIONS[idx] : null;
  const t = s ? (frame - s.start) / s.len : 0;

  const prevVariant =
    idx <= 0 ? OPENING_VARIANT : SESSIONS[idx - 1].variant;
  const shownVariant = s ? (t < 0.44 ? prevVariant : s.variant) : OPENING_VARIANT;

  const ticketIn = s ? seg(t, 0.0, 0.12) * (1 - seg(t, 0.9, 1.0)) : 0;
  const dot1 = s ? seg(t, 0.15, 0.33) : 0;
  const decide = s ? bump(t, 0.32, 0.46) : 0;
  const dot2 = s ? seg(t, 0.42, 0.58) : 0;
  const swap = s ? seg(t, 0.44, 0.54) : 0;
  const press = s ? bump(t, 0.6, 0.74) : 0;
  const outcome = s ? seg(t, 0.66, 0.76) * (1 - seg(t, 0.94, 1.0)) : 0;
  const ret = s ? seg(t, 0.79, 0.98) : 0;

  const breathe = 0.5 + 0.5 * Math.sin((2 * Math.PI * 0.7 * frame) / fps);
  const learn = s ? bump(t, 0.9, 1.0) : 0;
  const glow = Math.max(Math.max(decide, learn), breathe * 0.4);

  const v = VARIANTS[shownVariant];
  // fade the dots across their segment ends rather than switching them on and
  // off, which popped a whole frame at each boundary
  const ends = (u: number) => (u <= 0 || u >= 1 ? 0 : smooth(Math.min(u, 1 - u) / 0.12));
  const dot1On = ends(dot1);
  const dot2On = ends(dot2);
  const retOn = ends(ret);
  const p1 = leg1(dot1);
  const p2 = leg2(dot2);
  const p3 = leg3(ret);

  return (
    <AbsoluteFill style={{ backgroundColor: bg ? color.bg : undefined }}>
      {/* rails */}
      <svg width={1920} height={1080} viewBox="0 0 1920 1080" style={{ position: "absolute", inset: 0 }}>
        <line
          x1={566}
          y1={548}
          x2={MARK[0] - 60}
          y2={548}
          stroke={color.borderStrong}
          strokeWidth={1.5}
          strokeDasharray="3 13"
          strokeDashoffset={-frame * 1.6}
          opacity={scaffold * 0.7}
        />
        <path
          d={`M ${MARK[0] + 76} 540 Q 1060 462 ${CARD_CX - CARD_W / 2 - 8} 500`}
          fill="none"
          stroke={color.borderStrong}
          strokeWidth={1.5}
          strokeDasharray="3 13"
          strokeDashoffset={-frame * 1.6}
          opacity={scaffold * 0.7}
        />
        <path
          d={`M ${CARD_CX} 838 Q 1100 900 ${MARK[0]} 600`}
          fill="none"
          stroke={color.borderStrong}
          strokeWidth={1.5}
          strokeDasharray="3 13"
          strokeDashoffset={frame * 1.6}
          opacity={scaffold * 0.55 * (0.6 + retOn * 0.4)}
        />

        {dot1On > 0 && (
          <circle cx={p1[0]} cy={p1[1]} r={5.5} fill={color.textPrimary} opacity={0.9 * dot1On} />
        )}
        {dot2On > 0 && (
          <circle
            cx={p2[0]}
            cy={p2[1]}
            r={6}
            opacity={dot2On}
            fill={color.accentBright}
            style={{ filter: "drop-shadow(0 0 12px rgba(196,248,42,0.9))" }}
          />
        )}
        {retOn > 0 && (
          <circle
            cx={p3[0]}
            cy={p3[1]}
            r={6}
            opacity={retOn}
            fill={s?.converted ? color.accentBright : color.textDim}
            style={
              s?.converted
                ? { filter: "drop-shadow(0 0 12px rgba(196,248,42,0.9))" }
                : undefined
            }
          />
        )}
      </svg>

      {/* the request */}
      {s && (
        <div
          style={{
            position: "absolute",
            left: TICKET.x,
            top: TICKET.y,
            width: TICKET.w,
            borderRadius: 12,
            border: `1px solid ${color.borderStrong}`,
            backgroundColor: color.bgElevated,
            padding: "20px 24px 22px",
            opacity: ticketIn,
            transform: `translateY(${(1 - ticketIn) * 14}px)`,
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
            <Label size={11}>Session</Label>
            <Num size={19} c={color.textSecondary} weight={400}>
              #{s.id}
            </Num>
          </div>
          <div style={{ height: 1, backgroundColor: color.borderFaint, margin: "16px 0 14px" }} />
          <div style={{ display: "flex", flexDirection: "column", gap: 11 }}>
            {s.rows.map(([k, val]) => (
              <div key={k} style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={{ fontFamily: font.mono, fontSize: 17, color: color.textFaint }}>{k}</span>
                <span style={{ fontFamily: font.mono, fontSize: 17, color: color.textSecondary }}>{val}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* the engine */}
      <div
        style={{
          position: "absolute",
          left: MARK[0] - 140,
          top: MARK[1] - 34,
          width: 280,
          textAlign: "center",
          fontFamily: font.sans,
          fontSize: 46,
          fontWeight: 600,
          letterSpacing: "-0.02em",
          color: color.textPrimary,
          opacity: scaffold * (0.84 + glow * 0.16),
          textShadow: `0 0 ${16 + glow * 30}px rgba(196,248,42,${0.32 + glow * 0.42}), 0 0 ${
            50 + glow * 40
          }px rgba(196,248,42,${0.12 + glow * 0.16})`,
        }}
      >
        qbrix
      </div>
      <div
        style={{
          position: "absolute",
          left: MARK[0] - 140,
          top: MARK[1] + 26,
          width: 280,
          textAlign: "center",
          opacity: scaffold * 0.55,
        }}
      >
        <Label size={11} c={color.textFaint}>
          deciding
        </Label>
      </div>

      {/* which treatment is live right now */}
      <div
        style={{
          position: "absolute",
          left: CARD_CX - 200,
          top: CARD_TOP - 46,
          width: 400,
          textAlign: "center",
          opacity: scaffold * (0.5 + swap * 0.5),
        }}
      >
        <Label size={13} c={swap > 0.5 ? color.accent : color.textFaint}>
          {`variant ${v.key} · ${v.name}`}
        </Label>
      </div>

      <div
        style={{
          position: "absolute",
          left: CARD_CX - CARD_W / 2,
          top: CARD_TOP,
          opacity: scaffold,
          transform: `scale(${1 + press * 0.008})`,
        }}
      >
        <CheckoutCard variant={v} heat={decide * 0.42} ctaGlow={press} />
      </div>

      {/* the outcome */}
      {s && outcome > 0 && (
        <div
          style={{
            position: "absolute",
            left: CARD_CX - 200,
            top: CARD_TOP + CARD_H + 34,
            width: 400,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 12,
            opacity: outcome,
            transform: `translateY(${(1 - outcome) * 10}px)`,
          }}
        >
          <span
            style={{
              fontFamily: font.sans,
              fontSize: 30,
              fontWeight: 600,
              letterSpacing: "-0.02em",
              color: s.converted ? color.textPrimary : color.textDim,
            }}
          >
            {s.converted ? "Purchased · €149.00" : "Abandoned"}
          </span>
          <Num size={18} c={s.converted ? color.accent : color.textFaint} weight={400}>
            {`feedback(reward = ${s.converted ? "149" : "0"})`}
          </Num>
        </div>
      )}

      <Caption frame={frame} text="Context in. Decision out." in={52} out={214} />
      <Caption
        frame={frame}
        text="Win or lose, every outcome teaches."
        in={246}
        out={null}
      />

      <div style={{ position: "absolute", right: 56, bottom: 44, opacity: scaffold * 0.5 }}>
        <Label size={12}>Simulated data</Label>
      </div>
    </AbsoluteFill>
  );
};
