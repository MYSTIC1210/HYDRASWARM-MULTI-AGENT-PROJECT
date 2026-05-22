import { useState, useEffect, useRef, useCallback } from "react";

// ─── CONFIG ───────────────────────────────────────────────────────────────────
const CFG = {
  W: 800, H: 600,
  N_AGENTS: 9,
  SENSOR_R: 80,
  SEP_DIST: 40,
  TRAIL: 60,
  TICK_MS: 48,
  CURRENT_STRENGTH: 0.18,   // ocean current drift
  LEVY_BETA: 1.5,           // Lévy flight exponent
};

// ─── DESIGN TOKENS ────────────────────────────────────────────────────────────
const T = {
  bg0: "#050a12", bg1: "#071020", panel: "#09111e",
  border: "#1a3050", borderHi: "#2a5080",
  teal: "#00e5d4", tealD: "rgba(0,229,212,.12)",
  blue: "#0af", blueD: "rgba(0,170,255,.1)",
  amber: "#f5a623", red: "#ff3355", green: "#00f5a0",
  text: "#7ab8d4", textHi: "#c5ddf0",
  FM: "'Share Tech Mono','Courier New',monospace",
  FH: "'Exo 2',sans-serif",
};

const FONTS = `@import url('https://fonts.googleapis.com/css2?family=Exo+2:wght@300;400;600&family=Share+Tech+Mono&display=swap');`;

// ─── MATH HELPERS ─────────────────────────────────────────────────────────────
const rng  = (a, b) => Math.random() * (b - a) + a;
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const wrap  = (v, max) => ((v % max) + max) % max;

/** Lévy-flight step length using inverse CDF approximation */
function levyStep(beta = CFG.LEVY_BETA) {
  const u = Math.random() + 1e-9;
  return Math.pow(u, -1 / beta) * 8;
}

/** 2D unit vector from angle in radians */
const angleVec = (a) => ({ x: Math.cos(a), y: Math.sin(a) });

// ─── OCEAN CURRENT (time-varying 2D vector field) ─────────────────────────────
function oceanCurrent(t) {
  const angle = t * 0.00025 + Math.sin(t * 0.0001) * 0.6;
  return {
    x: Math.cos(angle) * CFG.CURRENT_STRENGTH,
    y: Math.sin(angle) * CFG.CURRENT_STRENGTH,
  };
}

// ─── AGENT FACTORY ────────────────────────────────────────────────────────────
function makeAgent(id) {
  return {
    id,
    x: rng(60, CFG.W - 60),
    y: rng(60, CFG.H - 60),
    vx: rng(-1, 1),
    vy: rng(-1, 1),
    angle: rng(0, Math.PI * 2),
    stepLeft: 0,
    trail: [],
    target: null,
    battery: rng(78, 100),
    depth: rng(40, 200),
    status: "SEARCH",
    color: ["#00e5d4","#0af","#f5a623","#00f5a0","#a855f7",
            "#ff3355","#22d3ee","#fb923c","#84cc16"][id % 9],
  };
}

// ─── HEATMAP GRID ─────────────────────────────────────────────────────────────
const GRID_COLS = 20, GRID_ROWS = 15;
function cellIdx(x, y) {
  const c = clamp(Math.floor(x / (CFG.W / GRID_COLS)), 0, GRID_COLS - 1);
  const r = clamp(Math.floor(y / (CFG.H / GRID_ROWS)), 0, GRID_ROWS - 1);
  return r * GRID_COLS + c;
}
const initHeatmap = () => new Float32Array(GRID_COLS * GRID_ROWS);

// ─── SIMULATION STEP ──────────────────────────────────────────────────────────
function stepAgent(agent, others, heatmap, t) {
  const a = { ...agent };

  // Lévy flight: pick new random direction when step exhausted
  if (a.stepLeft <= 0) {
    a.angle   = rng(0, Math.PI * 2);
    a.stepLeft = levyStep();
  }
  a.stepLeft -= 1;

  const dir = angleVec(a.angle);
  let nx = dir.x * 1.6;
  let ny = dir.y * 1.6;

  // Ocean current
  const cur = oceanCurrent(t);
  nx += cur.x;
  ny += cur.y;

  // Separation from nearby agents
  for (const o of others) {
    if (o.id === a.id) continue;
    const d = dist(a, o);
    if (d < CFG.SEP_DIST && d > 0.1) {
      nx -= ((o.x - a.x) / d) * 1.2;
      ny -= ((o.y - a.y) / d) * 1.2;
    }
  }

  // Heatmap attraction: bias toward less-explored cells
  const ci = cellIdx(a.x, a.y);
  const heat = heatmap[ci];
  if (heat < 0.3) {
    nx *= 1.15;   // accelerate in unexplored areas
  }

  // Boundary bounce
  const nx2 = a.x + nx, ny2 = a.y + ny;
  if (nx2 < 20 || nx2 > CFG.W - 20) nx *= -1;
  if (ny2 < 20 || ny2 > CFG.H - 20) ny *= -1;

  a.vx = clamp(nx, -3, 3);
  a.vy = clamp(ny, -3, 3);
  a.x  = clamp(a.x + a.vx, 10, CFG.W - 10);
  a.y  = clamp(a.y + a.vy, 10, CFG.H - 10);
  a.battery -= 0.004;
  a.depth   = clamp(a.depth + rng(-0.5, 0.5), 10, 300);
  a.status  = a.battery < 15 ? "RTB" : heat < 0.2 ? "SURVEY" : "SEARCH";

  // Trail
  a.trail = [{ x: a.x, y: a.y }, ...a.trail].slice(0, CFG.TRAIL);

  return a;
}

