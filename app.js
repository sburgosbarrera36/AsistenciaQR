const apiBaseUrlInput = document.getElementById('apiBaseUrl');
const responseStatus = document.getElementById('responseStatus');
const responseOutput = document.getElementById('responseOutput');
const healthResult = document.getElementById('healthResult');
const quickInfo = document.getElementById('quickInfo');

const userFirstName = document.getElementById('userFirstName');
const userLastName = document.getElementById('userLastName');
const userEmail = document.getElementById('userEmail');
const userQrCode = document.getElementById('userQrCode');

const eventTitle = document.getElementById('eventTitle');
const eventDescription = document.getElementById('eventDescription');
const eventStartsAt = document.getElementById('eventStartsAt');
const eventEndsAt = document.getElementById('eventEndsAt');
const eventPublicCode = document.getElementById('eventPublicCode');

const attendanceEventId = document.getElementById('attendanceEventId');
const attendanceUserRef = document.getElementById('attendanceUserRef');
const attendanceSource = document.getElementById('attendanceSource');
const attendanceScannedAt = document.getElementById('attendanceScannedAt');
const attendanceScannedBy = document.getElementById('attendanceScannedBy');
const attendanceDevice = document.getElementById('attendanceDevice');
const attendanceIp = document.getElementById('attendanceIp');
const attendanceHint = document.getElementById('attendanceHint');
const queryEventId = document.getElementById('queryEventId');

let lastCreatedUser = null;
let lastCreatedEvent = null;
let lastAdminUserId = null;

const storedBaseUrl = localStorage.getItem('asistenciaqr.apiBaseUrl') || 'http://localhost:3000';
apiBaseUrlInput.value = storedBaseUrl;

function setStatus(message, tone = 'ok') {
  responseStatus.textContent = message;
  responseStatus.style.borderColor = tone === 'error' ? '#ef4444' : tone === 'warn' ? '#f59e0b' : '#22c55e';
  responseStatus.style.color = tone === 'error' ? '#fecaca' : tone === 'warn' ? '#fde68a' : '#bbf7d0';
}

function logResponse(payload) {
  responseOutput.textContent = typeof payload === 'string' ? payload : JSON.stringify(payload, null, 2);
}

function getApiBaseUrl() {
  const value = apiBaseUrlInput.value.trim().replace(/\/$/, '');
  localStorage.setItem('asistenciaqr.apiBaseUrl', value);
  return value;
}

function toIso(value) {
  return value ? new Date(value).toISOString() : new Date().toISOString();
}

async function request(path, options = {}) {
  const url = `${getApiBaseUrl()}${path}`;
  const response = await fetch(url, {
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
    ...options,
  });

  const text = await response.text();
  let payload = text;
  try {
    payload = text ? JSON.parse(text) : null;
  } catch {
    // Mantener texto plano si el backend no responde JSON.
  }

  if (!response.ok) {
    const message = payload && typeof payload === 'object' && 'message' in payload ? payload.message : response.statusText;
    throw new Error(Array.isArray(message) ? message.join(', ') : message);
  }

  return payload;
}

async function checkHealth() {
  healthResult.textContent = 'Verificando...';
  const result = await request('/health');
  healthResult.textContent = `Backend: ${result.status}`;
  setStatus('Backend activo');
  logResponse(result);
}

