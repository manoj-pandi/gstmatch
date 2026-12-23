import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FakeDb } from "./helpers/fakeDb.js";

// No Postgres, no real emails, no calls to Google.
vi.mock("../src/db.js", async () => {
  const { createFakeDb } = await import("./helpers/fakeDb.js");
  return { db: createFakeDb(), isDbUp: vi.fn().mockResolvedValue(true) };
});
vi.mock("../src/lib/email.js", () => ({ sendEmail: vi.fn().mockResolvedValue(undefined) }));
vi.mock("../src/modules/auth/google.js", () => ({
  isGoogleConfigured: vi.fn(() => true),
  startGoogleLogin: vi.fn(async () => ({
    url: "https://accounts.google.com/o/oauth2/v2/auth?client_id=test",
    state: "state-123",
    codeVerifier: "verifier-123",
  })),
  finishGoogleLogin: vi.fn(),
}));

const { app } = await import("../src/app.js");
const { db } = (await import("../src/db.js")) as unknown as { db: FakeDb };
const { sendEmail } = await import("../src/lib/email.js");
const google = await import("../src/modules/auth/google.js");
const { WRONG_LOGIN, BAD_RESET_LINK, hashToken } = await import("../src/modules/auth/service.js");

const PASSWORD = "correct-horse-battery";

// an agent keeps cookies between requests, like a browser
const signUp = async (email = "ravi@example.in", role = "accountant") => {
  const agent = request.agent(app);
  const res = await agent.post("/api/auth/signup").send({ role, email, password: PASSWORD });
  return { agent, res };
};

const cookieHeader = (res: request.Response) => ([] as string[]).concat(res.headers["set-cookie"] ?? []).join("\n");

// the reset link from the last email sent
const lastResetToken = () => {
  const text = vi.mocked(sendEmail).mock.lastCall?.[0].text ?? "";
  return text.match(/token=([\w-]+)/)?.[1] ?? "";
};

beforeEach(() => {
  db.reset();
  vi.mocked(sendEmail).mockClear();
  vi.mocked(google.isGoogleConfigured).mockReturnValue(true);
  vi.mocked(google.finishGoogleLogin).mockReset();
});

describe("sign up", () => {
  it("creates the account, logs in with an httpOnly cookie, and never returns the hash", async () => {
    const { agent, res } = await signUp("Ravi@Example.in ");

    expect(res.status).toBe(201);
    expect(res.body.user).toEqual({
      id: expect.any(String),
      email: "ravi@example.in",
      role: "accountant",
      name: null,
      currentClientId: null,
    });
    expect(JSON.stringify(res.body)).not.toContain("passwordHash");
    expect(cookieHeader(res)).toMatch(/session=.+HttpOnly/);
    expect(cookieHeader(res)).toMatch(/SameSite=Lax/);
    // stored as a bcrypt hash, not the password
    expect(db.user.rows[0].passwordHash).toMatch(/^\$2[aby]\$/);

    const me = await agent.get("/api/auth/me");
    expect(me.status).toBe(200);
    expect(me.body.user.email).toBe("ravi@example.in");
  });

  it("refuses a second account with the same email, in any letter case", async () => {
    await signUp("ravi@example.in");
    const { res } = await signUp("RAVI@example.in");

    expect(res.status).toBe(409);
    expect(res.body.error).toMatch(/already exists/);
  });

  it("checks the form like the frontend does", async () => {
    const short = await request(app).post("/api/auth/signup").send({ role: "owner", email: "a@b.in", password: "short" });
    expect(short.status).toBe(400);
    expect(short.body).toEqual({ error: "Use at least 8 characters" });

    const badRole = await request(app).post("/api/auth/signup").send({ role: "admin", email: "a@b.in", password: PASSWORD });
    expect(badRole.status).toBe(400);

    const badEmail = await request(app).post("/api/auth/signup").send({ role: "owner", email: "nope", password: PASSWORD });
    expect(badEmail.body).toEqual({ error: "Enter a valid email, like you@example.in" });
  });
});

