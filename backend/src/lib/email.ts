import { env } from "../config/env.js";

type Email = { to: string; subject: string; text: string };

// Emails go out through Resend's HTTP API (free tier). Render's free plan blocks
// SMTP ports, so a normal mail server login wouldn't work there.
// Without a key, emails are printed while developing so links can still be tested.
export const sendEmail = async ({ to, subject, text }: Email): Promise<void> => {
  if (!env.RESEND_API_KEY || !env.EMAIL_FROM) {
    if (env.NODE_ENV === "production") {
      console.warn(`Email not sent (RESEND_API_KEY / EMAIL_FROM not set): "${subject}"`);
    } else {
      console.log(`\n--- email to ${to} ---\nSubject: ${subject}\n\n${text}\n--- end of email ---\n`);
    }
    return;
  }

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: env.EMAIL_FROM, to, subject, text }),
  });
  if (!response.ok) {
    throw new Error(`Resend answered ${response.status}: ${await response.text()}`);
  }
};