// ─── MAIN COMPONENT ───────────────────────────────────────────────────────────
export default function HydraSwarm() {
  const [agents, setAgents]     = useState(() => Array.from({ length: CFG.N_AGENTS }, (_, i) => makeAgent(i)));
  const [heatmap, setHeatmap]   = useState(initHeatmap);
  const [coverage, setCoverage] = useState(0);
  const [tick, setTick]         = useState(0);
  const [running, setRunning]   = useState(true);
  const [selected, setSelected] = useState(null);
  const canvasRef = useRef(null);
  const tRef      = useRef(0);

  // Simulation loop
  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => {
      tRef.current += CFG.TICK_MS;
      setAgents(prev => {
        const next = prev.map(a => stepAgent(a, prev, heatmap, tRef.current));

        // Update heatmap
        setHeatmap(hm => {
          const h = new Float32Array(hm);
          for (const a of next) {
            const ci = cellIdx(a.x, a.y);
            h[ci] = Math.min(1, h[ci] + 0.04);
          }
          // Compute coverage
          const covered = h.filter(v => v > 0.1).length;
          setCoverage(Math.round((covered / h.length) * 100));
          return h;
        });

        return next;
      });
      setTick(t => t + 1);
    }, CFG.TICK_MS);
    return () => clearInterval(id);
  }, [running, heatmap]);

  // Canvas render
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, CFG.W, CFG.H);

    // Background
    ctx.fillStyle = T.bg0;
    ctx.fillRect(0, 0, CFG.W, CFG.H);

    // Heatmap overlay
    const cw = CFG.W / GRID_COLS, ch = CFG.H / GRID_ROWS;
    for (let r = 0; r < GRID_ROWS; r++) {
      for (let c = 0; c < GRID_COLS; c++) {
        const v = heatmap[r * GRID_COLS + c];
        if (v > 0.01) {
          ctx.fillStyle = `rgba(0,229,212,${v * 0.18})`;
          ctx.fillRect(c * cw, r * ch, cw, ch);
        }
      }
    }

    // Grid lines
    ctx.strokeStyle = "rgba(26,48,80,0.5)";
    ctx.lineWidth = 0.5;
    for (let c = 0; c <= GRID_COLS; c++) { ctx.beginPath(); ctx.moveTo(c*cw,0); ctx.lineTo(c*cw,CFG.H); ctx.stroke(); }
    for (let r = 0; r <= GRID_ROWS; r++) { ctx.beginPath(); ctx.moveTo(0,r*ch); ctx.lineTo(CFG.W,r*ch); ctx.stroke(); }

    // Trails + agents
    for (const a of agents) {
      // Trail
      if (a.trail.length > 1) {
        ctx.beginPath();
        ctx.moveTo(a.trail[0].x, a.trail[0].y);
        for (let i = 1; i < a.trail.length; i++) {
          ctx.lineTo(a.trail[i].x, a.trail[i].y);
          ctx.strokeStyle = `${a.color}${Math.floor((1 - i/a.trail.length)*120).toString(16).padStart(2,'0')}`;
          ctx.lineWidth = 1.2;
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(a.trail[i].x, a.trail[i].y);
        }
      }

      // Sensor radius (selected only)
      if (selected === a.id) {
        ctx.beginPath();
        ctx.arc(a.x, a.y, CFG.SENSOR_R, 0, Math.PI * 2);
        ctx.strokeStyle = `${a.color}44`;
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      // Agent body
      ctx.beginPath();
      ctx.arc(a.x, a.y, 7, 0, Math.PI * 2);
      ctx.fillStyle = a.color;
      ctx.fill();
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 1;
      ctx.stroke();

      // Agent label
      ctx.fillStyle = T.textHi;
      ctx.font = `9px ${T.FM}`;
      ctx.fillText(`A${a.id}`, a.x + 9, a.y + 3);
    }
  }, [agents, heatmap, selected]);

  const sel = agents.find(a => a.id === selected);

  return (
    <div style={{ background: T.bg0, minHeight: "100vh", fontFamily: T.FH, color: T.text }}>
      <style>{FONTS}</style>

      {/* Header */}
      <div style={{ background: T.panel, borderBottom: `1px solid ${T.border}`, padding: "10px 20px", display: "flex", alignItems: "center", gap: 16 }}>
        <span style={{ color: T.teal, fontFamily: T.FM, fontSize: 18, fontWeight: 700 }}>HYDRASWARM v3.0</span>
        <span style={{ color: T.text, fontSize: 13 }}>Multi-Agent AUV Simulation · {CFG.N_AGENTS} Agents · Lévy-Flight Search</span>
        <div style={{ marginLeft: "auto", display: "flex", gap: 12 }}>
          <Chip label={`TICK ${tick}`} color={T.teal} />
          <Chip label={`COV ${coverage}%`} color={T.green} />
          <button onClick={() => setRunning(r => !r)}
            style={{ background: running ? T.red+"22" : T.green+"22", border: `1px solid ${running ? T.red : T.green}`, color: running ? T.red : T.green, padding: "4px 14px", borderRadius: 4, cursor: "pointer", fontFamily: T.FM, fontSize: 12 }}>
            {running ? "⏸ PAUSE" : "▶ RUN"}
          </button>
        </div>
      </div>

      <div style={{ display: "flex", gap: 0 }}>
        {/* Canvas */}
        <canvas ref={canvasRef} width={CFG.W} height={CFG.H}
          onClick={e => {
            const rect = e.target.getBoundingClientRect();
            const mx = e.clientX - rect.left, my = e.clientY - rect.top;
            const hit = agents.find(a => dist(a, { x: mx, y: my }) < 12);
            setSelected(hit ? hit.id : null);
          }}
          style={{ cursor: "crosshair", display: "block" }} />

        {/* Sidebar */}
        <div style={{ width: 220, background: T.panel, borderLeft: `1px solid ${T.border}`, padding: 12, overflowY: "auto", maxHeight: CFG.H }}>
          <div style={{ color: T.teal, fontFamily: T.FM, fontSize: 11, marginBottom: 8 }}>AGENT ROSTER</div>
          {agents.map(a => (
            <div key={a.id} onClick={() => setSelected(a.id === selected ? null : a.id)}
              style={{ padding: "6px 8px", marginBottom: 4, borderRadius: 4, cursor: "pointer",
                background: selected === a.id ? `${a.color}22` : "transparent",
                border: `1px solid ${selected === a.id ? a.color : T.border}` }}>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={{ color: a.color, fontFamily: T.FM, fontSize: 12 }}>AUV-{a.id}</span>
                <span style={{ fontSize: 10, color: a.status === "RTB" ? T.red : a.status === "SURVEY" ? T.amber : T.green }}>{a.status}</span>
              </div>
              <div style={{ fontSize: 10, color: T.text, marginTop: 2 }}>
                BAT {a.battery.toFixed(1)}% · DEPTH {a.depth.toFixed(0)}m
              </div>
              <BattBar pct={a.battery} color={a.color} />
            </div>
          ))}

          {sel && (
            <div style={{ marginTop: 12, padding: 8, background: "#0a1828", borderRadius: 4, border: `1px solid ${T.border}` }}>
              <div style={{ color: T.teal, fontFamily: T.FM, fontSize: 11, marginBottom: 6 }}>AUV-{sel.id} DETAIL</div>
              {[["X", sel.x.toFixed(1)], ["Y", sel.y.toFixed(1)],
                ["VX", sel.vx.toFixed(2)], ["VY", sel.vy.toFixed(2)],
                ["DEPTH", sel.depth.toFixed(1)+" m"], ["BATTERY", sel.battery.toFixed(2)+"%"]].map(([k,v]) => (
                <div key={k} style={{ display: "flex", justifyContent: "space-between", fontSize: 11, marginBottom: 2 }}>
                  <span style={{ color: T.text }}>{k}</span>
                  <span style={{ color: T.textHi, fontFamily: T.FM }}>{v}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── SUB-COMPONENTS ───────────────────────────────────────────────────────────
function Chip({ label, color }) {
  return (
    <span style={{ background: color+"18", border: `1px solid ${color}44`, color, padding: "2px 10px", borderRadius: 4, fontFamily: "'Share Tech Mono',monospace", fontSize: 12 }}>
      {label}
    </span>
  );
}

function BattBar({ pct, color }) {
  return (
    <div style={{ height: 3, background: "#1a3050", borderRadius: 2, marginTop: 4 }}>
      <div style={{ width: `${Math.max(0,pct)}%`, height: "100%", background: pct < 20 ? "#ff3355" : color, borderRadius: 2, transition: "width .4s" }} />
    </div>
  );
}