async function createUser() {
  setStatus('Creando usuario...');
  const payload = {
    firstName: userFirstName.value.trim(),
    lastName: userLastName.value.trim(),
    email: userEmail.value.trim(),
    qrStableCode: userQrCode.value.trim() || undefined,
  };
  const result = await request('/users', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  lastCreatedUser = result;
  setStatus('Usuario creado');
  logResponse(result);
  return result;
}

async function createEvent() {
  setStatus('Creando evento...');
  const payload = {
    title: eventTitle.value.trim(),
    description: eventDescription.value.trim() || undefined,
    startsAt: toIso(eventStartsAt.value),
    endsAt: toIso(eventEndsAt.value),
    publicCode: eventPublicCode.value.trim(),
  };
  const result = await request('/events', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  lastCreatedEvent = result;
  setStatus('Evento creado');
  logResponse(result);
  return result;
}

async function registerAttendance() {
  setStatus('Registrando asistencia...');
  const payload = {
    eventId: attendanceEventId.value.trim(),
    source: attendanceSource.value,
    scannedAt: toIso(attendanceScannedAt.value),
  };

  if (attendanceScannedBy.value.trim()) {
    payload.scannedByUserId = attendanceScannedBy.value.trim();
  }
  if (attendanceDevice.value.trim()) {
    payload.deviceFingerprint = attendanceDevice.value.trim();
  }
  if (attendanceIp.value.trim()) {
    payload.ipAddress = attendanceIp.value.trim();
  }

  const ref = attendanceUserRef.value.trim();
  if (/^[0-9a-fA-F-]{36}$/.test(ref)) {
    payload.userId = ref;
  } else {
    payload.qrStableCode = ref;
  }

  const result = await request('/attendance/register', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  setStatus('Asistencia registrada');
  logResponse(result);
  return result;
}

async function runSmokeFlow() {
  setStatus('Ejecutando prueba E2E...');
  const stamp = new Date().toISOString().replace(/[-:.TZ]/g, '').slice(0, 14);

  const user = await request('/users', {
    method: 'POST',
    body: JSON.stringify({
      firstName: 'Ana',
      lastName: 'Lopez',
      email: `ana.${stamp}@example.com`,
      qrStableCode: `QR-ANA-${stamp}`,
    }),
  });

  const now = Date.now();
  const event = await request('/events', {
    method: 'POST',
    body: JSON.stringify({
      title: 'Matematicas 101',
      description: 'Prueba E2E desde frontend',
      startsAt: new Date(now - 5 * 60 * 1000).toISOString(),
      endsAt: new Date(now + 55 * 60 * 1000).toISOString(),
      publicCode: `MATH-${stamp}`,
    }),
  });

  const attendancePayload = {
    eventId: event.id,
    qrStableCode: user.qrStableCode,
    source: 'STUDENT_SCAN',
    scannedAt: new Date().toISOString(),
  };

  const firstAttendance = await request('/attendance/register', {
    method: 'POST',
    body: JSON.stringify(attendancePayload),
  });

  let duplicateStatus = 'No se detecto duplicado (inesperado)';
  try {
    await request('/attendance/register', {
      method: 'POST',
      body: JSON.stringify(attendancePayload),
    });
  } catch (error) {
    duplicateStatus = `Duplicado bloqueado: ${error.message}`;
  }

  lastCreatedUser = user;
  lastCreatedEvent = event;

  const result = {
    health: await request('/health'),
    user: { id: user.id, email: user.email, qrStableCode: user.qrStableCode },
    event: { id: event.id, publicCode: event.publicCode },
    attendance: { id: firstAttendance.id, eventId: firstAttendance.eventId, userId: firstAttendance.userId },
    duplicateCheck: duplicateStatus,
  };

  setStatus('Prueba E2E completada');
  logResponse(result);
}

async function loadUsers() {
  const result = await request('/users');
  renderList('Usuarios', result, (item) => `${item.firstName} ${item.lastName} · ${item.email}`);
  setStatus('Usuarios cargados');
  logResponse(result);
}

async function loadEvents() {
  const result = await request('/events');
  renderList('Eventos', result, (item) => `${item.title} · ${item.publicCode}`);
  setStatus('Eventos cargados');
  logResponse(result);
}

async function loadAttendance() {
  const eventId = queryEventId.value.trim() || attendanceEventId.value.trim();
  if (!eventId) {
    setStatus('Falta eventId para consultar asistencias', 'warn');
    return;
  }
  const result = await request(`/attendance/event/${eventId}`);
  renderList('Asistencias', result, (item) => `${item.userId} · ${item.source}`);
  setStatus('Asistencias cargadas');
  logResponse(result);
}

function renderList(title, items, formatter) {
  quickInfo.innerHTML = '';
  const heading = document.createElement('div');
  heading.className = 'item';
  heading.innerHTML = `<strong>${title}</strong><small>${items.length} registro(s)</small>`;
  quickInfo.appendChild(heading);

  items.slice(0, 8).forEach((item) => {
    const row = document.createElement('div');
    row.className = 'item';
    row.textContent = formatter(item);
    const meta = document.createElement('small');
    meta.textContent = item.id || '';
    row.appendChild(meta);
    quickInfo.appendChild(row);
  });
}

function wireButton(id, handler) {
  document.getElementById(id).addEventListener('click', async () => {
    try {
      await handler();
    } catch (error) {
      setStatus(error.message, 'error');
      logResponse({ error: error.message });
    }
  });
}

function useLastUserId() {
  if (!lastCreatedUser) {
    setStatus('Primero crea o carga un usuario', 'warn');
    return;
  }
  attendanceUserRef.value = lastCreatedUser.id;
  setStatus('Se cargo el ultimo userId');
}

function useLastQrCode() {
  if (!lastCreatedUser) {
    setStatus('Primero crea o carga un usuario', 'warn');
    return;
  }
  attendanceUserRef.value = lastCreatedUser.qrStableCode;
  setStatus('Se cargo el ultimo qrStableCode');
}

function useLastEventId() {
  if (!lastCreatedEvent) {
    setStatus('Primero crea o carga un evento', 'warn');
    return;
  }
  attendanceEventId.value = lastCreatedEvent.id;
  queryEventId.value = lastCreatedEvent.id;
  setStatus('Se cargo el ultimo eventId');
}

function setLastUserAsAdmin() {
  if (!lastCreatedUser) {
    setStatus('Primero crea o carga un usuario', 'warn');
    return;
  }
  lastAdminUserId = lastCreatedUser.id;
  attendanceScannedBy.value = lastAdminUserId;
  setStatus('Ultimo usuario marcado como admin de prueba');
}

function updateAttendanceModeHint() {
  if (attendanceSource.value === 'ADMIN_SCAN') {
    attendanceHint.textContent = 'Modo admin: recomendado usar userId y scannedByUserId.';
    if (lastAdminUserId && !attendanceScannedBy.value.trim()) {
      attendanceScannedBy.value = lastAdminUserId;
    }
    return;
  }
  attendanceHint.textContent = 'Modo estudiante: puedes enviar userId o qrStableCode.';
}

wireButton('createUserBtn', createUser);
wireButton('createEventBtn', createEvent);
wireButton('registerAttendanceBtn', registerAttendance);
wireButton('refreshUsersBtn', loadUsers);
wireButton('refreshEventsBtn', loadEvents);
wireButton('refreshAttendanceBtn', loadAttendance);
wireButton('checkHealthBtn', checkHealth);
wireButton('runSmokeBtn', runSmokeFlow);

document.getElementById('useLastUserBtn').addEventListener('click', useLastUserId);
document.getElementById('useLastQrBtn').addEventListener('click', useLastQrCode);
document.getElementById('useLastEventBtn').addEventListener('click', useLastEventId);
document.getElementById('setAsAdminBtn').addEventListener('click', setLastUserAsAdmin);
attendanceSource.addEventListener('change', updateAttendanceModeHint);

apiBaseUrlInput.addEventListener('change', () => {
  getApiBaseUrl();
  setStatus('URL de API actualizada');
});

document.getElementById('eventStartsAt').value = new Date().toISOString().slice(0, 16);
document.getElementById('eventEndsAt').value = new Date(Date.now() + 60 * 60 * 1000).toISOString().slice(0, 16);
document.getElementById('attendanceScannedAt').value = new Date().toISOString().slice(0, 16);
updateAttendanceModeHint();
