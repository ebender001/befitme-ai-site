// Builds the statistician download: a ZIP of CSV files plus a data dictionary.
// Everything runs in the browser from rows the page already holds, so the
// export carries no more than the viewer shows: the study code only, no
// participant UUIDs, no watch numbers. The free-text "Other" note is left out
// unless it is switched on.

const FILES = {
  participants: "participants.csv",
  days: "participant_days.csv",
  prescriptions: "prescriptions.csv",
  prompts: "prompts.csv",
  dictionary: "data_dictionary.csv",
};

// column: [name, description, type]
const PARTICIPANT_COLUMNS = [
  ["study_code", "Participant code assigned by the study coordinator, e.g. BFM-101.", "text"],
  ["start_date", "First day the watch was worn in the study (local calendar date).", "date"],
  ["end_date", "Day of the last record for participants whose watch was handed back. Empty while active.", "date"],
  ["status", "active, or ended after handback.", "text"],
  ["days_observed", "Number of daily records uploaded.", "integer"],
  ["last_upload_at", "When data was last received from the watch (UTC).", "datetime"],
  ["app_version", "App version and build that last uploaded.", "text"],
];

const DAY_COLUMNS = [
  ["study_code", "Participant code.", "text"],
  ["date", "Local calendar date of the record (YYYY-MM-DD).", "date"],
  ["study_day", "Days since the participant's first record (0 is the first day).", "integer"],
  ["tz_offset_minutes", "Minutes the watch's clock was ahead of UTC that day. Add it to a UTC timestamp for local time.", "integer"],
  ["steps", "Steps recorded by the watch. Empty means not recorded, not zero.", "integer"],
  ["distance_m", "Walking and running distance in metres.", "integer"],
  ["exercise_minutes", "Apple exercise minutes.", "integer"],
  ["stand_minutes", "Minutes the participant stood.", "integer"],
  ["workout_count", "Workouts started on the watch.", "integer"],
  ["heart_rate_mean", "Mean heart rate (beats/min).", "number"],
  ["resting_hr", "Resting heart rate (beats/min).", "number"],
  ["walking_hr", "Walking heart rate average (beats/min).", "number"],
  ["hrv_sdnn_ms", "Heart rate variability, SDNN (ms).", "number"],
  ["respiratory_rate", "Respiratory rate (breaths/min).", "number"],
  ["spo2_pct", "Blood oxygen saturation (%).", "number"],
  ["vo2max", "Cardio fitness estimate (mL/kg/min); measured only occasionally.", "number"],
  ["wrist_temp_c", "Sleeping wrist temperature (C).", "number"],
  ["sleep_minutes", "Minutes asleep the night ending on this date.", "integer"],
  ["wear_fraction", "Fraction of the day the watch was worn (0 to 1). Use it to tell unworn days from inactive days.", "number"],
  ["battery_min_pct", "Lowest battery level during the day (%).", "integer"],
  ["charging_minutes", "Minutes on the charger.", "integer"],
  ["target_type", "What the day's goal measured (steps or exercise_minutes).", "text"],
  ["target_value", "The goal for the day.", "number"],
  ["actual_value", "What the watch recorded for that goal.", "number"],
  ["outcome_status", "met, not_met, or unobservable (watch not worn). Empty for today.", "text"],
  ["did_exercise", "Answer to the 6 pm check-in: did the participant exercise today. 1 yes, 0 no.", "boolean"],
  ["check_in_reasons", "Reasons chosen at the check-in, separated by semicolons.", "text"],
  ["check_in_other_text", "Free-text note typed under Other. Present only when the note switch is on.", "text"],
  ["check_in_answered_at", "When the check-in was answered (UTC).", "datetime"],
  ["adherent_next_day", "Derived at export. 1 if the next calendar day's outcome was met, 0 if not met. Empty if the next day is unobservable or missing. This is the prediction label for the 6 pm check-in.", "boolean"],
];