describe("log in and log out", () => {
  it("logs in with the right password", async () => {
    await signUp("meena@example.in", "owner");

    const res = await request(app).post("/api/auth/login").send({ email: "MEENA@example.in", password: PASSWORD });

    expect(res.status).toBe(200);
    expect(res.body.user.role).toBe("owner");
    expect(cookieHeader(res)).toMatch(/session=/);
  });

  it("gives the same answer for a wrong password and an unknown email", async () => {
    await signUp("meena@example.in");

    const wrongPassword = await request(app).post("/api/auth/login").send({ email: "meena@example.in", password: "nope-nope" });
    const unknownEmail = await request(app).post("/api/auth/login").send({ email: "nobody@example.in", password: "nope-nope" });

    expect(wrongPassword.status).toBe(401);
    expect(unknownEmail.status).toBe(401);
    expect(wrongPassword.body).toEqual({ error: WRONG_LOGIN });
    expect(unknownEmail.body).toEqual({ error: WRONG_LOGIN });
  });

  it("blocks an email after 5 wrong passwords", async () => {
    await signUp("target@example.in");
    for (let i = 0; i < 5; i++) {
      await request(app).post("/api/auth/login").send({ email: "target@example.in", password: `guess-${i}` });
    }

    const res = await request(app).post("/api/auth/login").send({ email: "target@example.in", password: PASSWORD });

    expect(res.status).toBe(429);
    expect(res.body.error).toMatch(/Too many wrong passwords/);
  });

  it("logs out by clearing the cookie", async () => {
    const { agent } = await signUp();

    const res = await agent.post("/api/auth/logout");
    expect(res.status).toBe(204);
    expect(cookieHeader(res)).toMatch(/session=;/);

    expect((await agent.get("/api/auth/me")).status).toBe(401);
  });

  it("answers /me with 401 when logged out or the cookie was tampered with", async () => {
    const none = await request(app).get("/api/auth/me");
    expect(none.status).toBe(401);
    expect(none.body).toEqual({ error: "Please log in to continue." });

    const forged = await request(app).get("/api/auth/me").set("Cookie", "session=not.a.real-token");
    expect(forged.status).toBe(401);
    // the bad cookie is removed
    expect(cookieHeader(forged)).toMatch(/session=;/);
  });
});

