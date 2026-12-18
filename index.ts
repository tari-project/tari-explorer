#!/usr/bin/env node

/**
 * Module dependencies.
 */

import { app } from "./app.js";
import debugLib from "debug";
import http from "http";
import JSONbig from "json-bigint";
import { normalizePort } from "./utils/serverPort.js";

const JSONbigFunc = JSONbig({ useNativeBigInt: true });
global.JSON = JSONbigFunc as any;

const debug = debugLib("tari-explorer:server");

/**
 * Get port from environment and store in Express.
 */

const rawPort = process.env.PORT || "4000";
const port = normalizePort(rawPort);
if (port === false) {
  console.error(`Invalid PORT value: ${JSON.stringify(rawPort)}`);
  process.exit(1);
}
app.set("port", port);

/**
 * Create HTTP server and attach listeners before calling listen().
 */

const server = http.createServer(app);
server.on("error", onError);
server.on("listening", onListening);
server.listen(port);

/**
 * Event listener for HTTP server "error" event.
 */

/* eslint-disable no-undef */
function onError(error: NodeJS.ErrnoException): void {
  if (error.syscall !== "listen") {
    throw error;
  }

  const bind = typeof port === "string" ? "Pipe " + port : "Port " + port;

  // handle specific listen errors with friendly messages
  switch (error.code) {
    case "EACCES":
      console.error(bind + " requires elevated privileges");
      process.exit(1);
      break;
    case "EADDRINUSE":
      console.error(bind + " is already in use");
      process.exit(1);
      break;
    default:
      throw error;
  }
}

/**
 * Event listener for HTTP server "listening" event.
 */

function onListening(): void {
  const addr = server.address();
  console.log("Address: ", addr);
  const bind =
    typeof addr === "string"
      ? "pipe " + addr
      : "port " + (addr && "port" in addr ? addr.port : "unknown");
  debug("Listening on " + bind);
  console.log("Listening on " + bind);
}
