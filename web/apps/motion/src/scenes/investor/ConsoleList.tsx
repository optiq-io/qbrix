import React from "react";
import { AbsoluteFill, useCurrentFrame } from "remotion";
import { color, font } from "../../tokens";
import { Caption, Label, SceneProps, fadeIn, smooth } from "./common";

// beat 8 — breadth. everything so far has argued one experiment; this says the
// console holds as many as you make. the rows, their columns and their figures
// are lifted from www's `console-list.tsx`, which draws the console in DOM
// rather than shipping a screenshot precisely so it cannot go stale against a
// redesign — the same reason applies to a film that will sit on the site.
//
// two things that component deliberately does not show are absent here too: a
// CONFIDENCE column (no significance test exists anywhere in qbrix) and any
// route the console does not have. the column head is POLICY, not STRATEGY.

export const CONSOLE_LIST_DURATION = 344;

const WIN = { x: 260, y: 196, w: 1400, h: 660 };
const RAIL_W = 64;
const PAD = 26;
const ROW_H = 74;

const PAGE_BG = "#0C0D0F";
const CHROME_BG = "#101114";

type Row = {
  name: string;
  pool: string;
  variants: number;
  policy: string;
  leader: string;
  reward: string;
  from: number[];
  to: number[];
};

const ROWS: Row[] = [
  {
    name: "checkout-cta",
    pool: "checkout",
    variants: 4,
    policy: "Thompson Sampling",
    leader: "social-proof",
    reward: "6.42%",
    from: [62.0, 20.0, 12.0, 6.0],
    to: [76.4, 12.1, 8.4, 3.1],
  },
  {
    name: "search-ranking",
    pool: "discovery",
    variants: 6,
    policy: "LinUCB · contextual",
    leader: "relevance-boost",
    reward: "8.04%",
    from: [54.0, 17.0, 11.0, 8.0, 6.0, 4.0],
    to: [61.2, 14.8, 9.1, 6.4, 5.2, 3.3],
  },
  {
    name: "pricing-page",
    pool: "pricing",
    variants: 3,
    policy: "UCB1-Tuned",
    leader: "three-tier",
    reward: "4.18%",
    from: [48.0, 30.0, 22.0],
    to: [52.6, 27.9, 19.5],
  },
  {
    name: "onboarding-flow",
    pool: "activation",
    variants: 5,
    policy: "Thompson Sampling",
    leader: "guided",
    reward: "2.90%",
    from: [34.0, 25.0, 19.0, 13.0, 9.0],
    to: [38.4, 24.1, 17.2, 12.0, 8.3],
  },
  {
    name: "email-subject",
    pool: "lifecycle",
    variants: 2,
    policy: "Epsilon-greedy",
    leader: "benefit",
    reward: "5.11%",
    from: [50.6, 49.4],
    to: [54.0, 46.0],
  },
  {
    name: "app-paywall",
    pool: "monetisation",
    variants: 4,
    policy: "Thompson Sampling",
    leader: "annual-first",
    reward: "3.62%",
    from: [40.0, 28.0, 19.0, 13.0],
    to: [44.8, 26.3, 17.4, 11.5],
  },
  // the tail exists to be eaten by the fade. a list that ends on a border says
  // the console holds seven; one that ramps to nothing says it holds as many
  // as you make.
  {
    name: "push-timing",
    pool: "lifecycle",
    variants: 3,
    policy: "Discounted TS",
    leader: "evening",
    reward: "1.84%",
    from: [44.0, 33.0, 23.0],
    to: [47.1, 31.6, 21.3],
  },
];

// leader takes the accent; the rest cycle the viz palette so a six-variant
// allocation reads as six things rather than one bar with notches
const REST_HUES = [
  color.info,
  color.teal,
  color.purpleBright,
  color.amber,
  color.textDim,
];

const COL = { policy: 232, leader: 200, reward: 92, alloc: 372, gap: 26 };

const Mark: React.FC = () => (
  <svg width={20} height={20} viewBox="0 0 20 20">
    <circle cx={8} cy={10} r={6} fill="none" stroke={color.accent} strokeWidth={2.2} />
    <rect x={13} y={4} width={2.2} height={12} rx={1.1} fill={color.accent} />
  </svg>
);