const PRESCRIPTION_COLUMNS = [
  ["study_code", "Participant code.", "text"],
  ["target_type", "steps or exercise_minutes.", "text"],
  ["target_value", "The daily target.", "number"],
  ["start_date", "First day the target applied.", "date"],
  ["end_date", "Last day the target applied. Empty if still in force.", "date"],
];

const PROMPT_COLUMNS = [
  ["study_code", "Participant code.", "text"],
  ["date", "Local date of the prompt.", "date"],
  ["study_day", "Days since the participant's first record.", "integer"],
  ["kind", "daily_checkin or intraday.", "text"],
  ["trigger", "What caused the prompt.", "text"],
  ["item_id", "Which question was asked.", "text"],
  ["sent_at", "When the prompt was due (UTC).", "datetime"],
  ["tz_offset_minutes", "Minutes the watch's clock was ahead of UTC.", "integer"],
  ["outcome", "answered, dismissed, or expired.", "text"],
  ["answered_at", "When it was answered (UTC).", "datetime"],
];

const TABLES = {
  participants: { file: FILES.participants, columns: PARTICIPANT_COLUMNS },
  days: { file: FILES.days, columns: DAY_COLUMNS },
  prescriptions: { file: FILES.prescriptions, columns: PRESCRIPTION_COLUMNS },
  prompts: { file: FILES.prompts, columns: PROMPT_COLUMNS },
};

export const EXPORT_TABLES = [
  { key: "participants", label: "Participants", file: FILES.participants,
    detail: "One row per participant: dates, status, days observed." },
  { key: "days", label: "Participant days", file: FILES.days,
    detail: "The main table: one row per participant per day, with the next-day label." },
  { key: "prescriptions", label: "Prescriptions", file: FILES.prescriptions,
    detail: "Each daily target and the dates it applied." },
  { key: "prompts", label: "Prompts", file: FILES.prompts,
    detail: "Each 6 pm check-in and whether it was answered." },
];

// ---- CSV -------------------------------------------------------------------

