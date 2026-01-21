import { AuthProviderEnum, User, getInitialUserData } from "../models/types";
import { NextFunction, Request, Response } from "express";
import {
  getDocumentByFieldFromDb,
  getDocumentFromDb,
  saveUserDataToDb,
  updateUserInDb,
} from "../models/mongoDb";

import CONFIG from "../config";
import { DBCollectionsEnum } from "../models/mongoDb";
import { ObjectId } from "mongodb";
import { TokenService } from "../services/tokenService";
import passport from "passport";
import { sendRegistrationWelcomeEmail } from "../services/email/registrationEmailService";

const oauth2Google = (req: Request, res: Response, next: NextFunction) => {
  console.log("🚀 oauth2Google route handler called");

  return passport.authenticate(AuthProviderEnum.google, {
    session: false,
    failureRedirect: `${CONFIG.APP_URL}/unauthorized?error=google_auth_failed`,
  })(req, res, next);
};

const oauth2GoogleCallback = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  console.log("🔄 Google OAuth callback received");

  passport.authenticate(
    AuthProviderEnum.google,
    { accessType: "online", prompt: "consent" },
    async (err: any, user: any, info: any) => {
      try {
        console.log("🔐 Passport Google OAuth authenticate result:", {
          err,
          user: user?.name?.givenName || "No name",
          info,
        });

        if (err || !user) {
          console.error("❌ Google OAuth callback error:", err);
          console.error("🔧 User object:", user);
          console.error("🔧 Info object:", info);

          return res.redirect(
            `${CONFIG.APP_URL}/unauthorized?error=google_auth_failed`,
          );
        }

        // Find or create user in database
        let dbUser = await findOrCreateUser(user);
        if (!dbUser) {
          throw new Error("Failed to create or find user");
        }

        // Use token pair from strategy if available (first-time auth), otherwise generate new one
        let tokenPair = (user as any)._tokenPair;
        if (!tokenPair) {
          tokenPair = TokenService.generateTokenPair({
            userId: dbUser._id?.toString() || "",
            email: dbUser.email,
          });
        }

        // Debug: Log token generation
        console.log("🍪 Setting cookies with tokenPair:", {
          hasAccessToken: !!tokenPair.accessToken,
          hasRefreshToken: !!tokenPair.refreshToken,
        });

        // Set HTTP-only cookies
        TokenService.setTokenCookies(res, tokenPair);

        // Redirect to client with success flag to close modal
        const redirectUrl = CONFIG.OAUTH_CALLBACK_URL(
          CONFIG.APP_URL,
          dbUser._id?.toString() || "",
          AuthProviderEnum.google,
        );
        return res.redirect(redirectUrl);
      } catch (error) {
        console.error("❌ Google OAuth callback error:", error);
        return res.redirect(
          `${CONFIG.APP_URL}/unauthorized?error=server_error`,
        );
      }
    },
  )(req, res, next);
};

const oauth2LinkedIn = () =>
  passport.authenticate(AuthProviderEnum.linkedin, {
    session: false,
    failureRedirect: `${
      CONFIG.IS_DEV
        ? CONFIG.PUBLIC_URLS_CLIENT_DEV
        : CONFIG.PUBLIC_URLS_CLIENT_PROD
    }/unauthorized?error=linkedin_auth_failed`,
  });

const oauth2LinkedInCallback = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  passport.authenticate(
    AuthProviderEnum.linkedin,
    { session: false },
    async (err: any, user: any, info: any) => {
      try {
        if (err || !user) {
          console.error("❌ LinkedIn OAuth callback error:", err);
          return res.redirect(
            `${CONFIG.APP_URL}/login?error=linkedin_auth_failed`,
          );
        }

        // Find or create user in database
        let dbUser = await findOrCreateUser(user);
        if (!dbUser) {
          throw new Error("Failed to create or find user");
        }

        console.log("🔍 User:>>>:", {
          userName: dbUser.name?.givenName || "No name",
          userEmail: dbUser.email,
        });

        // Use token pair from strategy if available (first-time auth), otherwise generate new one
        let tokenPair = (user as any)._tokenPair;
        if (!tokenPair) {
          tokenPair = TokenService.generateTokenPair({
            userId: dbUser._id?.toString() || "",
            email: dbUser.email,
          });
        }
        // Debug: Log token generation
        console.log("🍪 Setting cookies with tokenPair:", {
          hasAccessToken: !!tokenPair.accessToken,
          hasRefreshToken: !!tokenPair.refreshToken,
        });

        // Set HTTP-only cookies
        TokenService.setTokenCookies(res, tokenPair);

        // Redirect to client with success flag to close modal
        const redirectUrl = CONFIG.OAUTH_CALLBACK_URL(
          CONFIG.APP_URL,
          dbUser._id?.toString() || "",
          AuthProviderEnum.linkedin,
        );
        return res.redirect(redirectUrl);
      } catch (error) {
        console.error("❌ LinkedIn OAuth callback error:", error);
        return res.redirect(
          `${CONFIG.APP_URL}/unauthorized?error=server_error`,
        );
      }
    },
  )(req, res, next);
};

