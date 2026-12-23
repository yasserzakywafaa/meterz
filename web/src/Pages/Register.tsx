
import AuthPanel from "src/components/shared/Auth/AuthPanel";
import Page from "src/components/shared/Page/Page";
import PhoneAuth from "src/components/shared/SocialLogins/PhoneAuth";
import SocialRegister from "src/components/Modals/RegisterModal/features/SocialRegister/SocialRegister";
import { routes } from "src/application/routes";
import { useApplicationContext } from "src/application/store/Provider";
import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";

const RegisterPage = () => {
  const { t } = useTranslation("auth");
  const navigate = useNavigate();
  const {
    store: {
      state: { auth },
    },
  } = useApplicationContext();

  useEffect(() => {
    if (auth?.user?._id) {
      navigate(routes.dashboard.user.profile, { replace: true });
    }
  }, [auth, navigate]);

  if (auth?.user?._id) {
    return null;
  }

  return (
    <Page title={t("registerPageTitle")} noIndex>
      <AuthPanel title={t("registerHeading")} framed>
        <SocialRegister authType="register" />
        <PhoneAuth authType="register" />
      </AuthPanel>
    </Page>
  );
};

export default RegisterPage;
