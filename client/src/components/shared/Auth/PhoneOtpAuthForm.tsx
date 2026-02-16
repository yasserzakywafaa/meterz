import {
  Box,
  Button,
  FormControl,
  InputLabel,
  MenuItem,
  Select,
  TextField,
  Typography,
} from "@mui/material";
import {
  Notify,
  ToastTypes,
} from "src/components/shared/Notification/Notification";
import { useMemo, useState } from "react";

import END_POINTS from "src/application/shared/endpoints";
import { User } from "src/shared/types/user";
import axios from "axios";
import { getAxiosError } from "src/shared/utils/getAxiosError";
import { routes } from "src/application/routes";
import { useApplicationContext } from "src/application/store/Provider";
import { useNavigate } from "react-router-dom";

type PhoneAuthType = "register" | "login";

interface PhoneAuthSuccessResponse {
  message: string;
  user: User;
}

interface PhoneOtpAuthFormProps {
  authType: PhoneAuthType;
  onAuthSuccess?: () => void;
  onWaitingForOtp?: (waiting: boolean) => void;
}

// const PHONE_NUMBER_REGEX = /^\+[1-9]\d{7,14}$/;
const OTP_CODE_REGEX = /^\d{4,8}$/;

const normalizePhoneNumber = (rawPhoneNumber: string): string => {
  const compactPhoneNumber = rawPhoneNumber.trim().replace(/[\s()-]/g, "");
  if (compactPhoneNumber.startsWith("00")) {
    return `+${compactPhoneNumber.slice(2)}`;
  }
  return compactPhoneNumber;
};

