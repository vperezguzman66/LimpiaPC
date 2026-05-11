# Lista Familiar de Compras

Aplicación web colaborativa para supermercado y farmacia, con lista compartida por código y **autenticación básica** para uso familiar.

## Requisitos

- Node.js 20+

## Configuración local

1. Copia `.env.example` a `.env` (ya existe un `.env` inicial en este proyecto).
2. Configura `FAMILY_USERS` con usuarios reales:

`FAMILY_USERS=ana:clave123,luis:clave456`

3. Inicia la aplicación:

`npm install`

`npm start`

4. Abre `http://localhost:3000`.

## Publicar en la web (rápido con Render/Railway/Fly.io)

- Despliega este repositorio como servicio web.
- Comando de build: `npm install`
- Comando de inicio: `npm start`
- Puerto: usa `PORT` (la plataforma lo inyecta normalmente)
- Variables de entorno mínimas:
  - `AUTH_ENABLED=true`
  - `FAMILY_USERS=ana:clave_segura,luis:otra_clave`

> Importante: no subas `.env` con contraseñas reales al repositorio.

## Endpoint de salud

- `GET /health` (sin autenticación) para health checks del hosting.