describe("forgot and reset password", () => {
  it("answers the same for unknown emails and sends nothing", async () => {
    const res = await request(app).post("/api/auth/forgot-password").send({ email: "ghost@example.in" });

    expect(res.status).toBe(202);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it("emails a one-time link that sets a new password and logs out old sessions", async () => {
    const { agent: oldBrowser } = await signUp("ravi@example.in");

    const res = await request(app).post("/api/auth/forgot-password").send({ email: "ravi@example.in" });
    expect(res.status).toBe(202);
    await vi.waitFor(() => expect(sendEmail).toHaveBeenCalledTimes(1));

    const email = vi.mocked(sendEmail).mock.lastCall?.[0];
    expect(email?.to).toBe("ravi@example.in");
    expect(email?.text).toContain("http://localhost:3000/reset-password?token=");
    // only the hash is stored
    const token = lastResetToken();
    expect(db.passwordResetToken.rows[0].tokenHash).toBe(hashToken(token));
    expect(JSON.stringify(db.passwordResetToken.rows)).not.toContain(token);

    const reset = await request(app).post("/api/auth/reset-password").send({ token, password: "a-brand-new-password" });
    expect(reset.status).toBe(204);

    // the old cookie no longer works
    expect((await oldBrowser.get("/api/auth/me")).status).toBe(401);

    const newLogin = await request(app).post("/api/auth/login").send({ email: "ravi@example.in", password: "a-brand-new-password" });
    expect(newLogin.status).toBe(200);

    // the link works only once
    const again = await request(app).post("/api/auth/reset-password").send({ token, password: "another-password-1" });
    expect(again.status).toBe(400);
    expect(again.body).toEqual({ error: BAD_RESET_LINK });
  });

  it("refuses an expired link and keeps only the newest link working", async () => {
    await signUp("ravi@example.in");

    await request(app).post("/api/auth/forgot-password").send({ email: "ravi@example.in" });
    await vi.waitFor(() => expect(sendEmail).toHaveBeenCalledTimes(1));
    const firstToken = lastResetToken();

    await request(app).post("/api/auth/forgot-password").send({ email: "ravi@example.in" });
    await vi.waitFor(() => expect(sendEmail).toHaveBeenCalledTimes(2));
    const secondToken = lastResetToken();

    const old = await request(app).post("/api/auth/reset-password").send({ token: firstToken, password: "new-password-123" });
    expect(old.status).toBe(400);

    // move the newest link's expiry into the past
    db.passwordResetToken.rows.forEach((row) => (row.expiresAt = new Date(Date.now() - 1000)));
    const expired = await request(app).post("/api/auth/reset-password").send({ token: secondToken, password: "new-password-123" });
    expect(expired.status).toBe(400);
  });
});

describe("Google login", () => {
  // start the flow so the agent holds the google_login cookie, then come back
  const startGoogle = async (role?: string) => {
    const agent = request.agent(app);
    const start = await agent.get(`/api/auth/google${role ? `?role=${role}` : ""}`);
    return { agent, start };
  };

  it("says when Google login isn't set up", async () => {
    vi.mocked(google.isGoogleConfigured).mockReturnValue(false);

    const res = await request(app).get("/api/auth/google");

    expect(res.status).toBe(302);
    expect(res.headers.location).toBe("http://localhost:3000/login?error=google_unavailable");
  });

  it("sends the person to Google with a short-lived state cookie", async () => {
    const { start } = await startGoogle("owner");

    expect(start.status).toBe(302);
    expect(start.headers.location).toMatch(/^https:\/\/accounts\.google\.com\//);
    expect(cookieHeader(start)).toMatch(/google_login=.+Path=\/api\/auth\/google.+HttpOnly/);
  });

  it("creates a new account with the role picked on the sign-up page", async () => {
    vi.mocked(google.finishGoogleLogin).mockResolvedValue({ googleId: "g-1", email: "priya@gmail.com", name: "Priya S" });
    const { agent } = await startGoogle("owner");

    const back = await agent.get("/api/auth/google/callback?code=abc&state=state-123");

    expect(back.status).toBe(302);
    expect(back.headers.location).toBe("http://localhost:3000/dashboard");
    expect(google.finishGoogleLogin).toHaveBeenCalledWith("abc", "verifier-123");

    const me = await agent.get("/api/auth/me");
    expect(me.body.user).toMatchObject({ email: "priya@gmail.com", role: "owner", name: "Priya S" });
  });

  it("rejects a callback whose state doesn't match", async () => {
    const { agent } = await startGoogle();

    const back = await agent.get("/api/auth/google/callback?code=abc&state=someone-elses");

    expect(back.headers.location).toBe("http://localhost:3000/login?error=google");
    expect(google.finishGoogleLogin).not.toHaveBeenCalled();
  });

  it("handles the person pressing Cancel on Google's page", async () => {
    const { agent } = await startGoogle();

    const back = await agent.get("/api/auth/google/callback?error=access_denied&state=state-123");

    expect(back.headers.location).toBe("http://localhost:3000/login?error=google_cancelled");
  });

  it("links Google to an existing account and removes a password nobody verified", async () => {
    // someone signed up with this email (never verified) before its owner used Google
    await signUp("priya@gmail.com");
    vi.mocked(google.finishGoogleLogin).mockResolvedValue({ googleId: "g-2", email: "priya@gmail.com", name: "Priya" });
    const { agent } = await startGoogle();

    await agent.get("/api/auth/google/callback?code=abc&state=state-123");

    expect(db.user.rows).toHaveLength(1);
    expect(db.user.rows[0]).toMatchObject({ googleId: "g-2", passwordHash: null });
    const oldPassword = await request(app).post("/api/auth/login").send({ email: "priya@gmail.com", password: PASSWORD });
    expect(oldPassword.status).toBe(401);
  });
});