const RailIcon: React.FC<{ i: number; on: boolean }> = ({ i, on }) => {
  const c = on ? color.textPrimary : color.textFaint;
  return (
    <svg width={17} height={17} viewBox="0 0 17 17" fill="none" stroke={c} strokeWidth={1.5}>
      {i === 0 && (
        <>
          <rect x={1.5} y={1.5} width={6} height={6} rx={1} />
          <rect x={9.5} y={1.5} width={6} height={6} rx={1} />
          <rect x={1.5} y={9.5} width={6} height={6} rx={1} />
          <rect x={9.5} y={9.5} width={6} height={6} rx={1} />
        </>
      )}
      {i === 1 && (
        <>
          <path d="M8.5 1.5 L15 5 L8.5 8.5 L2 5 Z" />
          <path d="M2 8.5 L8.5 12 L15 8.5" />
          <path d="M2 12 L8.5 15.5 L15 12" />
        </>
      )}
      {i === 2 && (
        <>
          <rect x={1.5} y={2.5} width={14} height={3.5} rx={1} />
          <rect x={1.5} y={7.5} width={14} height={3.5} rx={1} />
          <rect x={1.5} y={12.5} width={14} height={2} rx={1} />
        </>
      )}
    </svg>
  );
};

const AllocationBar: React.FC<{ segments: number[] }> = ({ segments }) => (
  <div style={{ display: "flex", width: COL.alloc, height: 6, gap: 2 }}>
    {segments.map((share, i) => (
      <div
        key={i}
        style={{
          flexGrow: share,
          flexBasis: 0,
          height: "100%",
          borderRadius: 2,
          backgroundColor: i === 0 ? color.accent : REST_HUES[(i - 1) % REST_HUES.length],
          opacity: i === 0 ? 1 : 0.5,
        }}
      />
    ))}
  </div>
);

