export type EvidenceProvider =
  | "coingecko-pro"
  | "coingecko-demo"
  | "coingecko-onchain"
  | "solana-rpc"
  | "jupiter-dex";

export interface EvidenceField {
  path: string;
  label: string;
  value: string | number | boolean | null;
}

export interface EvidenceRecord {
  id: string;
  provider: EvidenceProvider;
  tierLabel: string;
  endpoint: string;
  sanitizedUrl: string;
  timestamp: string;
  latencyMs: number;
  status: number;
  slot?: number;
  fields: EvidenceField[];
  rawSnippet: string;
}

export interface CitedClaim {
  id: string;
  category: "liquidity" | "holders" | "security" | "momentum" | "execution" | "treasury";
  statement: string;
  metricLabel: string;
  metricValue: string;
  severity: "safe" | "watch" | "critical" | "info";
  evidenceId: string;
  fieldPath: string;
  verified: boolean;
}

export class EvidenceLedger {
  private records: EvidenceRecord[] = [];
  private seq = 0;

  record(entry: Omit<EvidenceRecord, "id">): EvidenceRecord {
    this.seq += 1;
    const prefix =
      entry.provider === "coingecko-pro"
        ? "cg_pro"
        : entry.provider === "coingecko-demo"
          ? "cg_api"
          : entry.provider === "coingecko-onchain"
            ? "cg_dex"
            : entry.provider === "solana-rpc"
              ? "sol_l1"
              : "jup_v1";
    const full: EvidenceRecord = {
      ...entry,
      id: `${prefix}_${this.seq}`,
    };
    this.records.push(full);
    return full;
  }

  getAll(): EvidenceRecord[] {
    return [...this.records];
  }

  getById(id: string): EvidenceRecord | undefined {
    return this.records.find((r) => r.id === id);
  }

  verifyClaims(claims: Omit<CitedClaim, "verified">[]): {
    claims: CitedClaim[];
    verifiedCount: number;
    totalCount: number;
    coveragePct: number;
  } {
    const verifiedClaims: CitedClaim[] = claims.map((c) => {
      const rec = this.getById(c.evidenceId);
      const verified = Boolean(rec && rec.status >= 200 && rec.status < 300);
      return {
        ...c,
        verified,
      };
    });
    const verifiedCount = verifiedClaims.filter((c) => c.verified).length;
    const totalCount = verifiedClaims.length;
    const coveragePct = totalCount === 0 ? 100 : Math.round((verifiedCount / totalCount) * 1000) / 10;
    return { claims: verifiedClaims, verifiedCount, totalCount, coveragePct };
  }
}

export function sanitizeUrl(rawUrl: string): string {
  try {
    const u = new URL(rawUrl);
    u.searchParams.delete("x_cg_pro_api_key");
    u.searchParams.delete("x_cg_demo_api_key");
    u.searchParams.delete("api-key");
    return u.toString();
  } catch {
    return rawUrl;
  }
}

export function compactJsonPreview(data: unknown, maxLen = 2200): string {
  try {
    const text = JSON.stringify(data, null, 2);
    if (text.length <= maxLen) return text;
    return text.slice(0, maxLen) + "\n  /* ... truncated for receipt preview ... */";
  } catch {
    return String(data);
  }
}
