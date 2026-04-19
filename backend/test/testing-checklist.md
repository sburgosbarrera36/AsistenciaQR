# Checklist de pruebas

## Preparacion
- [ ] Instalar dependencias en `backend/`.
- [ ] Copiar `.env.example` a `.env`.
- [ ] Configurar PostgreSQL local.
- [ ] Ejecutar la migracion inicial.

## Pruebas manuales basicas
- [ ] Abrir el frontend minimo en `frontend/index.html`.
- [ ] Probar `GET /health` desde la UI.
- [ ] Crear un usuario de prueba.
- [ ] Crear un evento de prueba.
- [ ] Registrar una asistencia valida.
- [ ] Reintentar la misma asistencia y confirmar `409 Conflict`.
- [ ] Probar una asistencia fuera de la ventana y confirmar `400 Bad Request`.

## Pruebas automatizadas
- [ ] Ejecutar `npm run test`.
- [ ] Ejecutar `npm run test:e2e`.
- [ ] Verificar que no haya fallos en los specs de `users`, `events` y `attendance`.

## Criterios de salida
- [ ] La API responde en `/health`.
- [ ] CRUD minimo de usuarios y eventos funciona.
- [ ] El registro de asistencia impide duplicados por evento y usuario.
- [ ] El frontend puede consumir la API sin errores de CORS.
