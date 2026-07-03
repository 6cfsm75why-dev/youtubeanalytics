import { useState, useRef } from "react";
import {
  LineChart, Line, AreaChart, Area, BarChart, Bar, PieChart, Pie, Cell,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend,
} from "recharts";

const ACCENT = "#F5C242";
const VIOLET = "#7C6CF5";
const BG = "#0A0D13";
const SURFACE = "#12161F";
const LINE = "#232837";
const TEXT = "#E8EAF0";
const MUTED = "#747C93";

function Bracket({ children, className = "" }) {
  return (
    <div className={`relative ${className}`}>
      <span className="absolute -top-px -left-px w-3 h-3 border-t border-l" style={{ borderColor: ACCENT }} />
      <span className="absolute -top-px -right-px w-3 h-3 border-t border-r" style={{ borderColor: ACCENT }} />
      <span className="absolute -bottom-px -left-px w-3 h-3 border-b border-l" style={{ borderColor: ACCENT }} />
      <span className="absolute -bottom-px -right-px w-3 h-3 border-b border-r" style={{ borderColor: ACCENT }} />
      {children}
    </div>
  );
}

function fmt(n) {
  if (n === null || n === undefined || isNaN(n)) return "—";
  n = Number(n);
  if (Math.abs(n) >= 1e9) return (n / 1e9).toFixed(2) + "B";
  if (Math.abs(n) >= 1e6) return (n / 1e6).toFixed(2) + "M";
  if (Math.abs(n) >= 1e3) return (n / 1e3).toFixed(1) + "K";
  return n.toLocaleString();
}

function StatCard({ label, value, sub, accent }) {
  return (
    <Bracket className="p-5" >
      <div style={{ background: SURFACE, border: `1px solid ${LINE}` }} className="p-5 rounded-sm">
        <div className="text-[11px] tracking-[0.14em] uppercase font-semibold" style={{ color: MUTED, fontFamily: "Inter, sans-serif" }}>{label}</div>
        <div className="text-4xl mt-2 font-bold tabular-nums" style={{ color: accent || TEXT, fontFamily: "'IBM Plex Mono', monospace" }}>{value}</div>
        {sub && <div className="text-xs mt-2" style={{ color: MUTED, fontFamily: "Inter, sans-serif" }}>{sub}</div>}
      </div>
    </Bracket>
  );
}

function Waveform({ active }) {
  const bars = Array.from({ length: 48 });
  return (
    <div className="flex items-end gap-[2px] h-6 overflow-hidden">
      {bars.map((_, i) => (
        <div key={i}
          style={{
            width: 3,
            height: active ? `${20 + Math.sin(i * 0.7) * 15 + Math.random() * 15}%` : "10%",
            background: i % 7 === 0 ? ACCENT : VIOLET,
            opacity: active ? 0.55 + (i % 5) * 0.09 : 0.25,
            transition: "height 0.6s ease",
          }} />
      ))}
    </div>
  );
}

