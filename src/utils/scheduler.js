export function getTodayISO() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function addDaysISO(days) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function timeToMinutes(timeStr) {
  if (!timeStr) return 9 * 60;
  const [h, m] = timeStr.split(':').map(Number);
  return h * 60 + (m || 0);
}

export function minutesToTime(totalMins) {
  const clamped = Math.max(0, Math.min(23 * 60 + 45, totalMins));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function formatTime12h(timeStr) {
  if (!timeStr) return '—';
  const [h, m] = timeStr.split(':').map(Number);
  const period = h >= 12 ? 'PM' : 'AM';
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}:${String(m).padStart(2, '0')} ${period}`;
}

export function computePriority(item, now = new Date()) {
  const importance = Number(item.importance || 3);
  let score = importance * 16;

  // Category weight
  if (item.category === 'exam') score += 18;
  else if (item.category === 'appointment') score += 10;
  else if (item.category === 'task') score += 6;
  else if (item.category === 'study') score += 5;

  // Urgency from deadline
  if (item.deadline) {
    const deadlineDate = new Date(item.deadline);
    const hoursLeft = (deadlineDate - now) / (1000 * 60 * 60);
    if (hoursLeft <= 0) score += 45;
    else if (hoursLeft <= 6) score += 38;
    else if (hoursLeft <= 24) score += 28;
    else if (hoursLeft <= 72) score += 16;
    else score += 4;
  }

  let level = 'low';
  if (score >= 95) level = 'critical';
  else if (score >= 75) level = 'high';
  else if (score >= 55) level = 'medium';

  return { score, level };
}

export function isItemMissed(item, now = new Date()) {
  if (item.completed) return false;
  const today = getTodayISO();
  if (item.date < today) return true;
  if (item.date === today && item.startTime) {
    const nowMins = now.getHours() * 60 + now.getMinutes();
    const endMins = timeToMinutes(item.startTime) + Number(item.duration || 30);
    if (nowMins > endMins) return true;
  }
  return false;
}

export function smartReschedule(items, now = new Date()) {
  const today = getTodayISO();
  const nowMins = now.getHours() * 60 + now.getMinutes();
  // Round up to next 15-min slot
  let cursor = Math.ceil(nowMins / 15) * 15;
  if (cursor < 8 * 60) cursor = 8 * 60;

  const changes = [];

  // Fixed future appointments/exams today that shouldn't be moved
  const fixedToday = items
    .filter(
      (it) =>
        !it.completed &&
        it.date === today &&
        (it.category === 'appointment' || it.category === 'exam') &&
        timeToMinutes(it.startTime) + Number(it.duration || 60) > nowMins
    )
    .map((it) => ({
      start: timeToMinutes(it.startTime),
      end: timeToMinutes(it.startTime) + Number(it.duration || 60),
    }))
    .sort((a, b) => a.start - b.start);

  // Flexible pending items for today or missed from earlier
  const flexiblePending = items
    .filter(
      (it) =>
        !it.completed &&
        (it.date <= today) &&
        (it.category === 'task' || it.category === 'study')
    )
    .map((it) => ({
      ...it,
      _priority: computePriority(it, now).score,
    }))
    .sort((a, b) => {
      if (b._priority !== a._priority) return b._priority - a._priority;
      if (a.deadline && b.deadline) return new Date(a.deadline) - new Date(b.deadline);
      return 0;
    });

  const rescheduledMap = new Map();

  for (const item of flexiblePending) {
    const duration = Number(item.duration || 45);

    // Find next available slot that doesn't overlap fixedToday
    let placed = false;
    while (!placed && cursor + duration <= 23 * 60 + 30) {
      const conflict = fixedToday.find(
        (f) => cursor < f.end && cursor + duration > f.start
      );
      if (conflict) {
        cursor = Math.ceil(conflict.end / 15) * 15;
      } else {
        placed = true;
      }
    }

    const newTime = minutesToTime(cursor);
    const oldTime = item.startTime;
    const oldDate = item.date;

    if (oldDate !== today || oldTime !== newTime) {
      changes.push(
        `Moved "${item.title}" to Today at ${formatTime12h(newTime)} (Priority ${item._priority})`
      );
    }

    rescheduledMap.set(item.id, {
      ...item,
      date: today,
      startTime: newTime,
      rescheduled: oldDate !== today || oldTime !== newTime,
    });

    cursor += duration + 10; // 10-min buffer between tasks
    cursor = Math.ceil(cursor / 15) * 15;
  }

  const updatedItems = items.map((it) =>
    rescheduledMap.has(it.id) ? rescheduledMap.get(it.id) : it
  );

  return { updatedItems, changes };
}

export function getInitialDemoItems() {
  const today = getTodayISO();
  const tomorrow = addDaysISO(1);
  const in3Days = addDaysISO(3);
  const in5Days = addDaysISO(5);

  return [
    {
      id: 'demo-1',
      title: 'Morning Review & Flashcards',
      category: 'study',
      date: today,
      startTime: '08:30',
      duration: 45,
      deadline: `${today}T12:00`,
      importance: 3,
      completed: true,
      notes: 'Reviewed chapters 1-3',
    },
    {
      id: 'demo-2',
      title: 'Submit Linear Algebra Assignment',
      category: 'task',
      date: today,
      startTime: '10:00',
      duration: 60,
      deadline: `${today}T18:00`,
      importance: 5,
      completed: false,
      notes: 'Upload PDF to course portal',
    },
    {
      id: 'demo-3',
      title: 'Academic Advisor Meeting',
      category: 'appointment',
      date: today,
      startTime: '14:00',
      duration: 30,
      deadline: `${today}T14:00`,
      importance: 4,
      completed: false,
      notes: 'Room 204B — Discuss next semester electives',
    },
    {
      id: 'demo-4',
      title: 'Organic Chemistry Practice Problems',
      category: 'study',
      date: today,
      startTime: '15:30',
      duration: 60,
      deadline: `${tomorrow}T10:00`,
      importance: 4,
      completed: false,
      notes: 'Focus on reaction mechanisms',
    },
    {
      id: 'demo-5',
      title: 'Data Structures Midterm Exam',
      category: 'exam',
      date: in3Days,
      startTime: '09:00',
      duration: 120,
      deadline: `${in3Days}T09:00`,
      importance: 5,
      completed: false,
      notes: 'Trees, Graphs, and Dynamic Programming',
    },
    {
      id: 'demo-6',
      title: 'Physics Lab Report Draft',
      category: 'task',
      date: tomorrow,
      startTime: '11:00',
      duration: 90,
      deadline: `${in5Days}T23:59`,
      importance: 3,
      completed: false,
      notes: 'Include error analysis graphs',
    },
  ];
}