const PhoneOtpAuthForm = ({
  authType,
  onAuthSuccess,
  onWaitingForOtp,
}: PhoneOtpAuthFormProps): JSX.Element => {
  const isRegister = authType === "register";
  const navigate = useNavigate();
  const {
    manager: { handleSetAuthInfo },
  } = useApplicationContext();

  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [gender, setGender] = useState("");
  const [language, setLanguage] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [submittedPhoneNumber, setSubmittedPhoneNumber] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [isOtpSent, setIsOtpSent] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const sendOtpEndpoint = useMemo(
    () =>
      isRegister
        ? END_POINTS.AUTH.PHONE_REGISTER_SEND_OTP
        : END_POINTS.AUTH.PHONE_LOGIN_SEND_OTP,
    [isRegister],
  );

  const verifyOtpEndpoint = useMemo(
    () =>
      isRegister
        ? END_POINTS.AUTH.PHONE_REGISTER_VERIFY_OTP
        : END_POINTS.AUTH.PHONE_LOGIN_VERIFY_OTP,
    [isRegister],
  );

  const validatePhoneNumber = (rawPhoneNumber: string): string | null => {
    const normalizedPhoneNumber = normalizePhoneNumber(rawPhoneNumber);
    // if (!PHONE_NUMBER_REGEX.test(normalizedPhoneNumber)) {
    //   Notify({
    //     content:
    //       "Please enter a valid phone number in E.164 format (e.g. +15551234567).",
    //     type: ToastTypes.Error,
    //   });
    //   return null;
    // }

    return normalizedPhoneNumber;
  };

  const handleSendOtp = async () => {
    const normalizedPhoneNumber = validatePhoneNumber(phoneNumber);
    if (!normalizedPhoneNumber) {
      return;
    }

    if (isRegister && !firstName.trim()) {
      Notify({
        content: "First name is required for registration.",
        type: ToastTypes.Error,
      });
      return;
    }

    if (isRegister && !gender.trim()) {
      Notify({
        content: "Gender is required for registration.",
        type: ToastTypes.Error,
      });
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await axios.post<{ message: string }>(
        sendOtpEndpoint,
        {
          phoneNumber: normalizedPhoneNumber,
        },
        {
          withCredentials: true,
        },
      );

      setPhoneNumber(normalizedPhoneNumber);
      setSubmittedPhoneNumber(normalizedPhoneNumber);
      setIsOtpSent(true);
      setOtpCode("");
      onWaitingForOtp?.(true);

      Notify({
        content: response.data.message || "OTP sent successfully.",
        type: ToastTypes.Success,
      });
    } catch (error) {
      getAxiosError(error);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleVerifyOtp = async () => {
    if (!isOtpSent) {
      return;
    }

    if (!OTP_CODE_REGEX.test(otpCode.trim())) {
      Notify({
        content: "Please enter a valid OTP code.",
        type: ToastTypes.Error,
      });
      return;
    }

    setIsSubmitting(true);
    try {
      const payload = isRegister
        ? {
            phoneNumber: submittedPhoneNumber,
            otpCode: otpCode.trim(),
            firstName: firstName.trim(),
            lastName: lastName.trim(),
            gender: gender.trim(),
            language: language.trim() || undefined,
          }
        : {
            phoneNumber: submittedPhoneNumber,
            otpCode: otpCode.trim(),
          };

      const response = await axios.post<PhoneAuthSuccessResponse>(
        verifyOtpEndpoint,
        payload,
        {
          withCredentials: true,
        },
      );

      handleSetAuthInfo({
        isAuthenticated: true,
        user: response.data.user,
      });

      Notify({
        content:
          response.data.message ||
          (isRegister
            ? "Phone verified and account created."
            : "Logged in successfully."),
        type: ToastTypes.Success,
      });

      onWaitingForOtp?.(false);
      onAuthSuccess?.();
      navigate(routes.dashboard.base, { replace: true });
    } catch (error) {
      getAxiosError(error);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleChangePhoneNumber = () => {
    setIsOtpSent(false);
    setOtpCode("");
    setSubmittedPhoneNumber("");
    onWaitingForOtp?.(false);
  };

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!isOtpSent) {
      handleSendOtp();
    } else {
      handleVerifyOtp();
    }
  };

  return (
    <Box
      component="form"
      display="flex"
      flexDirection="column"
      gap={2}
      onSubmit={handleSubmit}
    >
      {isRegister && (
        <Box display="flex" flexDirection="column" gap={2}>
          <TextField
            required
            fullWidth
            label="First Name"
            value={firstName}
            onChange={(event) => setFirstName(event.target.value)}
            disabled={isOtpSent}
            autoComplete="given-name"
          />
          <TextField
            fullWidth
            label="Last Name"
            value={lastName}
            onChange={(event) => setLastName(event.target.value)}
            disabled={isOtpSent}
            autoComplete="family-name"
          />
          <FormControl fullWidth required disabled={isOtpSent}>
            <InputLabel id="phone-auth-gender-label">Gender</InputLabel>
            <Select
              labelId="phone-auth-gender-label"
              id="phone-auth-gender"
              value={gender}
              label="Gender"
              onChange={(e) => setGender(e.target.value)}
            >
              <MenuItem value="male">Male</MenuItem>
              <MenuItem value="female">Female</MenuItem>
              <MenuItem value="other">Other</MenuItem>
              <MenuItem value="prefer_not_to_say">Prefer not to say</MenuItem>
            </Select>
          </FormControl>
          <FormControl fullWidth disabled={isOtpSent}>
            <InputLabel id="phone-auth-language-label">Language</InputLabel>
            <Select
              labelId="phone-auth-language-label"
              id="phone-auth-language"
              value={language}
              label="Language"
              onChange={(e) => setLanguage(e.target.value)}
            >
              <MenuItem value="en">English</MenuItem>
              <MenuItem value="fr">French</MenuItem>
              <MenuItem value="ar">Arabic</MenuItem>
            </Select>
          </FormControl>
        </Box>
      )}

      <TextField
        required
        fullWidth
        label="Phone Number"
        placeholder="+15551234567"
        value={phoneNumber}
        onChange={(event) => setPhoneNumber(event.target.value)}
        disabled={isOtpSent}
        autoComplete="tel"
      />

      {isOtpSent && (
        <>
          <TextField
            required
            fullWidth
            label="OTP Code"
            placeholder="Enter the code sent by SMS"
            value={otpCode}
            onChange={(event) => setOtpCode(event.target.value)}
            autoComplete="one-time-code"
          />
          <Typography variant="body2" color="text.secondary">
            OTP sent to {submittedPhoneNumber}
          </Typography>
        </>
      )}

      {!isOtpSent ? (
        <Button
          type="submit"
          fullWidth
          variant="contained"
          disabled={isSubmitting}
        >
          {isSubmitting ? "Sending OTP..." : "Send OTP"}
        </Button>
      ) : (
        <Box display="flex" gap={1.5}>
          <Button
            type="button"
            fullWidth
            variant="outlined"
            onClick={handleChangePhoneNumber}
            disabled={isSubmitting}
          >
            Change Number
          </Button>
          <Button
            type="submit"
            fullWidth
            variant="contained"
            disabled={isSubmitting}
          >
            {isSubmitting
              ? "Verifying..."
              : isRegister
                ? "Verify & Register"
                : "Verify & Login"}
          </Button>
        </Box>
      )}
    </Box>
  );
};

export default PhoneOtpAuthForm;
