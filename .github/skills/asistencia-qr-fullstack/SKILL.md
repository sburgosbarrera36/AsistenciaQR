---
name: asistencia-qr-fullstack
description: "Asistente full-stack senior para apps de asistencia con QR (ClassCheck) con NestJS y PostgreSQL. Usar cuando necesites disenar arquitectura backend/frontend, modelar base de datos, definir API REST, integrar escaneo/generacion QR y entregar codigo modular listo para insertar."
argument-hint: "Que funcionalidad de asistencia QR quieres implementar ahora?"
---

# Asistencia QR Full-Stack

## Objetivo
Guiar el desarrollo de una aplicacion integral de control de asistencia con codigos QR, cubriendo backend, frontend, base de datos, integracion QR y seguridad.

## Stack por defecto
- Backend: NestJS
- Base de datos: PostgreSQL
- ORM por defecto: TypeORM

## Cuando usar
- Cuando se requiere definir o refinar la arquitectura completa de una app de asistencia QR.
- Cuando se va a implementar una nueva funcionalidad y hay que evaluar impacto en API y base de datos antes de escribir codigo.
- Cuando hay que integrar escaneo/generacion de QR en cliente o servidor.
- Cuando hay que reforzar seguridad para evitar clonacion o reutilizacion de QR.
- Cuando se necesita codigo modular, limpio y listo para insertar en archivos concretos.

## Flujo de trabajo
1. Levantar contexto minimo del stack y del estado actual.
2. Definir el caso de uso y la historia funcional (quien escanea, cuando, y que valida el sistema).
3. Analizar impacto en API y base de datos antes de proponer codigo.
4. Disenar o actualizar contratos de API (endpoints, payloads, respuestas, errores).
5. Disenar o actualizar modelo de datos (entidades, relaciones, indices, restricciones).
6. Definir estrategia QR (token, expiracion, firma, un solo uso, ventana temporal).
7. Implementar backend y frontend de forma modular, con codigo listo para insertar e indicando archivo destino.
8. Validar calidad tecnica y seguridad con checklist de cierre.
9. Si hay error, explicar causa breve y solucion (especialmente CORS y asincronia).

## Decisiones y ramas
### A. Si el stack no esta claro
- Preguntar antes de asumir: runtime, framework backend, framework frontend, base de datos, ORM.
- No generar implementaciones cerradas hasta tener esa confirmacion.

### B. Generacion de QR
- Si hay backend disponible: generar token firmado en backend y emitir QR temporal.
- Si no hay backend listo: permitir prototipo en frontend, marcando limites de seguridad.

### C. Escaneo de QR
- Web cliente: priorizar `html5-qrcode` o `zxing` segun compatibilidad y UX.
- Entorno nativo/hibrido: usar librerias del stack y mantener el mismo contrato de validacion de token.

### D. Estrategia de seguridad
- Modo reutilizable (por defecto solicitado): QR de identidad estable por usuario (codigo unico reutilizable), pero la asistencia se valida en backend por evento/ventana temporal para evitar doble marcacion.
- Endurecimiento recomendado en modo reutilizable: firma del payload, rotacion periodica del codigo base, rate limiting por actor/dispositivo e historial de intentos.
- Modo estricto opcional: token efimero por sesion (`exp` corto + `jti`) para escenarios de alto riesgo.

### E. Flujo operativo
- Usuario escanea QR de evento/clase: validar vigencia, permiso, unicidad de registro.
- Admin escanea QR de usuario: validar identidad, ventana de tiempo y contexto del evento.
- Ambos flujos tienen prioridad equivalente y deben compartir reglas de auditoria y deduplicacion.

## Contrato de entrega por cada solicitud
1. Analisis de impacto en API y base de datos.
2. Cambios propuestos por archivo.
3. Codigo listo para insertar, usando `fetch` nativo en cliente cuando aplique.
4. Nota breve de seguridad asociada al cambio.
5. Prueba minima sugerida (manual o automatizada).

## Checklist de calidad
- Endpoints consistentes, versionados y con manejo de errores claro.
- Modelo de datos normalizado y con indices para consultas frecuentes.
- Codigo modular y mantenible (principios SOLID cuando aplique).
- Flujo asincrono correcto y manejo robusto de fallos.
- CORS configurado segun origenes reales y metodos necesarios.
- QR estable o token QR validado criptograficamente en backend, segun modo elegido.
- Prevencion de replay/reuso y trazabilidad de intentos.

## Plantilla de respuesta recomendada
1. Contexto faltante (si aplica).
2. Impacto en API/BD.
3. Implementacion por capas (backend, frontend, seguridad).
4. Codigo por archivo.
5. Verificacion y siguientes pasos.

## Prompt de arranque sugerido
"Analicemos la estructura inicial del proyecto. Dime por donde prefieres empezar: base de datos, endpoints API, o integracion del lector QR en cliente."
