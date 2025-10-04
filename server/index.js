import express from "express";
import logger from "morgan";
import dotenv from "dotenv";

dotenv.config();

import { Server } from "socket.io";
import { createServer } from "node:http";
import { createClient } from "@libsql/client";

const PORT = process.env.PORT ?? 3000;

const app = express();
//Se crea un servidor de express
const server = createServer(app);
//se le pasa el servidor de express a socket.io porque necesitamos tanto de peticiones io como rest
const io = new Server(server, {
  connectionStateRecovery: {
    maxDisconnectionDuration: 60000 * 5,
  },
});

const db = createClient({
  url: process.env.DATABASE_URL,
  authToken: process.env.TURSO_AUTH_TOKEN,
});

await db.execute(`
  CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  content TEXT NOT NULL,
  user TEXT NOT NULL

  )`);

app.use(logger("dev"));

io.on("connection", async (socket) => {
  console.log("conexion establecida");

  socket.on("chat message", async (msg) => {
    let result;
    const username = socket.handshake.auth.username ?? "anonymous";
    console.log("acabo de enviar una peticion y el usuario es: " + username);

    try {
      result = await db.execute({
        sql: `INSERT INTO messages (content, user) VALUES (:msg, :username)`,
        args: { msg, username },
      });
    } catch (error) {
      console.error(error);
      return;
    }

    io.emit("chat message", msg, result.lastInsertRowid.toString(), username);
  });

  socket.on("disconnect", () => {
    console.log("usuarios desconectado");
  });

  if (!socket.recovered) {
    try {
      const results = await db.execute({
        sql: `SELECT * FROM messages where id > ?`,
        args: [socket.handshake.auth.serverOffset ?? 0],
      });

      results.rows.forEach((row) => {
        socket.emit("chat message", row.content, row.id.toString(), row.user);
      });
    } catch (e) {
      console.error(e);
      return;
    }
  }
});

app.get("/", (req, res) => {
  res.sendFile(process.cwd() + "/client/index.html");
});

server.listen(PORT, () => {
  console.log("servidor escuchando el puerto " + PORT);
});