export const ConsoleList: React.FC<SceneProps> = ({ bg = true }) => {
  const frame = useCurrentFrame();

  const winIn = fadeIn(frame, 8, 32);
  const converge = smooth((frame - 130) / 150);

  return (
    <AbsoluteFill style={{ backgroundColor: bg ? color.bg : undefined }}>
      <div
        style={{
          position: "absolute",
          left: WIN.x,
          top: WIN.y,
          width: WIN.w,
          height: WIN.h,
          borderRadius: 16,
          border: `1px solid ${color.borderStrong}`,
          backgroundColor: PAGE_BG,
          overflow: "hidden",
          boxShadow: "0 40px 90px rgba(0,0,0,0.55)",
          opacity: winIn,
          transform: `translateY(${(1 - winIn) * 16}px)`,
        }}
      >
        {/* the three routes the console actually has */}
        <div
          style={{
            position: "absolute",
            left: 0,
            top: 0,
            bottom: 0,
            width: RAIL_W,
            borderRight: `1px solid ${color.borderFaint}`,
            backgroundColor: CHROME_BG,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            paddingTop: 17,
            gap: 6,
          }}
        >
          <div style={{ marginBottom: 12 }}>
            <Mark />
          </div>
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              style={{
                width: 32,
                height: 32,
                borderRadius: 7,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: i === 0 ? "#1B1C20" : "transparent",
              }}
            >
              <RailIcon i={i} on={i === 0} />
            </div>
          ))}
        </div>

        {/* topbar */}
        <div
          style={{
            position: "absolute",
            left: RAIL_W,
            right: 0,
            top: 0,
            height: 54,
            borderBottom: `1px solid ${color.borderFaint}`,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: `0 ${PAD}px`,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
            <span
              style={{
                fontFamily: font.sans,
                fontSize: 17,
                fontWeight: 500,
                letterSpacing: "-0.01em",
                color: color.textPrimary,
              }}
            >
              Experiments
            </span>
            <div style={{ display: "flex", gap: 4 }}>
              {["All", "Live", "Paused"].map((tab, i) => (
                <span
                  key={tab}
                  style={{
                    padding: "4px 10px",
                    borderRadius: 6,
                    backgroundColor: i === 0 ? "#1B1C20" : "transparent",
                    fontFamily: font.sans,
                    fontSize: 14,
                    color: i === 0 ? color.textPrimary : color.textDim,
                  }}
                >
                  {tab}
                </span>
              ))}
            </div>
          </div>
          <span
            style={{
              display: "flex",
              alignItems: "center",
              gap: 7,
              borderRadius: 7,
              backgroundColor: color.accent,
              padding: "7px 13px",
              fontFamily: font.sans,
              fontSize: 14,
              fontWeight: 600,
              color: color.bg,
            }}
          >
            + New experiment
          </span>
        </div>

        {/* column head */}
        <div
          style={{
            position: "absolute",
            left: RAIL_W,
            right: 0,
            top: 54,
            height: 40,
            borderBottom: `1px solid ${color.borderFaint}`,
            display: "flex",
            alignItems: "center",
            gap: COL.gap,
            padding: `0 ${PAD}px`,
          }}
        >
          <span style={{ flex: 1 }}>
            <Label size={11}>Experiment</Label>
          </span>
          <span style={{ width: COL.policy }}>
            <Label size={11}>Policy</Label>
          </span>
          <span style={{ width: COL.leader }}>
            <Label size={11}>Leader</Label>
          </span>
          <span style={{ width: COL.reward, textAlign: "right" }}>
            <Label size={11}>Reward</Label>
          </span>
          <span style={{ width: COL.alloc }}>
            <Label size={11}>Allocation</Label>
          </span>
        </div>

        {/* rows */}
        {ROWS.map((row, i) => {
          const appear = fadeIn(frame, 40 + i * 9, 26);
          const segments = row.from.map((f, k) => f + (row.to[k] - f) * converge);
          // the last row ramps into the window edge
          const tail = i === ROWS.length - 1 ? 0.42 : i === ROWS.length - 2 ? 0.78 : 1;
          return (
            <div
              key={row.name}
              style={{
                position: "absolute",
                left: RAIL_W,
                right: 0,
                top: 94 + i * ROW_H,
                height: ROW_H,
                borderBottom: `1px solid ${color.borderFaint}`,
                display: "flex",
                alignItems: "center",
                gap: COL.gap,
                padding: `0 ${PAD}px`,
                opacity: appear * tail,
                transform: `translateY(${(1 - appear) * 8}px)`,
              }}
            >
              <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 5 }}>
                <span style={{ fontFamily: font.mono, fontSize: 16, color: color.textPrimary }}>
                  {row.name}
                </span>
                <span style={{ fontFamily: font.mono, fontSize: 13, color: color.textFaint }}>
                  {row.pool} · {row.variants} variants
                </span>
              </div>
              <span
                style={{
                  width: COL.policy,
                  fontFamily: font.sans,
                  fontSize: 15,
                  color: color.textDim,
                }}
              >
                {row.policy}
              </span>
              <span
                style={{
                  width: COL.leader,
                  fontFamily: font.mono,
                  fontSize: 15,
                  color: color.textSecondary,
                }}
              >
                {row.leader}
              </span>
              <span
                style={{
                  width: COL.reward,
                  textAlign: "right",
                  fontFamily: font.mono,
                  fontSize: 16,
                  fontVariantNumeric: "tabular-nums",
                  color: color.textPrimary,
                }}
              >
                {row.reward}
              </span>
              <AllocationBar segments={segments} />
            </div>
          );
        })}

        {/* the list runs past the frame */}
        <div
          style={{
            position: "absolute",
            left: RAIL_W,
            right: 0,
            bottom: 0,
            height: 130,
            background: `linear-gradient(to bottom, rgba(12,13,15,0), ${PAGE_BG})`,
            pointerEvents: "none",
          }}
        />
      </div>

      <Caption frame={frame} text="Not one experiment. All of them." in={78} out={214} />
      <Caption frame={frame} text="Every one of them learning right now." in={246} out={null} />
    </AbsoluteFill>
  );
};
