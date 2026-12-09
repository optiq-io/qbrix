import React from "react";
import { color, font } from "../../tokens";

// the object the whole film follows: one checkout page, three treatments of the
// single component under test. same page furniture as the hero film's cards so
// the register stays literal — a real product surface, not a diagram.

export const CARD_W = 372;
export const CARD_H = 446;

const PAGE_BG = "#0C0D0F";
const CHROME_BG = "#101114";
const INK_HEAD = "#3E424B";
const INK_BODY = "#24262B";
const INK_BLOCK = "#17181C";

export type CheckoutVariant = {
  key: string;
  name: string;
  cta: string;
  bg: string;
  fg: string;
  border: string | null;
  h: number;
  r: number;
};

export const VARIANTS: CheckoutVariant[] = [
  {
    key: "A",
    name: "Standard",
    cta: "Complete purchase",
    bg: "transparent",
    fg: color.textSecondary,
    border: color.textSecondary,
    h: 42,
    r: 8,
  },
  {
    key: "B",
    name: "Express",
    cta: "Get it tomorrow",
    bg: color.textPrimary,
    fg: "rgba(8,9,10,0.9)",
    border: null,
    h: 44,
    r: 8,
  },
  {
    key: "C",
    name: "One-click",
    cta: "Buy now · 1-click",
    bg: color.accent,
    fg: "rgba(8,9,10,0.9)",
    border: null,
    h: 46,
    r: 24,
  },
];

const Bar: React.FC<{ w: number | string; h?: number; c?: string }> = ({
  w,
  h = 7,
  c = INK_BODY,
}) => <div style={{ width: w, height: h, borderRadius: 4, backgroundColor: c }} />;

export const CheckoutCard: React.FC<{
  variant: CheckoutVariant;
  heat?: number;
  ctaGlow?: number;
}> = ({ variant: v, heat = 0, ctaGlow = 0 }) => {
  // border and glow ramp continuously with heat. a `heat > 0.5` switch pops a
  // whole frame from grey to lime and reads as a flicker on the winning card.
  const c = [52, 54, 60].map((v, i) => Math.round(v + ([196, 248, 42][i] - v) * heat * 0.72));
  const borderColor = `rgb(${c[0]}, ${c[1]}, ${c[2]})`;

  return (
    <div
      style={{
        width: CARD_W,
        height: CARD_H,
        borderRadius: 14,
        border: `1px solid ${borderColor}`,
        backgroundColor: PAGE_BG,
        overflow: "hidden",
        display: "flex",
        flexDirection: "column",
        boxShadow: `0 30px 70px rgba(0,0,0,0.5), 0 0 ${54 * heat}px rgba(196,248,42,${0.2 * heat})`,
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 10,
          padding: "11px 14px",
          borderBottom: `1px solid ${color.borderFaint}`,
          backgroundColor: CHROME_BG,
        }}
      >
        <div style={{ display: "flex", gap: 5 }}>
          {[0, 1, 2].map((d) => (
            <div
              key={d}
              style={{
                width: 8,
                height: 8,
                borderRadius: 4,
                backgroundColor: color.borderStrong,
              }}
            />
          ))}
        </div>
        <div
          style={{
            flex: 1,
            height: 15,
            borderRadius: 8,
            backgroundColor: INK_BLOCK,
            maxWidth: 180,
          }}
        />
      </div>

      <div
        style={{
          flex: 1,
          padding: 22,
          display: "flex",
          flexDirection: "column",
          gap: 14,
        }}
      >
        {/* line item */}
        <div style={{ display: "flex", gap: 13, alignItems: "center" }}>
          <div
            style={{
              width: 62,
              height: 62,
              borderRadius: 8,
              backgroundColor: INK_BLOCK,
              border: `1px solid ${color.borderFaint}`,
              flexShrink: 0,
            }}
          />
          <div style={{ display: "flex", flexDirection: "column", gap: 8, flex: 1 }}>
            <Bar w="82%" h={11} c={INK_HEAD} />
            <Bar w="48%" h={8} />
          </div>
        </div>

        <div style={{ height: 1, backgroundColor: color.borderFaint }} />

        {/* totals */}
        <div style={{ display: "flex", flexDirection: "column", gap: 9 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <Bar w={72} h={7} />
            <Bar w={44} h={7} />
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
            <span
              style={{
                fontFamily: font.sans,
                fontSize: 13,
                letterSpacing: "0.04em",
                color: color.textFaint,
              }}
            >
              Total
            </span>
            <span
              style={{
                fontFamily: font.mono,
                fontSize: 20,
                fontWeight: 500,
                fontVariantNumeric: "tabular-nums",
                color: color.textSecondary,
              }}
            >
              €149.00
            </span>
          </div>
        </div>

        {/* the component under test */}
        <div
          style={{
            marginTop: "auto",
            display: "flex",
            justifyContent: "center",
            paddingTop: 4,
          }}
        >
          <div
            style={{
              minWidth: 196,
              height: v.h,
              padding: "0 26px",
              borderRadius: v.r,
              backgroundColor: v.bg,
              border: v.border ? `1.5px solid ${v.border}` : undefined,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              transform: `scale(${1 + ctaGlow * 0.04})`,
              boxShadow:
                v.bg === color.accent
                  ? `0 0 ${20 + ctaGlow * 26}px rgba(196,248,42,${0.2 + ctaGlow * 0.3})`
                  : ctaGlow > 0
                    ? `0 0 ${ctaGlow * 22}px rgba(237,238,240,${ctaGlow * 0.18})`
                    : undefined,
            }}
          >
            <span
              style={{
                fontFamily: font.sans,
                fontSize: 15,
                fontWeight: 600,
                letterSpacing: "-0.01em",
                color: v.fg,
                whiteSpace: "nowrap",
              }}
            >
              {v.cta}
            </span>
          </div>
        </div>

        <div style={{ display: "flex", justifyContent: "center", gap: 8 }}>
          {[0, 1, 2].map((c) => (
            <div
              key={c}
              style={{ width: 30, height: 18, borderRadius: 4, backgroundColor: INK_BLOCK }}
            />
          ))}
        </div>
      </div>
    </div>
  );
};
