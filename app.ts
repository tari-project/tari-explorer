// Copyright 2022 The Tari Project
// SPDX-License-Identifier: BSD-3-Clause

import express from "express";
import path from "path";
import { pinoHttp } from "pino-http";
import cors from "cors";
import favicon from "serve-favicon";
import hbs from "hbs";

// Route imports
import indexRouter from "./routes/index.js";
import blockDataRouter from "./routes/block_data.js";
import blocksRouter from "./routes/blocks.js";
import mempoolRouter from "./routes/mempool.js";
import minersRouter from "./routes/miners.js";
import searchKernelsRouter from "./routes/search_kernels.js";
import searchByHashOrHeightRouter from "./routes/search_by_hash_or_height.js";
import healthz from "./routes/healthz.js";

import BackgrounUpdater from "./utils/updater.js";
import { hex, script } from "./script.js";
import {
  autoUnitLabel,
  formatPercentBar,
  normalizeHttpErrorStatus,
  renderAsciiChart,
  transformNumberToFormat,
} from "./utils/viewHelpers.js";

import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Register HBS helpers
hbs.registerHelper("hex", hex);
hbs.registerHelper("script", script);

hbs.registerHelper("timestamp", function (timestamp: number) {
  const dateObj = new Date(timestamp * 1000);
  const day = dateObj.getUTCDate();
  const month = dateObj.getUTCMonth() + 1;
  const year = dateObj.getUTCFullYear();
  const hours = dateObj.getUTCHours();
  const minutes = dateObj.getUTCMinutes();
  const seconds = dateObj.getSeconds();

  return (
    year.toString() +
    "-" +
    month.toString().padStart(2, "0") +
    "-" +
    day.toString().padStart(2, "0") +
    " " +
    hours.toString().padStart(2, "0") +
    ":" +
    minutes.toString().padStart(2, "0") +
    ":" +
    seconds.toString().padStart(2, "0")
  );
});

hbs.registerHelper("percentbar", formatPercentBar);
hbs.registerHelper("chart", renderAsciiChart);
hbs.registerHelper("unitFormat", transformNumberToFormat);
hbs.registerHelper("autoUnitLabel", autoUnitLabel);

hbs.registerHelper("add", function (a: number, b: number) {
  return a + b;
});

hbs.registerHelper("format_thousands", function (value: number) {
  if (value == null) {
    return value;
  }
  return Math.floor(value).toLocaleString("en-US");
});
hbs.registerPartials(path.join(__dirname, "../partials"));

export const app = express();

const updater = new BackgrounUpdater();
updater.start();

// view engine setup
app.set("views", path.join(__dirname, "../views"));
app.set("view engine", "hbs");

app.use(favicon(path.join(__dirname, "../public", "favicon.ico")));
app.use(pinoHttp());
app.use(express.json());
app.use(
  express.urlencoded({
    extended: false,
  }),
);
app.use(express.static(path.join(__dirname, "../public")));
app.use(cors());
app.use((req, res, next) => {
  res.locals.backgroundUpdater = updater;
  next();
});

app.use("/", indexRouter);
app.use("/blocks", blocksRouter);
app.use("/block_data", blockDataRouter);
app.use("/mempool", mempoolRouter);
app.use("/miners", minersRouter);
app.use("/search_by_hash_or_height", searchByHashOrHeightRouter);
app.use("/search_kernels", searchKernelsRouter);
app.use("/healthz", healthz);

// catch 404 and forward to error handler
app.use((req, res) => {
  res.status(404).send("Not found");
});

// error handler
app.use(function (
  err: Record<string, unknown>,
  req: express.Request,
  res: express.Response,
  next: express.NextFunction,
) {
  if (res.headersSent) {
    return next(err);
  }
  // set locals, only providing error in development
  res.locals.message = err.message;
  res.locals.error = req.app.get("env") === "development" ? err : {};

  // render the error page
  res.err = err;
  res.status(normalizeHttpErrorStatus(err.status)).render("error");
});
