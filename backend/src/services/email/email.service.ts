import nodemailer, { type Transporter } from "nodemailer";

import configEnv from "@configs/env";

interface RegistrationOtpEmailInput {
  to: string;
  firstName: string;
  otp: string;
  expiresInMinutes: number;
}

interface RegistrationSubmittedEmailInput {
  to: string;
  firstName: string;
  requestType: "new_business" | "staff_join";
}

interface RegistrationApprovedEmailInput {
  to: string;
  firstName: string;
  requestType: "new_business" | "staff_join";
  businessName: string;
  roleName?: string | null;
}

interface RegistrationRejectedEmailInput {
  to: string;
  firstName: string;
  reason?: string | null;
}

class EmailService {
  private transporter: Transporter | null = null;

  private escapeHtml(value: string): string {
    return value
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#039;");
  }

  private getTransporter(): Transporter {
    if (!this.transporter) {
      this.transporter = nodemailer.createTransport({
        host: configEnv.SMTP_HOST,
        port: configEnv.SMTP_PORT,
        secure: configEnv.SMTP_PORT === 465,
        auth: {
          user: configEnv.SMTP_USER,
          // Gmail app passwords are commonly copied with display spaces.
          pass: configEnv.SMTP_PASS.replace(/\s+/g, ""),
        },
      });
    }

    return this.transporter;
  }

  private get fromAddress(): string {
    return `"${configEnv.APP_NAME}" <${configEnv.SMTP_USER}>`;
  }

  private get loginUrl(): string {
    return `${configEnv.FRONTEND_URL.replace(/\/$/, "")}/auth/login`;
  }

  private emailShell(content: string): string {
    return [
      '<!doctype html>',
      '<html lang="en">',
      '<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>',
      '<body style="margin:0;padding:0;background:#f3f6fb;font-family:Inter,Arial,sans-serif;color:#0d1b2e;">',
      '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f3f6fb;padding:32px 16px;">',
      '<tr><td align="center">',
      '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background:#ffffff;border:1px solid #dfe7f2;border-radius:20px;overflow:hidden;">',
      '<tr><td style="padding:26px 30px;background:linear-gradient(135deg,#0a172a,#173eb8);">',
      '<div style="font-family:Manrope,Inter,Arial,sans-serif;font-size:22px;font-weight:800;color:#ffffff;letter-spacing:-0.03em;">BizzFlow</div>',
      '<div style="margin-top:5px;font-size:10px;font-weight:700;letter-spacing:0.16em;text-transform:uppercase;color:#c7f36b;">Retail Operating System</div>',
      '</td></tr>',
      '<tr><td style="padding:30px;">',
      content,
      '</td></tr>',
      '<tr><td style="padding:16px 30px;border-top:1px solid #e8eef7;color:#8b99ad;font-size:11px;line-height:1.6;">',
      'You received this email because you created a BizzFlow registration request.',
      '</td></tr>',
      '</table>',
      '<p style="margin:16px 0 0;color:#8b99ad;font-size:11px;">© BizzFlow. All rights reserved.</p>',
      '</td></tr>',
      '</table>',
      '</body></html>',
    ].join("");
  }

  private button(href: string, label: string): string {
    return `<a href="${href}" style="display:inline-block;padding:13px 20px;border-radius:12px;background:#2f5bff;color:#ffffff;font-size:13px;font-weight:700;text-decoration:none;">${label}</a>`;
  }

  async sendRegistrationOtp(input: RegistrationOtpEmailInput): Promise<void> {
    const firstName = this.escapeHtml(input.firstName);
    const otp = this.escapeHtml(input.otp);

    const html = this.emailShell(
      [
        `<h1 style="margin:0 0 12px;font-family:Manrope,Inter,Arial,sans-serif;font-size:28px;line-height:1.2;letter-spacing:-0.04em;color:#0d1b2e;">Verify your email, ${firstName}.</h1>`,
        '<p style="margin:0 0 22px;color:#60718a;font-size:14px;line-height:1.7;">Use this one-time code to continue creating your BizzFlow account. It expires in ' +
          input.expiresInMinutes +
          ' minutes.</p>',
        '<div style="padding:18px 20px;border-radius:14px;background:#edf2ff;text-align:center;font-family:Manrope,Inter,Arial,sans-serif;font-size:36px;font-weight:800;letter-spacing:0.24em;color:#1c43d6;">' +
          otp +
          '</div>',
        '<p style="margin:22px 0 0;color:#8b99ad;font-size:12px;line-height:1.7;">If you did not request this code, you can safely ignore this email. Never share this code with anyone.</p>',
      ].join(""),
    );

    await this.getTransporter().sendMail({
      from: this.fromAddress,
      to: input.to,
      subject: "Your BizzFlow verification code",
      html,
      text: `Hi ${input.firstName},\n\nYour BizzFlow verification code is ${input.otp}. It expires in ${input.expiresInMinutes} minutes.\n\nNever share this code with anyone.`,
    });
  }

