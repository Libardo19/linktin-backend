# 🔗 Linktin — Backend

> REST API for the professional networking platform that bridges the gap between companies seeking talent and professionals seeking opportunities.

Built with **Node.js + Express** following a **Monolithic 4-Layer Architecture** (routes → controllers → services → models). Includes real-time chat via **Socket.io**, JWT authentication, compatibility matching engine, and database management with **Prisma ORM** over **PostgreSQL**.

---

## 📋 About the Project

Linktin is a professional networking platform that connects companies looking for the right talent with professionals and students looking for their next opportunity. Through a skill-based matching engine, the platform automatically calculates compatibility between what a company needs and what a professional offers, eliminating manual searching and putting the right person in front of the right opportunity.

The backend handles all server-side logic: secure authentication, profile and project management, the matching engine, real-time messaging, and a reputation system between collaborators. All data is persisted in **PostgreSQL** through **Prisma ORM**, and the entire environment runs with a single command via **Docker Compose**.

---

## 🛠️ Tech Stack

| Technology | Purpose |
|------------|---------|
| Node.js | Runtime environment |
| Express | HTTP server and routing |
| PostgreSQL | Relational database |
| Prisma ORM | Database modeling and queries |
| Socket.io | Real-time WebSocket communication |
| JWT | Stateless authentication |
| bcrypt | Password hashing |
| Joi | Input validation |
| Docker Compose | Environment containerization |
| Jest + Supertest | Automated tests |
| OpenRouter | AI job recommendations |

---

## 🚀 Puesta en marcha

1. Copia `.env.example` como `.env` y completa los valores.
2. Instala dependencias: `npm install`
3. Aplica migraciones y el seed (catálogo de habilidades/sectores y admin si defines `ADMIN_EMAIL` y `ADMIN_PASSWORD`):
   ```bash
   npm run db:deploy
   npm run db:seed
   ```
4. Desarrollo: `npm run dev` · Producción: `npm start`

### Con Docker Compose

```bash
docker compose up --build
```

El contenedor del backend aplica las migraciones pendientes (`prisma migrate deploy`) y el seed antes de arrancar, usando el Postgres del propio Compose. pgAdmin es opcional: `docker compose --profile herramientas up`.

> Si la base ya existía antes de usar migraciones (creada con `prisma db push`), márcalas como aplicadas una vez con
> `npx prisma migrate resolve --applied <carpeta>` para cada migración ya reflejada en la base, y luego `npm run db:deploy`.

## 🧪 Tests

La suite (Jest + Supertest + socket.io-client) corre contra una base PostgreSQL **local de pruebas** que se vacía en cada corrida:

```bash
docker run -d --name linktin-pruebas-db -e POSTGRES_PASSWORD=pruebas -p 5440:5432 postgres:15
docker exec linktin-pruebas-db psql -U postgres -c "CREATE DATABASE linktin_jest;"
npm test
```

Se puede usar otra base con `TEST_DATABASE_URL`; por seguridad debe ser local y su nombre debe contener `jest` o `test`.

## 🔐 Roles y reglas principales

- El registro público solo crea `candidato` o `empresa`; el admin se crea con el seed.
- Suspender a un usuario invalida su sesión de inmediato (HTTP y Socket.IO).
- Solo la empresa dueña de la oferta acepta o rechaza postulaciones; el candidato puede retirar la suya o descartar ofertas.
- El chat solo se abre entre candidato y empresa con match aceptado; cada evento de Socket.IO verifica que el usuario participe en la conversación.
- Las recomendaciones con IA (OpenRouter) requieren sesión de candidato y tienen límite por minuto (`IA_RATE_LIMIT`).
- El admin gestiona la configuración del sistema en `/api/admin/config` (modo mantenimiento, límites de ofertas y postulaciones).

---

## 👥 Team

| Name | Role |
|------|------|
| Libardo Acosta | Developer |
| Sergio Saucedo | Developer |
| Andrea Sierra | Developer |

---

*Frontend repository → [Libardo19/linktin-fronted](https://github.com/Libardo19/linktin-fronted)*
