import pino, { type Logger } from "pino";

const PII_KEYS = [
  "authorization",
  "Authorization",
  "token",
  "Token",
  "api_key",
  "apiKey",
  "API_KEY",
  "secret",
  "Secret",
  "password",
  "Password",
  "client_secret",
  "clientSecret",
  "cookie",
  "Cookie",
];

const REDACT_PATHS = PII_KEYS.flatMap((k) => [
  k,
  `*.${k}`,
  `*.*.${k}`,
  `req.headers.${k.toLowerCase()}`,
  `res.headers.${k.toLowerCase()}`,
]);

export function createLogger(name: string): Logger {
  const level = process.env.LOG_LEVEL ?? "info";
  const isDev = process.env.NODE_ENV !== "production";

  return pino({
    name,
    level,
    redact: {
      paths: REDACT_PATHS,
      censor: "[REDACTED]",
    },
    base: undefined,
    ...(isDev && {
      transport: {
        target: "pino-pretty",
        options: {
          colorize: true,
          translateTime: "HH:MM:ss.l",
          ignore: "pid,hostname",
        },
      },
    }),
  });
}
