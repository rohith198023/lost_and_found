import { logger } from "@/lib/logging/logger";

export interface EmailMessage {
  to: string;
  subject: string;
  html: string;
  text: string;
}

export interface EmailDeliveryResult {
  sent: boolean;
  provider: string;
  messageId?: string;
}

export interface IEmailProvider {
  isConfigured(): boolean;
  send(message: EmailMessage): Promise<EmailDeliveryResult>;
}

export class ResendEmailProvider implements IEmailProvider {
  private readonly apiKey: string;
  private readonly fromAddress: string;

  constructor() {
    this.apiKey = process.env.RESEND_API_KEY?.trim() ?? "";
    this.fromAddress =
      process.env.EMAIL_FROM?.trim() ||
      "Lost & Found Detective <noreply@lostfound.local>";
  }

  public isConfigured(): boolean {
    return this.apiKey.length > 0;
  }

  public async send(message: EmailMessage): Promise<EmailDeliveryResult> {
    if (!this.isConfigured()) {
      logger.info("Email delivery skipped (RESEND_API_KEY not configured)", {
        module: "EmailProvider",
        toDomain: message.to.split("@")[1] ?? "unknown",
        subject: message.subject,
      });
      return { sent: false, provider: "unconfigured" };
    }

    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: this.fromAddress,
          to: [message.to],
          subject: message.subject,
          html: message.html,
          text: message.text,
        }),
        signal: AbortSignal.timeout(5000),
      });

      if (!res.ok) {
        logger.warn("Resend email API returned non-OK status", {
          module: "EmailProvider",
          status: res.status,
        });
        return { sent: false, provider: "resend" };
      }

      const data = (await res.json()) as { id?: string };
      return { sent: true, provider: "resend", messageId: data.id };
    } catch (error) {
      logger.warn("Resend email delivery failed", {
        module: "EmailProvider",
        error: error instanceof Error ? error.message : String(error),
      });
      return { sent: false, provider: "resend" };
    }
  }
}

export const emailProvider: IEmailProvider = new ResendEmailProvider();
