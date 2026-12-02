FROM node:20-slim

WORKDIR /app

COPY package*.json ./
RUN npm ci --omit=dev

COPY app.js server.js ./

USER node
EXPOSE 8080
CMD ["node", "server.js"]
