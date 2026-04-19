type ApiErrorShape = {
  response?: {
    data?: {
      message?: string | string[];
    };
  };
  message?: string;
};

export function getApiErrorMessage(error: unknown, fallback: string): string {
  if (!error || typeof error !== 'object') return fallback;
  const typed = error as ApiErrorShape;
  const maybeMessage = typed.response?.data?.message;

  if (Array.isArray(maybeMessage) && maybeMessage.length > 0 && typeof maybeMessage[0] === 'string') {
    return maybeMessage[0];
  }

  if (typeof maybeMessage === 'string' && maybeMessage.trim()) {
    return maybeMessage;
  }

  if (typeof typed.message === 'string' && typed.message.trim()) {
    return typed.message;
  }

  return fallback;
}

export function mapAttendanceErrorMessage(baseMessage: string, mode: 'register' | 'query' = 'register'): string {
  const normalized = baseMessage.toLowerCase();

  if (normalized.includes('fuera de tus grados asignados')) {
    return 'No autorizado: este alumno no pertenece a tus grados asignados.';
  }

  if (normalized.includes('asignatura que no tienes asignada')) {
    return 'No autorizado: esta asignatura no está asignada a tu cuenta docente.';
  }

  if (normalized.includes('se requiere un usuario autenticado')) {
    if (mode === 'query') {
      return 'Tu sesión no es válida para consultar o registrar asistencia. Vuelve a iniciar sesión.';
    }
    return 'Tu sesión no es válida para registrar asistencia. Vuelve a iniciar sesión.';
  }

  return baseMessage;
}

export function getFriendlyAttendanceError(
  error: unknown,
  options?: {
    fallback?: string;
    mode?: 'register' | 'query';
  },
): string {
  const fallback = options?.fallback ?? 'No se pudo completar la operación de asistencia.';
  const mode = options?.mode ?? 'register';
  const base = getApiErrorMessage(error, fallback);
  return mapAttendanceErrorMessage(base, mode);
}
