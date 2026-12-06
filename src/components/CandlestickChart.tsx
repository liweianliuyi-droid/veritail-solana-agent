"use client";

import React, { useState } from "react";
import type { OhlcvCandle } from "@/lib/coingecko";

interface CandlestickChartProps {
  candles: OhlcvCandle[];
  symbol: string;
  timeframeLabel?: string;
  evidenceId?: string;
  onSelectEvidence?: (id: string) => void;
}

function formatPrice(p: number): string {
  if (!Number.isFinite(p) || p === 0) return "$0.00";
  if (p >= 100) return `$${p.toFixed(2)}`;
  if (p >= 1) return `$${p.toFixed(4)}`;
  if (p >= 0.01) return `$${p.toFixed(5)}`;
  return `$${p.toPrecision(4)}`;
}

function formatVol(v: number): string {
  if (v >= 1_000_000) return `$${(v / 1_000_000).toFixed(2)}M`;
  if (v >= 1_000) return `$${(v / 1_000).toFixed(1)}K`;
  return `$${v.toFixed(0)}`;
}

export function CandlestickChart({
  candles,
  symbol,
  timeframeLabel = "1H OHLCV",
  evidenceId,
  onSelectEvidence,
}: CandlestickChartProps) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  if (!candles || candles.length < 2) {
    return (
      <div className="h-56 flex items-center justify-center rounded-xl border border-slate-800/80 bg-[#090e18] text-xs font-mono text-slate-500">
        No OHLCV candle series returned for this pool yet.
      </div>
    );
  }

  const width = 720;
  const height = 220;
  const padTop = 16;
  const padBottom = 46;
  const padLeft = 10;
  const padRight = 68;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  let minLow = Infinity;
  let maxHigh = -Infinity;
  let maxVol = 0;

  for (const c of candles) {
    if (c.low < minLow) minLow = c.low;
    if (c.high > maxHigh) maxHigh = c.high;
    if (c.volume > maxVol) maxVol = c.volume;
  }

  const priceSpan = maxHigh - minLow || maxHigh * 0.05 || 1e-9;
  const yPrice = (p: number) =>
    padTop + plotH - ((p - minLow) / priceSpan) * plotH;

  const stepX = plotW / candles.length;
  const bodyW = Math.max(3, Math.min(11, stepX * 0.66));

  const activeCandle =
    hoverIdx !== null && candles[hoverIdx]
      ? candles[hoverIdx]
      : candles[candles.length - 1];

  const firstCandle = candles[0];
  const lastCandle = candles[candles.length - 1];
  const pctChange =
    firstCandle.open > 0
      ? ((lastCandle.close - firstCandle.open) / firstCandle.open) * 100
      : 0;

  return (
    <div className="rounded-xl border border-slate-800/90 bg-[#090e18] p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
        <div className="flex items-center gap-2.5">
          <span className="text-xs font-semibold tracking-wider uppercase text-slate-200">
            {symbol} · {timeframeLabel}
          </span>
          <span
            className={`text-xs font-mono px-1.5 py-0.5 rounded ${
              pctChange >= 0
                ? "bg-emerald-500/15 text-emerald-400"
                : "bg-rose-500/15 text-rose-400"
            }`}
          >
            {pctChange >= 0 ? "+" : ""}
            {pctChange.toFixed(2)}%
          </span>
          {evidenceId && onSelectEvidence && (
            <button
              type="button"
              onClick={() => onSelectEvidence(evidenceId)}
              className="text-[11px] font-mono px-1.5 py-0.5 rounded border border-emerald-500/30 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20 transition cursor-pointer"
            >
              [{evidenceId}]
            </button>
          )}
        </div>

        <div className="flex items-center gap-3 text-[11px] font-mono text-slate-400 tabular-nums">
          <span>
            O <strong className="text-slate-200">{formatPrice(activeCandle.open)}</strong>
          </span>
          <span>
            H <strong className="text-emerald-400">{formatPrice(activeCandle.high)}</strong>
          </span>
          <span>
            L <strong className="text-rose-400">{formatPrice(activeCandle.low)}</strong>
          </span>
          <span>
            C <strong className="text-slate-100">{formatPrice(activeCandle.close)}</strong>
          </span>
          <span>
            Vol <strong className="text-cyan-300">{formatVol(activeCandle.volume)}</strong>
          </span>
        </div>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-52 select-none overflow-visible"
        onMouseLeave={() => setHoverIdx(null)}
      >
        {/* Horizontal price gridlines */}
        {[0, 0.25, 0.5, 0.75, 1].map((ratio, idx) => {
          const y = padTop + plotH * ratio;
          const val = maxHigh - priceSpan * ratio;
          return (
            <g key={idx}>
              <line
                x1={padLeft}
                y1={y}
                x2={width - padRight}
                y2={y}
                stroke="#162032"
                strokeDasharray="3 3"
              />
              <text
                x={width - padRight + 6}
                y={y + 3}
                fill="#64748b"
                fontSize="10"
                fontFamily="monospace"
              >
                {formatPrice(val)}
              </text>
            </g>
          );
        })}

        {/* Volume bars along bottom */}
        {candles.map((c, i) => {
          const cx = padLeft + i * stepX + stepX / 2;
          const volH = maxVol > 0 ? (c.volume / maxVol) * 28 : 0;
          const isUp = c.close >= c.open;
          return (
            <rect
              key={`v-${c.timestamp}-${i}`}
              x={cx - bodyW / 2}
              y={height - 14 - volH}
              width={bodyW}
              height={Math.max(1, volH)}
              fill={isUp ? "rgba(16, 185, 129, 0.24)" : "rgba(244, 63, 94, 0.24)"}
            />
          );
        })}

        {/* Candlesticks */}
        {candles.map((c, i) => {
          const cx = padLeft + i * stepX + stepX / 2;
          const isUp = c.close >= c.open;
          const color = isUp ? "#10b981" : "#f43f5e";
          const yHigh = yPrice(c.high);
          const yLow = yPrice(c.low);
          const yOpen = yPrice(c.open);
          const yClose = yPrice(c.close);
          const rectTop = Math.min(yOpen, yClose);
          const rectH = Math.max(1.5, Math.abs(yClose - yOpen));

          return (
            <g key={`c-${c.timestamp}-${i}`}>
              {hoverIdx === i && (
                <line
                  x1={cx}
                  y1={padTop}
                  x2={cx}
                  y2={height - 14}
                  stroke="#38bdf8"
                  strokeOpacity={0.45}
                  strokeDasharray="2 2"
                />
              )}
              <line
                x1={cx}
                y1={yHigh}
                x2={cx}
                y2={yLow}
                stroke={color}
                strokeWidth={1.2}
              />
              <rect
                x={cx - bodyW / 2}
                y={rectTop}
                width={bodyW}
                height={rectH}
                fill={color}
                rx={0.8}
              />
              {/* Invisible hover hit target */}
              <rect
                x={padLeft + i * stepX}
                y={0}
                width={stepX}
                height={height}
                fill="transparent"
                onMouseEnter={() => setHoverIdx(i)}
              />
            </g>
          );
        })}

        {/* Timestamps */}
        {[0, Math.floor(candles.length / 2), candles.length - 1].map((idx) => {
          const c = candles[idx];
          if (!c) return null;
          const cx = padLeft + idx * stepX + stepX / 2;
          const dt = new Date(c.timestamp * 1000);
          const label = `${String(dt.getUTCHours()).padStart(2, "0")}:${String(
            dt.getUTCMinutes()
          ).padStart(2, "0")} UTC`;
          return (
            <text
              key={`t-${idx}`}
              x={cx}
              y={height - 2}
              textAnchor={idx === 0 ? "start" : idx === candles.length - 1 ? "end" : "middle"}
              fill="#64748b"
              fontSize="9.5"
              fontFamily="monospace"
            >
              {label}
            </text>
          );
        })}
      </svg>
    </div>
  );
}
