import AuthController from "../controllers/AuthController";
import END_POINTS from "../models/endpoints";
import { createOtpRateLimit } from "../middleware/otpRateLimit";
import { database } from "../models/mongoDb";
import { Router } from "express";
import { authMiddleware } from "../middleware/authMiddleware";

const authRouter = Router();

// Define API routes
authRouter.get(END_POINTS.AUTH.GOOGLE, AuthController.oauth2Google);

authRouter.get(
  END_POINTS.AUTH.GOOGLE_CALLBACK,
  AuthController.oauth2GoogleCallback
);
authRouter.get(END_POINTS.AUTH.LINKEDIN, AuthController.oauth2LinkedIn());
authRouter.get(
  END_POINTS.AUTH.LINKEDIN_CALLBACK,
  AuthController.oauth2LinkedInCallback
);
authRouter.post(
  END_POINTS.AUTH.PHONE_REGISTER_SEND_OTP,
  ...createOtpRateLimit({ kind: "send", scope: "register", getDb: () => database }),
  AuthController.sendPhoneRegisterOtp
);
authRouter.post(
  END_POINTS.AUTH.PHONE_REGISTER_VERIFY_OTP,
  ...createOtpRateLimit({ kind: "verify", scope: "register", getDb: () => database }),
  AuthController.verifyPhoneRegisterOtp
);
authRouter.post(
  END_POINTS.AUTH.PHONE_LOGIN_SEND_OTP,
  ...createOtpRateLimit({ kind: "send", scope: "login", getDb: () => database }),
  AuthController.sendPhoneLoginOtp
);
authRouter.post(
  END_POINTS.AUTH.PHONE_LOGIN_VERIFY_OTP,
  ...createOtpRateLimit({ kind: "verify", scope: "login", getDb: () => database }),
  AuthController.verifyPhoneLoginOtp
);

// Token Management Routes
authRouter.post(END_POINTS.AUTH.REFRESH_TOKEN, AuthController.refreshToken);
authRouter.post(END_POINTS.AUTH.LOGOUT, AuthController.logout);

// Protected Routes
authRouter.get(
  END_POINTS.AUTH.USER_INFO,
  authMiddleware,
  AuthController.getAuthUserInfo
);
authRouter.post(
  END_POINTS.AUTH.UPDATE_USER_INFO,
  authMiddleware,
  AuthController.updateUserInfo
);
authRouter.delete(
  END_POINTS.AUTH.DELETE_ACCOUNT,
  authMiddleware,
  AuthController.deleteAccount
);

export default authRouter;
