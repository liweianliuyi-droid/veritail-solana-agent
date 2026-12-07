"use client";

import React from "react";
import { CheckCircle2, Database, ExternalLink, ShieldCheck, Terminal } from "lucide-react";
import type { EvidenceRecord } from "@/lib/evidence";

export function CitationChip({
  evidenceId,
  activeId,
  onSelect,
}: {
  evidenceId: string;
  activeId?: string | null;
  onSelect: (id: string) => void;
}) {
  const isActive = activeId === evidenceId;
  return (
    <button
      type="button"
      onClick={() => onSelect(evidenceId)}
      title="Click to inspect raw verified API response receipt"
      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] font-mono transition cursor-pointer align-baseline ${
        isActive
          ? "bg-emerald-400 text-slate-950 font-semibold shadow-sm shadow-emerald-500/30"
          : "bg-emerald-500/12 text-emerald-300 border border-emerald-500/30 hover:bg-emerald-500/25"
      }`}
    >
      <CheckCircle2 className="w-2.5 h-2.5 shrink-0" />
      {evidenceId}
    </button>
  );
}

export function GroundedNarrative({
  text,
  activeEvidenceId,
  onSelectEvidence,
}: {
  text: string;
  activeEvidenceId?: string | null;
  onSelectEvidence: (id: string) => void;
}) {
  const parts = text.split(/(\[(?:cg_[a-z]+_\d+|sol_l1_\d+|jup_v1_\d+)\])/g);
  return (
    <span>
      {parts.map((part, idx) => {
        const m = part.match(/^\[(cg_[a-z]+_\d+|sol_l1_\d+|jup_v1_\d+)\]$/);
        if (m) {
          return (
            <span key={idx} className="mx-1">
              <CitationChip
                evidenceId={m[1]}
                activeId={activeEvidenceId}
                onSelect={onSelectEvidence}
              />
            </span>
          );
        }
        return <span key={idx}>{part}</span>;
      })}
    </span>
  );
}

export function EvidenceInspector({
  ledger,
  selectedId,
  onSelectId,
  coveragePct = 100,
}: {
  ledger: EvidenceRecord[];
  selectedId: string | null;
  onSelectId: (id: string) => void;
  coveragePct?: number;
}) {
  const active =
    ledger.find((r) => r.id === selectedId) || ledger[0] || null;

  return (
    <aside className="rounded-2xl border border-slate-800/90 bg-[#0a0f1a] flex flex-col overflow-hidden">
      <div className="p-4 border-b border-slate-800/90 bg-[#0d1422] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-emerald-400" />
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-100">
              Evidence Ledger
            </h3>
            <p className="text-[11px] text-slate-400">
              Cryptographic / Raw JSON API Receipts
            </p>
          </div>
        </div>
        <span className="px-2 py-0.5 rounded-full text-[11px] font-mono bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
          {coveragePct}% Grounded
        </span>
      </div>

      {/* Receipt selector pills */}
      <div className="p-3 border-b border-slate-800/80 flex flex-wrap gap-1.5 bg-[#080c15]">
        {ledger.length === 0 ? (
          <span className="text-xs text-slate-500 font-mono">
            Awaiting agent execution...
          </span>
        ) : (
          ledger.map((rec) => {
            const isSelected = active?.id === rec.id;
            return (
              <button
                key={rec.id}
                type="button"
                onClick={() => onSelectId(rec.id)}
                className={`px-2 py-1 rounded-md text-[11px] font-mono transition cursor-pointer flex items-center gap-1.5 ${
                  isSelected
                    ? "bg-emerald-500/20 text-emerald-200 border border-emerald-400/50"
                    : "bg-slate-900/90 text-slate-400 border border-slate-800 hover:border-slate-700 hover:text-slate-200"
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    rec.provider.startsWith("coingecko")
                      ? "bg-lime-400"
                      : rec.provider === "solana-rpc"
                        ? "bg-cyan-400"
                        : "bg-amber-400"
                  }`}
                />
                {rec.id}
              </button>
            );
          })
        )}
      </div>

      {active && (
        <div className="p-4 space-y-3.5 text-xs">
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-slate-800 text-cyan-300">
                {active.tierLabel}
              </span>
              <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                HTTP {active.status} · {active.latencyMs}ms
              </span>
            </div>
            <div className="font-mono text-xs text-slate-100 break-all pt-1">
              {active.endpoint}
            </div>
            {active.slot && (
              <div className="font-mono text-[11px] text-cyan-400">
                Solana Mainnet Slot #{active.slot.toLocaleString()}
              </div>
            )}
            <a
              href={active.sanitizedUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-[11px] font-mono text-slate-400 hover:text-emerald-300 truncate max-w-full"
            >
              <ExternalLink className="w-3 h-3 shrink-0" />
              <span className="truncate">{active.sanitizedUrl}</span>
            </a>
          </div>

          {active.fields.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400 flex items-center gap-1">
                <Database className="w-3 h-3 text-emerald-400" />
                Verified Bound Pointers
              </div>
              <div className="rounded-lg border border-slate-800/90 bg-[#060911] divide-y divide-slate-800/70">
                {active.fields.map((f, i) => (
                  <div key={i} className="px-2.5 py-1.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[11px] text-slate-300 truncate">{f.label}</div>
                      <div className="text-[10px] font-mono text-slate-500 truncate">{f.path}</div>
                    </div>
                    <span className="font-mono text-[11px] text-emerald-300 shrink-0 tabular-nums max-w-[170px] truncate">
                      {typeof f.value === "string" && /^\d+\.\d{7,}$/.test(f.value)
                        ? Number(f.value).toFixed(4)
                        : String(f.value ?? "null")}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400 flex items-center gap-1">
              <Terminal className="w-3 h-3 text-cyan-400" />
              Raw HTTP Payload Receipt ({new Date(active.timestamp).toLocaleTimeString()})
            </div>
            <pre className="p-2.5 rounded-lg border border-slate-800 bg-[#05070d] text-[10.5px] leading-relaxed font-mono text-slate-300 overflow-x-auto max-h-64 overflow-y-auto">
              {active.rawSnippet}
            </pre>
          </div>
        </div>
      )}
    </aside>
  );
}
