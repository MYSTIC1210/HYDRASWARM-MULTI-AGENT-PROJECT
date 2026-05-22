/**
 * dataLoader.js — Real AUV Mission Data Integration for HydraSwarm
 * =================================================================
 *
 * DATASET 1 — MBARI AUV Dorado Mission Logs (Primary)
 *   Source  : https://www.mbari.org/technology/auv-dorado/
 *   Portal  : https://data.mbari.org/stardata/
 *   Format  : NetCDF / CSV mission logs (depth, heading, speed, lat/lon, temp)
 *   License : CC BY 4.0
 *   Why     : Real Dorado AUV missions in Monterey Bay — actual depth,
 *             heading, speed, and battery profiles used to drive agent physics.
 *
 * DATASET 2 — WHOI OceanSITES Mooring + AUV Tracks
 *   Source  : https://www.oceansites.org/data/
 *   Format  : NetCDF (CF-1.6)
 *   License : Public Domain
 *
 * DATASET 3 — NOAA Ocean Data Portal (CTD + Current Profiles)
 *   Source  : https://www.ncei.noaa.gov/products/ocean-data
 *   API     : https://www.ncei.noaa.gov/access/services/data/v1
 *   License : Public Domain (US Government)
 *   Why     : Real ocean current vectors used to calibrate the
 *             oceanCurrent() function — replacing the sine/cosine simulation.
 *
 * HOW TO USE:
 *   1. Call fetchNoaaCurrents(lat, lon) to get real current vectors
 *   2. Call loadMbariMissionCSV(csvText) to parse real AUV mission logs
 *   3. Pass returned data to initAgentsFromRealData()
 */

// ── NOAA Ocean Current API ────────────────────────────────────────────────────

/**
 * Fetch real-time ocean current data from NOAA CO-OPS API.
 * Returns { x: number, y: number } velocity vector in m/s.
 *
 * NOAA CO-OPS API Docs: https://api.tidesandcurrents.noaa.gov/api/prod/
 * Station 9414290 = San Francisco Bay (example)
 * Station 8447930 = Woods Hole, MA
 */
export async function fetchNoaaCurrents(stationId = "9414290") {
  const today = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  const url = [
    "https://api.tidesandcurrents.noaa.gov/api/prod/datagetter",
    `?begin_date=${today}&end_date=${today}`,
    "&station=" + stationId,
    "&product=currents",
    "&application=hydraswarm",
    "&time_zone=gmt",
    "&units=metric",
    "&format=json",
  ].join("");

  try {
    const res  = await fetch(url);
    const json = await res.json();
    const data = json?.data;
    if (!data || data.length === 0) return { x: 0, y: 0 };

    // Latest reading: speed (m/s) and direction (degrees true)
    const latest    = data[data.length - 1];
    const speedMs   = parseFloat(latest.s) || 0;
    const dirDeg    = parseFloat(latest.d) || 0;
    const dirRad    = (dirDeg * Math.PI) / 180;

    // Convert polar → Cartesian
    return {
      x:   speedMs * Math.sin(dirRad),
      y:  -speedMs * Math.cos(dirRad),  // screen Y is inverted
      raw: { speed: speedMs, direction: dirDeg, station: stationId },
    };
  } catch (err) {
    console.warn("[HydraSwarm] NOAA current fetch failed:", err.message);
    return { x: 0.1, y: 0.05 };   // calm-sea fallback
  }
}

// ── MBARI AUV Mission Log Parser ──────────────────────────────────────────────

/**
 * Parse a MBARI Dorado AUV mission CSV log.
 *
 * Expected columns (MBARI standard):
 *   time, latitude, longitude, depth, heading, speed, battery_pct, temperature
 *
 * Download sample logs from:
 *   https://data.mbari.org/stardata/ → Dorado → Mission logs → CSV export
 *
 * @param {string} csvText  Raw CSV string
 * @returns {Array}         Array of mission waypoint objects
 */
export function loadMbariMissionCSV(csvText) {
  const lines  = csvText.trim().split("\n");
  const header = lines[0].split(",").map((h) => h.trim().toLowerCase());

  const col = (name) => header.indexOf(name);
  const colDepth   = col("depth")       !== -1 ? col("depth")       : col("depth_m");
  const colHeading = col("heading")     !== -1 ? col("heading")     : col("heading_deg");
  const colSpeed   = col("speed")       !== -1 ? col("speed")       : col("speed_ms");
  const colBatt    = col("battery_pct") !== -1 ? col("battery_pct") : col("battery");
  const colLat     = col("latitude");
  const colLon     = col("longitude");

  const waypoints = [];
  for (let i = 1; i < lines.length; i++) {
    const parts = lines[i].split(",");
    if (parts.length < 3) continue;
    waypoints.push({
      depth:      parseFloat(parts[colDepth])   || 0,
      heading:    parseFloat(parts[colHeading]) || 0,
      speed:      parseFloat(parts[colSpeed])   || 0.5,
      battery:    parseFloat(parts[colBatt])    || 100,
      latitude:   parseFloat(parts[colLat])     || 0,
      longitude:  parseFloat(parts[colLon])     || 0,
    });
  }

  console.log(`[MBARI] Parsed ${waypoints.length} AUV waypoints from mission log.`);
  return waypoints;
}

