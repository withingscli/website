import { COLOURS } from "./body.js";

const row = (fields) => `{ ${Object.entries(fields).map(([key, value]) => `"${key}": ${JSON.stringify(value)}`).join(", ")} }`;

const WEIGHT = 72.3;
const READINGS = {
  muscle_mass: { value: 56.1, unit: "kg" },
  hydration: { value: 41.2, unit: "kg" },
  fat_mass_weight: { value: 13.3, unit: "kg" },
  bone_mass: { value: 2.9, unit: "kg" },
};
const MUSCLE = { right_arm: 3.3, left_arm: 3.2, torso: 27.4, right_leg: 9.6, left_leg: 9.5 };

const SIGNAL = [4, 9, 31, 58, 27, -41, 312, 968, -204, 18, 61, 112, 74, 12, 3];
const ECG_BPM = 61;
const PRESSURE = { systolic: 118, diastolic: 76, pulse: 61 };

const LEVELS = { deep: 0, light: 1, rem: 2, awake: 3 };
export const STAGES = [
  ["awake", 8], ["light", 34], ["deep", 52], ["light", 26], ["rem", 18], ["light", 44], ["deep", 38],
  ["light", 30], ["rem", 31], ["awake", 6], ["light", 48], ["deep", 17], ["rem", 42], ["light", 24], ["awake", 9],
];
const hypnogram = STAGES.map(([name, minutes]) => [LEVELS[name], minutes]);

export const STEPS = [
  6120, 8430, 11020, 7280, 9640, 4310, 3890, 8120, 10240, 12180, 7740, 6630, 13920, 5210, 4480,
  9310, 8870, 10760, 11930, 7050, 14210, 5890, 8020, 9480, 12640, 6910, 7830, 15120, 6240, 9930,
];

const clock = (minutes) => {
  const total = 22 * 60 + 48 + minutes;
  const day = total >= 1440 ? "30" : "29";
  const pad = (value) => String(value).padStart(2, "0");
  return `2026-11-${day}T${pad(Math.floor(total / 60) % 24)}:${pad(total % 60)}:00Z`;
};

function sleepSegments() {
  let passed = 0;
  return STAGES.map(([name, minutes]) => {
    const segment = row({ state_name: name, duration_seconds: minutes * 60, start: clock(passed) });
    passed += minutes;
    return `    ${segment},`;
  });
}

export const DEMOS = {
  weighins: {
    command: "wcli weighins --latest --pretty",
    lines: [
      "{",
      '  "weighins": [ {',
      '    "time": "2026-11-30T07:12:00+01:00",',
      '    "model_name": "BodyFit",',
      '    "readings": {',
      `      "weight": ${row({ value: WEIGHT, unit: "kg" })},`,
      ...Object.entries(READINGS).map(([key, reading]) => `      "${key}": ${row(reading)},`),
      '      "muscle_mass_segments": { "segments": {',
      ...Object.entries(MUSCLE).map(([limb, value]) => `        "${limb}": ${row({ value })},`),
      "      } }",
      "    }",
      "  } ],",
      '  "count": 1, "more": false',
      "}",
    ],
    marks: Object.keys(READINGS),
    say: "Four halos: muscle, water, fat and bone, each as a share of 72.3 kg. The lit limb is the segment being read.",
    scene: {
      figure: "gauges",
      options: { values: Object.values(READINGS).map(({ value }) => value / WEIGHT) },
      colours: COLOURS.phosphor,
      limbs: Object.keys(MUSCLE),
      bpm: ECG_BPM,
    },
  },
  ecg: {
    command: "wcli ecg-signal --signalid 4711 --pretty",
    lines: [
      "{",
      '  "signalid": 4711,',
      '  "signal": [',
      `    ${SIGNAL.slice(0, 8).join(", ")},`,
      `    ${SIGNAL.slice(8).join(", ")}, …`,
      "  ],",
      '  "signal_unit": "µV",',
      '  "sampling_frequency_hz": 300,',
      '  "duration_seconds": 30,',
      '  "wearposition_name": "left_wrist",',
      '  "model_name": "ScanWatch",',
      `  "heart_rate": ${row({ value: ECG_BPM, unit: "bpm" })}`,
      "}",
    ],
    marks: ["signal", "heart_rate"],
    say: `A waveform like this one, wrapped around the chest. The heart on screen beats at the recorded ${ECG_BPM} bpm.`,
    scene: { figure: "trace", options: { beats: 6 }, colours: COLOURS.pulse, bpm: ECG_BPM, turning: -0.32 },
  },
  bp: {
    command: "wcli bp --latest --pretty",
    lines: [
      "{",
      '  "measures": [',
      `    ${row({ key: "systolic_bp", value: PRESSURE.systolic, unit: "mmHg" })},`,
      `    ${row({ key: "diastolic_bp", value: PRESSURE.diastolic, unit: "mmHg" })},`,
      `    ${row({ key: "heart_pulse", value: PRESSURE.pulse, unit: "bpm" })}`,
      "  ],",
      '  "count": 3, "more": false',
      "}",
    ],
    marks: ["systolic_bp", "diastolic_bp"],
    say: `Two bright arcs: ${PRESSURE.systolic} over ${PRESSURE.diastolic}, where a full turn is 200 mmHg. The rings carry the pulse down the body.`,
    scene: {
      figure: "pressure",
      options: { systolic: PRESSURE.systolic, diastolic: PRESSURE.diastolic },
      colours: COLOURS.pressure, bpm: PRESSURE.pulse, descends: 0.09,
    },
  },
  sleep: {
    command: "wcli sleep-stages --pretty",
    lines: ["{", '  "segments": [', ...sleepSegments(), "  ],", `  "count": ${STAGES.length}`, "}"],
    marks: ["state_name"],
    say: `One night around the body: ${STAGES.length} stages from deep sleep, lowest, to awake, highest.`,
    scene: { figure: "night", options: { stages: hypnogram }, colours: COLOURS.night, bpm: 54, turning: 0.22, breathes: 0.03 },
  },
  activity: {
    command: "wcli activity --start 2026-11-01 --pretty",
    lines: [
      "{",
      '  "activities": [',
      ...STEPS.map((steps, day) => `    ${row({ date: `2026-11-${String(day + 1).padStart(2, "0")}`, steps })},`),
      "  ],",
      `  "count": ${STEPS.length}`,
      "}",
    ],
    marks: ["steps"],
    say: `November as a skyline: ${STEPS.length} days of steps, one tower each.`,
    scene: { figure: "month", options: { days: STEPS }, colours: COLOURS.daylight, bpm: 96, turning: 0.14 },
  },
};