  async sendRegistrationSubmitted(
    input: RegistrationSubmittedEmailInput,
  ): Promise<void> {
    const firstName = this.escapeHtml(input.firstName);
    const approvalHint =
      input.requestType === "new_business"
        ? "A BizzFlow Super Admin will review your business registration."
        : "The business owner or a BizzFlow Super Admin will review your request.";

    const html = this.emailShell(
      [
        `<h1 style="margin:0 0 12px;font-family:Manrope,Inter,Arial,sans-serif;font-size:27px;line-height:1.2;letter-spacing:-0.04em;color:#0d1b2e;">Registration received, ${firstName}.</h1>`,
        '<p style="margin:0 0 12px;color:#60718a;font-size:14px;line-height:1.7;">Your email is verified and your registration request is now awaiting approval.</p>',
        `<p style="margin:0;padding:14px 16px;border-radius:12px;background:#fff7e6;color:#8a5a00;font-size:13px;line-height:1.7;">${approvalHint} We will email you as soon as the review is complete.</p>`,
      ].join(""),
    );

    await this.getTransporter().sendMail({
      from: this.fromAddress,
      to: input.to,
      subject: "Your BizzFlow registration is awaiting approval",
      html,
      text: `Hi ${input.firstName},\n\nYour BizzFlow registration is awaiting approval. ${approvalHint} We will email you when it is reviewed.`,
    });
  }

  async sendRegistrationApproved(
    input: RegistrationApprovedEmailInput,
  ): Promise<void> {
    const firstName = this.escapeHtml(input.firstName);
    const businessName = this.escapeHtml(input.businessName);
    const roleMessage = input.roleName
      ? ` You have been assigned the <strong>${this.escapeHtml(input.roleName)}</strong> role.`
      : "";

    const html = this.emailShell(
      [
        `<h1 style="margin:0 0 12px;font-family:Manrope,Inter,Arial,sans-serif;font-size:28px;line-height:1.2;letter-spacing:-0.04em;color:#0d1b2e;">You're approved, ${firstName}.</h1>`,
        `<p style="margin:0 0 22px;color:#60718a;font-size:14px;line-height:1.7;">Your BizzFlow account for <strong>${businessName}</strong> is approved and ready to use.${roleMessage}</p>`,
        this.button(this.loginUrl, "Sign in to BizzFlow"),
        `<p style="margin:22px 0 0;color:#8b99ad;font-size:12px;line-height:1.7;">Sign in with the email and password you used during registration.<br><a href="${this.loginUrl}" style="color:#2f5bff;">${this.loginUrl}</a></p>`,
      ].join(""),
    );

    await this.getTransporter().sendMail({
      from: this.fromAddress,
      to: input.to,
      subject: "Your BizzFlow account is approved",
      html,
      text: `Hi ${input.firstName},\n\nYour BizzFlow account for ${input.businessName} is approved.${input.roleName ? ` Your role is ${input.roleName}.` : ""}\n\nSign in: ${this.loginUrl}`,
    });
  }

  async sendRegistrationRejected(
    input: RegistrationRejectedEmailInput,
  ): Promise<void> {
    const firstName = this.escapeHtml(input.firstName);
    const reason = input.reason
      ? `<p style="margin:0;padding:14px 16px;border-radius:12px;background:#fef3f2;color:#912018;font-size:13px;line-height:1.7;"><strong>Reason:</strong> ${this.escapeHtml(input.reason)}</p>`
      : "";

    const html = this.emailShell(
      [
        `<h1 style="margin:0 0 12px;font-family:Manrope,Inter,Arial,sans-serif;font-size:27px;line-height:1.2;letter-spacing:-0.04em;color:#0d1b2e;">Registration could not be approved</h1>`,
        `<p style="margin:0 0 18px;color:#60718a;font-size:14px;line-height:1.7;">Hi ${firstName}, a reviewer did not approve your BizzFlow registration request.</p>`,
        reason,
        '<p style="margin:22px 0 0;color:#8b99ad;font-size:12px;line-height:1.7;">You may submit a new registration request after addressing the reason above.</p>',
      ].join(""),
    );

    await this.getTransporter().sendMail({
      from: this.fromAddress,
      to: input.to,
      subject: "Your BizzFlow registration was not approved",
      html,
      text: `Hi ${input.firstName},\n\nYour BizzFlow registration was not approved.${input.reason ? `\nReason: ${input.reason}` : ""}`,
    });
  }
}

export default new EmailService();
