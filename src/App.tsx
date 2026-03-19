import { useState, useEffect } from "react";

/* ───────── JSONBin config ───────── */
const JSONBIN_API_KEY = "$2a$10$M6W9ulyMKcxTdIcDcjhuVOm12ccNO2UeYG9e581pkl4mA3aX5Dvu.";
const SUBMISSIONS_BIN = "69ae1210ae596e708f6e5f1e";
const VOTES_BIN = "69ae121e43b1c97be9c29727";
const COMMITTEE_VOTES_BIN = "69bc8aa5c3097a1dd53f46ce";
const DELIBERATION_STORAGE_KEY = "unity_committee_deliberation";
const FINAL_DECISION_STORAGE_KEY = "unity_final_decision";
const REVEAL_PASSWORD = "Fernando";

interface Submission {
  proposedName: string;
  fullName: string;
  department: string;
  rationale: string;
  unification: string;
  realWorldTest: string;
  culturalSignificance: string;
  tagline: string;
  submittedAt: string;
}

interface Vote {
  voterName: string;
  pick1: string;
  pick2: string;
  comment: string;
  votedAt: string;
}

interface IndividualSubmission {
  submitter: string;
  department: string;
  rationale: string;
  unification: string;
  realWorldTest: string;
  culturalSignificance: string;
  tagline: string;
  submittedAt: string;
}

interface RankedName {
  name: string;
  submissions: IndividualSubmission[];
  firstPickVotes: number;
  secondPickVotes: number;
  totalPoints: number;
  voters: { name: string; rank: number; comment: string }[];
}

interface CommitteeVote {
  memberName: string;
  pick1: string;
  pick2: string;
  notes: string;
  votedAt: string;
}

