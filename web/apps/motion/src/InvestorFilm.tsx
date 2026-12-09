import React from "react";
import { AbsoluteFill, interpolate, Sequence, useCurrentFrame } from "remotion";
import { color } from "./tokens";
import { Decisions, DECISIONS_DURATION, DECISIONS_SHORT } from "./scenes/investor/Decisions";
import { TheWait, THE_WAIT_DURATION } from "./scenes/investor/TheWait";
import { Loop, LOOP_DURATION, LOOP_SHORT } from "./scenes/investor/Loop";
import { Session, SESSION_DURATION } from "./scenes/investor/Session";
import {
  LiveTraffic,
  LIVE_TRAFFIC_DURATION,
  LIVE_TRAFFIC_SHORT,
} from "./scenes/investor/LiveTraffic";
import { ContextSplit, CONTEXT_SPLIT_DURATION } from "./scenes/investor/ContextSplit";
import { Engine, ENGINE_DURATION } from "./scenes/investor/Engine";
import { ConsoleList, CONSOLE_LIST_DURATION } from "./scenes/investor/ConsoleList";
import { Integration, INTEGRATION_DURATION } from "./scenes/investor/Integration";
import {
  InvestorClose,
  INVESTOR_CLOSE_DURATION,
  INVESTOR_CLOSE_SHORT,
} from "./scenes/investor/InvestorClose";

// the investor cuts. one argument: a product decision is not a question you
// answer once, it is a loop you run. the film owns the single opaque background
// and every scene renders transparent, so a transition only ever dissolves
// content — the same rule the hero film follows.
//
// the short cut is the same beats at a compressed schedule rather than a
// separate set of scenes: each `compact` scene scales its own timing, so a
// copy or pacing fix lands in both cuts at once.

const XFADE = 36;
// no fade to black. crushing the close card's lime glow toward near-black put
// it in the band where yuv420 chroma subsampling tints the frame — it read as a
// red flicker over the last second. the film ends held on the mark instead.
const TAIL_HOLD = 66;

type Beat = { key: string; node: React.ReactNode; duration: number };

const FULL: Beat[] = [
  { key: "decisions", node: <Decisions bg={false} />, duration: DECISIONS_DURATION },
  { key: "wait", node: <TheWait bg={false} />, duration: THE_WAIT_DURATION },
  { key: "loop", node: <Loop bg={false} />, duration: LOOP_DURATION },
  { key: "session", node: <Session bg={false} />, duration: SESSION_DURATION },
  { key: "live", node: <LiveTraffic bg={false} />, duration: LIVE_TRAFFIC_DURATION },
  { key: "context", node: <ContextSplit bg={false} />, duration: CONTEXT_SPLIT_DURATION },
  { key: "engine", node: <Engine bg={false} />, duration: ENGINE_DURATION },
  { key: "console", node: <ConsoleList bg={false} />, duration: CONSOLE_LIST_DURATION },
  { key: "integration", node: <Integration bg={false} />, duration: INTEGRATION_DURATION },
  { key: "close", node: <InvestorClose bg={false} />, duration: INVESTOR_CLOSE_DURATION },
];

// the 40s cut: premise, the loop, traffic moving, close. no A/B contrast, no
// context turn, no architecture — this one answers "what is it", not "why now".
const SHORT: Beat[] = [
  { key: "decisions", node: <Decisions bg={false} compact />, duration: DECISIONS_SHORT },
  { key: "loop", node: <Loop bg={false} compact />, duration: LOOP_SHORT },
  { key: "live", node: <LiveTraffic bg={false} compact />, duration: LIVE_TRAFFIC_SHORT },
  { key: "close", node: <InvestorClose bg={false} compact />, duration: INVESTOR_CLOSE_SHORT },
];

function startsOf(beats: Beat[]): number[] {
  const out: number[] = [];
  let at = 0;
  for (const b of beats) {
    out.push(at);
    at += b.duration - XFADE;
  }
  return out;
}

function totalOf(beats: Beat[]): number {
  const starts = startsOf(beats);
  return starts[beats.length - 1] + beats[beats.length - 1].duration + TAIL_HOLD;
}

export const INVESTOR_FILM_DURATION = totalOf(FULL);
export const INVESTOR_SHORT_DURATION = totalOf(SHORT);

const ramp = (frame: number, start: number): number =>
  interpolate(frame, [start, start + XFADE], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

const Cut: React.FC<{ beats: Beat[] }> = ({ beats }) => {
  const frame = useCurrentFrame();
  const starts = startsOf(beats);

  return (
    <AbsoluteFill style={{ backgroundColor: color.bg }}>
      {beats.map((b, i) => {
        const start = starts[i];
        const next = i + 1 < beats.length ? starts[i + 1] : null;
        const inO = i === 0 ? 1 : ramp(frame, start);
        const outO = next === null ? 1 : 1 - ramp(frame, next);
        const last = i === beats.length - 1;
        return (
          <Sequence
            key={b.key}
            from={start}
            durationInFrames={b.duration + (last ? TAIL_HOLD : 0)}
          >
            <AbsoluteFill style={{ opacity: inO * outO }}>{b.node}</AbsoluteFill>
          </Sequence>
        );
      })}
    </AbsoluteFill>
  );
};

export const InvestorFilm: React.FC = () => <Cut beats={FULL} />;

export const InvestorShort: React.FC = () => <Cut beats={SHORT} />;
