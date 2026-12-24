import rateLimit from 'express-rate-limit';

// Builds a limiter that answers with the same JSON error shape as the rest of the API.
export function createRateLimiter({
  windowMs,
  limit,
  skipSuccessfulRequests = false,
  skip,
}) {
  return rateLimit({
    windowMs,
    limit,
    skipSuccessfulRequests,
    skip,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: (req, res) => {
      res.status(429).json({
        error: 'Too Many Requests',
        message: 'Too many attempts. Please wait a few minutes and try again.',
      });
    },
  });
}

// Automated tests make many logins from one address, so the limiters are off in the
// test environment. Their behaviour is tested separately with createRateLimiter().
const skipInTests = () => process.env.NODE_ENV === 'test';

const FIFTEEN_MINUTES = 15 * 60 * 1000;

// Only FAILED logins count, so normal use and load tests with valid credentials
// are not affected. Configurable for demos: LOGIN_RATE_LIMIT_MAX.
export const loginLimiter = createRateLimiter({
  windowMs: FIFTEEN_MINUTES,
  limit: Number(process.env.LOGIN_RATE_LIMIT_MAX || 20),
  skipSuccessfulRequests: true,
  skip: skipInTests,
});

// Every registration counts, to slow down mass account creation.
export const registerLimiter = createRateLimiter({
  windowMs: 60 * 60 * 1000,
  limit: Number(process.env.REGISTER_RATE_LIMIT_MAX || 30),
  skip: skipInTests,
});
