
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import pinoHttp from 'pino-http';
import session from 'express-session';
import connectSessionSequelize from 'connect-session-sequelize';
import authRouter from './routes/auth.js';
import adminRouter from './routes/admin.js';
import datasetsRouter from './routes/datasets.js';
import datasetAdminRouter from './routes/datasetAdmin.js';
import analysesRouter from './routes/analyses.js';

import { sequelize } from './db.js';

const app = express();

app.disable('x-powered-by');

app.use(helmet());

app.use(
  cors({
    origin: process.env.CLIENT_ORIGIN || 'http://localhost:5173',
    credentials: true,
  })
);

app.use(express.json({ limit: '1mb' }));
app.use(pinoHttp({ level: process.env.HTTP_LOG_LEVEL || 'info' }));

// Store login sessions in SQLite.
const SequelizeStore = connectSessionSequelize(session.Store);

const sessionStore = new SequelizeStore({
  db: sequelize,
  tableName: 'sessions',
  expiration: 24 * 60 * 60 * 1000,
  checkExpirationInterval: 15 * 60 * 1000,
  // Optional experiment (see docs/capacity.md): skip the per-request UPDATE
  // that refreshes the session expiry. Default keeps the sliding refresh.
  disableTouch: process.env.SESSION_DISABLE_TOUCH === 'true',
});

const sessionSecret =
  process.env.SESSION_SECRET || 'development-only-change-this-secret';

if (
  process.env.NODE_ENV === 'production' &&
  !process.env.SESSION_SECRET
) {
  throw new Error('SESSION_SECRET must be set in production.');
}

app.use(
  session({
    name: 'ida.sid',
    secret: sessionSecret,
    store: sessionStore,
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      maxAge: 24 * 60 * 60 * 1000,
    },
  })
);
// Authentication endpoints
app.use('/api/auth', authRouter);
// Admin-only endpoints
app.use('/api/admin', adminRouter);
// Dataset endpoints
app.use('/api/datasets', datasetAdminRouter);
app.use('/api/datasets', datasetsRouter);
// Saved analyses
app.use('/api/analyses', analysesRouter);

app.get('/api/health', (req, res) => {
  res.status(200).json({
    status: 'ok',
    message: 'Interactive Data Analysis API is running',
  });
});


// TEMPORARY: Test internal server error handling.



// Return a consistent response for unknown routes.
app.use((req, res) => {
  res.status(404).json({
    error: 'Not Found',
    message: `Route ${req.method} ${req.originalUrl} does not exist`,
  });
});


// app.use((err, req, res, next) => {
//   if (res.headersSent) {
//     return next(err);
//   }

//   const status = err.status || err.statusCode || 500;

//   res.status(status).json({
//     error: status >= 500 ? 'Internal Server Error' : 'Request Error',
//     message:
//       status >= 500
//         ? 'An unexpected server error occurred'
//         : err.message,
//   });
// });


// Central error handler.

app.use((err, req, res, next) => {
  if (res.headersSent) {
    return next(err);
  }

  // Log the actual error for debugging.
  req.log?.error({ err }, 'Request failed');

  // Use a valid HTTP status code, otherwise default to 500.
  const requestedStatus = Number(err.status || err.statusCode);
  const status =
    Number.isInteger(requestedStatus) &&
    requestedStatus >= 400 &&
    requestedStatus <= 599
      ? requestedStatus
      : 500;

  res.status(status).json({
    error: status >= 500 ? 'Internal Server Error' : 'Request Error',
    message:
      status >= 500
        ? 'An unexpected server error occurred.'
        : err.message || 'The request could not be completed.',
  });
});

export { sessionStore };
export default app;
