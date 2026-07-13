"""Email notification channel — SMTP/SSL.

Send push cards to specified email addresses.
163.com SMTP: smtp.163.com:465 (SSL), uses auth code (not password).
"""
import os
import smtplib
from email.mime.text import MIMEText
from email.mime.multipart import MIMEMultipart
from typing import List

from theme_alpha.engines.channels.base import NotificationChannel


class EmailChannel(NotificationChannel):
    """邮件推送渠道。"""

    name = "email"

    def __init__(self, recipients: List[str] = None):
        self.recipients = recipients or self._load_recipients()
        self.smtp_host = os.environ.get("EMAIL_SMTP_HOST", "smtp.163.com")
        self.smtp_port = int(os.environ.get("EMAIL_SMTP_PORT", "465"))
        self.sender = os.environ.get("EMAIL_ADDRESS", "")
        self.auth_code = os.environ.get("EMAIL_AUTH_CODE", "")

    def _load_recipients(self) -> List[str]:
        raw = os.environ.get("EMAIL_RECIPIENTS", "")
        return [r.strip() for r in raw.split(",") if r.strip()]

    def send(self, signal: dict) -> tuple[bool, str]:
        if not self.recipients:
            return False, "no recipients configured"
        if not self.sender or not self.auth_code:
            return False, "email credentials not configured"

        title = signal.get("title", "Theme Alpha")
        content = signal.get("content", "")

        try:
            msg = MIMEMultipart()
            msg["From"] = self.sender
            msg["To"] = ", ".join(self.recipients)
            msg["Subject"] = f"[Alpha] {title}"

            # Plain text body (preserves emoji and formatting)
            body = MIMEText(content, "plain", "utf-8")
            msg.attach(body)

            with smtplib.SMTP_SSL(self.smtp_host, self.smtp_port, timeout=10) as server:
                server.login(self.sender, self.auth_code)
                server.sendmail(self.sender, self.recipients, msg.as_string())

            return True, f"sent to {len(self.recipients)} recipients"

        except smtplib.SMTPAuthenticationError:
            return False, "auth failed — check EMAIL_AUTH_CODE (163 needs auth code, not password)"
        except smtplib.SMTPException as e:
            return False, f"SMTP error: {e}"
        except Exception as e:
            return False, f"send failed: {e}"
