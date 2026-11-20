import {
  handleContactSupport,
} from "../services/contact/contactService";
import { NextFunction, Request, Response } from "express";
import { z } from "zod";

/** Visitor fields; the anti-spam fields were already checked by the contact guard. */
const contactSchema = z.object({
  name: z.string().trim().min(1).max(100),
  email: z.string().trim().max(254).email(),
  subject: z.string().trim().min(1).max(200),
  message: z.string().trim().min(1).max(5000),
});

export const contactSupport = async (
  request: Request,
  response: Response,
  next: NextFunction,
) => {
  const parsed = contactSchema.safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({ error: "Invalid request body", message: "Invalid request body" });
    return;
  }
  const { name, email, subject, message } = parsed.data;

  try {
    await handleContactSupport({ name, email, subject, message });

    response.status(200).send("✅ Emails sent successfully");
  } catch (error: any) {
    response.status(400).json({
      message: `❌ Failed to send email!`,
      error: error?.message || "Unknown error occurred",
    });
  }
};

const ContactController = {
  contactSupport,
};

export default ContactController;