const cell = (value) => {
  if (value === null || value === undefined) return "";
  let text = typeof value === "boolean" ? (value ? "1" : "0") : String(value);
  // A leading = + - @ would run as a formula if opened in Excel.
  if (/^[=+\-@\t\r]/.test(text) && typeof value === "string") text = `'${text}`;
  return /[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
};

const csv = (header, rows) =>
  [header.map(cell).join(","), ...rows.map((r) => r.map(cell).join(","))].join("\r\n") + "\r\n";

// ---- Rows ------------------------------------------------------------------

const nextDay = (date) => {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
};

/** 1 if tomorrow's outcome was met, 0 if not met, empty if unknown. */
function nextDayLabels(days) {
  const outcome = new Map(days.map((d) => [`${d.studyCode}|${d.date}`, d.outcomeStatus]));
  return (d) => {
    const next = outcome.get(`${d.studyCode}|${nextDay(d.date)}`);
    return next === "met" ? 1 : next === "not_met" ? 0 : null;
  };
}

function dayRow(d, label, includeNote) {
  return [
    d.studyCode, d.date, d.studyDay, d.tzOffsetMinutes,
    d.steps, d.distanceM, d.exerciseMinutes, d.standMinutes, d.workoutCount,
    d.heartRateMean, d.restingHr, d.walkingHr, d.hrvSdnn, d.respiratoryRate,
    d.spo2, d.vo2max, d.wristTempC, d.sleepMinutes, d.wearFraction,
    d.batteryMinPct, d.chargingMinutes,
    d.targetType, d.targetValue, d.actualValue, d.outcomeStatus,
    d.didExercise, d.reasons ? d.reasons.join(";") : null,
    includeNote ? d.otherText : null, d.checkInAnsweredAt, label(d),
  ];
}

/**
 * data: { participants, days, prescriptions, prompts } (study codes only)
 * options: { tables: Set of keys, includeNote: boolean, codes: Set of study codes }
 * Returns [{ name, text }] in the order they go into the ZIP.
 */
export function buildExportFiles(data, { tables, includeNote, codes }) {
  const keep = (row) => codes.has(row.studyCode);
  const participants = data.participants.filter(keep);
  const days = data.days.filter(keep)
    .sort((a, b) => a.studyCode.localeCompare(b.studyCode) || a.date.localeCompare(b.date));
  const label = nextDayLabels(data.days);
  const daysObserved = new Map();
  for (const d of days) daysObserved.set(d.studyCode, (daysObserved.get(d.studyCode) ?? 0) + 1);

  const built = {
    participants: participants.map((p) => [
      p.studyCode, p.startDate, p.endDate, p.status,
      daysObserved.get(p.studyCode) ?? 0, p.lastUploadAt, p.appVersion]),
    days: days.map((d) => dayRow(d, label, includeNote)),
    prescriptions: data.prescriptions.filter(keep).map((p) => [
      p.studyCode, p.targetType, p.targetValue, p.startDate, p.endDate]),
    prompts: data.prompts.filter(keep).map((p) => [
      p.studyCode, p.date, p.studyDay, p.kind, p.trigger, p.itemId,
      p.sentAt, p.tzOffsetMinutes, p.outcome, p.answeredAt]),
  };

  const files = [];
  const dictionary = [];
  for (const [key, table] of Object.entries(TABLES)) {
    if (!tables.has(key)) continue;
    let columns = table.columns;
    let rows = built[key];
    if (key === "days" && !includeNote) {
      const at = columns.findIndex((c) => c[0] === "check_in_other_text");
      columns = columns.filter((_, i) => i !== at);
      rows = rows.map((r) => r.filter((_, i) => i !== at));
    }
    files.push({ name: table.file, text: csv(columns.map((c) => c[0]), rows) });
    for (const [name, description, type] of columns) {
      dictionary.push([table.file, name, type, description]);
    }
  }
  files.push({
    name: FILES.dictionary,
    text: csv(["file", "column", "type", "description"], dictionary),
  });
  return files;
}

// ---- ZIP (stored, no compression) -----------------------------------------

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes) {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function dosDateTime(date) {
  const time = (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1);
  const day = ((date.getFullYear() - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
  return { time, day };
}

/** files: [{ name, text }] -> Uint8Array of a valid .zip. */
export function makeZip(files, now = new Date()) {
  const encoder = new TextEncoder();
  const { time, day } = dosDateTime(now);
  const parts = [];
  const central = [];
  let offset = 0;

  for (const file of files) {
    const name = encoder.encode(file.name);
    const data = encoder.encode(file.text);
    const crc = crc32(data);

    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x0800, true);            // UTF-8 names
    local.setUint16(8, 0, true);                 // stored
    local.setUint16(10, time, true);
    local.setUint16(12, day, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, data.length, true);
    local.setUint32(22, data.length, true);
    local.setUint16(26, name.length, true);
    local.setUint16(28, 0, true);
    parts.push(new Uint8Array(local.buffer), name, data);

    const entry = new DataView(new ArrayBuffer(46));
    entry.setUint32(0, 0x02014b50, true);
    entry.setUint16(4, 20, true);
    entry.setUint16(6, 20, true);
    entry.setUint16(8, 0x0800, true);
    entry.setUint16(10, 0, true);
    entry.setUint16(12, time, true);
    entry.setUint16(14, day, true);
    entry.setUint32(16, crc, true);
    entry.setUint32(20, data.length, true);
    entry.setUint32(24, data.length, true);
    entry.setUint16(28, name.length, true);
    entry.setUint32(42, offset, true);
    central.push(new Uint8Array(entry.buffer), name);

    offset += 30 + name.length + data.length;
  }

  const centralSize = central.reduce((n, p) => n + p.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, centralSize, true);
  end.setUint32(16, offset, true);

  const all = [...parts, ...central, new Uint8Array(end.buffer)];
  const out = new Uint8Array(all.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of all) { out.set(p, at); at += p.length; }
  return out;
}