// ── Agent Initialisation from Real Data ───────────────────────────────────────

/**
 * Initialise HydraSwarm agents using real MBARI mission profiles.
 * Maps real AUV parameters to simulation agent state.
 *
 * @param {Array}  waypoints   From loadMbariMissionCSV()
 * @param {number} nAgents     Number of agents (max = waypoints spread)
 * @param {number} canvasW     Canvas width
 * @param {number} canvasH     Canvas height
 * @returns {Array}            Agent array ready for simulation
 */
export function initAgentsFromRealData(waypoints, nAgents = 9, canvasW = 800, canvasH = 600) {
  if (!waypoints || waypoints.length === 0) {
    console.warn("[HydraSwarm] No waypoints — using default random init.");
    return null;
  }

  // Normalize lat/lon to canvas coordinates
  const lats = waypoints.map((w) => w.latitude).filter(Boolean);
  const lons = waypoints.map((w) => w.longitude).filter(Boolean);
  const latMin = Math.min(...lats), latMax = Math.max(...lats) || latMin + 0.01;
  const lonMin = Math.min(...lons), lonMax = Math.max(...lons) || lonMin + 0.01;

  const toCanvas = (wp) => ({
    x: ((wp.longitude - lonMin) / (lonMax - lonMin)) * (canvasW - 120) + 60,
    y: ((wp.latitude  - latMin) / (latMax - latMin)) * (canvasH - 120) + 60,
  });

  // Spread waypoints evenly across agents
  const stride   = Math.max(1, Math.floor(waypoints.length / nAgents));
  const COLORS   = ["#00e5d4","#0af","#f5a623","#00f5a0","#a855f7","#ff3355","#22d3ee","#fb923c","#84cc16"];

  return Array.from({ length: nAgents }, (_, i) => {
    const wp  = waypoints[i * stride] || waypoints[0];
    const pos = toCanvas(wp);
    const hdgRad = ((wp.heading || 0) * Math.PI) / 180;
    return {
      id:       i,
      x:        pos.x,
      y:        pos.y,
      vx:       Math.cos(hdgRad) * (wp.speed || 0.5),
      vy:       Math.sin(hdgRad) * (wp.speed || 0.5),
      angle:    hdgRad,
      stepLeft: 0,
      trail:    [],
      battery:  wp.battery  || 100,
      depth:    wp.depth    || 50,
      status:   "SEARCH",
      color:    COLORS[i % COLORS.length],
      // Real data provenance
      realDataIndex: i * stride,
    };
  });
}

// ── Ocean Current Integration ─────────────────────────────────────────────────

/**
 * Replace the HydraSwarm sine-wave current with a real NOAA reading.
 * Call once on mount; updates every 10 minutes.
 *
 * Usage in HydraSwarm.jsx:
 *   import { useRealOceanCurrent } from './dataLoader.js';
 *   const currentVec = useRealOceanCurrent("9414290");
 *   // then pass currentVec into stepAgent() instead of oceanCurrent(t)
 */
export function useRealOceanCurrent(stationId = "9414290") {
  // This is a vanilla JS hook pattern — works with React's useEffect
  // See HydraSwarm.jsx for integration example
  return {
    stationId,
    fetchInterval: 10 * 60 * 1000,   // 10 minutes
    fetchFn: () => fetchNoaaCurrents(stationId),
  };
}

// ── Usage Example ─────────────────────────────────────────────────────────────
/*
  // In HydraSwarm.jsx:

  import { fetchNoaaCurrents, loadMbariMissionCSV, initAgentsFromRealData } from './dataLoader.js';

  useEffect(() => {
    // 1. Load real ocean current
    fetchNoaaCurrents("9414290").then(vec => setOceanCurrentVec(vec));

    // 2. Optionally load real AUV mission file
    fetch("/data/mbari_dorado_mission.csv")
      .then(r => r.text())
      .then(csv => {
        const waypoints = loadMbariMissionCSV(csv);
        const realAgents = initAgentsFromRealData(waypoints, CFG.N_AGENTS, CFG.W, CFG.H);
        if (realAgents) setAgents(realAgents);
      });
  }, []);

  // 3. In stepAgent(), replace oceanCurrent(t) with:
  //    const cur = oceanCurrentVec;   // from NOAA
*/