export default function App() {
  const [handle, setHandle] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [data, setData] = useState(null); // { stats, daily, growth, insight }
  const [inputFocused, setInputFocused] = useState(false);

  async function callClaude(messages, tools) {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "claude-sonnet-4-6",
        max_tokens: 1500,
        messages,
        mcp_servers: [{ type: "url", url: "https://mcp.vidiq.com/mcp", name: "vidiq" }],
      }),
    });
    if (!res.ok) throw new Error("API request failed (" + res.status + ")");
    return res.json();
  }

  function extractToolResults(content) {
    return (content || [])
      .filter((b) => b.type === "mcp_tool_result")
      .map((b) => b?.content?.[0]?.text || "")
      .join("\n");
  }

  async function lookup() {
    if (!handle.trim()) return;
    setLoading(true);
    setError(null);
    setData(null);
    try {
      const chId = handle.trim();

      // 1. Channel stats
      const statsResp = await callClaude([
        { role: "user", content: `Call the vidiq channel stats tool for channel "${chId}" and return only the raw tool result, no commentary.` },
      ]);
      const statsRaw = extractToolResults(statsResp.content);
      let stats;
      try { stats = JSON.parse(statsRaw); } catch { stats = null; }

      if (!stats) {
        const errText = (statsResp.content || []).find((b) => b.type === "text")?.text || "";
        throw new Error(errText || "Could not find that channel. Try a handle like @MrBeast or a channel ID.");
      }

      // 2. Analytics broken down by day (best-effort; may fail for unowned channels)
      let daily = [];
      try {
        const dayResp = await callClaude([
          { role: "user", content: `Call the vidiq channel analytics tool for channel "${chId}" with dimensions ["day"], metrics ["views","subscribersGained","likes","comments"], over the last 28 days. Return only the raw tool result JSON, no commentary.` },
        ]);
        const dayRaw = extractToolResults(dayResp.content);
        const parsed = JSON.parse(dayRaw);
        daily = Array.isArray(parsed) ? parsed : (parsed.rows || parsed.data || []);
      } catch { daily = []; }

      // 3. AI insight summary
      let insight = "";
      try {
        const insightResp = await callClaude([
          { role: "user", content: `Given this YouTube channel stats JSON: ${JSON.stringify(stats).slice(0, 4000)}\n\nWrite exactly 3 short, punchy, specific insight bullets (each under 20 words, no markdown bullets, separate with a pipe |) a creator would find genuinely useful about growth trajectory, upload strategy, or audience signals. Be concrete with numbers where possible. Return ONLY the 3 bullets separated by |, nothing else.` },
        ]);
        insight = (insightResp.content || []).find((b) => b.type === "text")?.text?.trim() || "";
      } catch { insight = ""; }

      setData({ stats, daily, insight, channelQuery: chId });
    } catch (e) {
      setError(e.message || "Something went wrong fetching that channel.");
    } finally {
      setLoading(false);
    }
  }

  const s = data?.stats || {};
  const subs = s.subscriberCount ?? s.subscribers ?? s.subscriberCount ?? null;
  const views = s.viewCount ?? s.totalViews ?? s.views ?? null;
  const vids = s.videoCount ?? s.videos ?? null;
  const title = s.title ?? s.channelTitle ?? s.name ?? data?.channelQuery;
  const thumb = s.thumbnail ?? s.avatarUrl ?? s.profileImage ?? null;
  const country = s.country ?? null;
  const growthSubs = s.subscribersGained ?? s.growth?.subscribers ?? null;
  const growthViews = s.viewsGained ?? s.growth?.views ?? null;

  const dailyChart = (data?.daily || []).map((r, i) => ({
    day: r.day || r.date || `Day ${i + 1}`,
    views: Number(r.views || 0),
    subs: Number(r.subscribersGained || r.subscribers || 0),
    likes: Number(r.likes || 0),
  }));

  const insights = data?.insight ? data.insight.split("|").map((t) => t.trim()).filter(Boolean) : [];

  return (
    <div style={{ background: BG, color: TEXT, minHeight: "100vh", fontFamily: "Inter, sans-serif" }} className="w-full">
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@500;700&family=Inter:wght@400;500;600;700&family=IBM+Plex+Mono:wght@500;700&display=swap');
      `}</style>

      {/* Top signal bar */}
      <div style={{ borderBottom: `1px solid ${LINE}` }} className="px-6 py-3 flex items-center justify-between sticky top-0 z-20" >
        <div style={{ background: BG }} className="flex items-center gap-3">
          <div className="w-2 h-2 rounded-full" style={{ background: loading ? VIOLET : ACCENT, boxShadow: `0 0 8px ${loading ? VIOLET : ACCENT}` }} />
          <span className="text-xs tracking-[0.2em] uppercase font-semibold" style={{ color: MUTED }}>Channel Signal</span>
        </div>
        <Waveform active={loading || !!data} />
      </div>

      <div className="max-w-6xl mx-auto px-6 py-14">
        {/* Hero */}
        <div className="mb-14">
          <div className="text-xs tracking-[0.25em] uppercase font-semibold mb-3" style={{ color: ACCENT }}>Live Channel Analysis</div>
          <h1 style={{ fontFamily: "'Space Grotesk', sans-serif" }} className="text-5xl md:text-6xl font-bold leading-[1.05] mb-6">
            Point it at any channel.<br />
            <span style={{ color: MUTED }}>Get the real numbers.</span>
          </h1>
          <p className="max-w-xl text-sm mb-8" style={{ color: MUTED }}>
            Enter a YouTube handle or channel ID — subscriber trajectory, view velocity, upload cadence, and AI-read signals, pulled live via vidIQ.
          </p>

          <Bracket className="max-w-xl">
            <div style={{ background: SURFACE, border: `1px solid ${LINE}` }} className="flex items-center rounded-sm p-1.5">
              <input
                value={handle}
                onChange={(e) => setHandle(e.target.value)}
                onFocus={() => setInputFocused(true)}
                onBlur={() => setInputFocused(false)}
                onKeyDown={(e) => e.key === "Enter" && lookup()}
                placeholder="@yourchannel or UC..."
                className="flex-1 bg-transparent outline-none px-4 py-3 text-sm"
                style={{ color: TEXT, fontFamily: "'IBM Plex Mono', monospace" }}
              />
              <button
                onClick={lookup}
                disabled={loading}
                className="px-6 py-3 text-sm font-semibold rounded-sm transition-opacity disabled:opacity-50"
                style={{ background: ACCENT, color: "#1A1400" }}
              >
                {loading ? "Scanning…" : "Analyze"}
              </button>
            </div>
          </Bracket>
          {error && <div className="mt-4 text-sm" style={{ color: "#FF7A7A" }}>{error}</div>}
        </div>

        {!data && !loading && (
          <div className="py-24 text-center" style={{ color: MUTED }}>
            <div className="text-sm">No channel loaded yet — try <span style={{ color: ACCENT, fontFamily: "'IBM Plex Mono', monospace" }}>@MrBeast</span> or your own handle above.</div>
          </div>
        )}

        {loading && (
          <div className="py-24 text-center" style={{ color: MUTED }}>
            <div className="text-sm animate-pulse">Pulling live data…</div>
          </div>
        )}

        {data && (
          <div className="space-y-10">
            {/* Channel identity row */}
            <div className="flex items-center gap-4 pb-6" style={{ borderBottom: `1px solid ${LINE}` }}>
              {thumb && <img src={thumb} alt="" className="w-16 h-16 rounded-full" style={{ border: `1px solid ${LINE}` }} />}
              <div>
                <div style={{ fontFamily: "'Space Grotesk', sans-serif" }} className="text-2xl font-bold">{title || "Unknown channel"}</div>
                <div className="text-xs" style={{ color: MUTED }}>{country ? `${country} · ` : ""}{data.channelQuery}</div>
              </div>
            </div>

            {/* Stat grid */}
            <div className="grid grid-cols-2 md:grid-cols-3 gap-6">
              <StatCard label="Subscribers" value={fmt(subs)} sub={growthSubs != null ? `${growthSubs > 0 ? "+" : ""}${fmt(growthSubs)} in period` : "Total"} accent={ACCENT} />
              <StatCard label="Total Views" value={fmt(views)} sub={growthViews != null ? `${growthViews > 0 ? "+" : ""}${fmt(growthViews)} in period` : "All-time"} accent={VIOLET} />
              <StatCard label="Videos" value={fmt(vids)} sub="Published" />
            </div>

            {/* AI Insights */}
            {insights.length > 0 && (
              <Bracket>
                <div style={{ background: SURFACE, border: `1px solid ${LINE}` }} className="p-6 rounded-sm">
                  <div className="text-[11px] tracking-[0.14em] uppercase font-semibold mb-4" style={{ color: ACCENT }}>Read on the Channel</div>
                  <div className="space-y-3">
                    {insights.map((ins, i) => (
                      <div key={i} className="flex gap-3 text-sm items-start">
                        <span style={{ color: VIOLET, fontFamily: "'IBM Plex Mono', monospace" }} className="text-xs mt-0.5">{String(i + 1).padStart(2, "0")}</span>
                        <span style={{ color: TEXT }}>{ins}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </Bracket>
            )}

            {/* Daily trend chart */}
            {dailyChart.length > 0 && (
              <div>
                <div className="text-[11px] tracking-[0.14em] uppercase font-semibold mb-4" style={{ color: MUTED }}>28-Day View Trend</div>
                <div style={{ background: SURFACE, border: `1px solid ${LINE}` }} className="rounded-sm p-4">
                  <ResponsiveContainer width="100%" height={280}>
                    <AreaChart data={dailyChart}>
                      <defs>
                        <linearGradient id="viewsGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor={ACCENT} stopOpacity={0.35} />
                          <stop offset="100%" stopColor={ACCENT} stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid stroke={LINE} strokeDasharray="3 3" vertical={false} />
                      <XAxis dataKey="day" stroke={MUTED} tick={{ fontSize: 10 }} />
                      <YAxis stroke={MUTED} tick={{ fontSize: 10 }} tickFormatter={fmt} />
                      <Tooltip contentStyle={{ background: BG, border: `1px solid ${LINE}`, fontSize: 12 }} labelStyle={{ color: TEXT }} />
                      <Area type="monotone" dataKey="views" stroke={ACCENT} fill="url(#viewsGrad)" strokeWidth={2} />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}

            {dailyChart.length > 0 && (
              <div>
                <div className="text-[11px] tracking-[0.14em] uppercase font-semibold mb-4" style={{ color: MUTED }}>Subscriber Gains / Day</div>
                <div style={{ background: SURFACE, border: `1px solid ${LINE}` }} className="rounded-sm p-4">
                  <ResponsiveContainer width="100%" height={220}>
                    <BarChart data={dailyChart}>
                      <CartesianGrid stroke={LINE} strokeDasharray="3 3" vertical={false} />
                      <XAxis dataKey="day" stroke={MUTED} tick={{ fontSize: 10 }} />
                      <YAxis stroke={MUTED} tick={{ fontSize: 10 }} />
                      <Tooltip contentStyle={{ background: BG, border: `1px solid ${LINE}`, fontSize: 12 }} labelStyle={{ color: TEXT }} />
                      <Bar dataKey="subs" fill={VIOLET} radius={[3, 3, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}

            {dailyChart.length === 0 && (
              <div className="text-xs p-4 rounded-sm" style={{ background: SURFACE, border: `1px solid ${LINE}`, color: MUTED }}>
                Day-by-day analytics require the channel to be authorized to your vidIQ account — showing lifetime stats only for unowned/public channels.
              </div>
            )}

            <button
              onClick={() => { setData(null); setHandle(""); }}
              className="text-xs px-4 py-2 rounded-sm"
              style={{ border: `1px solid ${LINE}`, color: MUTED }}
            >
              Analyze another channel
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
