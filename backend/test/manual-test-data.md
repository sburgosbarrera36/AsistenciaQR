# Datos de prueba para AsistenciaQR

## Usuarios

### Usuario estudiante
```json
{
  "firstName": "Ana",
  "lastName": "Lopez",
  "email": "ana.lopez@example.com",
  "qrStableCode": "QR-ANA-001"
}
```

### Usuario admin
```json
{
  "firstName": "Carlos",
  "lastName": "Perez",
  "email": "carlos.perez@example.com",
  "qrStableCode": "QR-ADMIN-001"
}
```

## Evento
```json
{
  "title": "Matematicas 101",
  "description": "Clase de prueba para validar registro de asistencia.",
  "startsAt": "2026-04-18T10:00:00.000Z",
  "endsAt": "2026-04-18T11:00:00.000Z",
  "publicCode": "MATH-101"
}
```

## Asistencia por estudiante
```json
{
  "eventId": "REEMPLAZAR_EVENT_ID",
  "qrStableCode": "QR-ANA-001",
  "source": "STUDENT_SCAN",
  "scannedAt": "2026-04-18T10:15:00.000Z"
}
```

## Asistencia por admin
```json
{
  "eventId": "REEMPLAZAR_EVENT_ID",
  "userId": "REEMPLAZAR_USER_ID",
  "scannedByUserId": "REEMPLAZAR_ADMIN_USER_ID",
  "source": "ADMIN_SCAN",
  "scannedAt": "2026-04-18T10:20:00.000Z"
}
```

## Casos esperados
- Crear usuario: `201`
- Crear evento: `201`
- Registrar asistencia valida: `201`
- Repetir la misma asistencia: `409 Conflict`
- Registrar fuera de la ventana del evento: `400 Bad Request`
- Consultar `/health`: `200` con `{ "status": "ok" }`