/* ── normalize name for grouping ── */
function normalizeForGrouping(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[''"""\-]/g, "")
    .replace(/\s+/g, " ")
    .replace(/\b(the|team|services?|department|dept|group|unit)\b/g, "")
    .replace(/s\b/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

async function fetchBin(binId: string) {
  let res = await fetch(`https://api.jsonbin.io/v3/b/${binId}/latest`);
  if (!res.ok) {
    res = await fetch(`https://api.jsonbin.io/v3/b/${binId}/latest`, {
      headers: { "X-Access-Key": JSONBIN_API_KEY },
    });
  }
  if (!res.ok) throw new Error(`Failed to load: ${res.status}`);
  const data = await res.json();
  return Array.isArray(data.record) ? data.record : [];
}

function buildRankings(submissions: Submission[], votes: Vote[]): RankedName[] {
  const nameMap = new Map<string, RankedName>();
  const voteKeyMap = new Map<string, string>();

  for (const s of submissions) {
    if (!s.proposedName || ("_init" in s)) continue;
    const key = normalizeForGrouping(s.proposedName);
    const sub: IndividualSubmission = {
      submitter: s.fullName || "Anonymous",
      department: s.department || "",
      rationale: s.rationale || "",
      unification: s.unification || "",
      realWorldTest: s.realWorldTest || "",
      culturalSignificance: s.culturalSignificance || "",
      tagline: s.tagline || "",
      submittedAt: s.submittedAt || "",
    };
    if (nameMap.has(key)) {
      nameMap.get(key)!.submissions.push(sub);
    } else {
      nameMap.set(key, {
        name: s.proposedName,
        submissions: [sub],
        firstPickVotes: 0,
        secondPickVotes: 0,
        totalPoints: 0,
        voters: [],
      });
    }
    voteKeyMap.set(s.proposedName.trim().toLowerCase(), key);
  }

  for (const v of votes) {
    if ("_init" in v) continue;
    const p1raw = v.pick1?.trim().toLowerCase();
    const p2raw = v.pick2?.trim().toLowerCase();
    const p1key = p1raw ? (voteKeyMap.get(p1raw) ?? normalizeForGrouping(v.pick1)) : "";
    const p2key = p2raw ? (voteKeyMap.get(p2raw) ?? normalizeForGrouping(v.pick2)) : "";
    if (p1key && nameMap.has(p1key)) {
      const entry = nameMap.get(p1key)!;
      entry.firstPickVotes++;
      entry.totalPoints += 2;
      entry.voters.push({ name: v.voterName, rank: 1, comment: v.comment || "" });
    }
    if (p2key && nameMap.has(p2key)) {
      const entry = nameMap.get(p2key)!;
      entry.secondPickVotes++;
      entry.totalPoints += 1;
      entry.voters.push({ name: v.voterName, rank: 2, comment: v.comment || "" });
    }
  }

  return Array.from(nameMap.values()).sort((a, b) => {
    if (b.totalPoints !== a.totalPoints) return b.totalPoints - a.totalPoints;
    if (b.firstPickVotes !== a.firstPickVotes) return b.firstPickVotes - a.firstPickVotes;
    return a.name.localeCompare(b.name);
  });
}

function buildCommitteeResults(votes: CommitteeVote[]) {
  const tally = new Map<string, { first: number; second: number; total: number; voters: { name: string; rank: number; notes: string }[] }>();
  for (const v of votes) {
    if (v.pick1) {
      if (!tally.has(v.pick1)) tally.set(v.pick1, { first: 0, second: 0, total: 0, voters: [] });
      const e = tally.get(v.pick1)!;
      e.first++;
      e.total += 2;
      e.voters.push({ name: v.memberName, rank: 1, notes: v.notes });
    }
    if (v.pick2) {
      if (!tally.has(v.pick2)) tally.set(v.pick2, { first: 0, second: 0, total: 0, voters: [] });
      const e = tally.get(v.pick2)!;
      e.second++;
      e.total += 1;
      e.voters.push({ name: v.memberName, rank: 2, notes: v.notes });
    }
  }
  return Array.from(tally.entries())
    .map(([name, data]) => ({ name, ...data }))
    .sort((a, b) => b.total - a.total || b.first - a.first);
}

async function loadCommitteeVotes(): Promise<CommitteeVote[]> {
  try {
    const res = await fetch(`https://api.jsonbin.io/v3/b/${COMMITTEE_VOTES_BIN}/latest`, {
      headers: { "X-Access-Key": JSONBIN_API_KEY },
    });
    if (!res.ok) return [];
    const data = await res.json();
    const arr = Array.isArray(data.record) ? data.record : [];
    return arr.filter((v: any) => !("_init" in v));
  } catch { return []; }
}
async function saveCommitteeVotes(votes: CommitteeVote[]) {
  try {
    await fetch(`https://api.jsonbin.io/v3/b/${COMMITTEE_VOTES_BIN}`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        "X-Access-Key": JSONBIN_API_KEY,
      },
      body: JSON.stringify(votes.length > 0 ? votes : [{ _init: true }]),
    });
  } catch {}
}

const FONT = '-apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", "Helvetica Neue", Helvetica, Arial, sans-serif';

const C = {
  bg: "linear-gradient(180deg, #fdf6f0 0%, #fef0e8 20%, #fce8e4 40%, #f3e8f4 60%, #e8f0e8 80%, #fdf6f0 100%)",
  nav: "rgba(255,255,255,0.82)",
  navBorder: "rgba(180,120,100,0.15)",
  card: "rgba(255,255,255,0.7)",
  cardBorder: "rgba(210,160,140,0.2)",
  cardHigh: "rgba(255,255,255,0.85)",
  cardHighBorder: "rgba(210,120,100,0.3)",
  accent: "#8b3a4a",
  accentLight: "#c76a7a",
  accentBg: "rgba(139,58,74,0.08)",
  accentBorder: "rgba(139,58,74,0.2)",
  coral: "#d4726a",
  peach: "#e8976e",
  gold: "#c49a4e",
  mint: "#6ba08a",
  lavender: "#9a7bb5",
  rose: "#c77a8a",
  textPrimary: "#3d2a2a",
  textSecondary: "#6b5050",
  textMuted: "#9a7a7a",
  textLight: "#b89a9a",
  inputBg: "rgba(255,255,255,0.6)",
  inputBorder: "rgba(180,120,100,0.2)",
  inputFocus: "#c76a7a",
  bar1: "linear-gradient(90deg, #d4726a, #e8976e)",
  bar2: "linear-gradient(90deg, #9a7bb5, #c77a8a)",
  barBg: "rgba(180,120,100,0.12)",
  tagBg1: "rgba(212,114,106,0.15)",
  tagColor1: "#b05050",
  tagBg2: "rgba(154,123,181,0.15)",
  tagColor2: "#7a5a9a",
  footerBg: "rgba(255,255,255,0.4)",
  footerBorder: "rgba(180,120,100,0.1)",
  selection: "rgba(200,120,140,0.1)",
  selectionBorder: "rgba(200,120,140,0.35)",
  success: "#4a9a6a",
  successBg: "rgba(74,154,106,0.08)",
  successBorder: "rgba(74,154,106,0.25)",
  green: "#2d8a4e",
  greenBg: "rgba(45,138,78,0.1)",
  greenBorder: "rgba(45,138,78,0.3)",
  greenLight: "#3aaf62",
};

type Tab = "proposals" | "teamvote" | "committeevote" | "results" | "reveal";

export default function App() {
  const [rankings, setRankings] = useState<RankedName[]>([]);
  const [totalVoters, setTotalVoters] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<Tab>("committeevote");
  const [expandedCards, setExpandedCards] = useState<Record<string, boolean>>({});
  const [expandedProposals, setExpandedProposals] = useState<Record<string, boolean>>({});

  /* Committee voting state */
  const [committeeVotes, setCommitteeVotes] = useState<CommitteeVote[]>([]);
  const [memberName, setMemberName] = useState("");
  const [committeePick1, setCommitteePick1] = useState("");
  const [committeePick2, setCommitteePick2] = useState("");
  const [committeeVoteNotes, setCommitteeVoteNotes] = useState("");
  const [voteSubmitted, setVoteSubmitted] = useState(false);
  const [voteError, setVoteError] = useState("");

  /* Deliberation state */
  const [deliberationNotes, setDeliberationNotes] = useState(() => {
    try { return localStorage.getItem(DELIBERATION_STORAGE_KEY) || ""; } catch { return ""; }
  });
  const [finalDecision, setFinalDecision] = useState(() => {
    try { return localStorage.getItem(FINAL_DECISION_STORAGE_KEY) || ""; } catch { return ""; }
  });
  const [decisionLocked, setDecisionLocked] = useState(false);

  /* Reveal state */
  const [revealPassword, setRevealPassword] = useState("");
  const [revealUnlocked, setRevealUnlocked] = useState(false);
  const [revealError, setRevealError] = useState("");

  useEffect(() => {
    Promise.all([fetchBin(SUBMISSIONS_BIN), fetchBin(VOTES_BIN), loadCommitteeVotes()])
      .then(([subs, votes, cVotes]) => {
        const ranked = buildRankings(subs as Submission[], votes as Vote[]);
        setRankings(ranked);
        const uniqueVoters = new Set((votes as Vote[]).filter((v: any) => !("_init" in v)).map((v: Vote) => v.voterName));
        setTotalVoters(uniqueVoters.size);
        setCommitteeVotes(cVotes);
        setLoading(false);
      })
      .catch((err) => { setError(err.message); setLoading(false); });
  }, []);

  const toggleCard = (name: string) => setExpandedCards(prev => ({ ...prev, [name]: !prev[name] }));
  const maxPoints = rankings.length > 0 ? rankings[0].totalPoints : 1;

  const [voteSaving, setVoteSaving] = useState(false);

  const handleCommitteeVote = async () => {
    if (!memberName.trim()) { setVoteError("Please enter your name."); return; }
    if (!committeePick1) { setVoteError("Please select your 1st choice."); return; }
    if (!committeePick2) { setVoteError("Please select your 2nd choice."); return; }
    if (committeePick1 === committeePick2) { setVoteError("Your 1st and 2nd choices must be different."); return; }

    /* Re-fetch latest votes to check for duplicates (someone else may have voted) */
    setVoteSaving(true);
    setVoteError("");
    try {
      const latestVotes = await loadCommitteeVotes();
      const existing = latestVotes.find(v => v.memberName.trim().toLowerCase() === memberName.trim().toLowerCase());
      if (existing) { setVoteError(`${memberName} has already voted. Each committee member may vote once.`); setVoteSaving(false); return; }

      const newVote: CommitteeVote = {
        memberName: memberName.trim(),
        pick1: committeePick1,
        pick2: committeePick2,
        notes: committeeVoteNotes.trim(),
        votedAt: new Date().toISOString(),
      };
      const updated = [...latestVotes, newVote];
      await saveCommitteeVotes(updated);
      setCommitteeVotes(updated);
      setVoteSubmitted(true);
    } catch {
      setVoteError("Failed to save vote. Please check your connection and try again.");
    }
    setVoteSaving(false);
  };

  const resetVoteForm = () => {
    setMemberName(""); setCommitteePick1(""); setCommitteePick2("");
    setCommitteeVoteNotes(""); setVoteSubmitted(false); setVoteError("");
  };

  const saveDeliberation = (notes: string) => {
    setDeliberationNotes(notes);
    try { localStorage.setItem(DELIBERATION_STORAGE_KEY, notes); } catch {}
  };

  const lockFinalDecision = (name: string) => {
    setFinalDecision(name);
    setDecisionLocked(true);
    try { localStorage.setItem(FINAL_DECISION_STORAGE_KEY, name); } catch {}
  };

  const handleReveal = () => {
    if (revealPassword === REVEAL_PASSWORD) {
      setRevealUnlocked(true);
      setRevealError("");
    } else {
      setRevealError("Incorrect password. Please try again.");
    }
  };

  const committeeResults = buildCommitteeResults(committeeVotes);
  const maxCommitteePoints = committeeResults.length > 0 ? committeeResults[0].total : 1;

  if (loading) {
    return (
      <div style={{ fontFamily: FONT, minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", background: C.bg }}>
        <div style={{ textAlign: "center" }}>
          <svg width="40" height="40" viewBox="0 0 24 24" style={{ animation: "spin 1s linear infinite", marginBottom: 16 }}>
            <circle cx="12" cy="12" r="10" stroke={C.coral} strokeWidth="3" fill="none" strokeDasharray="31.4 31.4" strokeLinecap="round" />
          </svg>
          <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
          <p style={{ color: C.accent, fontWeight: 600, fontSize: 16 }}>Loading data...</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div style={{ fontFamily: FONT, minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", background: C.bg, padding: 24 }}>
        <div style={{ textAlign: "center", maxWidth: 400 }}>
          <p style={{ color: C.coral, fontWeight: 700, fontSize: 18, marginBottom: 8 }}>Error loading data</p>
          <p style={{ color: C.textSecondary, fontSize: 14 }}>{error}</p>
          <button onClick={() => window.location.reload()} style={{ marginTop: 20, padding: "10px 24px", borderRadius: 100, background: C.accent, color: "white", border: "none", fontWeight: 600, cursor: "pointer" }}>Retry</button>
        </div>
      </div>
    );
  }

  const tabConfig: { id: Tab; label: string; step: string; isAction?: boolean; isReveal?: boolean }[] = [
    { id: "proposals", label: "Submission Proposals", step: "Step 1" },
    { id: "teamvote", label: "Team Vote Ranking", step: "Step 2" },
    { id: "committeevote", label: "Committee Cast Your Vote", step: "Step 3", isAction: true },
    { id: "results", label: "Committee Results", step: "Step 4" },
    { id: "reveal", label: "The Reveal", step: "", isReveal: true },
  ];

  return (
    <div style={{ fontFamily: FONT, minHeight: "100vh", background: C.bg, color: C.textPrimary }}>
      {/* nav */}
      <nav style={{ position: "sticky", top: 0, zIndex: 50, background: C.nav, backdropFilter: "blur(24px)", borderBottom: `1px solid ${C.navBorder}` }}>
        <div style={{ maxWidth: 1000, margin: "0 auto", padding: "0 24px", height: 52, display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <div style={{ width: 8, height: 8, borderRadius: "50%", background: C.accent, boxShadow: `0 0 8px ${C.accentLight}` }} />
            <span style={{ fontSize: 11, fontWeight: 700, color: C.accent, letterSpacing: 1.5, textTransform: "uppercase" }}>Unity Committee</span>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            {committeeVotes.length > 0 && (
              <span style={{ fontSize: 11, fontWeight: 600, color: C.mint, background: C.successBg, padding: "3px 10px", borderRadius: 100 }}>
                {committeeVotes.length} committee vote{committeeVotes.length !== 1 ? "s" : ""}
              </span>
            )}
            <span style={{ fontSize: 11, color: C.textLight, fontWeight: 500 }}>Confidential</span>
          </div>
        </div>
      </nav>

      {/* hero */}
      <header style={{ paddingTop: 48, paddingBottom: 24, textAlign: "center", padding: "48px 24px 24px" }}>
        <div style={{ display: "inline-block", fontSize: 10, fontWeight: 700, background: C.accentBg, color: C.accent, padding: "5px 14px", borderRadius: 100, marginBottom: 16, letterSpacing: 2, textTransform: "uppercase", border: `1px solid ${C.accentBorder}` }}>
          Decision Portal
        </div>
        <h1 style={{ fontSize: "clamp(26px, 5vw, 38px)", fontWeight: 800, color: C.textPrimary, letterSpacing: -1, marginBottom: 10, lineHeight: 1.1 }}>
          Language Services Naming Decision
        </h1>
        <p style={{ color: C.textSecondary, fontSize: 14, maxWidth: 520, margin: "0 auto", lineHeight: 1.6 }}>
          {rankings.length} names submitted · {totalVoters} team members voted · {committeeVotes.length} committee votes cast
        </p>
      </header>

      {/* tabs */}
      <div style={{ maxWidth: 1000, margin: "0 auto", padding: "0 16px", marginBottom: 28 }}>
        <div style={{ display: "flex", gap: 3, background: C.card, borderRadius: 14, padding: 4, border: `1px solid ${C.cardBorder}`, overflowX: "auto" }}>
          {tabConfig.map((t) => {
            const isActive = tab === t.id;
            const isGreen = t.isAction;
            const isReveal = t.isReveal;
            return (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                style={{
                  flex: 1, padding: "10px 8px", borderRadius: 10, border: "none", cursor: "pointer",
                  fontSize: 11, fontWeight: 700, whiteSpace: "nowrap", lineHeight: 1.3, textAlign: "center",
                  background: isActive
                    ? isGreen ? C.greenBg : isReveal ? C.accentBg : C.accentBg
                    : "transparent",
                  color: isActive
                    ? isGreen ? C.green : isReveal ? C.accent : C.accent
                    : isGreen ? C.green : C.textMuted,
                  border: isActive && isGreen ? `2px solid ${C.greenBorder}` : isActive ? "none" : "none",
                  transition: "all 0.2s",
                  position: "relative",
                }}
              >
                {t.step && <div style={{ fontSize: 9, fontWeight: 800, letterSpacing: 1.5, textTransform: "uppercase", marginBottom: 2, color: isGreen ? C.greenLight : "inherit", opacity: isActive ? 1 : 0.6 }}>{t.step}</div>}
                {isReveal && <div style={{ fontSize: 9, fontWeight: 800, letterSpacing: 1.5, textTransform: "uppercase", marginBottom: 2, opacity: isActive ? 1 : 0.6 }}>FINAL</div>}
                <div>{t.label}</div>
                {isGreen && !isActive && (
                  <div style={{ position: "absolute", top: 4, right: 4, width: 8, height: 8, borderRadius: "50%", background: C.green, animation: "pulse 2s infinite" }} />
                )}
              </button>
            );
          })}
        </div>
        <style>{`@keyframes pulse { 0%, 100% { opacity: 1; transform: scale(1); } 50% { opacity: 0.5; transform: scale(1.3); } }`}</style>
      </div>

      <main style={{ maxWidth: 1000, margin: "0 auto", padding: "0 24px", paddingBottom: 80 }}>

        {/* ═══ STEP 1: SUBMISSION PROPOSALS (collapsed / drill-down) ═══ */}
        {tab === "proposals" && (
          <div>
            <div style={{ background: C.accentBg, border: `1px solid ${C.accentBorder}`, borderRadius: 14, padding: "14px 20px", marginBottom: 20 }}>
              <p style={{ fontSize: 13, color: C.accent, fontWeight: 600, marginBottom: 2 }}>Step 1: Review All Submissions</p>
              <p style={{ fontSize: 12, color: C.textSecondary, lineHeight: 1.6 }}>Click on any name to see the full proposal details including rationale, how it unifies, and cultural significance.</p>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {rankings.map((r, idx) => {
                const isOpen = expandedProposals[r.name];
                const tagline = r.submissions.find(s => s.tagline)?.tagline;
                return (
                  <div key={r.name} style={{ background: isOpen ? C.cardHigh : C.card, border: `1px solid ${isOpen ? C.cardHighBorder : C.cardBorder}`, borderRadius: 14, overflow: "hidden", backdropFilter: "blur(8px)", transition: "all 0.2s" }}>
                    {/* Clickable header */}
                    <button
                      onClick={() => setExpandedProposals(prev => ({ ...prev, [r.name]: !prev[r.name] }))}
                      style={{ width: "100%", display: "flex", alignItems: "center", gap: 12, padding: "14px 18px", background: "none", border: "none", cursor: "pointer", textAlign: "left" as const }}
                    >
                      <div style={{ width: 30, height: 30, borderRadius: "50%", background: idx < 3 ? C.bar2 : "rgba(180,160,160,0.3)", display: "flex", alignItems: "center", justifyContent: "center", color: "white", fontWeight: 800, fontSize: 13, flexShrink: 0 }}>{idx + 1}</div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                          <span style={{ fontSize: 16, fontWeight: 700, color: C.textPrimary }}>{r.name}</span>
                          {r.submissions.length > 1 && (
                            <span style={{ fontSize: 10, fontWeight: 600, background: C.accentBg, color: C.accent, borderRadius: 100, padding: "2px 7px" }}>
                              {r.submissions.length}x
                            </span>
                          )}
                        </div>
                        <div style={{ fontSize: 11, color: C.textMuted, marginTop: 2 }}>
                          by {r.submissions.map(s => s.submitter).join(", ")}
                          {tagline && <span style={{ color: C.lavender, fontStyle: "italic" }}> — "{tagline}"</span>}
                        </div>
                      </div>
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke={C.accentLight} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" style={{ transform: isOpen ? "rotate(180deg)" : "rotate(0)", transition: "transform 0.2s", flexShrink: 0 }}>
                        <polyline points="6 9 12 15 18 9" />
                      </svg>
                    </button>

                    {/* Expanded detail */}
                    {isOpen && (
                      <div style={{ padding: "0 18px 18px", borderTop: `1px solid ${C.cardBorder}` }}>
                        {r.submissions.map((sub, si) => (
                          <div key={si} style={{ marginTop: 14 }}>
                            {r.submissions.length > 1 && (
                              <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
                                <div style={{ width: 18, height: 18, borderRadius: "50%", background: C.accentBg, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 10, fontWeight: 800, color: C.accent }}>{si + 1}</div>
                                <span style={{ fontSize: 12, fontWeight: 600, color: C.textPrimary }}>{sub.submitter}'s perspective</span>
                              </div>
                            )}
                            {[
                              { label: "Meaning & Rationale", value: sub.rationale, color: C.coral },
                              { label: "How It Unifies", value: sub.unification, color: C.mint },
                              { label: "Real-World Test", value: sub.realWorldTest, color: C.peach },
                              { label: "Cultural Significance", value: sub.culturalSignificance, color: C.lavender },
                            ].filter(s => s.value).map((section, ssi) => (
                              <div key={ssi} style={{ marginBottom: 12 }}>
                                <p style={{ fontSize: 11, fontWeight: 700, color: section.color, textTransform: "uppercase", letterSpacing: 1, marginBottom: 3 }}>{section.label}</p>
                                <p style={{ fontSize: 13, color: C.textSecondary, lineHeight: 1.7, paddingLeft: 12, borderLeft: `2px solid ${section.color}40` }}>{section.value}</p>
                              </div>
                            ))}
                            {r.submissions.length > 1 && si < r.submissions.length - 1 && (
                              <div style={{ borderBottom: `1px dashed ${C.cardBorder}`, marginTop: 6 }} />
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ═══ STEP 2: TEAM VOTE RANKING ═══ */}
        {tab === "teamvote" && (
          <div>
            <div style={{ background: C.accentBg, border: `1px solid ${C.accentBorder}`, borderRadius: 14, padding: "14px 20px", marginBottom: 20 }}>
              <p style={{ fontSize: 13, color: C.accent, fontWeight: 600, marginBottom: 2 }}>Step 2: Team Vote Results</p>
              <p style={{ fontSize: 12, color: C.textSecondary, lineHeight: 1.6 }}>See how the full team voted. Scoring: 1st pick = 2 points, 2nd pick = 1 point. {totalVoters} team members participated.</p>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {rankings.map((r, idx) => {
                const isTop = idx < 3;
                return (
                  <div key={r.name} style={{ background: isTop ? C.cardHigh : C.card, border: `1px solid ${isTop ? C.cardHighBorder : C.cardBorder}`, borderRadius: 14, padding: "16px 20px", position: "relative", overflow: "hidden", backdropFilter: "blur(8px)" }}>
                    {idx < 2 && <div style={{ position: "absolute", top: 0, left: 0, right: 0, height: 3, background: idx === 0 ? C.bar1 : C.bar2 }} />}
                    <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                      <div style={{ width: 36, height: 36, borderRadius: "50%", background: idx === 0 ? C.bar1 : idx === 1 ? C.bar2 : "rgba(180,160,160,0.3)", display: "flex", alignItems: "center", justifyContent: "center", color: "white", fontWeight: 800, fontSize: 15, flexShrink: 0 }}>
                        {idx + 1}
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <p style={{ fontSize: 17, fontWeight: 700, color: C.textPrimary, marginBottom: 4 }}>{r.name}</p>
                        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                          <div style={{ flex: 1, height: 7, background: C.barBg, borderRadius: 100, overflow: "hidden" }}>
                            <div style={{ height: "100%", width: `${maxPoints > 0 ? (r.totalPoints / maxPoints) * 100 : 0}%`, background: idx === 0 ? C.bar1 : C.bar2, borderRadius: 100, transition: "width 0.5s ease" }} />
                          </div>
                          <span style={{ fontSize: 14, fontWeight: 700, color: C.accent, minWidth: 44, textAlign: "right" }}>{r.totalPoints} pts</span>
                        </div>
                      </div>
                      {/* Simplified vote counts */}
                      <div style={{ display: "flex", gap: 8, flexShrink: 0 }}>
                        <div style={{ textAlign: "center", background: C.tagBg1, borderRadius: 10, padding: "6px 12px", minWidth: 50 }}>
                          <div style={{ fontSize: 18, fontWeight: 800, color: C.tagColor1 }}>{r.firstPickVotes}</div>
                          <div style={{ fontSize: 9, fontWeight: 700, color: C.tagColor1, textTransform: "uppercase", letterSpacing: 0.5 }}>1st</div>
                        </div>
                        <div style={{ textAlign: "center", background: C.tagBg2, borderRadius: 10, padding: "6px 12px", minWidth: 50 }}>
                          <div style={{ fontSize: 18, fontWeight: 800, color: C.tagColor2 }}>{r.secondPickVotes}</div>
                          <div style={{ fontSize: 9, fontWeight: 700, color: C.tagColor2, textTransform: "uppercase", letterSpacing: 0.5 }}>2nd</div>
                        </div>
                      </div>
                    </div>
                    {r.voters.length > 0 && (
                      <>
                        <button onClick={() => toggleCard(r.name)} style={{ background: "none", border: "none", cursor: "pointer", fontSize: 11, fontWeight: 600, color: C.accentLight, padding: "8px 0 0", display: "flex", alignItems: "center", gap: 4 }}>
                          <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" style={{ transform: expandedCards[r.name] ? "rotate(180deg)" : "rotate(0)", transition: "transform 0.2s" }}>
                            <polyline points="6 9 12 15 18 9" />
                          </svg>
                          {expandedCards[r.name] ? "Hide voters" : `Show ${r.voters.length} voter${r.voters.length > 1 ? "s" : ""}`}
                        </button>
                        {expandedCards[r.name] && (
                          <div style={{ marginTop: 8, paddingTop: 8, borderTop: `1px solid ${C.cardBorder}` }}>
                            {r.voters.map((v, vi) => (
                              <div key={vi} style={{ display: "flex", gap: 8, alignItems: "baseline", marginBottom: 4, fontSize: 12 }}>
                                <span style={{ background: v.rank === 1 ? C.tagBg1 : C.tagBg2, color: v.rank === 1 ? C.tagColor1 : C.tagColor2, borderRadius: 4, padding: "1px 6px", fontWeight: 700, fontSize: 10 }}>#{v.rank}</span>
                                <span style={{ color: C.textPrimary, fontWeight: 500 }}>{v.name}</span>
                                {v.comment && <span style={{ color: C.textMuted, fontStyle: "italic" }}>- "{v.comment}"</span>}
                              </div>
                            ))}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ═══ STEP 3: COMMITTEE CAST YOUR VOTE (GREEN) ═══ */}
        {tab === "committeevote" && (
          <div>
            <div style={{ background: C.greenBg, border: `2px solid ${C.greenBorder}`, borderRadius: 14, padding: "16px 20px", marginBottom: 20 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 4 }}>
                <div style={{ width: 28, height: 28, borderRadius: "50%", background: C.green, display: "flex", alignItems: "center", justifyContent: "center" }}>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12" /></svg>
                </div>
                <p style={{ fontSize: 15, color: C.green, fontWeight: 700 }}>Step 3: Your Action Required</p>
              </div>
              <p style={{ fontSize: 12, color: C.textSecondary, lineHeight: 1.6 }}>Each committee member picks their top 2 from the ranked list below. 1st choice = 2 points, 2nd choice = 1 point. {committeeVotes.length} of 10-15 members have voted so far.</p>
            </div>

            {!voteSubmitted ? (
              <div style={{ background: C.card, border: `1px solid ${C.greenBorder}`, borderRadius: 20, padding: 28, backdropFilter: "blur(8px)", maxWidth: 640, margin: "0 auto" }}>
                {/* Name */}
                <div style={{ marginBottom: 20 }}>
                  <label style={{ fontSize: 12, fontWeight: 700, color: C.green, marginBottom: 6, display: "block", textTransform: "uppercase", letterSpacing: 1 }}>Your Name</label>
                  <input
                    type="text" value={memberName} onChange={(e) => setMemberName(e.target.value)}
                    placeholder="Enter your full name"
                    style={{ width: "100%", background: C.inputBg, border: `1px solid ${C.inputBorder}`, borderRadius: 10, padding: "12px 14px", fontSize: 14, color: C.textPrimary, outline: "none", boxSizing: "border-box" as const }}
                    onFocus={(e) => { e.target.style.borderColor = C.green; }}
                    onBlur={(e) => { e.target.style.borderColor = C.inputBorder; }}
                  />
                </div>

                {/* Unified pick list - tap to cycle: none → 1st → 2nd → none */}
                <div style={{ marginBottom: 20 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
                    <label style={{ fontSize: 12, fontWeight: 700, color: C.green, textTransform: "uppercase", letterSpacing: 1 }}>Select Your Top 2</label>
                    <span style={{ fontSize: 11, color: C.textMuted }}>Tap a name to assign 1st or 2nd choice</span>
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                    {rankings.slice(0, 15).map((r, idx) => {
                      const is1st = committeePick1 === r.name;
                      const is2nd = committeePick2 === r.name;
                      const isSelected = is1st || is2nd;

                      const handleClick = () => {
                        if (is1st) {
                          /* Was 1st → make 2nd */
                          setCommitteePick1("");
                          setCommitteePick2(r.name);
                        } else if (is2nd) {
                          /* Was 2nd → deselect */
                          setCommitteePick2("");
                        } else {
                          /* Not selected → assign to first empty slot */
                          if (!committeePick1) {
                            setCommitteePick1(r.name);
                          } else if (!committeePick2) {
                            setCommitteePick2(r.name);
                          } else {
                            /* Both full → replace 2nd */
                            setCommitteePick2(r.name);
                          }
                        }
                      };

                      return (
                        <button key={r.name} onClick={handleClick}
                          style={{
                            display: "flex", alignItems: "center", gap: 10, padding: "10px 14px", borderRadius: 10,
                            background: is1st ? C.greenBg : is2nd ? C.tagBg2 : "rgba(255,255,255,0.5)",
                            border: `2px solid ${is1st ? C.green : is2nd ? C.lavender : C.cardBorder}`,
                            cursor: "pointer", textAlign: "left" as const, transition: "all 0.15s",
                          }}
                        >
                          <span style={{ width: 24, height: 24, borderRadius: "50%", background: is1st ? C.green : is2nd ? C.lavender : "rgba(180,160,160,0.2)", display: "flex", alignItems: "center", justifyContent: "center", color: isSelected ? "white" : C.textMuted, fontWeight: 800, fontSize: 11, flexShrink: 0 }}>{idx + 1}</span>
                          <span style={{ flex: 1, fontSize: 14, fontWeight: 600, color: C.textPrimary }}>{r.name}</span>
                          <span style={{ fontSize: 11, color: C.textMuted }}>{r.totalPoints} pts · {r.firstPickVotes + r.secondPickVotes} votes</span>
                          {is1st && <span style={{ background: C.green, color: "white", borderRadius: 100, padding: "3px 10px", fontSize: 10, fontWeight: 700 }}>1ST CHOICE</span>}
                          {is2nd && <span style={{ background: C.lavender, color: "white", borderRadius: 100, padding: "3px 10px", fontSize: 10, fontWeight: 700 }}>2ND CHOICE</span>}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Notes */}
                <div style={{ marginBottom: 20 }}>
                  <label style={{ fontSize: 12, fontWeight: 700, color: C.textSecondary, marginBottom: 6, display: "block", textTransform: "uppercase", letterSpacing: 1 }}>Your Notes (optional)</label>
                  <textarea value={committeeVoteNotes} onChange={(e) => setCommitteeVoteNotes(e.target.value)} rows={2}
                    placeholder="Share reasoning or thoughts..."
                    style={{ width: "100%", background: C.inputBg, border: `1px solid ${C.inputBorder}`, borderRadius: 10, padding: "10px 14px", fontSize: 13, color: C.textPrimary, outline: "none", resize: "none" as const, lineHeight: 1.6, boxSizing: "border-box" as const }}
                    onFocus={(e) => { e.target.style.borderColor = C.green; }}
                    onBlur={(e) => { e.target.style.borderColor = C.inputBorder; }}
                  />
                </div>

                {voteError && (
                  <div style={{ background: "rgba(212,114,106,0.1)", border: "1px solid rgba(212,114,106,0.3)", borderRadius: 10, padding: "10px 14px", marginBottom: 16 }}>
                    <p style={{ fontSize: 13, color: C.coral, fontWeight: 500 }}>{voteError}</p>
                  </div>
                )}

                {committeePick1 && committeePick2 && memberName.trim() && (
                  <div style={{ background: C.greenBg, border: `1px solid ${C.greenBorder}`, borderRadius: 14, padding: 16, marginBottom: 20 }}>
                    <p style={{ fontSize: 11, fontWeight: 700, color: C.green, textTransform: "uppercase", letterSpacing: 1.5, marginBottom: 6 }}>Your Vote Summary</p>
                    <p style={{ fontSize: 14, color: C.textPrimary }}><strong>{memberName.trim()}</strong></p>
                    <p style={{ fontSize: 13, color: C.textSecondary }}>1st: <strong style={{ color: C.green }}>{committeePick1}</strong> · 2nd: <strong style={{ color: C.lavender }}>{committeePick2}</strong></p>
                  </div>
                )}

                <button onClick={handleCommitteeVote} disabled={voteSaving}
                  style={{ width: "100%", padding: "14px 24px", borderRadius: 12, border: "none", cursor: voteSaving ? "wait" : "pointer", background: C.green, color: "white", fontSize: 15, fontWeight: 700, letterSpacing: 0.5, transition: "all 0.2s", opacity: (committeePick1 && committeePick2 && memberName.trim() && !voteSaving) ? 1 : 0.5 }}
                  onMouseOver={(e) => { if (committeePick1 && committeePick2 && memberName.trim()) (e.target as HTMLElement).style.background = "#236b3a"; }}
                  onMouseOut={(e) => { (e.target as HTMLElement).style.background = C.green; }}
                >
                  {voteSaving ? "Saving..." : "Submit My Vote"}
                </button>
              </div>
            ) : (
              <div style={{ background: C.successBg, border: `1px solid ${C.successBorder}`, borderRadius: 20, padding: 40, textAlign: "center", maxWidth: 500, margin: "0 auto" }}>
                <div style={{ width: 56, height: 56, borderRadius: "50%", background: C.success, display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 16px" }}>
                  <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12" /></svg>
                </div>
                <h3 style={{ fontSize: 22, fontWeight: 700, color: C.textPrimary, marginBottom: 8 }}>Vote Recorded!</h3>
                <p style={{ fontSize: 14, color: C.textSecondary, lineHeight: 1.6, marginBottom: 20 }}>
                  Thank you, <strong>{memberName}</strong>.<br />
                  1st: <strong style={{ color: C.coral }}>{committeePick1}</strong> · 2nd: <strong style={{ color: C.lavender }}>{committeePick2}</strong>
                </p>
                <div style={{ display: "flex", gap: 12, justifyContent: "center" }}>
                  <button onClick={() => setTab("results")} style={{ padding: "10px 20px", borderRadius: 10, background: C.accent, color: "white", border: "none", fontSize: 13, fontWeight: 600, cursor: "pointer" }}>View Results</button>
                  <button onClick={resetVoteForm} style={{ padding: "10px 20px", borderRadius: 10, border: `1px solid ${C.cardBorder}`, background: "white", color: C.textSecondary, fontSize: 13, fontWeight: 600, cursor: "pointer" }}>Next Committee Member</button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ═══ STEP 4: COMMITTEE RESULTS & DELIBERATION ═══ */}
        {tab === "results" && (
          <div>
            <div style={{ background: C.accentBg, border: `1px solid ${C.accentBorder}`, borderRadius: 14, padding: "14px 20px", marginBottom: 20 }}>
              <p style={{ fontSize: 13, color: C.accent, fontWeight: 600, marginBottom: 2 }}>Step 4: Deliberate & Decide</p>
              <p style={{ fontSize: 12, color: C.textSecondary, lineHeight: 1.6 }}>Review committee voting results, discuss as a group, and lock in the final name selection.</p>
            </div>

            {committeeVotes.length === 0 ? (
              <div style={{ background: C.card, border: `1px solid ${C.cardBorder}`, borderRadius: 20, padding: 40, textAlign: "center" }}>
                <p style={{ fontSize: 16, fontWeight: 600, color: C.textSecondary, marginBottom: 8 }}>No committee votes yet</p>
                <p style={{ fontSize: 13, color: C.textMuted, marginBottom: 20 }}>Committee members need to cast their votes in Step 3 first.</p>
                <button onClick={() => setTab("committeevote")} style={{ padding: "10px 20px", borderRadius: 10, background: C.green, color: "white", border: "none", fontSize: 13, fontWeight: 600, cursor: "pointer" }}>Go to Voting</button>
              </div>
            ) : (
              <>
                {/* Committee Rankings - simplified */}
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
                  <h3 style={{ fontSize: 14, fontWeight: 700, color: C.textPrimary, textTransform: "uppercase", letterSpacing: 1 }}>Committee Vote Results ({committeeVotes.length} votes)</h3>
                  <button onClick={async () => { const v = await loadCommitteeVotes(); setCommitteeVotes(v); }}
                    style={{ padding: "6px 14px", borderRadius: 8, border: `1px solid ${C.cardBorder}`, background: "white", color: C.textSecondary, fontSize: 12, fontWeight: 600, cursor: "pointer", display: "flex", alignItems: "center", gap: 6 }}>
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M21.5 2v6h-6M2.5 22v-6h6M2 11.5a10 10 0 0 1 18.8-4.3M22 12.5a10 10 0 0 1-18.8 4.2"/></svg>
                    Refresh
                  </button>
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: 10, marginBottom: 28 }}>
                  {committeeResults.map((cr, idx) => (
                    <div key={cr.name} style={{ background: idx === 0 ? C.cardHigh : C.card, border: `1px solid ${idx === 0 ? C.cardHighBorder : C.cardBorder}`, borderRadius: 14, padding: "16px 20px", position: "relative", overflow: "hidden" }}>
                      {idx === 0 && <div style={{ position: "absolute", top: 0, left: 0, right: 0, height: 3, background: C.bar1 }} />}
                      <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                        <div style={{ width: 34, height: 34, borderRadius: "50%", background: idx === 0 ? C.bar1 : idx === 1 ? C.bar2 : "rgba(180,160,160,0.3)", display: "flex", alignItems: "center", justifyContent: "center", color: "white", fontWeight: 800, fontSize: 14, flexShrink: 0 }}>{idx + 1}</div>
                        <div style={{ flex: 1 }}>
                          <p style={{ fontSize: 17, fontWeight: 700, color: C.textPrimary }}>{cr.name}</p>
                          <div style={{ marginTop: 4, display: "flex", alignItems: "center", gap: 10 }}>
                            <div style={{ flex: 1, height: 6, background: C.barBg, borderRadius: 100, overflow: "hidden" }}>
                              <div style={{ height: "100%", width: `${maxCommitteePoints > 0 ? (cr.total / maxCommitteePoints) * 100 : 0}%`, background: idx === 0 ? C.bar1 : C.bar2, borderRadius: 100 }} />
                            </div>
                            <span style={{ fontSize: 14, fontWeight: 700, color: C.accent, minWidth: 44, textAlign: "right" }}>{cr.total} pts</span>
                          </div>
                        </div>
                        <div style={{ display: "flex", gap: 8, flexShrink: 0 }}>
                          <div style={{ textAlign: "center", background: C.tagBg1, borderRadius: 10, padding: "6px 12px", minWidth: 46 }}>
                            <div style={{ fontSize: 16, fontWeight: 800, color: C.tagColor1 }}>{cr.first}</div>
                            <div style={{ fontSize: 9, fontWeight: 700, color: C.tagColor1 }}>1st</div>
                          </div>
                          <div style={{ textAlign: "center", background: C.tagBg2, borderRadius: 10, padding: "6px 12px", minWidth: 46 }}>
                            <div style={{ fontSize: 16, fontWeight: 800, color: C.tagColor2 }}>{cr.second}</div>
                            <div style={{ fontSize: 9, fontWeight: 700, color: C.tagColor2 }}>2nd</div>
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Individual vote log */}
                <div style={{ background: C.card, border: `1px solid ${C.cardBorder}`, borderRadius: 16, padding: 20, marginBottom: 28 }}>
                  <h3 style={{ fontSize: 13, fontWeight: 700, color: C.textPrimary, marginBottom: 12 }}>Individual Committee Votes</h3>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))", gap: 8 }}>
                    {committeeVotes.map((cv, i) => (
                      <div key={i} style={{ background: "rgba(255,255,255,0.5)", border: `1px solid ${C.cardBorder}`, borderRadius: 10, padding: "10px 12px" }}>
                        <p style={{ fontSize: 13, fontWeight: 600, color: C.textPrimary, marginBottom: 4 }}>{cv.memberName}</p>
                        <div style={{ fontSize: 12, color: C.textSecondary }}>
                          1st: <strong style={{ color: C.coral }}>{cv.pick1}</strong> · 2nd: <strong style={{ color: C.lavender }}>{cv.pick2}</strong>
                        </div>
                        {cv.notes && <p style={{ fontSize: 11, color: C.textMuted, fontStyle: "italic", marginTop: 4 }}>"{cv.notes}"</p>}
                      </div>
                    ))}
                  </div>
                </div>

                {/* Deliberation Section */}
                <div style={{ background: C.card, border: `2px solid ${C.accentBorder}`, borderRadius: 20, padding: 28, marginBottom: 20 }}>
                  <h3 style={{ fontSize: 16, fontWeight: 700, color: C.accent, marginBottom: 4, display: "flex", alignItems: "center", gap: 8 }}>
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={C.accent} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" /></svg>
                    Committee Deliberation
                  </h3>
                  <p style={{ fontSize: 12, color: C.textSecondary, marginBottom: 16, lineHeight: 1.6 }}>Use this space to capture discussion notes, concerns, and consensus points during your deliberation meeting.</p>
                  <textarea
                    value={deliberationNotes}
                    onChange={(e) => saveDeliberation(e.target.value)}
                    rows={6}
                    placeholder="Capture key discussion points, pros/cons of top names, group consensus, concerns raised..."
                    style={{ width: "100%", background: C.inputBg, border: `1px solid ${C.inputBorder}`, borderRadius: 12, padding: "12px 14px", fontSize: 14, color: C.textPrimary, outline: "none", resize: "vertical" as const, lineHeight: 1.7, boxSizing: "border-box" as const }}
                    onFocus={(e) => { e.target.style.borderColor = C.accent; }}
                    onBlur={(e) => { e.target.style.borderColor = C.inputBorder; }}
                  />
                </div>

                {/* Final Decision */}
                <div style={{ background: decisionLocked ? C.successBg : C.card, border: `2px solid ${decisionLocked ? C.successBorder : C.greenBorder}`, borderRadius: 20, padding: 28 }}>
                  <h3 style={{ fontSize: 16, fontWeight: 700, color: decisionLocked ? C.success : C.green, marginBottom: 4, display: "flex", alignItems: "center", gap: 8 }}>
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" /><polyline points="22 4 12 14.01 9 11.01" /></svg>
                    Final Decision
                  </h3>
                  <p style={{ fontSize: 12, color: C.textSecondary, marginBottom: 16, lineHeight: 1.6 }}>
                    {decisionLocked ? "The committee has made their selection." : "Once the committee reaches consensus, select the winning name below."}
                  </p>

                  {decisionLocked ? (
                    <div style={{ textAlign: "center", padding: "20px 0" }}>
                      <p style={{ fontSize: 12, fontWeight: 700, color: C.success, textTransform: "uppercase", letterSpacing: 2, marginBottom: 8 }}>Selected Name</p>
                      <p style={{ fontSize: 32, fontWeight: 800, color: C.textPrimary }}>{finalDecision}</p>
                      <button onClick={() => { setDecisionLocked(false); setFinalDecision(""); try { localStorage.removeItem(FINAL_DECISION_STORAGE_KEY); } catch {} }}
                        style={{ marginTop: 16, padding: "8px 16px", borderRadius: 8, border: `1px solid ${C.cardBorder}`, background: "white", color: C.textMuted, fontSize: 12, fontWeight: 600, cursor: "pointer" }}>
                        Change Decision
                      </button>
                    </div>
                  ) : (
                    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                      {(committeeResults.length > 0 ? committeeResults : rankings).slice(0, 10).map((entry) => {
                        const name = "name" in entry ? entry.name : "";
                        return (
                          <button key={name} onClick={() => lockFinalDecision(name)}
                            style={{ display: "flex", alignItems: "center", gap: 10, padding: "12px 16px", borderRadius: 10, background: "rgba(255,255,255,0.5)", border: `1px solid ${C.greenBorder}`, cursor: "pointer", textAlign: "left" as const, transition: "all 0.15s" }}
                            onMouseOver={(e) => { (e.currentTarget as HTMLElement).style.background = C.greenBg; }}
                            onMouseOut={(e) => { (e.currentTarget as HTMLElement).style.background = "rgba(255,255,255,0.5)"; }}
                          >
                            <span style={{ fontSize: 16, fontWeight: 700, color: C.textPrimary, flex: 1 }}>{name}</span>
                            <span style={{ fontSize: 12, color: C.green, fontWeight: 600 }}>Select</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        )}

        {/* ═══ THE REVEAL (PASSWORD LOCKED) ═══ */}
        {tab === "reveal" && (
          <div>
            {!revealUnlocked ? (
              <div style={{ maxWidth: 440, margin: "60px auto", textAlign: "center" }}>
                <div style={{ width: 80, height: 80, borderRadius: "50%", background: C.accentBg, display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 24px", border: `2px solid ${C.accentBorder}` }}>
                  <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke={C.accent} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="3" y="11" width="18" height="11" rx="2" ry="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" />
                  </svg>
                </div>
                <h2 style={{ fontSize: 24, fontWeight: 800, color: C.textPrimary, marginBottom: 8 }}>The Reveal</h2>
                <p style={{ fontSize: 14, color: C.textSecondary, marginBottom: 28, lineHeight: 1.6 }}>
                  This section is locked until the official reveal moment. Enter the password to unlock.
                </p>
                <div style={{ display: "flex", gap: 8, maxWidth: 320, margin: "0 auto" }}>
                  <input
                    type="password" value={revealPassword}
                    onChange={(e) => { setRevealPassword(e.target.value); setRevealError(""); }}
                    onKeyDown={(e) => { if (e.key === "Enter") handleReveal(); }}
                    placeholder="Enter password"
                    style={{ flex: 1, background: C.inputBg, border: `1px solid ${C.inputBorder}`, borderRadius: 10, padding: "12px 14px", fontSize: 14, color: C.textPrimary, outline: "none", boxSizing: "border-box" as const }}
                    onFocus={(e) => { e.target.style.borderColor = C.accent; }}
                    onBlur={(e) => { e.target.style.borderColor = C.inputBorder; }}
                  />
                  <button onClick={handleReveal}
                    style={{ padding: "12px 24px", borderRadius: 10, background: C.accent, color: "white", border: "none", fontSize: 14, fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap" }}
                    onMouseOver={(e) => { (e.target as HTMLElement).style.background = "#6b2a3a"; }}
                    onMouseOut={(e) => { (e.target as HTMLElement).style.background = C.accent; }}
                  >
                    Unlock
                  </button>
                </div>
                {revealError && (
                  <p style={{ color: C.coral, fontSize: 13, fontWeight: 500, marginTop: 12 }}>{revealError}</p>
                )}
              </div>
            ) : (
              <div style={{ textAlign: "center", maxWidth: 700, margin: "40px auto" }}>
                <style>{`
                  @keyframes fadeInUp { from { opacity: 0; transform: translateY(30px); } to { opacity: 1; transform: translateY(0); } }
                  @keyframes scaleIn { from { opacity: 0; transform: scale(0.8); } to { opacity: 1; transform: scale(1); } }
                  @keyframes shimmer { 0%, 100% { background-position: -200% center; } 50% { background-position: 200% center; } }
                  @keyframes confetti1 { 0% { transform: translateY(0) rotate(0deg); opacity: 1; } 100% { transform: translateY(-60px) rotate(360deg); opacity: 0; } }
                  @keyframes confetti2 { 0% { transform: translateY(0) rotate(0deg); opacity: 1; } 100% { transform: translateY(-80px) rotate(-360deg); opacity: 0; } }
                `}</style>

                {/* Confetti dots */}
                <div style={{ position: "relative", height: 40, marginBottom: 20 }}>
                  {[C.coral, C.lavender, C.mint, C.peach, C.gold, C.rose, C.accent, C.greenLight].map((color, i) => (
                    <div key={i} style={{
                      position: "absolute", width: 10, height: 10, borderRadius: i % 2 === 0 ? "50%" : "2px",
                      background: color, left: `${10 + i * 12}%`, top: `${10 + (i % 3) * 10}px`,
                      animation: `${i % 2 === 0 ? "confetti1" : "confetti2"} ${1.5 + i * 0.2}s ease-out infinite`,
                      animationDelay: `${i * 0.15}s`,
                    }} />
                  ))}
                </div>

                <div style={{ animation: "fadeInUp 0.8s ease-out" }}>
                  <p style={{ fontSize: 13, fontWeight: 700, color: C.gold, textTransform: "uppercase", letterSpacing: 3, marginBottom: 16 }}>
                    The new name for Language Services is
                  </p>
                </div>

                <div style={{ animation: "scaleIn 1s ease-out 0.3s both" }}>
                  <h1 style={{
                    fontSize: "clamp(40px, 8vw, 72px)", fontWeight: 900, letterSpacing: -2, lineHeight: 1,
                    background: `linear-gradient(90deg, ${C.coral}, ${C.accent}, ${C.lavender}, ${C.coral})`,
                    backgroundSize: "400% auto",
                    WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent",
                    animation: "shimmer 4s linear infinite",
                    marginBottom: 24,
                    padding: "16px 0",
                  }}>
                    {finalDecision || committeeResults[0]?.name || rankings[0]?.name || "TBD"}
                  </h1>
                </div>

                <div style={{ animation: "fadeInUp 0.8s ease-out 0.8s both" }}>
                  <p style={{ fontSize: 16, color: C.textSecondary, lineHeight: 1.8, maxWidth: 520, margin: "0 auto 32px" }}>
                    Selected through a collaborative process of {rankings.length} name submissions, {totalVoters} team voters, and {committeeVotes.length} committee votes.
                  </p>
                </div>

                <div style={{ animation: "fadeInUp 0.8s ease-out 1.2s both" }}>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 12, maxWidth: 400, margin: "0 auto 32px" }}>
                    {[
                      { label: "Submissions", value: rankings.length, color: C.coral },
                      { label: "Team Votes", value: totalVoters, color: C.lavender },
                      { label: "Committee Votes", value: committeeVotes.length, color: C.mint },
                    ].map((s, i) => (
                      <div key={i} style={{ background: C.card, borderRadius: 14, padding: "14px 10px", border: `1px solid ${C.cardBorder}` }}>
                        <p style={{ fontSize: 26, fontWeight: 800, color: s.color }}>{s.value}</p>
                        <p style={{ fontSize: 10, color: C.textMuted, fontWeight: 700, textTransform: "uppercase", letterSpacing: 1 }}>{s.label}</p>
                      </div>
                    ))}
                  </div>
                </div>

                <div style={{ animation: "fadeInUp 0.8s ease-out 1.6s both" }}>
                  <div style={{ background: C.card, border: `1px solid ${C.cardBorder}`, borderRadius: 20, padding: 28, textAlign: "left" }}>
                    <p style={{ fontSize: 14, fontWeight: 700, color: C.accent, marginBottom: 12 }}>Thank you to everyone who participated!</p>
                    <p style={{ fontSize: 13, color: C.textSecondary, lineHeight: 1.8 }}>
                      This name represents our unified vision for Language Services at Advocate Health. It was chosen through a process that valued every voice — from initial submissions to team voting to committee deliberation.
                    </p>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

      </main>

      <footer style={{ borderTop: `1px solid ${C.footerBorder}`, padding: "32px 24px", background: C.footerBg }}>
        <div style={{ maxWidth: 1000, margin: "0 auto", textAlign: "center" }}>
          <p style={{ color: C.textMuted, fontSize: 12, lineHeight: 1.6, marginBottom: 4, fontStyle: "italic" }}>
            At the desired time. In the optimal place. Through appropriate modalities. At no cost.
          </p>
          <p style={{ color: C.textLight, fontSize: 11 }}>
            Advocate Health · Unity Committee · Confidential
          </p>
        </div>
      </footer>
    </div>
  );
}