export const SCENES = {
  scale: {
    view: { yaw: 0.62, pitch: 0.20, distance: 4.7, target: [0, 0.84, 0], shift: [-0.44, 0] },
    tallView: { yaw: 0.5, pitch: 0.16, distance: 6.6, target: [0, 0.86, 0], shift: [0, 0.40] },
    scene: DEMOS.weighins.scene,
  },
  heart: {
    view: { yaw: -0.52, pitch: 0.04, distance: 2.15, target: [0, 1.36, 0], shift: [0.44, 0.02], halo: 0, zoom: 1 },
    tallView: { yaw: -0.35, pitch: 0.04, distance: 3.7, target: [0, 1.25, 0], shift: [0, 0.42], halo: 0, zoom: 1 },
    scene: { ...DEMOS.ecg.scene, options: { beats: 6, height: 1.24, reach: 0.30 } },
  },
  sleep: {
    view: { yaw: 0.16, pitch: 0.27, distance: 5.0, target: [0, 0.42, 0], shift: [0, 0.34], float: 1, scale: 0, halo: 0 },
    tallView: { yaw: 0.5, pitch: 0.34, distance: 9.4, target: [0, 0.42, 0], shift: [0, 0.44], float: 1, scale: 0, halo: 0 },
    scene: { figure: "terrain", options: { stages: hypnogram }, colours: COLOURS.night, bpm: 54, turning: 0 },
  },
  run: {
    view: { yaw: 0.98, pitch: 0.25, distance: 5.7, target: [0, 0.78, 0], shift: [-0.36, 0.02], run: 1, scale: 0, halo: 0 },
    tallView: { yaw: 0.9, pitch: 0.24, distance: 8.8, target: [0, 0.78, 0], shift: [0, 0.42], run: 1, scale: 0, halo: 0 },
    scene: { figure: "month", options: { days: STEPS }, colours: COLOURS.daylight, bpm: 142, turning: 0.10 },
  },
  finale: {
    view: { yaw: 1.05, pitch: 0.04, distance: 4.5, target: [0, 0.95, 0], shift: [0, -0.06], run: 1, scale: 0, halo: 0 },
    tallView: { yaw: 0.95, pitch: 0.05, distance: 8.2, target: [0, 0.95, 0], shift: [0, -0.13], run: 1, scale: 0, halo: 0 },
    scene: { figure: "orbit", colours: COLOURS.pulse, bpm: 142, turning: 0.5 },
  },
};
export const TALL_HERO_VIEW = { yaw: -0.3, pitch: 0.12, distance: 7.1, target: [0, 0.86, 0], shift: [0, 0.03] };
