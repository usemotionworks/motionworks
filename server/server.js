// server.js
import dotenv from "dotenv";
import cron from "node-cron";

import express from "express";
import mongoose from "mongoose";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import rateLimit from "express-rate-limit";

//Utils
import { authenticateSpotify } from "./utils/spotify.js";
import { Smartlink } from "./models/smartlink.js";
import { startReleaseBackupProcessor } from "./workers/releaseBackupProcessor.js";


//Models
import PreSaveOAuthState from "./models/PreSaveOAuthState.js";

//Routes
import authRoutes from "./routes/authRoutes.js";
import royaltyRoutes from "./routes/royaltyRoutes.js";
import adminRoutes from "./routes/adminRoutes.js";
import userRoutes from "./routes/userRoutes.js";
import scoutRoutes from "./routes/scoutRoutes.js";
import releaseRoutes from "./routes/releaseRoutes.js";
import collaborationsRoutes from "./routes/collaborations.js";
import ticketRoutes from "./routes/ticketRoutes.js";
import lookupRoutes from "./routes/lookupRoutes.js";
import reportRoutes from "./routes/reportRoutes.js";
import payoutRoutes from "./routes/payoutRoutes.js";
import preSaveRoutes from "./routes/preSaveRoutes.js";

// Other routes...



//Error Middleware
import { notFound, errorHandler } from "./middleware/errorMiddleware.js";
import Ticket from "./models/Tickets.js";
import { Agent, setGlobalDispatcher } from 'undici';

setGlobalDispatcher(new Agent({ maxHeaderSize: 131072 })); // 128 KB
dotenv.config();

//Tests

const app = express();
app.set("trust proxy", 1);

const allowedOrigins = [
  "https://usemotionworks.com",
  "https://www.usemotionworks.com",
  "http://localhost:5173",
  "https://api.usemotionworks.com",
  "http://api.usemotionworks.com",
  "http://localhost:5174", // for local dev
];

app.use(
  cors({
    origin: function (origin, callback) {
      if (!origin || allowedOrigins.indexOf(origin) !== -1) {
        callback(null, true);
      } else {
        callback(new Error("Not allowed by CORS"));
      }
    },
    credentials: true,
  }),
);


app.use(
  helmet({
    crossOriginResourcePolicy: { policy: "cross-origin" },
    crossOriginOpenerPolicy: { policy: "same-origin-allow-popups" },
  }),
);

app.use(express.json());
app.use(cookieParser());

const limiter = rateLimit({
  windowMs: 30 * 60 * 1000,
  max: 100,
  message: "Too many requests from this IP, please try again later.",
});

cron.schedule("0 0 * * *", async () => {
  const tenDaysAgo = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000);

  await Ticket.updateMany(
    {
      status: "resolved",
      resolvedAt: { $lte: tenDaysAgo },
    },
    { status: "closed" },
  );
  console.log("Cleanup: Closed tickets resolved over 10 days ago.");
});

// Spotify token bootstrap
authenticateSpotify();

// Refresh every 50 mins
setInterval(authenticateSpotify, 1000 * 60 * 50);

app.use("/api/", limiter);

// --- Database Connection ---
// Your existing connection code...
mongoose.connect(process.env.MONGO_URI).then(async () => {
  console.log("MongoDB connected");
  await PreSaveOAuthState.createIndexes();

  try {
    await Smartlink.collection.dropIndex("shortId_1");
    console.log("Successfully dropped the old broken UPC index!");
  } catch (error) {
    console.log("Index drop info:", error.message);
  }

  // Start background backup processing only after MongoDB connects.
  startReleaseBackupProcessor({ concurrency: 2 });
});

// --- Basic Route ---
app.get("/health", (req, res) => {
  res
    .status(200)
    .json({ status: "active", message: "Motion Works OS Engine Running" });
});

app.use("/api/auth", authRoutes);
app.use("/api/royalties", royaltyRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/users", userRoutes);
app.use("/api/scouts", scoutRoutes);
app.use("/api/releases", releaseRoutes);
app.use("/api/collaborations", collaborationsRoutes);
app.use("/api/tickets", ticketRoutes);
app.use("/api/lookup", lookupRoutes);
app.use("/api/reports", reportRoutes);
app.use("/api/payouts", payoutRoutes);
app.use("/api/presaves", preSaveRoutes);



app.use(notFound);
app.use(errorHandler);

const PORT = process.env.PORT || 5000;


app.listen(PORT, () => {
  console.log(`🚀 Server running on port ${PORT}`);
});