const refreshToken = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    const { refreshToken } = TokenService.extractTokenFromCookies(req);

    if (!refreshToken) {
      return res.status(401).json({ message: "No refresh token provided" });
    }

    // Verify refresh token
    const decoded = TokenService.verifyRefreshToken(refreshToken);

    // Find user in database
    const user = (await getDocumentFromDb(
      new ObjectId(decoded.userId),
      DBCollectionsEnum.users,
    )) as User;

    if (!user) {
      return res.status(401).json({ message: "User not found" });
    }

    // Generate new token pair
    const tokenPair = TokenService.generateTokenPair({
      userId: user._id?.toString() || "",
      email: user.email,
    });

    // Set new HTTP-only cookies
    TokenService.setTokenCookies(res, tokenPair);

    return res.status(200).json({ message: "Token refreshed successfully" });
  } catch (error) {
    console.error("❌ Token refresh error:", error);
    return res.status(401).json({ message: "Invalid refresh token" });
  }
};

const logout = async (req: Request, res: Response, next: NextFunction) => {
  try {
    // Clear HTTP-only cookies
    TokenService.clearTokenCookies(res);

    console.log("🔒 User logged out successfully");

    return res.status(200).json({ message: "Logged out successfully" });
  } catch (error) {
    console.error("❌ Logout error:", error);
    return res.status(500).json({ message: "Logout failed" });
  }
};

const getAuthUserInfo = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    const { accessToken } = TokenService.extractTokenFromCookies(req);

    if (!accessToken) {
      return res.status(401).json({ message: "No access token provided" });
    }

    // Verify access token
    const decoded = TokenService.verifyAccessToken(accessToken);

    // Find user in database
    const user = (await getDocumentFromDb(
      new ObjectId(decoded.userId),
      DBCollectionsEnum.users,
    )) as User;

    if (!user) {
      return res.status(401).json({ message: "User not found" });
    }

    // Return user data without sensitive information
    const { refreshToken, ...userWithoutToken } = user;

    return res.status(200).json(userWithoutToken);
  } catch (error) {
    console.error("❌ Get OAuth2 user info error:", error);
    return res.status(401).json({ message: "Invalid access token" });
  }
};

const findOrCreateUser = async (oauthUser: any): Promise<User | null> => {
  try {
    // Check if user exists by userId
    let user = (await getDocumentByFieldFromDb(
      "userId",
      oauthUser.userId,
      DBCollectionsEnum.users,
    )) as User;

    if (!user) {
      // Create new user
      const newUser = {
        ...getInitialUserData(),
        userId: oauthUser.userId,
        email: oauthUser.email,
        name: oauthUser.name,
        picture: oauthUser.picture,
        provider: oauthUser.provider,
        verified: oauthUser.verified,
        refreshToken: oauthUser.refreshToken, // Only save if provided
      };

      const newUserId = await saveUserDataToDb(newUser);
      user = {
        ...newUser,
        _id: newUserId,
      };

      // Send welcome email to new user (non-blocking)
      sendRegistrationWelcomeEmail({ user }).catch((error) => {
        console.error("❌ Failed to send registration welcome email", {
          userEmail: user.email,
          error,
        });
      });
    } else {
      // Update existing user with latest OAuth data
      const updateData: any = {
        name: oauthUser.name,
        picture: oauthUser.picture,
        lastLogin: new Date(),
      };

      // Only update refresh token if it's provided (first-time authorization)
      if (oauthUser.refreshToken) {
        updateData.refreshToken = oauthUser.refreshToken;
        console.log("🔄 Updating refresh token for user:", oauthUser.userId);
      } else {
        console.log("ℹ️  No refresh token provided, keeping existing one");
      }

      const updatedUser = (await updateUserInDb(
        user._id?.toString() as string,
        updateData,
      )) as User;
      user = updatedUser;
    }

    return user;
  } catch (error) {
    console.error("❌ Failed to find or create user:", error);
    return null;
  }
};

const updateUserInfo = async (
  request: Request,
  response: Response,
  next: NextFunction,
) => {
  const { userId, userInfoToUpdate } = request.body;

  if (!userId) {
    response.status(400).json({ message: "❌ 'userId' is required!" });
    return;
  }

  try {
    const userDocument = (await updateUserInDb(userId, {
      ...userInfoToUpdate,
    })) as User;

    response.status(200).json(userDocument);
  } catch (error) {
    response
      .status(500)
      .json({ message: "❌ Failed to update user information!" });
  }
};

const OAuthController = {
  oauth2Google,
  oauth2GoogleCallback,
  oauth2LinkedIn,
  oauth2LinkedInCallback,
  refreshToken,
  logout,
  getAuthUserInfo,
  updateUserInfo,
};

export default OAuthController;
