// Made-up study data for designing the Data page. Nothing here is real.
// It has the same shape as the server classes (DayRecord, Prescription,
// Prompt, Participant), with the study code in place of the participant UUID.
// The numbers come from a seeded generator, so the page looks the same on every
// load.

const TODAY = "2026-12-16";

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pad = (n) => String(n).padStart(2, "0");
const addDays = (day, n) => {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const daysBetween = (a, b) =>
  Math.round((new Date(`${b}T12:00:00Z`) - new Date(`${a}T12:00:00Z`)) / 86400000);
const round = (x, places = 0) => {
  const k = 10 ** places;
  return Math.round(x * k) / k;
};

const MOTIVATORS = ["had_energy", "felt_well", "had_time", "think_helps", "like_them", "know_how"];
const BARRIERS = ["too_tired", "not_well", "didnt_feel_like", "no_time", "think_no_help", "dont_know_how"];
const OTHER_TEXT = ["Visitors all day", "Knee sore after stairs", "Forgot my watch was on charge", "Cold weather"];

function pick(rand, list, count) {
  const pool = [...list];
  const out = [];
  while (out.length < count && pool.length) {
    out.push(pool.splice(Math.floor(rand() * pool.length), 1)[0]);
  }
  return out;
}

function makeParticipant(index) {
  const rand = rng(9000 + index * 77);
  const code = `BFM-${101 + index}`;
  const startOffset = 8 + Math.floor(rand() * 62);
  const startDate = addDays(TODAY, -startOffset);
  const ended = rand() < 0.25 && startOffset > 25;
  const length = ended ? 14 + Math.floor(rand() * (startOffset - 12)) : startOffset + 1;
  const endDate = addDays(startDate, length - 1);

  const useMinutes = rand() < 0.3;
  const baseTarget = useMinutes ? 20 + 5 * Math.floor(rand() * 5) : 3000 + 500 * Math.floor(rand() * 9);
  const raiseOn = length > 20 ? 10 + Math.floor(rand() * 8) : null;
  const motivation = 0.55 + rand() * 0.35;      // chance of meeting the target early on
  const fade = rand() * 0.012;                   // motivation lost per day
  const baseRhr = 58 + Math.floor(rand() * 22);
  const baseHrv = 25 + Math.floor(rand() * 40);
  const wearHabit = 0.72 + rand() * 0.24;        // how often the watch is worn all day
  const tz = rand() < 0.85 ? -360 : -300;

  const prescriptions = [];
  const targetFor = (i) => (raiseOn !== null && i >= raiseOn
    ? baseTarget + (useMinutes ? 5 : 500) : baseTarget);
  prescriptions.push({
    studyCode: code,
    targetType: useMinutes ? "exercise_minutes" : "steps",
    targetValue: baseTarget,
    startDate,
    endDate: raiseOn !== null ? addDays(startDate, raiseOn - 1) : null,
  });
  if (raiseOn !== null) {
    prescriptions.push({
      studyCode: code,
      targetType: useMinutes ? "exercise_minutes" : "steps",
      targetValue: targetFor(raiseOn),
      startDate: addDays(startDate, raiseOn),
      endDate: null,
    });
  }

  const days = [];
  const prompts = [];
  for (let i = 0; i < length; i++) {
    const date = addDays(startDate, i);
    const isToday = date === TODAY;
    const target = targetFor(i);
    const worn = rand() < wearHabit;
    const wearFraction = worn ? round(0.8 + rand() * 0.19, 2) : round(rand() * 0.3, 2);
    const unworn = wearFraction < 0.1;
    const pMeet = Math.max(0.08, motivation - fade * i + (rand() - 0.5) * 0.1);
    const meet = rand() < pMeet;
    const level = meet ? 1.02 + rand() * 0.55 : 0.25 + rand() * 0.7;
    const stepsFull = Math.round((useMinutes ? 5200 : target) * level * (0.9 + rand() * 0.2));
    const steps = unworn ? null : Math.round(stepsFull * Math.min(1, 0.35 + wearFraction));
    const exerciseMinutes = unworn ? null
      : Math.round((useMinutes ? target * level : 8 + rand() * 24 * level) * (0.35 + wearFraction) / 1.35);
    const actual = unworn ? null : (useMinutes ? exerciseMinutes : steps);

    let outcomeStatus = null;
    if (!isToday) {
      outcomeStatus = actual === null ? "unobservable" : (actual >= target ? "met" : "not_met");
    }

    const answered = !unworn && rand() < 0.88;
    let didExercise = null;
    let reasons = null;
    let otherText = null;
    let checkInAnsweredAt = null;
    if (answered) {
      // At 6 pm the patient says whether they exercised that day.
      const said = rand() < (meet ? 0.82 : 0.28);
      didExercise = said;
      reasons = pick(rand, said ? MOTIVATORS : BARRIERS, 1 + Math.floor(rand() * 3));
      if (rand() < 0.1) {
        reasons.push("other");
        if (rand() < 0.7) otherText = OTHER_TEXT[Math.floor(rand() * OTHER_TEXT.length)];
      }
      const minute = Math.floor(rand() * 50);
      checkInAnsweredAt = `${date}T${pad(18 + (minute > 55 ? 1 : 0))}:${pad(minute)}:00`;
    }
    prompts.push({
      studyCode: code, date, studyDay: i, kind: "daily_checkin", trigger: "scheduled",
      itemId: "exercise_yes_no", sentAt: `${date}T18:00:00`, tzOffsetMinutes: tz,
      outcome: answered ? "answered" : (rand() < 0.5 ? "dismissed" : "expired"),
      answeredAt: checkInAnsweredAt, level: null, scaleMax: null,
    });

    const sleepy = 410 + rand() * 120;
    days.push({
      studyCode: code, date, studyDay: i, tzOffsetMinutes: tz,
      steps,
      distanceM: steps === null ? null : Math.round(steps * (0.68 + rand() * 0.08)),
      exerciseMinutes,
      standMinutes: unworn ? null : Math.round(300 + rand() * 280 * wearFraction),
      workoutCount: unworn ? null : (rand() < 0.35 ? 1 : 0),
      heartRateMean: unworn ? null : round(baseRhr + 12 + rand() * 12, 1),
      restingHr: unworn ? null : round(baseRhr + (rand() - 0.5) * 6, 1),
      walkingHr: unworn ? null : round(baseRhr + 30 + rand() * 14, 1),
      hrvSdnn: unworn ? null : round(baseHrv + (rand() - 0.5) * 18, 1),
      respiratoryRate: unworn ? null : round(14 + rand() * 3, 1),
      spo2: unworn ? null : round(95 + rand() * 4, 1),
      vo2max: i % 7 === 0 && !unworn ? round(24 + rand() * 6, 1) : null,
      wristTempC: unworn ? null : round(35.2 + rand() * 1.2, 2),
      sleepMinutes: rand() < 0.12 ? null : Math.round(sleepy),
      wearFraction,
      batteryMinPct: Math.round(8 + rand() * 40),
      chargingMinutes: Math.round(40 + rand() * 80),
      sampleCounts: unworn ? { steps: 0 } : { steps: 120 + Math.floor(rand() * 300), heart_rate: 150 + Math.floor(rand() * 500) },
      targetType: useMinutes ? "exercise_minutes" : "steps",
      targetValue: target, actualValue: actual, outcomeStatus,
      didExercise, reasons, otherText, checkInAnsweredAt,
    });
  }

  // Some active watches have not synced for a few days: those days have no rows.
  if (!ended && rand() < 0.3) days.splice(-(2 + Math.floor(rand() * 3)));
  const keep = new Set(days.map((d) => d.date));
  const keptPrompts = prompts.filter((p) => keep.has(p.date));

  const lastUploadAt = `${ended ? endDate : TODAY}T${pad(7 + Math.floor(rand() * 12))}:${pad(Math.floor(rand() * 60))}:00`;
  return {
    participant: {
      studyCode: code, startDate, endDate: ended ? endDate : null,
      status: ended ? "ended" : "active", lastUploadAt, appVersion: "1.0 (2)",
    },
    days, prescriptions, prompts: keptPrompts,
  };
}

export function demoData() {
  const parts = Array.from({ length: 14 }, (_, i) => makeParticipant(i));
  return {
    isDemo: true,
    today: TODAY,
    participants: parts.map((p) => p.participant),
    days: parts.flatMap((p) => p.days),
    prescriptions: parts.flatMap((p) => p.prescriptions),
    prompts: parts.flatMap((p) => p.prompts),
  };
}

export { addDays, daysBetween };
