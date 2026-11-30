FROM node:22-alpine

WORKDIR /app

RUN apk add --no-cache \
    python3 \
    make \
    g++ \
    openssl

COPY package*.json ./

RUN npm ci

COPY . .

RUN npx prisma generate

EXPOSE 3001

# Al arrancar aplica las migraciones pendientes y el seed idempotente (catálogo + admin opcional)
CMD ["sh", "-c", "npx prisma migrate deploy && npm run db:seed && npm start"]
