import { AuthProviderEnum, User } from "../models/types";

import CONFIG from "../config";
import END_POINTS from "../models/endpoints";
import { Strategy as LinkedInStrategy } from "passport-linkedin-oauth2";
import { TokenService } from "../services/tokenService";
import passport from "passport";

export const configureLinkedInStrategy = () => {
  if (!CONFIG.LINKEDIN_CLIENT_ID || !CONFIG.LINKEDIN_CLIENT_SECRET) {
    console.warn("⚠️  LinkedIn OAuth credentials not configured");
    return;
  }

  passport.use(
    new LinkedInStrategy(
      {
        clientID: CONFIG.LINKEDIN_CLIENT_ID,
        clientSecret: CONFIG.LINKEDIN_CLIENT_SECRET,
        callbackURL: `${CONFIG.SERVER_URL}${END_POINTS.AUTH.LINKEDIN_CALLBACK}`,
        scope: ["r_liteprofile", "r_emailaddress"],
      },
      async (accessToken, refreshToken, profile, done) => {
        try {
          const user: Partial<User> = {
            userId: profile.id,
            email: profile.emails?.[0]?.value || "",
            name: {
              givenName: profile.name?.givenName || "",
              familyName: profile.name?.familyName || "",
            },
            picture: profile.photos?.[0]?.value || "",
            provider: AuthProviderEnum.linkedin,
            verified: true, // LinkedIn profiles are verified by default
            refreshToken, // Only store refresh token, not access token
          };

          // Generate tokens and set cookies immediately
          if (refreshToken) {
            const tokenPair = TokenService.generateTokenPair({
              userId: profile.id,
              email: profile.emails?.[0]?.value || "",
            });

            // Store tokens in a temporary location for the callback to use
            (user as any)._tokenPair = tokenPair;
          }

          return done(null, user);
        } catch (error) {
          console.error("❌ LinkedIn OAuth strategy error:", error);
          return done(error as Error);
        }
      }
    )
  );
};
