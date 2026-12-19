const userModel = require("../models/userModel");
const { validateLoginPayload } = require("../lib/validation");
const {
  SESSION_COOKIE,
  SESSION_TTL_MS,
  verifyPassword,
  newSessionToken,
  hashToken,
  parseCookies,
} = require("../lib/auth");

async function login(req, res, next) {
  try {
    const { username, password } = validateLoginPayload(req.body);
    const db = req.app.locals.db;
    const user = userModel.findUserByUsername(db, username);
    const valid = Boolean(user) && verifyPassword(password, user.password_hash);
    if (!valid) {
      // shortcut: fixed delay only; add per-IP rate limiting when the API is exposed to untrusted traffic.
      await new Promise((r) => setTimeout(r, 250));
      return res.status(401).json({ error: "Invalid username or password." });
    }
    const now = new Date().toISOString();
    userModel.deleteExpiredSessions(db, now);
    const token = newSessionToken();
    userModel.createSession(db, {
      tokenHash: hashToken(token),
      userId: user.id,
      createdAt: now,
      expiresAt: new Date(Date.now() + SESSION_TTL_MS).toISOString(),
    });
    res.cookie(SESSION_COOKIE, token, {
      httpOnly: true,
      path: "/",
      sameSite: req.app.locals.cookieSameSite,
      secure: req.app.locals.cookieSecure,
      maxAge: SESSION_TTL_MS,
    });
    return res.json({ user: { username: user.username } });
  } catch (error) {
    return next(error);
  }
}

function logout(req, res) {
  const token = parseCookies(req.headers.cookie)[SESSION_COOKIE];
  if (token) {
    userModel.deleteSession(req.app.locals.db, hashToken(token));
  }
  res.clearCookie(SESSION_COOKIE, {
    httpOnly: true,
    path: "/",
    sameSite: req.app.locals.cookieSameSite,
    secure: req.app.locals.cookieSecure,
  });
  res.status(204).end();
}

function me(req, res) {
  res.json({ user: { username: req.user.username } });
}

module.exports = { login, logout, me };
